"""Tunnels through the hills: a road or a path OSM maps as tunnel=yes under a hill (the B 12's two tubes through the
Georgsberg between Veste Oberhaus and Veste Niederhaus) was left out with every other tunnel, and the terrain model
(DGM1, the bare earth over it) stood solid across the road: the street ran into the rock face from both sides.

Such a tunnel is bored through the ground voxels along its centreline: the floor graded straight from one portal's
road level to the other's (the street's level at each end of the way), the bore as wide as the carriageway and a
kerb either side under an arched ceiling (4 m at the walls, 6 m at the crown; a footway 2.6-3.2 m), lined in pale
masonry with a lamp every 8 m along the crown, the road paved. The rock over it stays. Where
the hill does not yet stand 2 m over the crown (the slope in front of a portal) the bore is an open cut down to the
road, with stone walls; at the face a stone portal wall frames the arch, 2 m higher than the crown.

Only ways under a hill: a tunnel whose ground never stands 2 m over the crown (under a street, a railway, a
building) is left as it was (voxelize.py's other rules, underpass.py's passages).

A carriageway or a railway tagged tunnel=yes that is not under a hill -- under a street, a junction on an embankment,
a railway (the B 85 link 11773610 under the junction at -882, 667) -- is a covered passage: the ground passes lift
the street over it to its level (ground.py tunnel, sag), and the passage is cut under that street after them. Its
floor graded between its portals' ground as a bore's (rounded down a metre where the street leaves less than LOW m),
its bed's width (ground.bed), the vehicle's clearance (CLEAR: 4 m a road, 5 m a train) or what the street over it
leaves of it under a 1 m slab, LOW m at least; walls and ceiling lined. The stretch from a portal up to the first
point the street stands LOW + 1 m over the floor or a way on the ground crosses over is an open cut (the approach).
One the street over it leaves less than LOW m somewhere (a railway embankment the terrain model dips under) is left
solid and noted. Only ways something covers: one that nothing covers (a street under a bridge's deck, at grade) is
left as it is.

A carriageway or a railway OSM maps under a cover with no tunnel tag (ways.roofed: covered=yes, or a layer below 0 that
ground.open_cut did not find open -- Obere Donaulände and the service road under the junction Am Schanzl, whose deck
the terrain model holds as ground: the street ran into the embankment from both sides) is a covered passage too
(_plan_roofed). Such ways meet under their cover, so their floors are one network's: a way's end on a street on the
ground is a portal at the street's level, an end on another such way takes the level the network's grades give it
(each way graded evenly, a joint's level the mean of what its ways bring, weighed by their lengths), and a way one of
whose ends is neither (a ramp into a car park, a stub) is left out with what hangs on it alone. Not a way in a
building. Under a bridge's deck the deck is its ceiling, whatever ground the terrain model spans the gap with. One
nothing built covers along its whole length is cut and paved at its grade like a passage's approach, and driven.

An underground car park's ways are neither (car_park): its aisles (service=parking_aisle) and the tunnel=yes ways that
end on one (its ramps) lie in a building's basement or podium, not in the ground, and the car park is not built. The
Universität's under the Zentralbibliothek (aisle 482662855, ramp 94450270, project col 1087-1150, row 1421-1500): the
terrain model runs over the library's podium 3-6 m over the car park's floor, so the aisle was left solid along its
107 m, and the ramp's inner portal took the podium's level for its floor (a hole in the footway over it).

plan() gives the ways bored (and the covered passages carved) besides its plan, for underpass.py (which leaves them)
and traffic.py; build() gives a Bored: `floor`, the driving or walking level (z of the first free voxel) of every
bored cell, -1 elsewhere, for traffic.py (cars and walkers go through, not over the hill), and `lowered`, (r, c) ->
the hill's surface over a bored column whose ground it lowered to the bore's floor (surface()), and `room`, the clear
room of every bore, cut, passage and building passage ([z0, z1) per cell, (2, D, W); z1 <= z0: none): decided here once,
for every step after the carving to leave empty (the walls and portals of the others, debris.support_floating) and for
voxelize.py's check that it is.
"""
from collections import namedtuple

import numpy as np

from ways import cells, layer_of, level_of, num, roofed

CARRIAGE = ("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service",
            "living_street")
FOOT = ("footway", "path", "cycleway", "pedestrian", "bridleway")
COVER = 2  # metres of ground over the crown that make a bore, not a cut
# a covered passage: the vehicle's clearance (m), the least it is carved with (m), its profile in plan()'s entries
# (kind "road" | "rail", the bed's half width, the clearance, the least room the street over it leaves along it)
CLEAR = dict(road=4, rail=5)
LOW = 3
Covered = namedtuple("Covered", "kind half clear room")
Bored = namedtuple("Bored", "floor lowered room")


def _keep(res, r, c, z0, z1):
    """the clear room of res (a Bored) at (r, c) grown to hold [z0, z1)"""
    if z1 <= z0:
        return
    a, b = int(res.room[0, r, c]), int(res.room[1, r, c])
    res.room[0, r, c], res.room[1, r, c] = (min(a, z0), max(b, z1)) if b > a else (z0, z1)


def _empty(D, W):
    return Bored(np.full((D, W), -1, np.int16), {}, np.zeros((2, D, W), np.int16))


def _profile(t):
    """(road half width, bore half width, wall height, crown height, is a road) of a tunnelled way"""
    hw = (t.get("highway") or "").replace("_link", "")
    if hw in CARRIAGE:
        lanes = num(t.get("lanes")) or (1 if t.get("oneway") in ("yes", "-1") or hw == "service" else 2)
        w = num(t.get("width")) or lanes * 3.1  # (voxelize.py draws a carriageway lanes x 3.1 m wide)
        return w / 2, w / 2 + 1.0, 4.0, 6.0, True
    if hw in FOOT:
        w = min(max(num(t.get("width")) or 2.0, 1.5), 4.0)
        return w / 2, w / 2 + 0.3, 2.6, 3.2, False
    return None


