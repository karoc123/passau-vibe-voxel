"""Road + pedestrian graphs with real signal positions for the live simulation (web/src/sim/life.ts).

Output traffic.json (its polylines packed: trafficpack.py), coordinates in grid metres (x = col, y = row) with z = walking/driving surface voxel level (a track's: the made
level of its graded bed to the decimetre, where it has one).
- roads: directed edges between junctions (OSM ways split at shared nodes), lanes per direction, speed,
  optional stop line {s, ctrl, axis} for traffic signals (OSM highway=traffic_signals + traffic_signals:direction)
- ctrls: signal controllers = signal nodes clustered per junction (<= 45 m); each runs a two-axis cycle
- peds: undirected footpath edges; signalled crossings carry {ctrl, axis}
Axis 0/1 = travel roughly along grid x / grid y (the grid of scripts/aoi.py).
"""
import json
import sys
from collections import Counter
import math
from collections import defaultdict

import numpy as np
from pyproj import Transformer
from scipy.ndimage import grey_closing, maximum_filter1d
from shapely.geometry import LineString, Point

from aoi import BOXES, CRS, D, RAW, W, to_grid
from ways import layer_of, level_of, num, underground, unlit

DRIVE = {"motorway": 22, "trunk": 16, "primary": 14, "secondary": 13.9, "tertiary": 12.5, "unclassified": 11,
         "residential": 9, "motorway_link": 14, "trunk_link": 12, "primary_link": 11, "secondary_link": 11,
         "tertiary_link": 10}
CLASS = {"primary": 3, "trunk": 3, "secondary": 3, "tertiary": 2, "unclassified": 1, "residential": 1}
WALK = {"footway", "pedestrian", "path", "steps", "living_street", "platform", "cycleway"}

_T = Transformer.from_crs(4326, CRS, always_xy=True)


REACH = 6


def fit(p, offs, vol, solid, W, D, step=0.5, decks=False, rise_ahead=True, made=None):
    """a path's heights onto the voxels as drawn: every 0.5 m, across the offsets the bodies use, the free level over
    the drawn surface nearest the path's own height (a deck, not the street under it); the highest across, then over
    1 m along, so a body rises before a step instead of cutting into it. made: the made levels the caps draw where
    ground.grade made a bed (data/surface.npz rsrc) or voxelize.py built a deck (NaN elsewhere), taken to the decimetre
    where the path's level is their voxels' or one over (the rails lie on the cap, up to half a metre off the voxel
    level under it, its steps smoothed away). Returns the points (the
    path's corners and where the height changes), metres lifted, and the longest run in metres where some offset has
    no free level (in a wall)."""
    P = np.array(p, float)
    seg = np.hypot(*np.diff(P[:, :2], axis=0).T)
    cum = np.concatenate([[0], np.cumsum(seg)])
    if cum[-1] < step:
        return p, 0, 0
    s = np.unique(np.concatenate([np.arange(0, cum[-1], step), cum]))
    x, y, z0 = (np.interp(s, cum, P[:, k]) for k in range(3))
    k = np.clip(np.searchsorted(cum, s, side="right") - 1, 0, len(P) - 2)
    t = (P[k + 1, :2] - P[k, :2]) / np.maximum(seg[k], 1e-6)[:, None]
    H = vol.shape[0]
    zi = np.floor(z0 + 0.5).astype(int)
    # an end whose height is no drawn surface (a bridge's last node reading the higher deck of the ramp beside it):
    # the path ramped 8 m through the air to it. It takes the height of the first point within 8 m that stands on one
    cx, cy = np.clip(x.astype(int), 0, W - 1), np.clip(y.astype(int), 0, D - 1)
    on = np.zeros(len(s), bool)
    for dz in (0, 1, -1):
        zz = np.clip(zi + dz, 1, H - 2)
        on |= solid[vol[zz - 1, cy, cx]] & ~solid[vol[zz, cy, cx]]
    for end in (np.arange(len(s)), np.arange(len(s))[::-1]):
        k = next((j for j in end[:int(8 / step) + 1] if on[j]), None)
        if k is not None and k != end[0] and abs(zi[k] - zi[end[0]]) >= 2:
            sel = end[:list(end).index(k)]
            z0[sel], zi[sel] = z0[k], zi[k]
    best = np.full(len(s), -99)
    blocked = np.zeros(len(s), bool)
    for o in offs:
        c = np.clip((x - t[:, 1] * o).astype(int), 0, W - 1)
        r = np.clip((y + t[:, 0] * o).astype(int), 0, D - 1)
        cand = np.full(len(s), -99)
        for dz in (0, 1, -1):  # the surface steps a metre at a time; the decks are in the path's height already
            zz = np.clip(zi + dz, 1, H - 2)
            free = solid[vol[zz - 1, r, c]] & ~solid[vol[zz, r, c]] & ~solid[vol[zz + 1, r, c]]
            cand = np.where((cand == -99) & free, zz, cand)
        blocked |= cand == -99
        best = np.maximum(best, cand)
    # no offset with a free level within a metre of the path's own height: the highest drawn surface within REACH m
    # under it. The height the path came with (a deck's height over its ground) can stand over the deck the volume
    # holds: kept, the cars drove 2-3 m over the B 12's ramp at Eggendobl (7292-7309, 2530) in the air. Not up: a path
    # buried in a building (a passage under it) climbed onto its roof
    lost = best == -99
    for dz in range(-2, -REACH - 1, -1):
        if not lost.any():
            break
        zz = np.clip(zi + dz, 1, H - 2)
        hit = np.zeros(len(s), bool)
        for o in offs:
            c = np.clip((x - t[:, 1] * o).astype(int), 0, W - 1)
            r = np.clip((y + t[:, 0] * o).astype(int), 0, D - 1)
            hit |= solid[vol[zz - 1, r, c]] & ~solid[vol[zz, r, c]] & ~solid[vol[zz + 1, r, c]]
        best = np.where(lost & hit, zz, best)
        lost &= ~hit
    best = np.where(lost, zi, best)
    # a way not tagged as a bridge leaving a deck has its nodes at the
    # street under the deck: the path dipped under the deck and climbed back to the embankment. Where the path runs
    # lower than on both sides within 20 m, and the drawn surface at that higher level is free, it takes it (vehicles
    # only: a walkers' underpass is meant to dip under the street)
    hi = grey_closing(best, size=41) if decks else best
    c0 = np.clip(x.astype(int), 0, W - 1); r0 = np.clip(y.astype(int), 0, D - 1)
    zh = np.clip(hi, 1, H - 2)
    deck = (hi > best) & (hi - best <= 9) & solid[vol[zh - 1, r0, c0]] & ~solid[vol[zh, r0, c0]] & ~solid[vol[zh + 1, r0, c0]]
    best = np.where(deck, hi, best)
    zf = maximum_filter1d(best, 5) if rise_ahead else best
    if made is not None:
        m = np.asarray(made[r0, c0], float)
        with np.errstate(invalid="ignore"):
            # (and where the level is a voxel over it, the next step taken early across the offsets or 1 m ahead: on
            # the cap the step is smoothed away, and the train had stood half a metre over the rails there, at the ends
            # of the Passauer Bahn's bridges, 7419, 3326 on the map)
            up = zf - np.round(m)
            zf = np.where(np.isfinite(m) & (up >= 0) & (up <= 1), np.round(m, 1), zf)
    run = longest = 0
    for b in blocked:
        run = run + 1 if b else 0
        longest = max(longest, run)
    corner = np.isin(s, cum)
    change = np.r_[True, zf[1:] != zf[:-1]] | np.r_[zf[:-1] != zf[1:], True]
    out = [[round(float(a), 1), round(float(b), 1), round(float(h), 1) if made is not None else int(h)]
           for a, b, h, m in zip(x, y, zf, corner | change) if m]
    return out, int((zf > z0 + 0.5).sum() * step), longest * step


def bike_weight(t):
    """how much a way is ridden, relative to an ordinary bike way (1); 0 where bikes are not ridden"""
    hw = t.get("highway")
    bike = hw == "cycleway" or t.get("bicycle") == "designated" or (hw == "path" and t.get("bicycle") != "no")
    if not bike or t.get("bicycle") in ("no", "dismount"):
        return 0
    return 1 if hw == "cycleway" or t.get("bicycle") == "designated" else 0.3


