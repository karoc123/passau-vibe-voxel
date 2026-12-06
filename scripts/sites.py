"""Building sites: a tower crane and building machines on every OSM `landuse=construction`, as fixed voxels.

The surface model's crane is gone (roofs.spikes brings down thin tall spikes, and a site's demolished block is no
LoD2 building: voxelize.py lod2_only_buildings), and OSM maps no crane, so a site's props are placed by rule. The rule
reads OSM's vectors alone, in project grid cells: the same in every region that holds the whole site, and the same
on a larger map. Free ground is the site's outline less a metre at its edge and what OSM maps on it: buildings (3 m
round them, OSM stands ~3 m off LoD2), ways (their drawn width and a metre), rails, water, trees.

What a site gets by its outline's area (each prop only where its footprint and a metre round it fit on free ground):
  under SMALL m2           nothing (a plot fenced for one house)
  SMALL and more           a site container, a material pile
  CRANE and more           the tower crane, an excavator
  LARGE and more           a second container stacked on the first, a pile for every PILE_PER m2 (at most MAX_PILES)
  HUGE and more            a second crane, a second excavator
The crane stands where it has the most room (nearest the site's middle among equals), its jib along the axis with
the longest run of the site from the mast; the containers by the site's edge; the excavator and piles where they are
furthest from what stands (up to SPREAD m). The crane's mast is a stair tower a player climbs: a 2 x 2 core and round
it, 6 x 6, treads in a helix, 1 m up for every 30 degrees round (12 m a turn), two cells wide, every step one voxel
up (the walker's step is 1.05 m: web/src/sim/solids.ts), the last one beside the jib's root, a step under the jib's
top; the jib two cells wide, walked to its tip.

usage: uv run python scripts/sites.py           every site of data/raw/osm.json and what it gets
       uv run python scripts/sites.py --test    the synthetic checks of the rule and of the crane's climb
"""
import math
import sys

import numpy as np
from scipy import ndimage

from constants import M_CLOCK, M_CONCRETE, M_GLASS, M_METAL, M_SIGN, M_SOLID

SMALL, CRANE, LARGE, HUGE = 1000, 2500, 8000, 40000  # m2 of the site's outline
PILE_PER, MAX_PILES = 8000, 4
SPREAD = 15  # m: how far apart the excavator and the piles keep from what stands, at most
EDGE = 1  # m: kept off the site's outline (its fence)
BUILDING_GAP = 3  # m round an OSM building
LAP = 12  # treads a turn of the crane's stair
JIB_MIN, JIB_MAX = 16, 50

# every colour is one the palette had (scripts/palette.json), but the signal lights'. The treads wear the crane's paint a
# shade darker: grey, they were half the mast's blocks at 2 m, a dark helix that read brown from afar. The signal lights
# are a sign's material, lit in their own colour at night; the crane's paint is plain metal, not lit
COLOURS = dict(
    crane=((232, 176, 60), M_METAL), tread=((200, 160, 72), M_METAL), pad=((168, 164, 156), M_CONCRETE),
    signal=((236, 40, 36), M_SIGN),
    weight=((152, 148, 140), M_CONCRETE), cab=((168, 196, 208), M_CLOCK), cable=((56, 60, 64), M_METAL),
    track=((56, 60, 64), M_METAL), glass=((60, 72, 88), M_GLASS), box1=((72, 112, 80), M_METAL),
    box2=((236, 236, 232), M_METAL), door=((56, 64, 64), M_METAL), sand=((220, 200, 124), M_SOLID),
    gravel=((164, 160, 152), M_SOLID))
FILL = "gravel"  # under a prop's footprint up to its base, where the ground lies lower than its highest cell


# ---------------------------------------------------------------- the props' voxels, in a frame of their own
# (u, v, dy, colour): u along the prop's axis, v across, dy over its base (0: the first layer over the ground)