def _project(P, line):
    """arc length along line and distance from it of the points P (n, 2)"""
    C = np.asarray(line.coords)
    best_d = np.full(len(P), np.inf)
    best_s = np.zeros(len(P))
    s0 = 0.0
    for a, b in zip(C[:-1], C[1:]):
        ab = b - a
        L = float(np.hypot(*ab))
        if L < 1e-9:
            continue
        t = np.clip(((P - a) @ ab) / (L * L), 0, 1)
        q = a + t[:, None] * ab
        d = np.hypot(*(P - q).T)
        # (past the line's ends: the arc length runs on, so the cut in front of a portal has s < 0 or s > length)
        ext = ((P - a) @ ab) / L
        s = s0 + np.where((t <= 0) & (s0 == 0), ext, np.where((t >= 1) & (abs(s0 + L - line.length) < 1e-6), ext, t * L))
        k = d < best_d
        best_d[k], best_s[k] = d[k], s[k]
        s0 += L
    return best_s, best_d


def _portal_level(g, x, y):
    """the street's level at a tunnel's end: the lower ground within 2.5 m (the end node can sit on the rock face's foot)"""
    D, W = g.shape
    r, c = int(y), int(x)
    win = g[max(r - 2, 0):min(r + 3, D), max(c - 2, 0):min(c + 3, W)]
    return int(round(float(np.percentile(win, 30))))


def _floor(z0, z1, s, L, top):
    """a covered passage's floor at arc lengths s under the ground top: the grade between the portals' levels, rounded
    down where rounded it left less than LOW m under a 1 m slab and rounded down it leaves that"""
    zf = z0 + (z1 - z0) * np.clip(s / L, 0, 1)
    z, zd = np.round(zf).astype(int), np.floor(zf).astype(int)
    return np.where((top - 1 - z < LOW) & (top - 1 - zd >= LOW), zd, z)


def _surface(osm):
    """the railways and carriageways on the ground (tags, line), and an index of their lines"""
    from shapely.strtree import STRtree

    from ground import bed
    from ways import underground
    surf = [(t_, l_) for _, t_, l_ in osm.lines if bed(t_) and not underground(t_) and t_.get("bridge") in (None, "no")]
    return surf, STRtree([l_ for _, l_ in surf])


def _span(t, line, z0, z1, g, surf, tree, deck_lo=None):
    """a passage along line, its floor graded from z0 to z1, under the ground g: (Covered, a, b) -- covered from a to b
    along it, cut open before and after -- or None where nothing covers it. deck_lo: the passage's ceiling is a
    deck's underside where that stands over the ground's slab (plan)"""
    import shapely

    from ground import bed
    D, W = g.shape
    kind, half = bed(t)
    L = line.length
    ss = np.arange(0.0, L + 0.01, 0.5)
    pts = shapely.line_interpolate_point(line, ss)
    xs, ys = shapely.get_x(pts), shapely.get_y(pts)
    top = g[np.clip(ys.astype(int), 0, D - 1), np.clip(xs.astype(int), 0, W - 1)].astype(int)
    ceil = top - 1
    if deck_lo is not None:
        ceil = np.maximum(ceil, deck_lo[np.clip(ys.astype(int), 0, D - 1), np.clip(xs.astype(int), 0, W - 1)])
    room = ceil - _floor(z0, z1, ss, L, top)
    # a way on the ground crossing over it (not one going on from its portal: that one ends there)
    over = np.zeros(len(ss), bool)
    for k in tree.query(line):
        t2, l2 = surf[k]
        if l2.crosses(line):
            over |= shapely.contains_xy(l2.buffer(bed(t2)[1], cap_style="flat"), xs, ys)
    hold = ((room >= LOW) | over) & (room >= 0)  # (room < 0: the ground at the floor, open)
    if not hold.any():
        return None  # nothing over it: open to the sky
    k = np.nonzero(hold)[0]
    least = int(np.where(room < 0, 10 ** 6, room)[k[0]:k[-1] + 1].min())
    return Covered(kind, half, CLEAR[kind], least), float(ss[k[0]]), float(ss[k[-1]])


def _plan_covered(osm, g, out, ids, surf, tree, skip=frozenset()):
    """the covered passages (module doc): appended to out as (way id, tags, line, Covered, z0, z1, a, b) -- covered
    from a to b along it, cut open before and after; the ones carved into ids; none of skip (car_park)"""
    from ground import bed
    D, W = g.shape
    for oid, t, line in osm.lines:
        if t.get("tunnel") != "yes" or oid in ids or oid in skip or line.length < 3 or not bed(t):
            continue
        x0, y0 = line.coords[0]
        x1, y1 = line.coords[-1]
        if not all(2 <= x < W - 2 and 2 <= y < D - 2 for x, y in ((x0, y0), (x1, y1))):
            continue
        z0, z1 = _portal_level(g, x0, y0), _portal_level(g, x1, y1)
        span = _span(t, line, z0, z1, g, surf, tree)
        if span is None:
            continue
        out.append((oid, t, line, span[0], z0, z1, span[1], span[2]))
        if span[0].room >= LOW:
            ids.add(oid)


INDOORS = 1.0  # metres of a roofed way in buildings from which it is a building's (an arcade, a gateway), not a passage