def bike_open(t):
    """a footway or crossing riders may take between bike ways (bicycle=yes, a crossing of a cycle path)"""
    return t.get("bicycle") in ("yes", "permissive") or t.get("cycleway") == "crossing" or "bicycle" in t.get("crossing", "")


def join_bike_ways(peds, pn, note, nodes_xy=None, fit_ok=None):
    """The bike ways as OSM has them break off: at a crossing mapped as a footway, where a path stops a few metres short
    of the next, where a stretch through a wall was dropped. From every dead end of the bike network the shortest way
    to another part of it is opened to riders: first over ways open to bikes (bicycle=yes, the crossings), then over
    any footway, up to 120 m; a dead end with no such way to a bike way within 12 m gets a straight link to it"""
    import heapq
    adj = defaultdict(list)
    for i, e in enumerate(peds):
        adj[e["a"]].append((i, e["b"])); adj[e["b"]].append((i, e["a"]))
    par = {}

    def root(n):
        while par.setdefault(n, n) != n:
            par[n] = par[par[n]]
            n = par[n]
        return n
    for e in peds:
        if e.get("bk"):
            par[root(e["a"])] = root(e["b"])
    deg = defaultdict(int)
    for e in peds:
        if e.get("bk"):
            deg[e["a"]] += 1; deg[e["b"]] += 1
    opened = 0
    for n0 in [n for n, k in deg.items() if k == 1]:
        r0 = root(n0)
        best = {n0: (0.0, None)}
        q = [(0.0, n0)]
        while q:
            d, n = heapq.heappop(q)
            if d > best[n][0]:
                continue
            if n != n0 and deg.get(n) and root(n) != r0:
                k = n  # reached another part: open the way back
                while best[k][1] is not None:
                    i, prev = best[k][1]
                    if not peds[i].get("bk"):
                        peds[i]["bk"] = 0.3
                        opened += 1
                    k = prev
                par[r0] = root(n)
                break
            for i, m in adj[n]:
                e = peds[i]
                cost = e["L"] * (1 if e.get("bk") or e.get("bko") else 1.5)
                nd = d + cost
                if nd <= 120 and nd < best.get(m, (1e9,))[0]:
                    best[m] = (nd, (i, n))
                    heapq.heappush(q, (nd, m))
    linked = 0
    if nodes_xy is not None and any(e.get("bk") for e in peds):  # gaps: OSM's ways stopping short of each other,
        # stretches dropped as through a wall (a map with no cycle way has none)
        from scipy.spatial import cKDTree
        z_of = {}
        for e in peds:
            if e.get("bk"):
                z_of[e["a"]] = e["p"][0][2]; z_of[e["b"]] = e["p"][-1][2]
        deg2 = defaultdict(int)
        for e in peds:
            if e.get("bk"):
                deg2[e["a"]] += 1; deg2[e["b"]] += 1
        bn = list(deg2)
        tree = cKDTree([nodes_xy[n] for n in bn])
        for n0 in [n for n, k in deg2.items() if k == 1]:
            x0, y0 = nodes_xy[n0]
            cand = sorted((math.dist((x0, y0), nodes_xy[bn[i]]), bn[i]) for i in tree.query_ball_point((x0, y0), 12) if bn[i] != n0)
            for dd, m in cand:
                if dd < 1 or any(e["a"] in (n0, m) and e["b"] in (n0, m) for e in peds[-50:]):
                    continue
                x1, y1 = nodes_xy[m]
                k = max(2, int(dd))
                p = [[round(x0 + (x1 - x0) * i / k, 1), round(y0 + (y1 - y0) * i / k, 1),
                      int(round(z_of[n0] + (z_of[m] - z_of[n0]) * i / k))] for i in range(k + 1)]
                if fit_ok is not None and not fit_ok(p):
                    continue
                peds.append(dict(a=n0, b=m, p=p, L=round(dd, 1), w=0.3, bk=0.5))
                par[root(n0)] = root(m)
                linked += 1
                break
    for e in peds:
        e.pop("bko", None)
    size = defaultdict(float)  # a scrap of bike way left on its own (under 300 m) is drawn, not ridden
    for e in peds:
        if e.get("bk"):
            size[root(e["a"])] += e["L"]
    for e in peds:
        if e.get("bk") and size[root(e["a"])] < 300:
            del e["bk"]
    comps = len({root(n) for n in deg if size[root(n)] >= 300})
    note(f"traffic: bike network joined across {opened} footway links and {linked} short gaps, {comps} parts left")



def trim_portal(p, reach=8.0):
    """a path cut at a tunnel starts on its portal node, in the retaining wall's top cell: the fitted path ramped
    down the wall. Points standing 2 m or more over the lowest point within `reach` m on from them are dropped, at
    both ends"""
    def head(q):
        k = 0
        while k < len(q) - 2:
            s0, lo = 0.0, q[k][2]
            for j in range(k + 1, len(q)):
                s0 += math.hypot(q[j][0] - q[j - 1][0], q[j][1] - q[j - 1][1])
                if s0 > reach:
                    break
                lo = min(lo, q[j][2])
            if q[k][2] - lo < 2:
                break
            k += 1
        return q[k:]
    return head(head(p)[::-1])[::-1]


# a car's footprint across its lane's path (m to the right; a car is ~1.8 m wide), and how far a lane may be moved
# sideways to find room for it (place_lanes)
FOOT = (-0.8, -0.4, 0.0, 0.4, 0.8)
SHIFT = 3.0