def crane_voxels(H, J):
    """the tower crane: a concrete pad (8 x 8, u, v -1..6), the mast's core (u, v 2..3) H + 5 high over it, the
    stair's treads round the core in the 6 x 6 (u, v 0..5) at dy 1..H, the jib (u 6..5+J, v 2..3) and the counter-jib
    at dy H + 1, the counterweight under its end, the cab beside the jib's root, the hook's cable, a red signal light on the
    mast's head and on the jib's tip; H a multiple of LAP"""
    assert H % LAP == 0
    out = [(u, v, 0, "pad") for u in range(-1, 7) for v in range(-1, 7)]
    for dy in range(1, H + 6):
        out += [(u, v, dy, "crane") for u in (2, 3) for v in (2, 3)]
    for u in range(6):
        for v in range(6):
            if 2 <= u <= 3 and 2 <= v <= 3:
                continue
            b = tread_bucket(u, v)
            out += [(u, v, dy, "tread") for dy in range(b + 1, H + 1, LAP)]
    top = H + 1
    out += [(u, v, top, "crane") for u in range(6, 6 + J) for v in (2, 3)]
    jc = max(6, J // 4)
    out += [(u, v, top, "crane") for u in range(-jc, 0) for v in (2, 3)]
    out += [(u, v, dy, "weight") for u in range(-jc, -jc + 3) for v in (2, 3) for dy in range(top - 3, top)]
    out += [(u, v, dy, "cab") for u in (4, 5) for v in (4, 5) for dy in (top, top + 1)]
    out += [(u, v, top + 2, "crane") for u in (4, 5) for v in (4, 5)]
    hook = 6 + int(round(0.65 * J))
    out += [(hook, 2, dy, "cable") for dy in range(top - 8, top)] + [(hook, 2, top - 9, "crane")]
    # (the jib's light on its tip's far cell: the near one is walked to)
    out += [(2, 2, H + 6, "signal"), (5 + J, 3, top + 1, "signal")]
    return out


def tread_bucket(u, v):
    """the turn's step (0..LAP-1) of the stair's cell (u, v) of the 6 x 6: its centre's angle round the mast's middle
    in steps of 360 / LAP degrees, so two cells side by side differ by a step at most (the 4 x 4 ring holds one cell
    of each step, the outer one one to three)"""
    a = math.degrees(math.atan2(v + 0.5 - 3, u + 0.5 - 3)) % 360
    return int(a // (360 / LAP))


def excavator_voxels(big=False):
    """an excavator, 3 x 8: tracks, its body and cab, the boom reaching forward (+u) and the bucket on the ground"""
    out = [(u, v, 0, "track") for u in range(4) for v in range(3)]
    out += [(u, v, 1, "crane") for u in range(3) for v in range(3)]
    out += [(0, v, 2, "crane") for v in range(3)] + [(1, 1, 2, "crane"), (1, 2, 2, "crane"), (2, 1, 2, "crane"),
                                                      (2, 2, 2, "crane")]
    out += [(1, 0, 2, "glass"), (2, 0, 2, "glass"), (1, 0, 3, "crane"), (2, 0, 3, "crane")]
    out += [(3, 1, 2, "crane"), (4, 1, 3, "crane"), (5, 1, 3, "crane"), (6, 1, 2, "crane"), (6, 1, 1, "crane"),
            (6, 1, 0, "track"), (7, 1, 0, "track")]
    return out


def container_voxels(stacked=False):
    """a site container (3 x 6 x 3), windows and a door on its long side v 0; stacked: a second one on top"""
    out = []
    for k, col in enumerate(("box1", "box2")[:2 if stacked else 1]):
        z = 3 * k
        out += [(u, v, z + dy, col) for u in range(6) for v in range(3) for dy in range(3)
                if not (v == 0 and dy == 1 and u in (1, 2, 4)) and not (k == 0 and v == 0 and u == 5 and dy < 2)]
        out += [(u, 0, z + 1, "glass") for u in (1, 2, 4)]
    out += [(5, 0, 0, "door"), (5, 0, 1, "door")]
    return out


def pile_voxels(kind):
    """a heap of sand or gravel, 5 x 5 at its foot, 3 high"""
    return [(u, v, dy, kind) for u in range(5) for v in range(5) for dy, r in enumerate((2.3, 1.6, 0.8))
            if math.hypot(u - 2, v - 2) <= r]


SIZES = dict(crane=(8, 8), excavator=(8, 3), container=(6, 3), pile=(5, 5))  # (along u, across v) on the ground


def rotate(vox, heading, x0, z0, size):
    """a prop's voxels into the project grid: (x, z, dy, colour); heading 0..3, +u along +x, +z, -x, -z; the prop's
    box (size, its first cells u, v at the box's corner) with its smallest corner at (x0, z0)"""
    du, dv = size
    lo_u = min(v[0] for v in vox)
    lo_v = min(v[1] for v in vox)
    out = []
    for u, v, dy, col in vox:
        a, b = u - lo_u, v - lo_v
        if heading == 0:
            x, z = a, b
        elif heading == 1:
            x, z = dv - 1 - b, a
        elif heading == 2:
            x, z = du - 1 - a, dv - 1 - b
        else:
            x, z = b, du - 1 - a
        out.append((x0 + x, z0 + z, dy, col))
    return out


# ---------------------------------------------------------------- the rule

def _fits(free, h, w, m=1):
    """the cells (top-left corners) where an h x w box and m round it lie wholly on free cells"""
    H, W = free.shape
    s = np.pad(np.cumsum(np.cumsum(free.astype(np.int32), 0), 1), ((1, 0), (1, 0)))
    hh, ww = h + 2 * m, w + 2 * m
    if hh > H or ww > W:
        return np.zeros(free.shape, bool)
    tot = s[hh:, ww:] - s[:-hh, ww:] - s[hh:, :-ww] + s[:-hh, :-ww]
    ok = np.zeros(free.shape, bool)
    ok[m:m + tot.shape[0], m:m + tot.shape[1]] = tot == hh * ww
    return ok


def _run(inside, r, c, dr, dc):
    """cells of inside from (r, c) on in the direction (dr, dc) before the first cell outside"""
    n = 0
    H, W = inside.shape
    while 0 <= r < H and 0 <= c < W and inside[r, c]:
        n += 1
        r, c = r + dr, c + dc
    return n


def plan(inside, blocked, x0, z0, area):
    """the props of one site: inside, blocked: rasters over the site's box (cell (i, j) the project grid's (z0 + i,
    x0 + j)): the site's cells, the cells OSM maps something on; area: its outline's area (m2). Returns
    [dict(kind, x, z, heading, size, ...)], x, z the footprint's smallest corner in the project grid"""
    out = []
    if area < SMALL:
        return out
    site = ndimage.binary_erosion(inside, iterations=EDGE, border_value=0)
    free = site & ~blocked
    taken = np.zeros(free.shape, bool)
    room = ndimage.distance_transform_edt(free)
    to_edge = ndimage.distance_transform_edt(inside)
    H, W = free.shape
    ii, jj = np.mgrid[0:H, 0:W]
    rr, cc = np.nonzero(inside)
    mid = (rr.mean(), cc.mean())

    def place(kind, size, key, **extra):
        """the box of size (along, across) in one of its two orientations whose cell scores best by key (smallest
        first); then marked taken. key(ci, cj, h, w): arrays of the candidates' scores, tuples compared in order"""
        best = None
        for heading in (0, 1):
            h, w = (size[1], size[0]) if heading == 0 else (size[0], size[1])
            ok = _fits(free & ~taken, h, w)
            if not ok.any():
                continue
            ci, cj = np.nonzero(ok)
            keys = [np.asarray(x, float) for x in key(ci + h / 2, cj + w / 2, h, w)] + [ci, cj]
            i = int(np.lexsort(keys[::-1])[0])  # (the first key first; ties: the smallest row, then column)
            cand = tuple(float(x[i]) for x in keys) + (heading,)
            if best is None or cand < best[0]:
                best = (cand, int(ci[i]), int(cj[i]), h, w, heading)
        if best is None:
            return None
        _, i, j, h, w, heading = best
        taken[max(i - 1, 0):i + h + 1, max(j - 1, 0):j + w + 1] = True
        p = dict(kind=kind, x=x0 + j, z=z0 + i, heading=heading, size=size, **extra)
        out.append(p)
        return p

    def dist_mid(ci, cj):
        return np.hypot(ci - mid[0], cj - mid[1])

    def apart(ci, cj):
        """the distance (m, at most SPREAD) from the nearest cell taken"""
        if not taken.any():
            return np.full(len(ci), float(SPREAD))
        d = ndimage.distance_transform_edt(~taken)
        return np.minimum(d[np.clip(ci.astype(int), 0, H - 1), np.clip(cj.astype(int), 0, W - 1)], SPREAD)

    def roomy(ci, cj):
        return room[np.clip(ci.astype(int), 0, H - 1), np.clip(cj.astype(int), 0, W - 1)]

    cranes = (2 if area >= HUGE else 1) if area >= CRANE else 0
    for _ in range(cranes):
        p = place("crane", SIZES["crane"], lambda ci, cj, h, w: (-np.minimum(roomy(ci, cj), 12), -apart(ci, cj),
                                                                  dist_mid(ci, cj)))
        if p is None:
            break
        # the jib along the axis with the longest run of the site from the mast's middle (+x, +z, -x, -z)
        i, j = p["z"] - z0 + 4, p["x"] - x0 + 4
        runs = [_run(inside, i, j, 0, 1), _run(inside, i, j, 1, 0), _run(inside, i - 1, j - 1, 0, -1),
                _run(inside, i - 1, j - 1, -1, 0)]
        h = int(np.argmax(runs))
        p["heading"] = h
        p["jib"] = int(np.clip(runs[h] - 3 + 4, JIB_MIN, JIB_MAX))
        p["H"] = LAP * (2 if p["jib"] < 28 else 3 if p["jib"] < 44 else 4)
    stacked = area >= LARGE
    place("container", SIZES["container"], lambda ci, cj, h, w: (np.round(to_edge[ci.astype(int), cj.astype(int)]),
                                                                  -apart(ci, cj), dist_mid(ci, cj)), stacked=stacked)
    for _ in range(cranes):
        place("excavator", SIZES["excavator"], lambda ci, cj, h, w: (-apart(ci, cj), -roomy(ci, cj),
                                                                      dist_mid(ci, cj)))
    piles = min(MAX_PILES, 1 + int(area // PILE_PER)) if area >= LARGE else 1
    for k in range(piles):
        place("pile", SIZES["pile"], lambda ci, cj, h, w: (-apart(ci, cj), -roomy(ci, cj), dist_mid(ci, cj)),
              stuff="sand" if k % 2 == 0 else "gravel")
    return out


def voxels(p):
    """a placed prop's voxels in the project grid: (x, z, dy, colour), its footprint's cells [(x, z)]"""
    k = p["kind"]
    if k == "crane":
        vox = crane_voxels(p["H"], p["jib"])
        # (the crane's box is its pad's 8 x 8; its heading turns the jib, round the box's middle)
        out = _turn(vox, p["heading"], p["x"] + 1, p["z"] + 1)
        foot = [(p["x"] + a, p["z"] + b) for a in range(8) for b in range(8)]
        return out, foot
    vox = {"excavator": lambda: excavator_voxels(), "container": lambda: container_voxels(p.get("stacked", False)),
           "pile": lambda: pile_voxels(p.get("stuff", "sand"))}[k]()
    size = SIZES[k]
    out = rotate(vox, p["heading"], p["x"], p["z"], size)
    foot = sorted({(x, z) for x, z, _, _ in out})
    return out, foot


def _turn(vox, heading, x0, z0):
    """the crane's voxels (its 6 x 6 at u, v 0..5) turned about the 6 x 6's middle, put with its (0, 0) cell at
    (x0, z0) when heading is 0 (+u along +x)"""
    out = []
    for u, v, dy, col in vox:
        a, b = u - 2.5, v - 2.5
        for _ in range(heading):
            a, b = -b, a
        out.append((x0 + int(round(a + 2.5)), z0 + int(round(b + 2.5)), dy, col))
    return out


# ---------------------------------------------------------------- OSM: the sites, what blocks their ground

def is_site(t):
    from ways import underground
    return t.get("landuse") == "construction" and not underground(t)


def blockers(osm):
    """the shapes (region cells) OSM maps that a prop must not stand on: buildings, ways, rails, water, trees"""
    from ways import underground, way_width
    out = []
    for _, _, t, g_ in osm.areas:
        if is_site(t):
            continue
        if "building" in t or "building:part" in t:
            out.append(g_.buffer(BUILDING_GAP))
        elif t.get("natural") == "water" or "waterway" in t or t.get("landuse") in ("basin", "reservoir") \
                or "area:highway" in t or t.get("highway") or t.get("railway") in ("platform",):
            out.append(g_.buffer(1))
    for _, t, line in osm.lines:
        if underground(t):
            continue
        if "highway" in t:
            out.append(line.buffer(max(way_width(t), 2) / 2 + 1, cap_style="flat"))
        elif t.get("railway") in ("rail", "tram", "light_rail", "narrow_gauge", "construction", "disused"):
            out.append(line.buffer(2.5, cap_style="flat"))
        elif "waterway" in t:
            out.append(line.buffer(3, cap_style="flat"))
        elif t.get("barrier") in ("wall", "retaining_wall", "fence"):
            out.append(line.buffer(1, cap_style="flat"))
    for _, t, p in osm.nodes:
        if t.get("natural") == "tree" or t.get("highway") == "street_lamp" or t.get("power") in ("pole", "tower"):
            out.append(p.buffer(2.5))
    return out


def plan_sites(osm, C0, R0):
    """[(site id, its outline in region cells, its area, its props)] for every site of osm; C0, R0: the region's
    corner in the project grid (osm's geometries are in region cells)"""
    import rasterio.features
    from affine import Affine
    from shapely.strtree import STRtree
    from shapely.affinity import translate
    blk = blockers(osm)
    tree = STRtree(blk) if blk else None
    out = []
    for oid, typ, t, g_ in osm.areas:
        if not is_site(t):
            continue
        a, b, c, d = g_.bounds
        x0, z0 = int(math.floor(a + C0)) - 2, int(math.floor(b + R0)) - 2
        x1, z1 = int(math.ceil(c + C0)) + 2, int(math.ceil(d + R0)) + 2
        shape_ = (z1 - z0, x1 - x0)
        tr = Affine.translation(x0 - C0, z0 - R0)
        inside = rasterio.features.rasterize([(g_, 1)], out_shape=shape_, transform=tr, dtype=np.uint8) > 0
        near = [blk[i] for i in tree.query(g_)] if tree is not None else []
        blocked = rasterio.features.rasterize([(s, 1) for s in near], out_shape=shape_, transform=tr, fill=0,
                                              dtype=np.uint8) > 0 if near else np.zeros(shape_, bool)
        out.append((f"{typ[0]}{oid}", translate(g_, C0, R0), float(g_.area), plan(inside, blocked, x0, z0, g_.area)))
    return out


def build(vol, g, pal, osm, bmask, note):
    """every site whose box lies wholly in the region: its props stood on the ground (the column over a footprint
    cleared first, the footprint levelled with FILL up to its highest cell), the jib and what hangs off it only into
    empty voxels"""
    from aoi import C0, R0
    Hv, D, W = vol.shape
    ids = {k: pal(*v) for k, v in COLOURS.items()}
    n = dict(sites=0, crane=0, excavator=0, container=0, pile=0, on_building=0, skipped=0)
    for sid, geom, area, props in plan_sites(osm, C0, R0):
        a, b, c, d = geom.bounds
        if a - C0 < 0 or b - R0 < 0 or c - C0 > W or d - R0 > D:
            n["skipped"] += 1  # (part of it beyond the region: the regions that hold it whole build it)
            continue
        n["sites"] += 1
        for p in props:
            vox, foot = voxels(p)
            cells = [(z - R0, x - C0) for x, z in foot if 0 <= z - R0 < D and 0 <= x - C0 < W]
            if not cells:
                continue
            rr, cc = np.array(cells).T
            base = int(g[rr, cc].max())
            if p["kind"] == "crane" and base + p["H"] + 7 > Hv:  # (its mast's head under the volume's top)
                p = dict(p, H=(Hv - base - 7) // LAP * LAP)
                if p["H"] < 2 * LAP:
                    continue
                vox, foot = voxels(p)
            n["on_building"] += int(bmask[rr, cc].any())
            for r, c_ in cells:
                vol[int(g[r, c_]):, r, c_] = 0
                vol[int(g[r, c_]):base, r, c_] = ids[FILL]
            low = {(x, z) for x, z in foot}
            for x, z, dy, col in vox:
                r, c_, k = z - R0, x - C0, base + dy
                if not (0 <= r < D and 0 <= c_ < W and 0 <= k < Hv):
                    continue
                if (x, z) in low or vol[k, r, c_] == 0:
                    vol[k, r, c_] = ids[col]
            n[p["kind"]] += 1
    note("building sites:", n)
    return n


# ---------------------------------------------------------------- checks

def climb(vox):
    """whether a walker climbs the crane from the ground to its jib's tip: every step to a 4-neighbour column at most
    1 voxel up (STEP 1.05 m) with 2 voxels of headroom over the soles; [] or what fails"""
    from collections import deque
    occ = {(x, z, dy) for x, z, dy, _ in vox}
    tops = {}
    for x, z, dy in occ:
        tops.setdefault((x, z), []).append(dy)

    def stands(x, z):
        """the soles' heights on a column: over each voxel with two free over it; the ground (0) round the prop"""
        hs = [dy + 1 for dy in tops.get((x, z), []) if (x, z, dy + 1) not in occ and (x, z, dy + 2) not in occ]
        if (x, z, 0) not in occ and (x, z, 1) not in occ:
            hs.append(0)
        return hs
    xs = [x for x, _ in tops]
    zs = [z for _, z in tops]
    start = (min(xs) - 1, min(zs) - 1, 0)
    seen, q = {start}, deque([start])
    while q:
        x, z, h = q.popleft()
        for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, nz = x + dx, z + dz
            if not (min(xs) - 1 <= nx <= max(xs) + 1 and min(zs) - 1 <= nz <= max(zs) + 1):
                continue
            for nh in stands(nx, nz):
                # (up a step: two voxels free over the new soles; down: the body passes over at its height first)
                if nh - h <= 1 and (nx, nz, nh) not in seen \
                        and all((nx, nz, k) not in occ for k in range(nh, max(nh, h) + 2)):
                    seen.add((nx, nz, nh))
                    q.append((nx, nz, nh))
    return seen


def _test():
    fails = []

    def check(name, ok):
        if not ok:
            fails.append(name)

    # the crane climbed: from the ground up the stair to the jib's tip, at every height and heading
    for H in (24, 36, 48):
        for J in (JIB_MIN, 30, JIB_MAX):
            vox = crane_voxels(H, J)
            got = climb(vox)
            tip = (5 + J, 2, H + 2)
            check(f"crane H {H} jib {J}: the jib's tip reached", tip in got)
            check(f"crane H {H} jib {J}: the mast's top tread reached", (5, 2, H + 1) in got)
            for h_ in range(4):
                t = _turn(vox, h_, 0, 0)
                check(f"crane H {H} jib {J} heading {h_}: turned whole", len({v[:3] for v in t}) == len({v[:3] for v in vox}))
    # from afar (the distance levels, tiles.py downsample) the crane keeps its paint: every block of the mast that
    # holds its core, at every offset to the blocks and every heading, in the crane's paint; at 2 m, where a block can
    # hold more of the treads than of the core, in the treads' too, and they a shade of the paint (no darker than 3/4
    # of it, its hue)
    import colorsys
    import tiles
    hsv = {k: colorsys.rgb_to_hsv(*(c / 255 for c in COLOURS[k][0])) for k in ("crane", "tread")}
    check("the treads a shade of the crane's paint", abs(hsv["tread"][0] - hsv["crane"][0]) * 360 < 8
          and hsv["tread"][2] >= 0.75 * hsv["crane"][2] and hsv["tread"][1] >= 0.75 * hsv["crane"][1])
    ids = {k: i + 1 for i, k in enumerate(COLOURS)}
    H, J = 36, 30
    for s in tiles.LOD_LEVELS:
        bad = set()
        for ox in range(s):
            for oz in range(s):
                for h_ in range(4):
                    t = _turn(crane_voxels(H, J), h_, 0, 0)
                    mx, mz = min(v[0] for v in t), min(v[1] for v in t)
                    vol = np.zeros((H + 2 * s + 8, max(v[1] for v in t) - mz + 2 * s, max(v[0] for v in t) - mx + 2 * s),
                                   np.uint16)
                    vol[0] = ids["gravel"]
                    for x, z, dy, col in t:
                        vol[1 + dy, z - mz + oz, x - mx + ox] = ids[col]
                    core = {(x - mx + ox, z - mz + oz) for x, z, dy, col in t if dy == 1 and col == "crane"}
                    lv = tiles.downsample(vol, s)
                    for k in range(-(-3 // s), (H + 1) // s):  # (the blocks wholly over the pad, under the jib)
                        for x, z in core:
                            c = lv[k, z // s, x // s]
                            if c not in (0, ids["crane"]) and not (s == 2 and c == ids["tread"]):
                                bad.add((ox, oz, h_, list(ids)[c - 1]))
        check(f"crane at {s} m: its mast in its paint {sorted(bad)[:4]}", not bad)
    # every tread a step from one beside it, no two cells side by side more than a step apart
    for u in range(6):
        for v in range(6):
            if 2 <= u <= 3 and 2 <= v <= 3:
                continue
            for du, dv in ((1, 0), (0, 1)):
                a, b = u + du, v + dv
                if a > 5 or b > 5 or (2 <= a <= 3 and 2 <= b <= 3):
                    continue
                d = (tread_bucket(a, b) - tread_bucket(u, v)) % LAP
                check(f"treads {u},{v} and {a},{b}: a step apart", d in (0, 1, LAP - 1))

    def site(w, h, blocked_cells=()):
        inside = np.zeros((h + 4, w + 4), bool)
        inside[2:h + 2, 2:w + 2] = True
        blocked = np.zeros(inside.shape, bool)
        for sl in blocked_cells:
            blocked[sl] = True
        return inside, blocked

    def props(ps, kind):
        return [p for p in ps if p["kind"] == kind]

    # the thresholds: a house's plot nothing, a small site a container and a pile, a crane from CRANE m2
    inside, blocked = site(30, 30)
    check("900 m2: nothing", plan(inside, blocked, 0, 0, 900) == [])
    inside, blocked = site(40, 40)
    ps = plan(inside, blocked, 0, 0, 1600)
    check("1600 m2: a container and a pile, no crane", [p["kind"] for p in ps] == ["container", "pile"])
    inside, blocked = site(100, 60, [np.s_[30:34, :], np.s_[5:20, 70:95]])  # a way across, a building
    ps = plan(inside, blocked, 0, 0, 6000)
    check("6000 m2: a crane, a container, an excavator, a pile",
          sorted(p["kind"] for p in ps) == ["container", "crane", "excavator", "pile"])
    # every footprint on the site's free ground, none on another
    site_ = ndimage.binary_erosion(inside, iterations=EDGE)
    used = np.zeros(inside.shape, int)
    for p in ps:
        _, foot = voxels(p)
        for x, z in foot:
            check(f"{p['kind']} at {x},{z}: on free ground", site_[z, x] and not blocked[z, x])
            used[z, x] += 1
    check("no two props on one cell", used.max() <= 1)
    # the same in the project grid wherever the site's box starts (a region's corner), and the same run twice
    ps2 = plan(inside, blocked, 1000, -512, 6000)
    check("moved with its box", [(p["x"] - 1000, p["z"] + 512, p["heading"]) for p in ps2]
          == [(p["x"], p["z"], p["heading"]) for p in ps])
    check("the same twice", plan(inside, blocked, 0, 0, 6000) == ps)
    # the jib along the longer run; a crane only where its pad fits
    c = props(ps, "crane")[0]
    check("the jib over the site's long side", c["heading"] in (0, 2))
    inside, blocked = site(100, 60, [np.s_[:, ::7]])  # ways every 7 m: no room for a pad 8 x 8
    check("no crane where no pad fits", props(plan(inside, blocked, 0, 0, 6000), "crane") == [])
    # a huge site: two cranes, two excavators, the piles capped
    inside, blocked = site(250, 200)
    ps = plan(inside, blocked, 0, 0, 50000)
    check("50000 m2: two cranes and excavators, four piles, a stacked container",
          (len(props(ps, "crane")), len(props(ps, "excavator")), len(props(ps, "pile"))) == (2, 2, MAX_PILES)
          and props(ps, "container")[0]["stacked"])
    for f in fails:
        print("FAIL", f)
    print("sites.py --test:", "ok" if not fails else f"{len(fails)} failed")
    return 1 if fails else 0


def _count():
    from osm import OSM
    import aoi
    rows = plan_sites(OSM(), aoi.MAP_C0, aoi.MAP_R0)
    tot = {}
    for sid, geom, area, props in sorted(rows, key=lambda r: -r[2]):
        kinds = [p["kind"] + ("x2" if p.get("stacked") else "") for p in props]
        for p in props:
            tot[p["kind"]] = tot.get(p["kind"], 0) + 1
        cr = [f"crane {p['H']} m, jib {p['jib']} m" for p in props if p["kind"] == "crane"]
        c = geom.centroid
        print(f"{sid:>12} {area:8.0f} m2 at {c.x:7.0f},{c.y:6.0f}: {', '.join(kinds) or 'nothing'}"
              + (f" ({'; '.join(cr)})" if cr else ""))
    print(f"{len(rows)} sites:", tot)


if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        sys.exit(_test())
    if sys.argv[1:]:
        raise SystemExit(__doc__)
    _count()