def _plan_roofed(osm, g, out, ids, surf, tree, deck_lo, bmask):
    """the passages of the roofed ways (module doc), as _plan_covered's: one entry per stretch between two joints of a
    way (its floor's grade is even between them)"""
    import shapely
    from shapely.geometry import LineString

    from ground import bed
    D, W = g.shape
    node = lambda p: (round(p[0], 3), round(p[1], 3))  # noqa: E731

    def indoors(line):
        if bmask is None:
            return False
        pts = shapely.line_interpolate_point(line, np.arange(0.0, line.length + 0.01, 0.5))
        r, c = shapely.get_y(pts).astype(int), shapely.get_x(pts).astype(int)
        ok = (r >= 0) & (r < D) & (c >= 0) & (c < W)
        return 0.5 * bmask[r[ok], c[ok]].sum() > INDOORS

    live = {oid: (t, line) for oid, t, line in osm.lines if roofed(t) and bed(t) and line.length >= 1 and not indoors(line)}
    street = {node(p) for _, l_ in surf for p in l_.coords}
    while True:  # a way with an end on neither a street nor another of them goes, and then what ended on it alone
        at = {}
        for oid, (_, line) in live.items():
            for p in line.coords:
                at.setdefault(node(p), set()).add(oid)
        dead = [oid for oid, (_, line) in live.items()
                if any(node(p) not in street and at[node(p)] == {oid} for p in (line.coords[0], line.coords[-1]))]
        if not dead:
            break
        for oid in dead:
            del live[oid]
    ends = {node(p) for _, line in live.values() for p in (line.coords[0], line.coords[-1])}
    pieces = []  # (way id, tags, line, its end nodes): a way cut where another one ends on it
    for oid, (t, line) in sorted(live.items()):
        c = list(line.coords)
        cut = [0] + [k for k in range(1, len(c) - 1) if node(c[k]) in ends] + [len(c) - 1]
        pieces += [(oid, t, LineString(c[a:b + 1]), node(c[a]), node(c[b])) for a, b in zip(cut[:-1], cut[1:]) if c[a] != c[b]]
    # the networks: pieces joined at their ends
    net = {}

    def root(n):
        while net.setdefault(n, n) != n:
            net[n] = net[net[n]]
            n = net[n]
        return n

    for _, _, _, a, b in pieces:
        net[root(a)] = root(b)
    for r in sorted({root(n) for n in net}):
        part = [x for x in pieces if root(x[3]) == r]
        nodes = sorted({n for x in part for n in x[3:5]})
        if not all(2 <= x < W - 2 and 2 <= y < D - 2 for x, y in nodes):
            continue  # (a portal off the map)
        z = {n: float(_portal_level(g, *n)) for n in nodes if n in street}
        if not z:
            continue
        free = [n for n in nodes if n not in z]
        z.update({n: float(np.mean(list(z.values()))) for n in free})
        for _ in range(200):
            for n in free:
                w = [(1 / x[2].length, z[x[4] if x[3] == n else x[3]]) for x in part if n in x[3:5]]
                z[n] = sum(w_ * z_ for w_, z_ in w) / sum(w_ for w_, _ in w)
        for oid, t, line, a, b in part:
            z0, z1 = round(z[a], 2), round(z[b], 2)
            span = _span(t, line, z0, z1, g, surf, tree, deck_lo)
            if span is None:  # (at grade under what OSM maps over it: no stretch of it covered)
                kind, half = bed(t)
                span = Covered(kind, half, CLEAR[kind], 10 ** 6), line.length + 1.0, -1.0
            out.append((oid, t, line, span[0], z0, z1, span[1], span[2]))
            if span[0].room >= LOW:
                ids.add(oid)


def car_park(lines):
    """the ids of an underground car park's tunnel=yes ways among lines (osm.lines): its aisles and the ways ending on
    one (its ramps: an end node shared)"""
    tun = [(oid, t, line) for oid, t, line in lines if t.get("tunnel") == "yes"]
    aisles = {oid for oid, t, _ in tun if t.get("service") == "parking_aisle"}
    ends = {line.coords[k] for oid, _, line in tun if oid in aisles for k in (0, -1)}
    return aisles | {oid for oid, _, line in tun if line.coords[0] in ends or line.coords[-1] in ends}


def plan(osm, g, deck_lo=None, bmask=None):
    """(the tunnels under a hill: [(way id, tags, line, profile, z0, z1, portal s0, portal s1)], then the covered
    passages (_plan_covered, _plan_roofed: their profile a Covered); the ids of the ways bored or carved). deck_lo:
    the underside of the deck over each cell (z of its lowest voxel; -1: none) -- under a bridge a roofed way's
    ceiling is the deck, not the ground the terrain model spans the gap with: the B 12 under the Schanzlbrücke's
    north end, 4 m of ground across it under a deck 5 m over the road, was left solid for want of room. bmask:
    the cells of the buildings as built (a roofed way in one is the building's: a drive-through's posts stood on a
    service way OSM maps no building over)"""
    ids = set()
    out = []
    skip = car_park(osm.lines)
    for oid, t, line in osm.lines:
        if t.get("tunnel") != "yes" or line.length < 10 or t.get("highway") is None or oid in skip:
            continue
        prof = _profile(t)
        if prof is None:
            continue
        hr, hb, hw_, hc, road = prof
        x0, y0 = line.coords[0]
        x1, y1 = line.coords[-1]
        if not all(2 <= x < g.shape[1] - 2 and 2 <= y < g.shape[0] - 2 for x, y in ((x0, y0), (x1, y1))):
            continue  # (a portal off the map)
        z0, z1 = _portal_level(g, x0, y0), _portal_level(g, x1, y1)
        L = line.length
        ss = np.arange(0.0, L + 0.01, 0.5)
        pts = [line.interpolate(s) for s in ss]
        gs = np.array([g[min(max(int(p.y), 0), g.shape[0] - 1), min(max(int(p.x), 0), g.shape[1] - 1)] for p in pts])
        zf = z0 + (z1 - z0) * ss / L
        covered = gs >= np.round(zf) + hc + COVER
        if not covered.any():
            continue
        k = np.nonzero(covered)[0]
        out.append((oid, t, line, prof, z0, z1, float(ss[k[0]]), float(ss[k[-1]])))
        ids.add(oid)
    surf, tree = _surface(osm)
    _plan_covered(osm, g, out, ids, surf, tree, skip)
    _plan_roofed(osm, g, out, ids, surf, tree, deck_lo, bmask)
    return out, ids