def place_lanes(p, offs, vol, solid, csolid, W, D, road=None, ground=None, step=1.0):
    """A road's path moved sideways where its lanes leave the drawn carriageway: the
    mapped centreline along a house's wall, a narrow street where a lane 1.5 m right of the line is in the wall, on the
    kerb or over the step to the pavement. Every `step` m, each lane's footprint (offs: the lanes' offsets, FOOT across
    each) needs a free level near the path's height (a floor under it, 2 m clear of anything a car hits: csolid, poles
    and lamps too), all within a metre of each other, and on the carriageway (road: the mask, 1, at the level of
    `ground`, the ground's top, within a metre: the mask holds the carriageways on the ground, and a deck's lane over
    one is not on it). Where the path as
    mapped has none, the nearest sideways move (0.5 m steps, up to SHIFT) that has is taken -- else the nearest with
    room off the carriageway's mask --; the moves are held 4 m on either side and eased over 9 m, so the path bends
    gently round the obstacle. Returns the points (the moved stretches densified, simplified to 5 cm), the metres moved
    and the metres left without room."""
    P = np.array(p, float)
    seg = np.hypot(*np.diff(P[:, :2], axis=0).T)
    cum = np.concatenate([[0], np.cumsum(seg)])
    if cum[-1] < 4 * step:
        return p, 0, 0
    s = np.arange(0, cum[-1], step)
    x, y, z0 = (np.interp(s, cum, P[:, k]) for k in range(3))
    k = np.clip(np.searchsorted(cum, s, side="right") - 1, 0, len(P) - 2)
    t = (P[k + 1, :2] - P[k, :2]) / np.maximum(seg[k], 1e-6)[:, None]
    H = vol.shape[0]
    zi = np.floor(z0 + 0.5).astype(int)
    feet = np.array([o + f for o in offs for f in FOOT])

    def room(d, sel, strict):
        lev, ok = [], np.ones(len(sel), bool)
        for o in feet:
            c = np.clip((x[sel] - t[sel, 1] * (o + d)).astype(int), 0, W - 1)
            r = np.clip((y[sel] + t[sel, 0] * (o + d)).astype(int), 0, D - 1)
            cand = np.full(len(c), -99)
            for dz in (0, 1, -1):
                zz = np.clip(zi[sel] + dz, 1, H - 2)
                free = solid[vol[zz - 1, r, c]] & ~csolid[vol[zz, r, c]] & ~csolid[vol[zz + 1, r, c]]
                cand = np.where((cand == -99) & free, zz, cand)
            lev.append(cand)
            if strict and road is not None:
                # (a deck's lanes judged by the mask alone were pulled sideways onto the road beneath wherever one
                # crossed, and eased back: the A 3 on the Schalding bridge kinked 15-20 degrees every 10 m)
                ok &= (np.asarray(road[r, c]) == 1) & (np.abs(cand - np.asarray(ground[r, c])) <= 1)
        lev = np.array(lev)
        return (lev != -99).all(0) & (lev.max(0) - lev.min(0) <= 1) & ok

    delta = np.zeros(len(s))
    allk = np.arange(len(s))
    bad = np.nonzero(~room(0.0, allk, True))[0]
    if not len(bad):
        return p, 0, 0
    left = np.ones(len(bad), bool)
    # (on the carriageway's mask first; where no move finds room there, room off it, the path as mapped first)
    for strict in (True, False):
        for m in ([] if strict else [0.0]) + list(np.arange(0.5, SHIFT + 1e-6, 0.5)):
            for d in ((m, -m) if m else (0.0,)):
                if not left.any():
                    break
                sel = bad[left]
                ok = room(d, sel, strict)
                delta[sel[ok]] = d
                left[np.nonzero(left)[0][ok]] = False
    if not (delta != 0).any():
        return p, 0, int(left.sum() * step)
    # held 4 m on either side (the larger move wins), then eased over 9 m
    hold = int(round(4 / step))
    big = np.zeros(len(s))
    for j in range(-hold, hold + 1):
        sh = np.roll(delta, j)
        if j > 0:
            sh[:j] = 0
        elif j < 0:
            sh[j:] = 0
        big = np.where(np.abs(sh) > np.abs(big), sh, big)
    ker = np.ones(2 * hold + 1) / (2 * hold + 1)
    sm = np.convolve(np.pad(big, hold, mode="edge"), ker, mode="valid")
    moved = np.abs(sm) > 0.01
    # the new points: the mapped ones where nothing moved, the samples moved sideways elsewhere (and the path's ends,
    # moved as their samples are)
    out, j, n = [], 0, len(s)
    while j < n:
        if not moved[j]:
            j += 1
            continue
        a = j
        while j < n and moved[j]:
            j += 1
        out.append((a, j))
    pts = []
    corner = 0  # (the next mapped point to copy)
    for a, b_ in out:
        lo, hi = s[a], (s[b_ - 1] if b_ < n else cum[-1])
        while corner < len(P) and cum[corner] < lo - 1e-6:
            pts.append([float(v) for v in P[corner]])
            corner += 1
        while corner < len(P) and cum[corner] <= hi + 1e-6:  # (the mapped points inside the stretch: replaced)
            corner += 1
        q = np.stack([x[a:b_] - t[a:b_, 1] * sm[a:b_], y[a:b_] + t[a:b_, 0] * sm[a:b_]], 1)
        zz = z0[a:b_]
        if b_ == n:  # (to the path's end: its end point moved as the last sample)
            q = np.vstack([q, [P[-1, 0] - t[-1, 1] * sm[-1], P[-1, 1] + t[-1, 0] * sm[-1]]])
            zz = np.append(zz, P[-1, 2])
        keep = range(len(q))
        if len(q) >= 3:
            keep = sorted({int(np.argmin(np.hypot(q[:, 0] - u, q[:, 1] - v)))
                           for u, v in LineString(q).simplify(0.05).coords})
        pts += [[float(q[i, 0]), float(q[i, 1]), float(zz[i])] for i in keep]
    pts += [[float(v) for v in r_] for r_ in P[corner:]]
    pts = [[round(a_, 1), round(b2, 1), c_] for a_, b2, c_ in pts]
    return pts, int(moved.sum() * step), int(left.sum() * step)


def track_clearance(surf):
    """the carriageway mask with ~1 m round the track bed counted as track bed (so cars keep off the rails): reach
    1 cell, so made region by region on a raster of the regions (mapstore.MapRaster) and the same as over the whole
    map"""
    from scipy import ndimage as _nd

    def f(s):
        zone = _nd.binary_dilation(s == 2, iterations=1)
        return np.where(zone & (s != 2), 2, s).astype(np.uint8)
    return surf.map_chunks(f, 1) if hasattr(surf, "map_chunks") else f(surf)


def off_surface(surf, r, c, reach):
    """the nearest cell off the surface (surf == 0) to (r, c), if within `reach` metres and (r, c) is on it, as
    distance_transform_edt over the whole map finds it: from a box of 2 * reach round the cell (every cell nearer than
    the box's edge is in it)"""
    from scipy import ndimage as _nd
    m = 2 * reach
    r0, c0 = max(r - m, 0), max(c - m, 0)
    box = np.asarray(surf[r0:min(r + m + 1, surf.shape[0]), c0:min(c + m + 1, surf.shape[1])])
    if box[r - r0, c - c0] == 0 or (box > 0).all():
        return None
    kd, (kr, kc) = _nd.distance_transform_edt(box > 0, return_indices=True)
    if 0 < kd[r - r0, c - c0] <= reach:
        return int(kr[r - r0, c - c0]) + r0, int(kc[r - r0, c - c0]) + c0
    return None


# metres between the centres of two lanes of a road: web/src/sim/road-net.ts LANE_W must say the same (lane_check, run
# by scripts/check.sh), the cars drive the lanes the pipeline checks and places here
LANE = 3.0


def length(p):
    return float(sum(math.dist(a[:2], b[:2]) for a, b in zip(p, p[1:])))


def bore_z(p, floor):
    """a way through a hill (tunnels.py): its points at the bored floor (Bored.floor), not on the hill over it"""
    zs = [int(floor[min(max(int(y), 0), D - 1), min(max(int(x), 0), W - 1)]) for x, y, _ in p]
    return [[x, y, z if z >= 0 else z0] for (x, y, z0), z in zip(p, zs)]


def node_list(index, nodes):
    """the graph's node points, by their index"""
    out = [None] * len(index)
    for n, i in index.items():
        x, y = nodes[n]
        out[i] = [round(x, 1), round(y, 1)]
    return out