def surface(g, lowered):
    """g with the hill's surface again over the bores (lowered: Bored.lowered; the ground rasters the map's other
    passes read: far terrain, objects, labels), not the bores' floors the tiles take"""
    g = g.copy()
    for (r, c), z in lowered.items():
        g[r, c] = max(int(g[r, c]), z)
    return g


def build(vol, g, pal, C, stone, note, tunnels, deck_lo=None, bmask=None):
    """bore the tunnels of plan() into vol and carve its covered passages (deck_lo, bmask: as plan's); g drops to the
    road where the approach is cut open, and to the floor under a bore or a covered passage; a Bored (its lowered keeps
    the surface over it)"""
    D, W = g.shape
    bored = _empty(D, W)
    lining = C["concrete"]  # (an existing entry: a new one would renumber every later palette colour)
    stone = np.asarray(stone, vol.dtype)
    from aoi import C0, R0  # (the project grid's rows and columns: the same stones in every region)
    masonry = lambda z, r, c: stone[((r + R0) * 7 + (c + C0) * 13 + z * 5) % len(stone)]  # noqa: E731
    covered = [x for x in tunnels if isinstance(x[3], Covered)]
    tunnels = [x for x in tunnels if not isinstance(x[3], Covered)]
    _bore(vol, g, C, note, tunnels, lining, masonry, bored)
    _cover(vol, g, C, note, covered, lining, masonry, bored, deck_lo, bmask)
    return bored


def _bore(vol, g, C, note, tunnels, lining, masonry, res):
    D, W = g.shape
    H = vol.shape[0]
    if not tunnels:
        note("tunnels through the hills: none")
        return
    g0 = g.copy()
    clear = {}  # (r, c) -> [z0, z1): emptied
    floor = {}  # (r, c) -> (z, palette id): the road's (or the path's) surface voxel
    wall = {}  # (r, c) -> [z0, z1, hole0, hole1): portal wall from z0 to z1 round the arch's hole
    bore = {}  # (r, c) -> in the bored stretch (a pale lining) or not (the cut and the portal: masonry)
    room = {}  # (r, c) -> [z0, z1): the room a vehicle or a walker needs, of every way: no portal wall stands in it
    lamps = []

    def add(r, c, z0, z1):
        o = clear.get((r, c))
        clear[(r, c)] = (min(z0, o[0]), max(z1, o[1])) if o else (z0, z1)

    # footways first: where a sidewalk's tube runs into the carriageway's, the road's floor wins
    for oid, t, line, (hr, hb, hw_, hc, road), z0, z1, sp0, sp1 in sorted(tunnels, key=lambda x: x[3][4]):
        L = line.length
        rr, cc = cells(line.buffer(hb + 2), D, W)
        s, d = _project(np.stack([cc + 0.5, rr + 0.5], 1), line)
        keep = (s >= -1.5) & (s <= L + 1.5)
        rr, cc, s, d = rr[keep], cc[keep], s[keep], d[keep]
        zf = np.round(z0 + (z1 - z0) * np.clip(s / L, 0, 1)).astype(int)
        h = np.round(hw_ + (hc - hw_) * np.sqrt(np.clip(1 - (d / hb) ** 2, 0, 1))).astype(int)
        n_c = 0
        for r, c, s_, d_, z, h_ in zip(rr.tolist(), cc.tolist(), s.tolist(), d.tolist(), zf.tolist(), h.tolist()):
            bored = sp0 <= s_ <= sp1
            front = sp0 - 1.5 <= s_ < sp0 or sp1 < s_ <= sp1 + 1.5  # the portal wall's footprint
            bore[(r, c)] = bore.get((r, c), False) or bored
            if front and d_ <= hb + 1.5:
                hole = (z, z + h_) if d_ <= hb else (z, z)
                wall[(r, c)] = (min(z, int(g0[r, c])) - 1, z + int(round(hc)) + 2) + hole
            if d_ > hb:
                continue
            if bored or front or 0 <= s_ <= L:
                o = room.get((r, c))
                room[(r, c)] = (min(z, o[0]), max(z + h_, o[1])) if o else (z, z + h_)
            if bored or front:
                add(r, c, z, z + h_)
            elif 0 <= s_ <= L:  # the approach under the slope: cut open to the sky
                add(r, c, z, max(z + h_, int(g0[r, c])))
            else:  # past the way's end: only the foot of the slope, never what stands on the street
                add(r, c, z, max(z, int(g0[r, c])))
            on_road = d_ <= hr
            if road or (r, c) not in floor:
                floor[(r, c)] = (z - 1, C["asphalt"] if road and on_road else C["kerb"] if road else C["paving2"])
            if on_road:
                res.floor[r, c] = z if res.floor[r, c] < 0 else min(int(res.floor[r, c]), z)
            if road and bored and d_ < 0.5 and abs((s_ - sp0) % 8.0 - 4.0) < 0.5:
                lamps.append((z + h_, r, c))
            n_c += 1
        note(f"tunnel {t.get('name') or oid} ({oid}, {t.get('highway')}): {L:.0f} m, road level {z0} -> {z1}, "
             f"bored {sp0:.1f}-{sp1:.1f} m along it, {n_c} columns")
    # the portal walls: masonry from the ground to 2 m over the crown, the arch open -- and so is every other way's
    # room (a footway's tube beside the road's: its portal wall stood in the road's tube, pillars in the Angerstrasse,
    # way 27662505)
    n_w = 0
    for (r, c), (zb, zt, h0, h1) in wall.items():
        k0, k1 = room.get((r, c), (0, 0))
        for z in range(max(zb, 0), min(zt, H)):
            if not (h0 <= z < h1 or k0 <= z < k1):
                vol[z, r, c] = masonry(z, r, c)
                n_w += 1
        if (r, c) in clear:  # (over the arch the wall stands, not the open cut)
            a, b = (h0, h1) if h1 > h0 else (0, 0)
            if k1 > k0:
                a, b = (min(a, k0), max(b, k1)) if b > a else (k0, k1)
            clear[(r, c)] = (clear[(r, c)][0], b) if b > a else (0, 0)
    for (r, c), (z0, z1) in room.items():
        _keep(res, r, c, z0, z1)
    for (r, c), (z0, z1) in clear.items():
        vol[z0:min(z1, H), r, c] = 0
        if not bore[(r, c)] and (r, c) not in wall and z1 >= g0[r, c]:
            g[r, c] = z0  # cut open: the ground is the road now
        elif z1 > z0 and ((r, c) in wall or bore[(r, c)]):
            # the bore's floor is the column's ground: the tiles' ground is solid from 0 up to it for the viewer's
            # collision (nav/voxel-collision.ts, physics/rapier/terrain.ts), and the rock over
            # the bore stays as the voxels above it (base runs); surface() gives back the hill's for the rasters
            if z0 < g[r, c] and (r, c) not in wall:
                res.lowered[(r, c)] = int(g[r, c])
            g[r, c] = min(int(g[r, c]), z0)
    # line what the bore and the cut bare -- the ground's voxels, not what stands on it: masonry in the cut, a pale
    # lining in the tunnel, instead of the soil inside the hill
    n_l = 0
    for (r, c), (z0, z1) in clear.items():
        for r2, c2 in ((r, c + 1), (r, c - 1), (r + 1, c), (r - 1, c)):
            if not (0 <= r2 < D and 0 <= c2 < W) or (r2, c2) in wall:
                continue
            a, b = clear.get((r2, c2), (0, 0))
            for z in range(z0, min(z1, int(g0[r2, c2]), H)):
                if not a <= z < b and vol[z, r2, c2] != 0:
                    vol[z, r2, c2] = lining if bore.get((r2, c2), False) else masonry(z, r2, c2)
                    n_l += 1
        if bore[(r, c)] and z1 < min(int(g0[r, c]), H) and vol[z1, r, c] != 0:  # the ceiling
            vol[z1, r, c] = lining
            n_l += 1
    for (r, c), (z, v) in floor.items():
        if z >= 0 and (r, c) in clear and clear[(r, c)][1] > clear[(r, c)][0]:
            lo = min(int(g0[r, c]) - 1, z)
            vol[lo:z, r, c] = np.where(vol[lo:z, r, c] == 0, C["soil"], vol[lo:z, r, c])  # (a floor over a dip)
            vol[z, r, c] = v
            if g0[r, c] <= z:
                # the floor over a dip is the column's ground: kept at the dip, the tiles' ground lay a metre under
                # the paving's top and the sloped caps (laid on the run ending at the ground) left it out -- a riser
                # of half a metre at the B 85 tunnel's portal (5146, 2488 on the map)
                g[r, c] = z + 1
    for z, r, c in lamps:
        if z < H and vol[z, r, c] != 0:
            vol[z, r, c] = C["lamp"]
    note(f"tunnels through the hills: {len(tunnels)} ways, {len(clear)} columns bored or cut, {n_w} voxels of portal "
         f"wall, {n_l} of lining, {len(lamps)} lamps")


def _cover(vol, g, C, note, covered, lining, masonry, res, deck_lo=None, bmask=None):
    """carve the covered passages of plan() (module doc) under the street the ground passes left over them. A building
    standing on the bed (bmask) is opened over it the vehicle's clearance high: one OSM maps over a portal stood from
    the cut's floor up, a wall across the track (the Passauer Tunnel's north portal under Dr.-Hans-Kapfinger-Strasse
    10, way 96488064: the trains ran into it)"""
    if not covered:
        return
    D, W = g.shape
    H = vol.shape[0]
    n_c = n_cut = n_low = n_bld = 0
    for oid, t, line, (kind, half, clear, least), z0, z1, a, b in covered:
        name = f"{t.get('name') or oid} ({oid}, {t.get('highway') or t.get('railway')})"
        if least < LOW:
            note(f"covered passage {name}: left solid, the street over it leaves {least} m (under {LOW})")
            continue
        L = line.length
        rr, cc = cells(line.buffer(half + 1, cap_style="flat"), D, W)
        s, d = _project(np.stack([cc + 0.5, rr + 0.5], 1), line)
        keep = (s >= 0) & (s <= L) & np.array([(r, c) not in res.lowered for r, c in zip(rr.tolist(), cc.tolist())], bool)
        rr, cc, s, d = rr[keep], cc[keep], s[keep], d[keep]
        top = g[rr, cc].astype(int)
        zf = _floor(z0, z1, s, L, top)
        bed = d <= half
        # the ceiling: the underside of the slab the ground leaves, or a roofed way's deck where that stands higher
        over = deck_lo is not None and roofed(t)
        ceil = np.maximum(top - 1, deck_lo[rr, cc]) if over else top - 1
        clr = {}  # (r, c) -> [z, z1) emptied, covered or cut open
        lo_h = 10 ** 6
        for r, c, s_, d_, z, t_, c_ in zip(rr[bed].tolist(), cc[bed].tolist(), s[bed].tolist(), d[bed].tolist(),
                                           zf[bed].tolist(), top[bed].tolist(), ceil[bed].tolist()):
            # (a roofed way's side where the ground leaves under LOW m is the bank beside its cover, cut open: a slab
            # there was a lip over a 1 m slot along the B 12 under the Schanzlbrücke)
            # (two passages meeting under a deck overlap round their joint, and their grades round to different
            # metres there: the one carved first keeps its floor where it is the lower -- the later one paved its own a
            # metre up across the first's bed, a sill in the Obere Donaulände under the Schanzlbrücke's junction)
            if res.floor[r, c] >= 0:
                z = min(z, int(res.floor[r, c]))
            carved = 0
            if a <= s_ <= b and not (over and c_ - z < LOW):  # under the street: a 1 m slab over the passage
                h = min(clear, c_ - z)
                carved = max(h, 0)
                if carved:
                    vol[z:z + h, r, c] = 0
                    if z + h < t_ - 1:  # (the ceiling; where the slab is the street's own voxel, that stays)
                        vol[z + h, r, c] = lining
                    clr[(r, c)] = (z, z + h, True)
                    lo_h = min(lo_h, h)
                    _keep(res, r, c, z, z + h)
                if t_ > z and z + h < t_:  # (the street over it: none where the passage goes up to a deck)
                    res.lowered[(r, c)] = t_
            elif t_ > z:  # the approach: cut open
                vol[z:min(t_, H), r, c] = 0
                clr[(r, c)] = (z, t_, False)
                n_cut += 1
                _keep(res, r, c, z, z + clear)
            # (a building on the bed out from under the street, or on a slab the passage leaves under the clearance:
            # OSM maps one over the portal)
            if carved < clear and bmask is not None and bmask[r, c] and vol[z:z + clear, r, c].any():
                vol[z:z + clear, r, c] = 0
                n_bld += 1
                _keep(res, r, c, z, z + clear)
                if res.lowered.get((r, c), H) <= z + clear:  # (no street over it left: the building's)
                    del res.lowered[(r, c)]
            lo = max(min(t_, z) - 1, 0)  # (a floor over a dip: soil under it)
            vol[lo:z, r, c] = np.where(vol[lo:z, r, c] == 0, C["soil"], vol[lo:z, r, c])
            if kind == "rail":
                v = C["rail"] if abs(d_ - 0.72) < 0.5 else C["ballast"]
            else:
                v = C["asphalt"]
            vol[z - 1, r, c] = v
            g[r, c] = z
            res.floor[r, c] = z if res.floor[r, c] < 0 else min(int(res.floor[r, c]), z)
            n_c += 1
        # the walls: what the passage bares of the ground beside it, lined (masonry along the cut)
        for (r, c), (z, z1_, cov) in clr.items():
            for r2, c2 in ((r, c + 1), (r, c - 1), (r + 1, c), (r - 1, c)):
                if not (0 <= r2 < D and 0 <= c2 < W) or (r2, c2) in clr:
                    continue
                for z_ in range(z, min(z1_, int(res.lowered.get((r2, c2), g[r2, c2])) - (1 if cov else 0), H)):
                    if vol[z_, r2, c2] != 0:
                        vol[z_, r2, c2] = lining if cov else masonry(z_, r2, c2)
        if lo_h < clear:
            n_low += 1
        note(f"covered passage {name}: {L:.0f} m, floor {z0} -> {z1}, under the street {a:.1f}-{b:.1f} m along it, "
             f"clearance {lo_h if lo_h < 10 ** 6 else '-'} m at least (the vehicle's {clear})")
    note(f"covered passages: {len(covered)} ways, {n_c} columns carved ({n_cut} cut open, {n_bld} under a building "
         f"opened), {n_low} lower than the vehicle's clearance")