class Osm:
    """data/raw/osm.json with the street overrides, and the points of its ways on the grid: the highways' nodes
    (nodes, id -> (x, y) grid; the rail steps add theirs), the ways whose nodes all have one (ways), the tagged nodes
    (ntags) and the nodes of any bridge way (bridge_nodes). g, nd_mean, water: the heights a point is given (z_at)."""

    def __init__(self, g, nd_mean, water):
        self.g, self.nd_mean, self.water = g, nd_mean, water
        self.data = data = json.load(open(f"{RAW}/osm.json"))
        import overrides
        overrides.patch_elements(data["elements"])  # (the street overrides: osm.OSM reads them so too)
        # nodes of any bridge way (road, path, rail): drawn on the deck, so agents there move at deck height
        # (ways that carry traffic only: a bridge's outline, man_made=bridge, shares nodes with the street passing under
        # it -- cars there jumped up onto the viaduct and back down)
        self.bridge_nodes = {n for e in data["elements"] if e["type"] == "way" and e.get("tags", {}).get("bridge") not in (None, "no")
                             and ("highway" in e["tags"] or "railway" in e["tags"]) for n in e.get("nodes", [])}
        self.nodes = nodes = {}  # id -> (x, y) grid
        self.ntags = {}
        self.ways = []
        for e in data["elements"]:
            if e["type"] == "node" and e.get("tags"):
                self.ntags[e["id"]] = e["tags"]
            if e["type"] != "way" or "highway" not in e.get("tags", {}):
                continue
            geo = e.get("geometry") or []
            if len(geo) != len(e["nodes"]):
                continue
            for nid, p in zip(e["nodes"], geo):
                if p and nid not in nodes:
                    x, y = _T.transform(p["lon"], p["lat"])
                    i, j = to_grid(x, y)
                    nodes[nid] = (float(i), float(j))
            if all(n in nodes for n in e["nodes"]):
                self.ways.append(e)

    def inside(self, nid, m=3):
        x, y = self.nodes[nid]
        return inside_xy(x, y, m)

    def z_at(self, x, y, bridge):
        g, nd_mean, water = self.g, self.nd_mean, self.water
        c, r = min(max(int(x), 0), W - 1), min(max(int(y), 0), D - 1)
        # on a deck: tagged bridge ways, and anything over water that has a deck above it (untagged bridge sidewalks)
        if (bridge or (water is not None and water[r, c])) and nd_mean[r, c] >= 1.5:  # decks stand >= 2 m
            return int(g[r, c] + round(nd_mean[r, c]))
        return int(g[r, c])

    def split(self, ws):
        """split ways at nodes used by >1 way of the same network (junctions); keep only inside-AOI runs"""
        use = defaultdict(int)
        for w in ws:
            for n in w["nodes"]:
                use[n] += 1
        out = []
        for w in ws:
            ns = w["nodes"]
            cur = [ns[0]]
            for n in ns[1:]:
                cur.append(n)
                if use[n] > 1 or n == ns[-1]:
                    out.append((w, cur))
                    cur = [n]
        res = []
        for w, seg in out:  # clip to AOI: keep maximal inside runs
            run = []
            for n in seg:
                if self.inside(n):
                    run.append(n)
                else:
                    if len(run) >= 2:
                        res.append((w, run))
                    run = []
            if len(run) >= 2:
                res.append((w, run))
        return res

    def pts_of(self, seq, bridge, spacing=3):
        """points of a node chain; long segments get a point every 3 m with its own height, so a vehicle follows a
        bridge deck (or a ramp) instead of the straight line between two far-apart OSM nodes"""
        nodes, bridge_nodes, z_at = self.nodes, self.bridge_nodes, self.z_at
        out = []
        for a, b in zip(seq, seq[1:] + [None]):
            xa, ya = nodes[a]
            br = bridge or a in bridge_nodes
            out.append([round(xa, 1), round(ya, 1), z_at(xa, ya, br)])
            if b is None:
                continue
            xb, yb = nodes[b]
            L = math.hypot(xb - xa, yb - ya)
            on = br and (bridge or b in bridge_nodes)  # both ends on the bridge: the whole segment is
            for k in range(1, int(L // spacing)):
                f = k * spacing / L
                x, y = xa + (xb - xa) * f, ya + (yb - ya) * f
                out.append([round(x, 1), round(y, 1), z_at(x, y, on)])
        # a lone point standing off both neighbours (a bridge end node reading a lamp base, a gap cell) is noise:
        # a vehicle would hop over it or dip into the deck
        for i in range(1, len(out) - 1):
            za, zb, zc = out[i - 1][2], out[i][2], out[i + 1][2]
            if (zb - za) * (zb - zc) > 0 and abs(zb - (za + zc) / 2) >= 1.5:
                out[i][2] = int(round((za + zc) / 2))
        return out


def road_edges(osm, bored, floor, open_cut):
    """bored: the ids of the ways bored through a hill, floor: their bored floor (bore_z). The directed road edges (one per direction of a way between junctions, with its lanes, speed and the stop line
    of a signal near its end), the signal controllers (signal nodes clustered within 45 m) and the road nodes' index
    (OSM id -> the edges' a, b)"""
    nodes, ntags = osm.nodes, osm.ntags
    rways = [w for w in osm.ways if w["tags"]["highway"] in DRIVE and (not underground(w["tags"]) or w["id"] in open_cut
                                                                       or w["id"] in bored)
             and w["tags"].get("access") not in ("no", "private") and w["tags"].get("area") != "yes"]
    sig_nodes = {n for n, t in ntags.items() if t.get("highway") == "traffic_signals" and n in nodes}
    # controllers: cluster signal nodes
    ctrl_of, ctrls = {}, []
    for n in sorted(sig_nodes):
        x, y = nodes[n]
        for k, c in enumerate(ctrls):
            if math.dist((x, y), (c["x"], c["y"])) < 45:
                ctrl_of[n] = k
                c["n"] += 1
                c["x"] += (x - c["x"]) / c["n"]
                c["y"] += (y - c["y"]) / c["n"]
                break
        else:
            ctrl_of[n] = len(ctrls)
            ctrls.append(dict(x=x, y=y, n=1))
    roads = []
    nid_index = {}

    def node_idx(n):
        if n not in nid_index:
            nid_index[n] = len(nid_index)
        return nid_index[n]

    for w, seg in osm.split(rways):
        t = w["tags"]
        hw = t["highway"]
        ow = t.get("oneway") in ("yes", "true", "1") or t.get("junction") in ("roundabout", "circular") \
            or hw in ("motorway",)
        rev = t.get("oneway") == "-1"
        lanes = num(t.get("lanes"))
        lf, lb = num(t.get("lanes:forward")), num(t.get("lanes:backward"))
        if ow or rev:
            lf = lanes or 1
        else:
            lf = lf or max(1, (lanes or 2) // 2)
            lb = lb or max(1, (lanes or 2) - lf)
        v = (num(t.get("maxspeed")) or 50) / 3.6
        v = min(v, DRIVE[hw] + 2)
        bridge = t.get("bridge") not in (None, "no")
        dirs = [(seg, int(lf), "forward")] if not rev else [(seg[::-1], int(lf), "backward")]
        if not ow and not rev:
            dirs.append((seg[::-1], int(lb), "backward"))
        for s, nl, dname in dirs:
            p = osm.pts_of(s, bridge)
            if w["id"] in bored:
                p = bore_z(p, floor)
            L = length(p)
            if L < 1:
                continue
            e = dict(a=node_idx(s[0]), b=node_idx(s[-1]), w=w["id"], p=p, L=round(L, 1), lanes=max(1, min(nl, 4)),
                     v=round(v, 1), c=CLASS.get(hw.replace("_link", ""), 1), two=not (ow or rev))
            # no street lamps along it (web/src/streetlamps.ts): ways.unlit, the test the bridge decks' lamps take
            # too (voxelize.py) -- the A 3's Danube bridge and the B 8 up the Danube had a lamp every 26 m beside the river
            if unlit(t):
                e["dark"] = 1
            # signal for this direction: a signal node on this edge (not its start) within 45 m of its end
            cum = np.concatenate([[0], np.cumsum([math.dist(a[:2], b[:2]) for a, b in zip(p, p[1:])])])
            best = None
            for k, n in enumerate(s[1:], 1):
                if n not in sig_nodes or L - cum[k] > 45:
                    continue
                sd = ntags[n].get("traffic_signals:direction")
                if sd in ("forward", "backward") and sd != dname:
                    continue
                stop = cum[k] - (5.5 if k == len(s) - 1 else 1.0)
                best = (max(0.5, stop), ctrl_of[n], k)
            if best:
                k = best[2]
                dx, dy = p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]
                e["sig"] = dict(s=round(best[0], 1), ctrl=best[1], axis=0 if abs(dx) >= abs(dy) else 1)
            roads.append(e)
    return roads, ctrls, nid_index


def check_lanes(roads, surf, note):
    """each road's lanes (e["lanes"]) and the first one's offset right of its line (e["o0"], LANE apart): validated
    against the actual paved surface where there is one. Returns surf with the track bed's margin (track_clearance),
    the mask the later steps read (None without one)."""
    # validate lanes against the actual paved surface: a lane centre must run mostly on carriageway and not on
    # the track bed (OSM lanes= can count space rails take, or a wider road than the mapped centreline allows)
    n_drop = 0
    if surf is not None:
        surf = track_clearance(surf)
        for e in roads:
            p = np.array(e["p"], float)
            cum = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])
            L = cum[-1]
            ss = np.arange(min(8, L / 3), max(L - min(8, L / 3), 0.1), 3.0)
            if len(ss) == 0:
                ss = np.array([L / 2])
            idx = np.clip(np.searchsorted(cum, ss), 1, len(p) - 1)
            f = (ss - cum[idx - 1]) / np.maximum(cum[idx] - cum[idx - 1], 1e-6)
            xy = p[idx - 1, :2] + (p[idx, :2] - p[idx - 1, :2]) * f[:, None]
            d = (p[idx, :2] - p[idx - 1, :2]) / np.maximum(np.hypot(*(p[idx, :2] - p[idx - 1, :2]).T), 1e-6)[:, None]
            n = e["lanes"]
            offs = [(l + 0.5) * LANE if e["two"] else (l + 0.5 - n / 2) * LANE for l in range(n)]
            ok = []
            for o in offs:
                q = xy + np.stack([-d[:, 1], d[:, 0]], 1) * o
                c = np.clip(q[:, 0].astype(int), 0, surf.shape[1] - 1)
                r = np.clip(q[:, 1].astype(int), 0, surf.shape[0] - 1)
                v = surf[r, c]
                ok.append((v == 1).mean() >= 0.5 and (v == 2).mean() <= 0.25)
            # longest contiguous run of valid lanes (keep at least the best single lane)
            best, cur = (0, 0), 0
            for l, good in enumerate(ok + [False]):
                if good:
                    cur += 1
                    if cur > best[1]:
                        best = (l - cur + 1, cur)
                else:
                    cur = 0
            if best[1] == 0:
                best = (int(np.argmin(np.abs(offs))), 1)
            if best[1] < n:
                n_drop += n - best[1]
            e["lanes"] = best[1]
            e["o0"] = round(offs[best[0]], 2)
    else:
        for e in roads:
            e["o0"] = LANE / 2 if e["two"] else round((0.5 - e["lanes"] / 2) * LANE, 2)
    note(f"traffic: {n_drop} OSM lanes dropped where the lane centre is not on carriageway or runs on the track bed")
    return surf


def infer_signals(roads, ctrls, note):
    """approaches into a signalled junction without their own signal node (side streets) obey the same controller"""
    n_inf = 0
    for e in roads:
        if "sig" in e or not ctrls:
            continue
        x, y = e["p"][-1][:2]
        k = int(np.argmin([math.dist((x, y), (c["x"], c["y"])) for c in ctrls]))
        if math.dist((x, y), (ctrls[k]["x"], ctrls[k]["y"])) > 25 or e["L"] < 8:
            continue
        dx, dy = e["p"][-1][0] - e["p"][-2][0], e["p"][-1][1] - e["p"][-2][1]
        e["sig"] = dict(s=round(max(0.5, e["L"] - 5.5), 1), ctrl=k, axis=0 if abs(dx) >= abs(dy) else 1, inferred=1)
        n_inf += 1
    note(f"traffic: {n_inf} side-street approaches inferred onto nearby signal controllers")


def turn_restrictions(data, nid_index, note):
    """OSM turn restrictions (from way, via node, to way) on the road graph: [from, via node index, to, kind]"""
    restr = []
    for rel in data["elements"]:
        t = rel.get("tags", {})
        if rel["type"] != "relation" or t.get("type") != "restriction" or not t.get("restriction"):
            continue
        fr = [m["ref"] for m in rel.get("members", []) if m.get("role") == "from" and m["type"] == "way"]
        to = [m["ref"] for m in rel.get("members", []) if m.get("role") == "to" and m["type"] == "way"]
        via = [m["ref"] for m in rel.get("members", []) if m.get("role") == "via" and m["type"] == "node"]
        if fr and to and via and via[0] in nid_index:
            restr.append([fr[0], nid_index[via[0]], to[0], t["restriction"]])
    note(f"traffic: {len(restr)} turn restrictions on the road graph")
    return restr


PED_WEIGHT = {"pedestrian": 6.0, "living_street": 5.0, "footway": 1.0, "path": 0.6, "steps": 0.5,
              "platform": 0.8, "cycleway": 0.15}


def roof_z(x, y, g, vol, solid):
    """the surface of a roof under a point: the top of the solid voxels, where all around it stands 2.5 m up"""
    zs = []
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            c, r = min(max(int(x) + dc, 0), W - 1), min(max(int(y) + dr, 0), D - 1)
            nz = np.nonzero(solid[vol[:, r, c]])[0]
            zs.append(int(nz[-1]) + 1 if len(nz) else int(g[r, c]))
    z = int(np.median(zs))
    return z if min(zs) >= g[min(max(int(y), 0), D - 1), min(max(int(x), 0), W - 1)] + 2.5 else None


def footpaths(osm, bored, floor, walked, ctrls, vol, solid, note):
    """the undirected footpath edges (walking weight, bike ways, signalled crossings on a controller, heights through
    stairwells, passages and up onto roofs), the path nodes' index (OSM id -> the edges' a, b) and the edges down a
    shifted stair (walked.shifted). bored, floor: as road_edges; walked: underpass.Walked over the whole map"""
    nodes, ntags, g = osm.nodes, osm.ntags, osm.g
    pways = [w for w in osm.ways if (w["tags"]["highway"] in WALK or w["tags"].get("footway") == "sidewalk")
             and (not underground(w["tags"]) or w["id"] in walked.ids or w["id"] in bored) and w["tags"].get("access") not in ("no", "private")]
    ped_sig = {n for n, t in ntags.items() if t.get("crossing") == "traffic_signals" or t.get("crossing:signals") == "yes"}
    peds, pidx, shifted_edges = [], {}, set()

    def pnode(n):
        if n not in pidx:
            pidx[n] = len(pidx)
        return pidx[n]

    on_roof = {}  # pnode -> the roof's height there, for the steps that lead up
    for w, seg in osm.split(pways):
        t = w["tags"]
        bridge = t.get("bridge") not in (None, "no")
        shifted = w["id"] in walked.shifted
        p = osm.pts_of(seg, bridge, spacing=0.5 if shifted else 3)
        L = length(p)
        if L < 0.8:
            continue
        up = max(level_of(t), layer_of(t)) >= 1
        if w["id"] in bored:
            p = bore_z(p, floor)
        elif shifted or w["id"] in walked.ids:  # down a stairwell or through a passage: its carved walking levels
            zs = [int(walked.level[min(max(int(y), 0), D - 1), min(max(int(x), 0), W - 1)]) for x, y, _ in p]
            p = [[x, y, z if z >= 0 else z0] for (x, y, z0), z in zip(p, zs)]
        elif vol is not None and not bridge and up:
            zs = [roof_z(x, y, g, vol, solid) for x, y, _ in p]  # a path mapped one level up: on a roof garden or a terrace
            if len(zs) > 2 and all(z is not None for z in zs[1:-1]):  # an end at the roof's edge (a ramp's top)
                zs[0], zs[-1] = zs[0] or zs[1], zs[-1] or zs[-2]
            if all(z is not None for z in zs):
                p = [[x, y, z] for (x, y, _), z in zip(p, zs)]
                on_roof[pnode(seg[0])], on_roof[pnode(seg[-1])] = zs[0], zs[-1]
        e = dict(a=pnode(seg[0]), b=pnode(seg[-1]), p=p, L=round(L, 1),
                 w=PED_WEIGHT.get(t["highway"], 1.0) * (1.5 if t.get("footway") == "sidewalk" else 1.0))
        if shifted:
            shifted_edges.add(len(peds))
        bk = bike_weight(t)
        if bk:
            e["bk"] = bk
        elif bike_open(t):
            e["bko"] = 1
        is_cross = t.get("footway") == "crossing" or t.get("cycleway") == "crossing" or "crossing" in t
        signalled = t.get("crossing") == "traffic_signals" or t.get("crossing:signals") == "yes" \
            or any(n in ped_sig for n in seg)
        if is_cross and signalled and ctrls:
            mx, my = np.mean([q[0] for q in p]), np.mean([q[1] for q in p])
            k = int(np.argmin([math.dist((mx, my), (c["x"], c["y"])) for c in ctrls]))
            if math.dist((mx, my), (ctrls[k]["x"], ctrls[k]["y"])) < 70:
                dx, dy = p[-1][0] - p[0][0], p[-1][1] - p[0][1]
                e["x"] = dict(ctrl=k, axis=0 if abs(dx) >= abs(dy) else 1)
        peds.append(e)
    for e in peds:  # steps or a ramp from the ground up to a roof path: their heights from one end to the other
        za, zb = on_roof.get(e["a"]), on_roof.get(e["b"])
        if (za is None) == (zb is None) or abs((za or zb) - e["p"][0 if za is None else -1][2]) < 2:
            continue
        z0, z1 = (e["p"][0][2], zb) if za is None else (za, e["p"][-1][2])
        cum = np.concatenate([[0], np.cumsum([math.dist(a[:2], b[:2]) for a, b in zip(e["p"], e["p"][1:])])])
        e["flat"] = e["p"]  # as it was, should the voxels not hold the slope (a ramp OSM maps over another)
        e["p"] = [[x, y, int(round(z0 + (z1 - z0) * k / max(cum[-1], 1e-6)))] for (x, y, _), k in zip(e["p"], cum)]
    # a bike way rides with the road beside it: along a main road twice a side street's
    from shapely.strtree import STRtree
    rl = [(w["tags"], LineString([nodes[n] for n in w["nodes"]])) for w in osm.ways
          if w["tags"]["highway"] in DRIVE and len(w["nodes"]) > 1]
    rtree = STRtree([l for _, l in rl])
    main = {"primary", "trunk", "secondary", "primary_link", "trunk_link"}
    for e in peds:
        if "bk" not in e or e["bk"] != 1:
            continue
        mid = LineString([q[:2] for q in e["p"]]).interpolate(0.5, normalized=True)
        near = [rl[i] for i in rtree.query(mid.buffer(25)) if rl[i][1].distance(mid) < 25]
        if any(t_["highway"] in main for t_, _ in near):
            e["bk"] = 2
    bks = [e["bk"] for e in peds if "bk" in e]
    note(f"traffic: {len(bks)} bike way edges ({round(sum(e['L'] for e in peds if 'bk' in e) / 1000, 1)} km), "
         f"{sum(b >= 2.5 for b in bks)} on bridges or boulevards, {sum(b == 2 for b in bks)} along main roads")
    return peds, pidx, shifted_edges