def through_building(t):
    """a way OSM maps through a building at the ground (tunnel=building_passage: an archway, a gateway through a
    house), not its steps"""
    return t.get("tunnel") == "building_passage" and t.get("highway") not in (None, "steps") \
        and t.get("indoor") != "yes" and t.get("location") not in ("underground", "indoor") and layer_of(t) >= 0 \
        and level_of(t) >= 0


def rail_under_buildings(vol, g, rail_bed, bmask, note, res=None):
    """A building OSM maps over a railway's bed on the ground stood on it from the ground up, a wall across the track
    (the house over the Passauer Tunnel's north portal, way 96488064, reaches out over the open track before it): over
    every such cell the building is opened a train's clearance high (CLEAR) from the bed's ground, the rest of it kept
    over the track (res: the Bored whose room that is then)"""
    h, n = CLEAR["rail"], 0
    for r, c in zip(*np.nonzero(rail_bed & bmask)):
        z = int(g[r, c])
        if 1 <= z < vol.shape[0] and vol[z:z + h, r, c].any():
            vol[z:z + h, r, c] = 0
            n += 1
            if res is not None:
                _keep(res, r, c, z, z + h)
    note(f"railways under buildings: {n} columns of a building opened over the track bed")


def building_passages(vol, g, osm, bmask, res, note):
    """The building passages (through_building): voxelize.py draws such a way on the ground like the street it carries
    on, and the building stood over it from the ground up -- the Seminarbogen, Grosse Messergasse's archway (way
    136323331), and every other gateway was a wall across its street. bmask: the buildings as built, OSM's and those
    built by hand (passau.hand_built: a castle's range on its own outline stood over the Veste Oberhaus' gateways where
    OSM's outline does not reach). The building over the way is opened up from its
    ground, the way's width, the vehicle's clearance high (CLEAR: 4 m, a footway's LOW, OSM's maxheight where it is
    lower), leaving a metre of it at least over the passage (lower, the cell stays as it is: no building there to pass
    under, or one too low). Its cells' ground is the passage's floor in res.floor (Bored.floor: traffic.py drives and
    walks through, not over the house). Returns the ids of the ways opened."""
    from ways import way_width
    D, W = g.shape
    H = vol.shape[0]
    ids, n_c = set(), 0
    for oid, t, line in osm.lines:
        if not through_building(t):
            continue
        w = way_width(t)
        if w <= 0 or line.length < 1:
            continue
        road = (t.get("highway") or "").replace("_link", "") in CARRIAGE
        h = CLEAR["road"] if road else LOW
        mh = num(t.get("maxheight"))
        if mh is not None and mh >= 2:
            h = min(h, int(mh))
        # (round at its ends: it joins the streets it leads to where they meet under the building's edge)
        rr, cc = cells(line.buffer(w / 2), D, W, fallback=True)
        for r, c in zip(rr.tolist(), cc.tolist()):
            z = int(g[r, c])
            if z < 1 or z >= H:
                continue
            solid = np.nonzero(vol[z:, r, c])[0]
            if len(solid) and bmask[r, c]:  # (a building's column: not a crown or a lamp over the way outside it)
                top = z + int(solid[-1])
                hc = min(h, top - z)  # (a metre of the building over it at least: top is its highest voxel)
                if hc >= 2:
                    if vol[z:z + hc, r, c].any():
                        vol[z:z + hc, r, c] = 0
                        n_c += 1
                    _keep(res, r, c, z, z + hc)
            res.floor[r, c] = z if res.floor[r, c] < 0 else min(int(res.floor[r, c]), z)
        if len(rr):
            ids.add(oid)
    note(f"building passages: {len(ids)} ways, {n_c} columns opened under the buildings over them")
    return ids