def signal_heads(roads, surf, osm):
    """signal heads: one per signalled approach, at the stop line on the right-hand kerb"""
    heads = []
    # (a signal stands off the carriageway and the tracks: the nearest such cell within 8 m, off_surface; 95 of 708
    # stood in a lane of a wider road, a turn lane or the road across)
    for e in roads:
        sg = e.get("sig")
        if not sg:
            continue
        p = np.array(e["p"], float)
        cum = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])
        k = min(max(int(np.searchsorted(cum, sg["s"])), 1), len(p) - 1)
        f = (sg["s"] - cum[k - 1]) / max(cum[k] - cum[k - 1], 1e-6)
        x, y = p[k - 1, :2] + (p[k, :2] - p[k - 1, :2]) * f
        dx, dy = (p[k, :2] - p[k - 1, :2]) / max(np.hypot(*(p[k, :2] - p[k - 1, :2])), 1e-6)
        off = (e["lanes"] + (0 if e["two"] else -e["lanes"] / 2)) * 3.1 + 1.2
        hx, hy = x - dy * off, y + dx * off
        c_, r_ = min(max(int(hx), 0), W - 1), min(max(int(hy), 0), D - 1)
        off_ = off_surface(surf, r_, c_, 8) if surf is not None else None
        if off_ is not None:
            r_, c_ = off_
            hx, hy = c_ + 0.5, r_ + 0.5
        heads.append([round(hx, 1), round(hy, 1), osm.z_at(hx, hy, True), round(math.atan2(dx, dy), 2), sg["ctrl"], sg["axis"]])
    return heads


def chain(ws):
    """a route's member ways (node lists) as one node chain, None at its gaps: from the first way on, each time
    the unused way that starts where the chain ends, the next one in the relation's order if there are several.
    The first of a run is turned to lead into another. (Each way used to be taken as listed and in its own node
    order: a first way drawn against the direction of travel joined nothing, and so on down the route -- 11 of
    the 15 train tracks were single ways of 160-550 m, trains running off their ends into the air; and a
    relation listed out of order broke where it was)"""
    ends = defaultdict(list)
    for k, ns in enumerate(ws):
        ends[ns[0]].append(k); ends[ns[-1]].append(k)
    used, seq = [False] * len(ws), []
    for k0 in range(len(ws)):
        if used[k0]:
            continue
        ns, k = ws[k0], k0
        if not any(not used[j] and j != k for j in ends[ns[-1]]) and any(not used[j] and j != k for j in ends[ns[0]]):
            ns = ns[::-1]
        if seq:
            seq.append(None)
        seq.extend(ns)
        used[k] = True
        while True:
            nxt = [j for j in ends[seq[-1]] if not used[j]]
            if not nxt:
                break
            k = min(nxt, key=lambda j: (j < k, j))
            ns = ws[k]
            seq.extend(ns[-2::-1] if seq[-1] == ns[-1] else ns[1:])
            used[k] = True
    return seq


def inside_xy(x, y, m=3):
    """whether map point (x, y) lies in what is built, m or more from its edge (the map's, or a block's not built:
    aoi.BOXES, window.py)"""
    if BOXES is None:
        return m <= x < W - m and m <= y < D - m
    return all(any(r0 <= v < r1 and c0 <= u < c1 for r0, r1, c0, c1 in BOXES)
               for u, v in ((x - m, y - m), (x + m, y - m), (x - m, y + m), (x + m, y + m)))


def runs(osm, seq, stop=()):
    """the pieces of a chain inside the map and off the `stop` nodes; one that leaves the map ends on its edge (it
    ended on its last node inside, up to 60 m short: vehicles appeared out of nowhere). The edge points are added to
    osm.nodes."""
    nodes, inside = osm.nodes, osm.inside

    def edge(i, o):
        (xi, yi), (xo, yo) = nodes[i], nodes[o]
        if BOXES is None:
            f = min([(b - a) / (c - a) for a, c, b in ((xi, xo, 3), (xi, xo, W - 3.01), (yi, yo, 3), (yi, yo, D - 3.01))
                     if (c - b) * (a - b) < 0] or [0])
        else:  # (the edge of what is built, to a centimetre: the last point of i -> o still inside, by halving)
            lo, hi = 0.0, 1.0
            while (hi - lo) * math.hypot(xo - xi, yo - yi) > 0.01:
                mid = (lo + hi) / 2
                lo, hi = (mid, hi) if inside_xy(xi + (xo - xi) * mid, yi + (yo - yi) * mid, 3.01) else (lo, mid)
            f = lo
        n = -10 ** 9 - len(nodes)
        nodes[n] = (xi + (xo - xi) * f, yi + (yo - yi) * f)
        return n
    piece, prev, out = [], None, []
    for n in list(seq) + [None]:
        if n is not None and n not in stop and inside(n):
            if not piece and prev is not None and prev not in stop and not inside(prev):
                piece.append(edge(n, prev))
            if not piece or piece[-1] != n:
                piece.append(n)
        else:
            if piece and n is not None and n not in stop:
                piece.append(edge(piece[-1], n))
            if len(piece) >= 2:
                out.append(piece)
            piece = []
        prev = n
    return out


def members(rel, way_by_id, nodes):
    """the ways a route runs on (its members without a stop or platform role), whatever state the way is tagged
    in (a few metres of a route can be railway=disused while the track is relaid)"""
    ws = []
    for m in rel.get("members", []):
        w = way_by_id.get(m["ref"]) if m["type"] == "way" and m.get("role") in ("", "forward", "backward") else None
        ns = [n for n in w["nodes"] if n in nodes] if w and w.get("tags", {}).get("railway", "platform") != "platform" else []
        if len(ns) >= 2:
            ws.append(ns)
    return ws


def train_tracks(osm, note, carved=frozenset(), floor=None):
    """rail routes: real route relations (PTv2, one relation per direction), chained and clipped; one path per track
    with the services on it, the arc lengths of their stops and where a service ends at a station on the map (a, b: its
    terminus at the start, at the end). carved: the ids of the tunnels the volume has carved (tunnels.py), floor:
    their floor (Bored.floor) -- a route runs on through such a tunnel, at its floor. Adds the railways' nodes to
    osm.nodes."""
    data, nodes = osm.data, osm.nodes
    way_by_id = {e["id"]: e for e in data["elements"] if e["type"] == "way"}
    # under the ground a piece ends at a tunnel's portal, unless the tunnel is carved (the Passauer Tunnel between the
    # Hbf and the Inn bridge: the line was cut at its portals, and a train ran on along the straight beyond them, over
    # the Innstadt and the Inn)
    tunnel_nodes, bore_edges = set(), set()
    for e in data["elements"]:
        tg = e.get("tags", {})
        if e["type"] == "way" and "railway" in tg:
            for nid, p_ in zip(e["nodes"], e.get("geometry") or []):
                if p_ and nid not in nodes:
                    x, y = _T.transform(p_["lon"], p_["lat"])
                    i, j = to_grid(x, y)
                    nodes[nid] = (float(i), float(j))
            if e["id"] in carved:
                bore_edges.update(zip(e["nodes"], e["nodes"][1:]))
                bore_edges.update(zip(e["nodes"][1:], e["nodes"]))
            elif tg.get("tunnel") not in (None, "no") or tg.get("covered") == "yes" or layer_of(tg) < 0:
                tunnel_nodes.update(e["nodes"][1:-1])
    # ---------------- trains: the route=train relations (one per direction), on the open-air track and through the
    # carved tunnels -- a piece ends where the line goes into a tunnel not carved, leaves the map or the route ends.
    # Routes on the same track share one path; each keeps the stations it stops at (its stop members on the path) and
    # whether each of its ends goes on (off the map, into a tunnel) or is its terminus (a station on the map: the train
    # starts and ends there standing; it ran in and out along the straight beyond, through the town)
    by_track = {}
    for rel in data["elements"]:
        t = rel.get("tags", {})
        if rel["type"] != "relation" or t.get("route") != "train":
            continue
        stops = {m["ref"] for m in rel.get("members", []) if m["type"] == "node" and str(m.get("role", "")).startswith("stop")}
        seq, at = chain(members(rel, way_by_id, nodes)), 0
        for piece in runs(osm, seq, tunnel_nodes):
            # (an end goes on where it is the map's edge -- runs' edge points, negative ids -- or a portal)
            real = [n for n in piece if n >= 0]
            i = seq.index(real[0], at)
            at = j = seq.index(real[-1], i)
            open0 = piece[0] < 0 or (i > 0 and seq[i - 1] in tunnel_nodes)
            open1 = piece[-1] < 0 or (j + 1 < len(seq) and seq[j + 1] in tunnel_nodes)
            tr = by_track.setdefault(tuple(piece), dict(nodes=piece, svc=[]))
            tr["svc"].append(dict(ref=t.get("ref") or t.get("name", "?"), op=t.get("operator", ""),
                                  stops=[k for k, n_ in enumerate(piece) if n_ in stops],
                                  ends=(None if open0 else nodes[piece[0]], None if open1 else nodes[piece[-1]])))
    # one path per track: routes that part only at a set of points (the long-distance track's two ways out at the
    # map's east edge) ran on paths of their own over the same rails, and their trains through one another -- a
    # train keeps its distance on its own path. They take the path most routes use, each from and to where its own
    # piece lies on it (the routes ending at the Hbf ran on with the long-distance track's to its end)
    def span(es):
        return sum(math.dist(nodes[a], nodes[b]) for a, b in es)
    tracks = []
    for tr in sorted(by_track.values(), key=lambda tr: (-len(tr["svc"]), -len(tr["nodes"]))):
        es = set(zip(tr["nodes"], tr["nodes"][1:]))
        for k in tracks:
            if span(es & k["es"]) > 0.5 * min(span(es), span(k["es"])):
                at_ = {n: i for i, n in enumerate(k["nodes"])}
                k["svc"] += [dict(v, stops=[at_[tr["nodes"][i]] for i in v["stops"] if tr["nodes"][i] in at_]) for v in tr["svc"]]
                break
        else:
            tracks.append(dict(tr, es=es))
    trains = []
    for tr in tracks:
        pp = osm.pts_of(tr["nodes"], False)
        if length(pp) < 150:
            continue
        # a stop's arc length along the path (the node's own point: pts_of keeps every node, in order)
        cum, k_of, k = [0.0], {}, 0
        for a, b in zip(pp, pp[1:]):
            cum.append(cum[-1] + math.dist(a[:2], b[:2]))
        for i_, n in enumerate(tr["nodes"]):
            x, y = nodes[n]
            while k < len(pp) and (abs(pp[k][0] - round(x, 1)) > 0.05 or abs(pp[k][1] - round(y, 1)) > 0.05):
                k += 1
            k_of[i_] = min(k, len(pp) - 1)
        if floor is not None:  # (through a carved tunnel at its floor, not on the street over it)
            for i_, ab in enumerate(zip(tr["nodes"], tr["nodes"][1:])):
                if ab in bore_edges:
                    for q in range(k_of[i_], k_of[i_ + 1] + 1):
                        z = int(floor[min(max(int(pp[q][1]), 0), D - 1), min(max(int(pp[q][0]), 0), W - 1)])
                        if z >= 0:
                            pp[q][2] = z
        # a terminus: where the track comes nearest the route's end (its own platform's track can part from the
        # track it shares before the station); an end that goes on runs on to the track's end (one parting from it
        # near the map's edge)
        line, svc = LineString([q[:2] for q in pp]), []
        for v in tr["svc"]:
            sv = dict(ref=v["ref"], op=v["op"], stops=sorted({round(cum[k_of[i_]], 1) for i_ in v["stops"]}))
            for key, xy in zip("ab", v["ends"]):
                if xy is not None:
                    sv[key] = round(line.project(Point(xy)), 1)
            svc.append(sv)
        trains.append(dict(p=pp, L=round(length(pp), 1), svc=svc))
    note(f"traffic: {len(trains)} train tracks inside the AOI ({sum(len(t['svc']) for t in trains)} route pieces, "
         f"{round(sum(t['L'] for t in trains) / 1000, 1)} km, "
         f"{sum(('a' in v) + ('b' in v) for t in trains for v in t['svc'])} termini on the map), "
         f"operators {sorted({v['op'] for t in trains for v in t['svc']})}")
    return trains


def fit_to_volume(roads, trains, peds, shifted_edges, vol, solid, csolid, surf, g, note, made=None):
    """every path onto the finished volume: the lanes moved sideways onto the carriageway as drawn (place_lanes, with
    csolid), then roads, trains and footpaths fitted to the surface (fit), the trains to the made level of a graded
    bed too (made: the coaches stand on the rails, which lie on its cap); a road's dead end at a tunnel portal
    trimmed. Returns the footpath edges kept (one mapped through a wall is dropped)."""
    n_lift = 0
    deg = Counter([e["a"] for e in roads] + [e["b"] for e in roads])
    n_moved = n_room = 0
    for e in roads:
        if csolid is not None:  # (the lanes onto the carriageway as drawn first, then their heights)
            offs = [e["o0"] + k * LANE for k in range(e["lanes"])]
            e["p"], mv, nr = place_lanes(e["p"], offs, vol, solid, csolid, W, D, surf, g)
            if mv:
                e["L"] = round(length(e["p"]), 1)
            n_moved += mv
            n_room += nr
        lo, hi = e["o0"] - 0.8, e["o0"] + (e["lanes"] - 1) * LANE + 0.8
        e["p"], lift, _ = fit(e["p"], np.linspace(lo, hi, max(2, int(hi - lo) + 1)), vol, solid, W, D, decks=True)
        n_lift += lift
        if deg[e["a"]] == 1 or deg[e["b"]] == 1:  # a dead end at a tunnel's portal (a link road
            # under a viaduct): its last node on the deck over the portal, the car climbed the wall
            p_ = trim_portal(e["p"])
            if len(p_) >= 2 and length(p_) > 3:
                e["p"], e["L"] = p_, round(length(p_), 1)
    for tr in trains:
        p_, lift, _ = fit(tr["p"], (-1.2, 0.0, 1.2), vol, solid, W, D, decks=True, made=made)
        if len(p_) != len(tr["p"]):  # the stops are arc lengths: they hold as long as the path's corners do
            L_ = length(p_)
            for v in tr["svc"]:
                v["stops"] = [round(s_ * L_ / tr["L"], 1) for s_ in v["stops"]]
                v.update({e: round(v[e] * L_ / tr["L"], 1) for e in ("a", "b") if e in v})
            tr["L"] = round(L_, 1)
        tr["p"] = p_
        n_lift += lift
    keep = []
    sides = ((None, (-1.35, -0.35, 0.35, 1.35)), (1, (0.35, 1.35)), (-1, (-1.35, -0.35)), (0, (0.0,)))
    for i, e in enumerate(peds):  # keep 0.35-1.35 m to the right, or try the free side
        shifted = i in shifted_edges
        # Walk down the middle of a narrow, adjusted stair. An early rise here would hit the approach's roof.
        choices = ((0, (0.0,)),) if shifted else sides
        for side, offs, p0 in [(sd, of, p0) for p0 in filter(None, (e["p"], e.pop("flat", None)))
                               for sd, of in choices]:
            p, lift, blocked = fit(p0, offs, vol, solid, W, D, rise_ahead=not shifted)
            if blocked <= 2:
                break
        else:  # mapped through a wall: nobody walks there
            continue
        e["p"] = p
        if side is not None:
            e["side"] = side
        n_lift += lift
        keep.append(e)
    if csolid is not None:
        note(f"traffic: lanes moved sideways onto the carriageway as drawn over {n_moved} m (place_lanes), "
             f"{n_room} m with no room for a car found within {SHIFT} m")
    note(f"traffic: paths fitted to the voxels ({n_lift} m lifted onto the drawn surface), "
         f"{len(peds) - len(keep)} footpath edges through walls dropped")
    return keep