def blocked(vol, res, solid=None):
    """the cells (r, c) of res.room (a Bored's) where the clear room holds a voxel that solid (bool by palette id; None:
    any) calls solid"""
    lo, hi = res.room
    rr, cc = np.nonzero(hi > lo)
    H = vol.shape[0]
    out = []
    for r, c in zip(rr.tolist(), cc.tolist()):
        seg = vol[max(int(lo[r, c]), 0):min(int(hi[r, c]), H), r, c]
        if (solid[seg] if solid is not None else seg != 0).any():
            out.append((r, c))
    return out


# ---------------------------------------------------------------- synthetic checks (--test)
def _test():
    """A junction on a deck the terrain model holds as ground (9 m over the streets), synthetic: a street mapped
    covered=yes passes under it, a service road joins it under the deck, a ramp off that one ends in the ground, a
    covered way runs through a house, one lies at grade with nothing over it, and one passes under a bridge's deck
    where the terrain model spans the gap with 4 m of ground; and under another deck a street with a service road
    joining it from a street a metre higher (their floors round to different metres round the joint)."""
    import types

    from shapely.geometry import LineString
    D, W, LOWER, DECK = 170, 160, 8, 17
    g = np.full((D, W), LOWER, np.int16)
    g[30:90, 50:110] = DECK
    g[140:160, 30:50] = LOWER + 4
    deck_lo = np.full((D, W), -1)
    deck_lo[140:160, 25:55] = LOWER + 5
    deck_lo[8:24, 98:152] = LOWER + 5
    g[24:45, 115:135] = LOWER + 1
    street, cov = {"highway": "residential"}, {"highway": "residential", "covered": "yes", "lanes": "2"}
    lines = [
        (1, cov, LineString([(40, 60), (70, 60)])), (2, cov, LineString([(70, 60), (120, 60)])),
        (3, {"highway": "service", "covered": "yes", "layer": "-1"}, LineString([(70, 60), (70, 75), (72, 100)])),
        (4, {"highway": "service", "covered": "yes", "layer": "-1"}, LineString([(70, 75), (90, 75)])),
        (5, cov, LineString([(20, 120), (50, 120)])), (6, cov, LineString([(80, 120), (110, 120)])),
        (7, cov, LineString([(20, 150), (60, 150)])), (17, street, LineString([(5, 150), (20, 150)])),
        (18, street, LineString([(60, 150), (90, 150)])),
        (10, street, LineString([(10, 60), (40, 60)])), (11, street, LineString([(120, 60), (150, 60)])),
        (12, street, LineString([(72, 100), (72, 130)])), (13, street, LineString([(5, 120), (20, 120)])),
        (14, street, LineString([(50, 120), (80, 120)])), (15, street, LineString([(110, 120), (150, 120)])),
        (16, {"highway": "primary", "bridge": "yes", "layer": "1"}, LineString([(80, 20), (80, 100)])),
        (30, cov, LineString([(100, 15), (125, 15)])), (31, cov, LineString([(125, 15), (150, 15)])),
        (32, {"highway": "service", "covered": "yes", "layer": "-1"}, LineString([(125, 15), (125, 27)])),
        (33, street, LineString([(92, 15), (100, 15)])), (34, street, LineString([(150, 15), (158, 15)])),
        (35, street, LineString([(125, 27), (125, 40)])),
    ]
    osm = types.SimpleNamespace(lines=lines)
    house = np.zeros((D, W), bool)
    house[112:128, 85:105] = True
    plan_, ids = plan(osm, g, deck_lo, house)
    vol = np.zeros((40, D, W), np.uint8)
    for z in range(40):
        vol[z][g > z] = 1
    vol[LOWER + 5:LOWER + 7][:, deck_lo >= 0] = 1
    C = dict(concrete=2, soil=3, asphalt=4, kerb=6, paving2=7, rail=8, ballast=9, lamp=10)
    bored = build(vol, g, None, C, [11, 12], lambda *a: None, plan_, deck_lo)
    ok = True

    def check(name, cond, detail=""):
        nonlocal ok
        ok &= bool(cond)
        print(f"{'PASS' if cond else 'FAIL'} {name}{': ' + str(detail) if not cond else ''}")

    check("the street under the deck, the road joining it there and the way at grade are passages; the ramp into the "
          "ground and the way through the house are not", ids == {1, 2, 3, 5, 7, 30, 31, 32}, sorted(ids))
    low = []  # (way, metre): less than LOW m free over the floor, or no paved floor
    lost = []  # (way, metre): the deck's street gone over the passage
    for oid, _, line in lines:
        if oid not in (1, 2, 3, 7, 30, 31, 32):
            continue
        for s in np.arange(0.5, line.length, 1.0):
            p = line.interpolate(s)
            r, c = int(p.y), int(p.x)
            z = int(bored.floor[r, c])
            if z < 0 or vol[z:z + LOW, r, c].any() or not vol[z - 1, r, c]:
                low.append((oid, float(s)))
            if 30 <= r < 90 and 50 <= c < 110 and not vol[DECK - 1, r, c]:
                lost.append((oid, float(s)))
    check(f"along the passages {LOW} m free over a paved floor, every metre", not low, low[:5])
    check("the deck's street whole over them", not lost, lost[:5])
    check("the bridge's deck whole over the way under it", vol[LOWER + 5:LOWER + 7][:, deck_lo >= 0].all())
    z3 = [int(bored.floor[int(p.y), int(p.x)]) for p in (lines[2][2].interpolate(s) for s in (1, 20, 39))]
    check("the joining road's floor at the street's level under the deck and at its own portal", z3[0] == LOWER and z3[-1] == LOWER, z3)
    check("the ramp into the ground stays solid", vol[LOWER:DECK, 75, 85].all())
    check("the way at grade keeps its level, paved", int(bored.floor[120, 35]) == LOWER and vol[LOWER - 1, 120, 35] == C["asphalt"])

    # a road bored through a hill (ground 20 m from x 30 to 70) at 8 m, the ground before its west portal a metre under
    # the road's level: every column it touches has its ground at the top of its solid run from the floor up
    g = np.full((100, 100), 8, np.int16)
    g[:, 30:70] = 20
    g[40:60, 24:30] = 7
    vol = np.zeros((40, 100, 100), np.uint8)
    for z in range(40):
        vol[z][g > z] = 1
    road = {"highway": "primary", "tunnel": "yes", "layer": "-1"}
    res = _empty(100, 100)
    _bore(vol, g, C, lambda *a: None, [(1, road, LineString([(10, 50), (90, 50)]), _profile(road), 8, 8, 20.0, 60.0)],
          2, lambda z, r, c: 11, res)
    rr, cc = np.nonzero(res.floor >= 0)
    off = [(int(c), int(r)) for r, c in zip(rr, cc) if not (vol[:g[r, c], r, c].all() and vol[g[r, c], r, c] == 0)]
    check("a bored road's ground is its floor's top, over a dip before its portal too", not off, off[:5])

    # the same hill, a footway bored beside the road (its line 2 m off the road's edge), its portal 6 m further in: its
    # portal wall stands in front of its own tube only, none in the road's tube, and every bore's room is empty
    g = np.full((100, 100), 8, np.int16)
    g[:, 30:70] = 20
    vol = np.zeros((40, 100, 100), np.uint8)
    for z in range(40):
        vol[z][g > z] = 1
    foot = {"highway": "footway", "tunnel": "yes", "layer": "-1"}
    res = _empty(100, 100)
    _bore(vol, g, C, lambda *a: None, [(1, road, LineString([(10, 50), (90, 50)]), _profile(road), 8, 8, 20.0, 60.0),
                                       (2, foot, LineString([(10, 56.6), (90, 56.6)]), _profile(foot), 8, 8, 26.0, 60.0)],
          2, lambda z, r, c: 11, res)
    shut = [(c, r) for r in range(47, 54) for c in range(20, 60) if vol[8:12, r, c].any()]
    check("a footway's portal wall beside a road's tube stands in neither tube", not shut, shut[:5])
    check("the footway's portal wall stands round its arch", (vol[8:14, 54:60, 35] == 11).any())
    check("every bore's room recorded and empty", res.room[1, 50, 40] > res.room[0, 50, 40] and not blocked(vol, res),
          blocked(vol, res)[:5])

    # a railway tunnel under a hill (ground 16 m from x 40 to 70) at 8 m, a house OSM maps on its approach standing
    # over the track (x 30-38, 6 m high): the train's clearance opened under it, the house over that kept
    g = np.full((60, 100), 8, np.int16)
    g[:, 40:70] = 16
    vol = np.zeros((30, 60, 100), np.uint8)
    for z in range(30):
        vol[z][g > z] = 1
    vol[8:14, 26:35, 30:38] = 5
    house = np.zeros((60, 100), bool)
    house[26:35, 30:38] = True
    rail = (40, {"railway": "rail", "tunnel": "yes", "layer": "-1"}, LineString([(20, 30), (90, 30)]))
    plan_, ids = plan(types.SimpleNamespace(lines=[rail]), g, None, house)
    bored = build(vol, g, None, C, [11, 12], lambda *a: None, plan_, None, house)
    shut = [(c, r) for r in range(29, 32) for c in range(20, 90) if int(bored.floor[r, c]) != 8 or vol[8:8 + CLEAR["rail"], r, c].any()]
    check("a railway tunnel's clearance free from portal to portal, under the house on its approach too", ids == {40} and not shut, shut[:5])
    check("the house over the track kept over the clearance", vol[13, 26:35, 30:38].all())
    # the same house reaching out over the open track before the portal (x 12-20)
    vol[8:14, 26:35, 12:20] = 5
    bed = np.zeros((60, 100), bool)
    bed[29:32, :40] = True
    house[26:35, 12:20] = True
    rail_under_buildings(vol, g, bed, house, lambda *a: None)
    check("a house over the open track opened a train's clearance high over its bed, kept over that and beside it",
          not vol[8:8 + CLEAR["rail"], 29:32, 12:20].any() and vol[13, 26:35, 12:20].all() and vol[8:13, 26:29, 12:20].all())
    return ok


if __name__ == "__main__":
    import sys
    if "--test" in sys.argv:
        sys.exit(0 if _test() else 1)
    print(__doc__)