def build(g, nd_mean, note, surf=None, water=None, vol=None, solid=None, csolid=None, open_cut=frozenset(), bored=None,
          walked=None, made=None):
    """surf: (D, W) uint8, 1 = carriageway, 2 = track bed (rails); used to validate OSM lane counts against the paving.
    nd_mean: height of the walking/driving surface above the ground where it is a bridge deck (voxelize.py passes the
    deck height: the lowest surface around, not the cars or cable stays the survey flight caught on it).
    vol, solid: the finished volume and which palette ids bear weight; every path is then fitted to it (fit).
    made: ground.grade's made levels (data/surface.npz rsrc), and elsewhere a bridge deck's level (its caps' source):
    the trains' heights on a graded bed and on a deck, where the rails lie on the cap (fit).
    open_cut: the ids of the layer -1 ways open to the sky, not tunnels (voxelize.py: ground.open_cut).
    bored: (floor, ids) over the whole map: the bored floor (tunnels.Bored.floor, -1 elsewhere) and the ids of the ways
    bored (tunnels.plan); walked: underpass.Walked over the whole map (the carved walking levels, the ways walked, the
    stairs shifted). None: no bores, no underpasses.
    The steps, in order: the OSM ways on the grid (Osm); roads (road_edges, check_lanes, infer_signals,
    turn_restrictions); footpaths; signal heads; trains; all fitted to the volume (fit_to_volume); bike ways joined."""
    osm = Osm(g, nd_mean, water)
    floor, bore_ids = bored if bored is not None and bored[0] is not None else (None, set())
    if walked is None:
        import underpass
        walked = underpass.Walked(None, set(), set())

    roads, ctrls, nid_index = road_edges(osm, bore_ids, floor, open_cut)
    surf = check_lanes(roads, surf, note)  # (from here on with the track bed's margin)
    infer_signals(roads, ctrls, note)
    restr = turn_restrictions(osm.data, nid_index, note)
    rnodes = node_list(nid_index, osm.nodes)

    peds, pidx, shifted_edges = footpaths(osm, bore_ids, floor, walked, ctrls, vol, solid, note)
    pn = node_list(pidx, osm.nodes)

    heads = signal_heads(roads, surf, osm)
    trains = train_tracks(osm, note, bore_ids, floor)

    if vol is not None:
        peds = fit_to_volume(roads, trains, peds, shifted_edges, vol, solid, csolid, surf, g, note, made)
    pxy = {i: osm.nodes[n] for n, i in pidx.items()}
    join_bike_ways(peds, pn, note, pxy, (lambda p: fit(p, (0.0,), vol, solid, W, D)[2] <= 2) if vol is not None else None)

    for c in ctrls:
        c["x"], c["y"] = round(c["x"], 1), round(c["y"], 1)
        del c["n"]
    nsig = sum(1 for e in roads if "sig" in e)
    ncross = sum(1 for e in peds if "x" in e)
    note(f"traffic: {len(roads)} directed road edges ({round(sum(e['L'] * e['lanes'] for e in roads) / 1000, 1)} lane-km), "
         f"{len(ctrls)} signal controllers, {nsig} signalled approaches; {len(peds)} footpath edges "
         f"({round(sum(e['L'] for e in peds) / 1000, 1)} km), {ncross} signalled crossings")
    return dict(roads=roads, rnodes=rnodes, ctrls=ctrls, heads=heads, peds=peds, pnodes=pn, trains=trains, restr=restr)


def lane_check():
    """LANE against web/src/sim/road-net.ts LANE_W (the lanes the cars drive); 1 if they differ"""
    import re
    from pathlib import Path
    ts = Path(__file__).resolve().parent.parent / "web/src/sim/road-net.ts"
    m = re.search(r"^const LANE_W = ([0-9.]+);", ts.read_text(), re.M)
    if not m or float(m.group(1)) != LANE:
        print(f"lane spacing: scripts/traffic.py LANE = {LANE}, {ts.name} LANE_W = {m.group(1) if m else 'not found'}")
        return 1
    print(f"lane spacing: {LANE} m in scripts/traffic.py and web/src/sim/road-net.ts")
    return 0


def _test():
    """place_lanes on a synthetic deck (7 m over the ground, not in the carriageway mask) over a road on the ground
    crossing under it at 45 degrees: the deck's lane, with room all along, stays as mapped"""
    n = 100
    vol = np.zeros((20, n, n), np.uint8)
    vol[:5] = 1
    vol[11, 44:57, :] = 2
    rr, cc = np.mgrid[:n, :n]
    road = (np.abs(cc - rr) <= 4).astype(np.uint8)
    solid = csolid = np.array([False, True, True])
    p = [[10.0, 50.0, 12], [90.0, 50.0, 12]]
    q, moved, _ = place_lanes(p, [-1.5], vol, solid, csolid, n, n, road, np.full((n, n), 5))
    ok = moved == 0 and q == p
    print(f"{'PASS' if ok else 'FAIL'} a deck's lane over a road crossing under it stays as mapped"
          + ("" if ok else f": moved {moved} m, {q}"))
    # a path come 3 m over that deck (its height over the ground read off a lifted bridgehead): on the deck
    f, _, _ = fit([[10.0, 50.0, 15], [90.0, 50.0, 15]], (-1.5, 1.5), vol, solid, n, n, decks=True)
    on = all(h == 12 for _, _, h in f)
    print(f"{'PASS' if on else 'FAIL'} a path given 3 m over a deck fitted onto it" + ("" if on else f": {f}"))
    return ok and on


if __name__ == "__main__" and sys.argv[1:] == ["--lane-check"]:
    sys.exit(lane_check())

if __name__ == "__main__" and sys.argv[1:] == ["--test"]:
    sys.exit(0 if _test() else 1)


if __name__ == "__main__":  # traffic.json alone, from the last full build's volume (TRAFFICDUMP=1 FINALDUMP=1 voxelize.py)
    import pickle
    tin = pickle.load(open("data/cache/traffic_in.pkl", "rb"))
    import underpass
    walked = underpass.Walked(tin.pop("walk"), tin.pop("ids"), tin.pop("shifted_stairs", set()))
    bored = (tin.pop("bore", None), tin.pop("bore_ids", set()))
    import trafficpack
    json.dump(trafficpack.pack(build(note=print, vol=np.load("data/cache/final_vol.npy", mmap_mode="r"), bored=bored,
                                     walked=walked, **tin)),
              open("web/public/data/traffic.json", "w"), separators=(",", ":"))
