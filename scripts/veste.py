"""Look at what you build: `node tools/preview.mjs oberhaus` or `niederhaus` (in web/, about a minute) rebuilds only
that castle and puts it from every side and at eye height beside the photographs below (data/cache/preview/NAME/).

Veste Oberhaus and Veste Niederhaus built by hand over the open data (passau.castle): each range on its OSM outline,
its eaves and ridge at LoD2's heights, and what the data cannot give -- roof forms, the towers, the window rhythm, the
painted Fuerstenbau, the stone of the walls -- drawn after photographs. The surface model's fortress (one lumpy mass:
LoD2 has the whole inner castle as one building) goes first. A castle is a row of CASTLES.

A range is a row of a castle's ranges (RANGES, NH_RANGES): which outline, its roof (a hipped roof rising evenly from
every wall, so a square tower gets a pyramid and an octagon a spire), its walls and windows (a window 1 m wide and 2 m
high, a metre into the wall on a face along the grid and flush on one off it, in bays along each straight face,
storeys counted down from the eaves, so a range on the slope gets more of them on its low side; quoins only where
two faces meet at an outer corner). The parts that are no outline of OSM's (the chapel's bell tower, the
round towers of the south wall, Niederhaus' tower stump) stand at places read off the orthophoto (DOP20) and the
surface model (DOM20) in the project grid.

Sources (open): OSM's outlines and names, LoD2's heights, DOP20 for the roof plan and the towers' places. Photographs
on Wikimedia Commons for what the data does not show:
  "2011 - Veste Oberhaus in Passau.jpg" (High Contrast, CC BY 3.0 de): the south front from the town -- the painted
    Fuerstenbau, the Schachnerbau's steep roof, the round towers on the stone wall below, the Achteckturm
  "Passau - Veste Oberhaus.jpg" (Rosa-Maria Rinkl, CC BY-SA 4.0): the same front from the Danube
  "Aerial image of Veste Oberhaus.jpg" (Carsten Steger, CC BY-SA 4.0): the plan from the south-west, the covered wall
    walk down to Niederhaus, the Aussichtsturm
  "Museum Veste Oberhaus - top view.jpg" (Willi Heidelbach, CC BY-SA 3.0): the outer court, its ranges and roofs, the
    chapel's yellow tower with its onion
  "20230214 Veste Oberhaus Torturm 01.jpg" (Flocci Nivis, CC BY 4.0), "Veste Oberhaus, Passau.jpg" (Rosa-Maria
    Rinkl, CC BY-SA 4.0): the gate tower, its pyramid roof and clock
  "Veste Oberhaus Fuerstenbau.jpg" (Jojoo64, CC BY-SA 4.0): the Fuerstenbau's ochre window frames, cornice and quoins
and for Niederhaus:
  "20230214 Veste Niederhaus.jpg" (Flocci Nivis, CC BY 4.0), "Veste Niederhaus Passau 01.jpg" (H.Helmlechner, CC BY-SA
    4.0): the Danube front -- the Hauptbau's steep hipped roof and its red and white shutters in the top storeys only,
    the rubble stump of the tower cut down in 1805 west of it, the south range's stone walls and dormers, the Bergfried
  "Passau GO61 Veste Niederhaus Bergfried.JPG" (Gras-Ober, CC BY-SA 3.0): the Bergfried's pyramid roof and its one
    window a storey, the south range's rubble end under its tiles
  "Passau Veste Niederhaus-03.JPG" (Radler59, CC BY-SA 4.0): the Ilz side from the Anton-Niederleuthner-Brücke, the
    east wing's dormer and chimney
  "Passau, Veste Oberhaus, Blick zur Festung Niederhaus.jpg" (Dguendel, CC BY 3.0): the roofs and chimneys from above
  "Ilzmündung mit Veste Niederhaus und Kirche St. Salvator.jpg" (Rolf Kranz, CC BY-SA 4.0): the point from the Ilz
The stump's outline and height are read off DOM20 (no outline in OSM, nor a building in LoD2).
"""
import math

import numpy as np
from scipy import ndimage

from constants import M_CLASSIC, M_CLOCK, M_GRASS, M_LAMP, M_LEAF, M_ROOF, M_SOLID, M_WINDOW, M_WOOD

# what the fortress is built in and reads: rows r0..r1, columns c0..c1 of the project grid (passau.SET_PIECES)
# the photographs' credits, as the build's note carries them (what each shows: above)
CREDITS = ("Wikimedia Commons: '2011 - Veste Oberhaus in Passau.jpg' (High Contrast, CC BY 3.0 de), "
           "'Passau - Veste Oberhaus.jpg' and 'Veste Oberhaus, Passau.jpg' (Rosa-Maria Rinkl, CC BY-SA 4.0), "
           "'Aerial image of Veste Oberhaus.jpg' (Carsten Steger, CC BY-SA 4.0), "
           "'Museum Veste Oberhaus - top view.jpg' (Willi Heidelbach, CC BY-SA 3.0), "
           "'20230214 Veste Oberhaus Torturm 01.jpg' (Flocci Nivis, CC BY 4.0), "
           "'Veste Oberhaus Fuerstenbau.jpg' (Jojoo64, CC BY-SA 4.0)")
BOX = (130, 520, 2150, 2560)
# OSM's outlines stand a metre north of LoD2's footprints and the surface model here (their best overlap, castle-wide)
SHIFT_ROWS = 1

WHITE = ((238, 236, 228), M_SOLID)  # lime render: plain, the town's facade shader would paint shop windows on it
OCHRE = ((214, 168, 72), M_SOLID)  # the Fuerstenbau's painted frames, cornice and quoins
CHAPEL = ((226, 192, 98), M_CLASSIC)  # the bell tower's yellow
STONE = ((140, 130, 114), M_CLASSIC)  # the rubble walls and towers (CLASSIC: courses in the low part)
STONE_CAP = ((168, 158, 140), M_CLASSIC)  # the walls' copings: lighter stone, red tiles there read as a second roofline
TILE = ((150, 88, 66), M_ROOF)  # weathered plain tiles; the sun and the roof shader brighten it a lot
SHEET = ((132, 146, 138), M_ROOF)  # the Fuerstenbau's sheet roof, green-grey
GLASS = ((52, 62, 62), M_WINDOW)
COPPER = ((104, 142, 126), M_ROOF)
GOLD = ((212, 175, 55), M_SOLID)
CLOCK = ((236, 230, 210), M_CLOCK)
HANDS = ((40, 38, 36), M_SOLID)
ARMS = ((176, 52, 40), M_SOLID)  # the 1499 coat of arms on the Schachnerbau; Niederhaus' shutters' red
LAWN = ((116, 164, 80), M_GRASS)  # the garden on the Niederhaus' stump

# OSM way id -> the range. roof: hip (default) | low (a low sheet roof behind an ochre parapet) | flat (a platform
# with a parapet); win: (bay m, storey m) or None; eave, ridge: m over the outline's median ground where LoD2's merged
# mass gives no answer of its own; wall: WHITE unless said
RANGES = {
    # the outer court (Aeusserer Burghof), from the gate round to the south-west
    678840067: dict(name="Torturm", tower=20, win=(5.0, 5.0), clock=True),
    678840061: dict(win=(3.0, 3.5)),
    678840065: dict(win=(3.0, 3.5)),
    678840066: dict(win=(4.0, 3.4)),
    678840064: dict(win=None),
    115712790: dict(win=(4.0, 3.4)),
    678840084: dict(win=(4.0, 3.4)),
    678840075: dict(win=None),
    115712795: dict(win=(3.6, 3.5), chimneys=3),
    678925844: dict(win=(3.6, 3.5)),
    678925845: dict(name="Schachnerbau", win=(3.4, 3.6), dormers=3, arms=True),
    678925847: dict(name="Trennbachbau", win=(3.8, 3.4), chimneys=2),
    678910657: dict(name="Zeughaus", win=(4.2, 3.4), dormers=4),
    # the inner court
    115712791: dict(name="Tollhaus", win=(3.8, 3.4)),
    678910656: dict(win=(3.0, 3.5)),
    # (its ridge by the photographs: LoD2's top over its outline is the bell tower's)
    115712794: dict(name="Georgskapelle", wall=((236, 232, 220), M_CLASSIC), win=None, ridge=17),
    678910653: dict(win=(3.4, 3.4)),
    678910654: dict(win=(3.4, 3.4)),
    678910655: dict(name="Fuerstenbau", roof="low", win=(4.6, 3.4), painted=True),
    # the outer works
    678890012: dict(name="Generalsgebaeude", win=(4.0, 3.6), chimneys=2),
    678890015: dict(name="Aussichtsturm", roof="flat", win=(4.0, 4.0), lantern=True),
    678899511: dict(name="Tavernengebaeude", win=(4.0, 3.4), chimneys=3),
    112952113: dict(win=(3.5, 3.4)),
    115712788: dict(win=(4.0, 3.4)),
    112952106: dict(name="Achteckturm", win=(4.0, 4.0)),
}
# the chapel's bell tower: square, yellow, an onion over it (x, y: project column, row)
BELL = dict(x=2387.5, y=363.0, half=2, top=21)
# the round towers on the south wall, where its retaining wall (OSM way 115712796) bows round them: (x, y, radius, top
# as m over the ground at the centre; DOP20 and the 2011 photograph)
ROUND = [(2386.5, 384.6, 3.0, 9), (2427.0, 394.0, 3.0, 9), (2438.4, 361.7, 3.0, 8)]

# Veste Niederhaus: OSM's outlines lie on LoD2's footprints here as they are
NH_CREDITS = ("Wikimedia Commons: '20230214 Veste Niederhaus.jpg' (Flocci Nivis, CC BY 4.0), "
              "'Veste Niederhaus Passau 01.jpg' (H.Helmlechner, CC BY-SA 4.0), "
              "'Passau GO61 Veste Niederhaus Bergfried.JPG' (Gras-Ober, CC BY-SA 3.0), "
              "'Passau Veste Niederhaus-03.JPG' (Radler59, CC BY-SA 4.0), "
              "'Passau, Veste Oberhaus, Blick zur Festung Niederhaus.jpg' (Dguendel, CC BY 3.0), "
              "'Ilzmündung mit Veste Niederhaus und Kirche St. Salvator.jpg' (Rolf Kranz, CC BY-SA 4.0)")
# storeys: window rows counted down from the eaves (the Hauptbau stands on the rock: below them it is bare);
# shutters: each window between a red and white shutter
NH_RANGES = {
    112781104: dict(name="Hauptbau", win=(5.5, 3.4), storeys=3, shutters=True, chimneys=2),
    # (its low end against the Bergfried, LoD2's lower roof, a range of its own)
    112781108: dict(name="Ostfluegel", tower=12, win=(3.6, 3.2), dormers=1, chimneys=1),
    112781109: dict(name="Suedtrakt", wall=STONE, win=(4.0, 3.2), dormers=3),
    112781105: dict(name="Bergfried", tower=12, win=(8.0, 3.2), chimneys=1),
}
# the stump of the tower cut down to four storeys in 1805, a part (no outline in OSM, no building in LoD2): rubble
# walls up to its old parapet round a garden on its top (DOM20: the walls' top at ~325 m a.s.l., the lawn 2-4 m under
# it); its outline in the project grid, read off DOM20 west of the Hauptbau (whose outline it leaves to it)
NH_STUMP = dict(outline=[(2583, 528), (2603, 528), (2603, 531), (2600, 538), (2591, 540), (2590, 542), (2583, 542)],
                top=325.0)

CASTLES = dict(
    oberhaus=dict(name="Veste Oberhaus", box=BOX, shift_rows=SHIFT_ROWS, ranges=RANGES, credits=CREDITS,
                  within=((678890012, 678890015),), bell=BELL, round=ROUND),
    niederhaus=dict(name="Veste Niederhaus", box=(495, 605, 2555, 2695), shift_rows=0, ranges=NH_RANGES,
                    credits=NH_CREDITS, within=(), stump=NH_STUMP, round=()),
)


def _pal(pal, spec):
    rgb, mat = spec
    return pal(rgb, mat)


def build(vol, g, pal, osm, lod2, note, castle):
    """vol, g: passau.Project views; lod2: (Z m a.s.l., building id, dtm) over the castle's box, as passau._lod2_abs
    gives them; castle: a row of CASTLES. Returns the columns of the box it changed (bool, the box's shape)"""
    from shapely.affinity import translate
    from ways import cells
    from aoi import C0, R0
    r0, r1, c0, c1 = castle["box"]
    ranges, name = castle["ranges"], castle["name"]
    spec_of = lambda oid: _spec(ranges, oid)  # noqa: E731
    V = vol[:, r0:r1, c0:c1]
    V0 = V.copy()
    G = g[r0:r1, c0:c1].astype(int)
    D, W = G.shape
    Z, B, dtm = (np.asarray(a) for a in lod2)
    off = float(np.median((G - dtm)[B > 0]))
    Zv = np.where(B > 0, Z + off, np.nan)  # LoD2's roofs in voxel z
    ids = {k: _pal(pal, v) for k, v in dict(white=WHITE, ochre=OCHRE, chapel=CHAPEL, stone=STONE, cap=STONE_CAP,
                                            tile=TILE, sheet=SHEET, glass=GLASS, copper=COPPER, gold=GOLD,
                                            clock=CLOCK, hands=HANDS, arms=ARMS, lawn=LAWN).items()}
    # the outlines, in the box's cells
    shapes = {}
    for oid, typ, t, geom in osm.areas:
        if typ == "way" and oid in ranges and "building" in t:
            gg = translate(geom, C0 - c0, R0 - r0 + castle["shift_rows"])
            rr, cc = cells(gg, D, W)
            if len(rr):
                m = np.zeros((D, W), bool)
                m[rr, cc] = True
                shapes[oid] = (gg, m)
    # a tower standing in a range's outline is its own (the Aussichtsturm in the Generalsgebaeude)
    for a, b in castle["within"]:
        if a in shapes and b in shapes:
            shapes[a] = (shapes[a][0].difference(shapes[b][0]), shapes[a][1] & ~shapes[b][1])
    # an outline OSM draws round a tower and the lower range against it (the Torturm): LoD2's tall part is the tower
    for oid in [k for k in shapes if "tower" in ranges[k]]:
        gg, m = shapes[oid]
        core = _tall_part(m, Zv, G, ranges[oid]["tower"])
        if core is not None:
            from shapely.geometry import box as sbox
            rr, cc = np.nonzero(core)
            shapes[oid] = (sbox(cc.min(), rr.min(), cc.max() + 1, rr.max() + 1), core)
            rest = m & ~core
            if rest.sum() >= 20:
                shapes[-oid] = (gg.difference(shapes[oid][0]), rest)
    union = np.zeros((D, W), bool)
    for _, m in shapes.values():
        union |= m
    stump = None
    if castle.get("stump"):
        from shapely.geometry import Polygon
        rr, cc = cells(translate(Polygon(castle["stump"]["outline"]), -c0, -r0), D, W)
        stump = np.zeros((D, W), bool)
        stump[rr, cc] = True
        stump &= ~union
    # (the stump with the ranges: a cell between it and the Hauptbau is a notch of theirs)
    _smooth({**shapes, "stump": (None, stump)} if stump is not None else shapes)
    union = np.logical_or.reduce([m for _, m in shapes.values()] + ([stump] if stump is not None else []))
    keep = np.zeros((D, W), bool)  # the bridges' decks (the gate tower's, over the moat): voxelize.py's, kept
    for _, t, line in osm.lines:
        if t.get("bridge") not in (None, "no"):
            rr, cc = cells(translate(line, C0 - c0, R0 - r0).buffer(3), D, W)
            keep[rr, cc] = True
    n_clear = _clear(V, G, union, keep, pal)
    heights = {}
    # the tall ones last: a range's roof against a tower stops at its wall
    for oid, (gg, m) in sorted(shapes.items(), key=lambda kv: "tower" in spec_of(kv[0]) or "roof" in spec_of(kv[0])):
        spec = spec_of(oid)
        wall = _pal(pal, spec["wall"]) if "wall" in spec else ids["white"]
        heights[oid] = _range(V, G, Zv, m, spec, wall, ids)
    n_win = 0
    for oid, (gg, m) in shapes.items():
        spec = spec_of(oid)
        eave, ridge = heights[oid]
        if spec.get("win"):
            n_win += _windows(V, G, gg, m, eave, spec, ids)
        if spec.get("painted"):
            _quoins(V, G, gg, m, eave, ids["ochre"])
        if spec.get("clock"):
            _clock(V, gg, m, eave, ids)
        if spec.get("arms"):
            _arms(V, gg, m, eave, ids)
        if spec.get("dormers"):
            _dormers(V, m, eave, ridge, spec["dormers"], ids)
        if spec.get("chimneys"):
            _chimneys(V, m, ridge, spec["chimneys"], ids["white"])
        if spec.get("lantern"):
            _lantern(V, m, eave, ids)
    parts = []
    if castle.get("bell"):
        _bell_tower(V, G, ids, r0, c0, castle["bell"])
        parts.append("the bell tower")
    if castle["round"]:
        n_round = sum(_round_tower(V, G, x - c0, y - r0, rad, h, ids) for x, y, rad, h in castle["round"])
        parts.append(f"{n_round} round towers")
    if stump is not None:
        _stump(V, G, stump, int(round(castle["stump"]["top"] + off)), ids)
        parts.append(f"the tower's stump ({int(stump.sum())} cells)")
    for oid, (gg, m) in shapes.items():
        smooth(f"{name}: range {oid}", V, G, gg, m, union, heights[oid][0], (r0, c0))
    note(f"{name}: {len(shapes)} ranges and towers on their outlines ({n_clear} columns of the surface model's "
         f"mass cleared first), {n_win} windows, {', '.join(parts)}; after {castle['credits']}")
    gone = sorted(k for k in ranges if k not in shapes)
    if gone:  # (an outline OSM redrew under a new id, or removed: its range is not built)
        note(f"{name}: WARNING no OSM outline for {gone}")
    return (V != V0).any(axis=0)


def _spec(ranges, oid):
    """a range's row; the low part split off a tower's outline (its id negated) is a plain range"""
    return ranges[oid] if oid > 0 else dict(win=(3.6, 3.4))


def _tall_part(m, Zv, G, over):
    """the cells of m whose LoD2 roof stands `over` m or more over the outline's median ground, as one solid block"""
    gz = np.median(G[m])
    t = m & (np.nan_to_num(Zv, nan=-1e9) - gz >= over)
    t = ndimage.binary_fill_holes(ndimage.binary_opening(t, iterations=1))
    lab, n = ndimage.label(t)
    if n == 0:
        return None
    k = 1 + int(np.argmax(ndimage.sum(t, lab, range(1, n + 1))))
    return lab == k


def _clear(V, G, union, keep_cells, pal):
    """the surface model's buildings round the castle's outlines (it stands ~3 m off them) and in its courts: every
    voxel above the ground but trees and lamps, within 3 m of the outlines and in the hull of each group of them
    (its courts), bridges' decks left as they are"""
    keep = np.array([e[3] in (M_LEAF, M_WOOD, M_LAMP) for e in pal.entries] + [False] * 256)
    lab, n = ndimage.label(ndimage.binary_dilation(union, iterations=2))
    zone = ndimage.binary_dilation(union, iterations=3)
    for k in range(1, n + 1):
        zone |= _hull(lab == k)
    zone &= ~keep_cells
    cnt = 0
    for r, c in zip(*np.nonzero(zone)):
        col = V[:, r, c]
        seg = col[G[r, c]:]
        drop = (seg != 0) & ~keep[seg]
        if drop.any():
            seg[drop] = 0
            cnt += 1
    return cnt


def _hull(m):
    from shapely.geometry import MultiPoint
    from ways import cells
    pts = np.argwhere(m)[:, ::-1] + 0.5
    rr, cc = cells(MultiPoint(pts).convex_hull.buffer(0.5), *m.shape)
    out = m.copy()
    out[rr, cc] = True
    return out


def _range(V, G, Zv, m, spec, wall, ids):
    """walls from each column's ground up to the eaves, the roof over them; returns (eave, ridge) in voxel z"""
    gz = int(np.median(G[m]))
    e = ndimage.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
    edge = m & (e < 1.5)
    ze, zr = Zv[edge], Zv[m]
    if "eave" in spec or not np.isfinite(ze).any():
        eave = gz + spec.get("eave", 6)
    else:
        eave = int(round(np.nanpercentile(ze, 15)))
    if "ridge" in spec or not np.isfinite(zr).any():
        ridge = gz + spec.get("ridge", eave - gz + 4)
    else:
        ridge = int(round(np.nanpercentile(zr, 97)))
    ridge = max(ridge, eave + 1)
    roof = spec.get("roof", "hip")
    em = float(e[m].max())
    for r, c in zip(*np.nonzero(m)):
        col = V[:, r, c]
        g0 = G[r, c]
        if eave <= g0 + 1:
            continue
        col[g0:eave] = wall
        if roof == "hip":
            t = eave + int(round((ridge - eave) * (e[r, c] - 1) / max(em - 1, 1)))
            col[eave:t + 1] = ids["tile"]
        elif roof == "low":  # a low sheet roof behind an ochre cornice and balustrade
            if e[r, c] < 1.5:
                col[eave - 1:eave + 2] = ids["ochre"]
            else:
                t = eave + int(round(min(ridge - eave, 3) * (e[r, c] - 1) / max(em - 1, 1)))
                col[eave:t + 1] = ids["sheet"]
        elif roof == "flat":
            col[eave] = ids["white"]
            if e[r, c] < 1.5:
                col[eave + 1] = ids["white"]
    return eave, ridge


def _n4(m):
    """how many of each cell's four neighbours m holds"""
    p = np.pad(m, 1).astype(np.int8)
    return p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]


def _smooth(shapes):
    """the outlines' cells (shapes: {id: (outline, cells)}, changed in place) without one-cell bumps and notches:
    where a face runs off the grid its cells step evenly, and a jog of OSM's outline or of the rasterizing reads as a
    stray block or a hole in the steps. A notch goes to the range with most cells round it (between two ranges too),
    and so does a bump of one range into another; a bump into the open goes (one wedged in on three sides stays: it
    fills a notch between ranges)"""
    for _ in range(20):
        union = np.zeros(next(iter(shapes.values()))[1].shape, bool)
        for _, m in shapes.values():
            union |= m
        notch = ~union & (_n4(union) >= 3)
        changed = False
        ns = {k: _n4(m) for k, (_, m) in shapes.items()}
        for r, c in zip(*np.nonzero(notch)):
            shapes[max(ns, key=lambda k: ns[k][r, c])][1][r, c] = changed = True
        nu = _n4(union | notch)
        ns = {k: _n4(m) for k, (_, m) in shapes.items()}
        for k, (_, m) in shapes.items():
            for r, c in zip(*np.nonzero(m & (ns[k] <= 1))):
                to = max(ns, key=lambda j: ns[j][r, c])
                if ns[to][r, c] > ns[k][r, c]:
                    shapes[to][1][r, c] = True
                elif nu[r, c] > 2:
                    continue
                m[r, c] = False
                changed = True
        if not changed:
            return
    raise AssertionError("the outlines' bumps and notches do not settle")


def _off_grid(ux, uy):
    """a face that steps across the grid (one along it keeps its windows' reveals: there they read as reveals, on the
    steps as holes)"""
    return min(abs(ux), abs(uy)) > 0.05


def smooth(what, V, G, gg, m, union, eave, at):
    """asserts that a hand-built wall's faces off the grid step evenly (_rough): every set piece that builds walls on
    an outline calls it on each (at: the box's first row and column, for the message)"""
    bad = _rough(V, G, gg, m, union, eave)
    assert not bad, f"{what}: the faces off the grid have one-cell bumps or notches at (z, row, col) " \
                    f"{bad[:5]} (of {len(bad)}), box rows {at[0]}.., cols {at[1]}.."


def _rough(V, G, gg, m, union, eave):
    """the one-cell bumps, notches and holes of the range's walls along its faces off the grid, from a metre over
    each column's ground to under the eaves (union: every range's cells, a notch between two is one too; eave: a
    height, or one per column of the box): [(z, r, c)]"""
    from shapely.geometry import LineString, Point
    segs = []
    for poly in [gg] if gg.geom_type == "Polygon" else list(gg.geoms):  # (a courtyard's walls too)
        poly = poly.simplify(1.2)
        for ring in [poly.exterior, *poly.interiors]:
            cs = list(ring.coords)
            segs += [(LineString([a, b]), _off_grid((b[0] - a[0]) / L, (b[1] - a[1]) / L))
                     for a, b in zip(cs, cs[1:]) if (L := math.hypot(b[0] - a[0], b[1] - a[1])) > 0]
    band = ndimage.binary_dilation(m) & ~ndimage.binary_erosion(m)
    D, W = m.shape
    bad = []
    for r, c in zip(*np.nonzero(band)):
        p = Point(c + 0.5, r + 0.5)
        if not min(segs, key=lambda s: s[0].distance(p))[1]:
            continue
        for z in range(int(G[r, c]) + 1, int(eave[r, c] if np.ndim(eave) else eave) - 1):
            nb = [(V[z, rr, cc] != 0, bool(union[rr, cc]))
                  for rr, cc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)) if 0 <= rr < D and 0 <= cc < W]
            own = sum(s and o for s, o in nb)  # (the rock is no range's step)
            if V[z, r, c] != 0:
                if m[r, c] and own <= 1 and sum(not s for s, _ in nb) >= 3:
                    bad.append((z, int(r), int(c)))
            # (a window's reveal is a hole in the range's own cells; over another range's lower eaves is its roof)
            elif m[r, c] or (not union[r, c] and own >= 3):
                bad.append((z, int(r), int(c)))
    return bad


def _faces(gg, min_len=5.0):
    """each straight outer face of the outline: (start point, unit along, unit inward normal, length)"""
    from shapely.geometry import Point
    poly = gg if gg.geom_type == "Polygon" else max(gg.geoms, key=lambda p: p.area)
    poly = poly.simplify(1.2)
    xs, ys = poly.exterior.coords.xy
    pts = list(zip(xs, ys))
    out = []
    for k in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[k], pts[k + 1]
        L = math.hypot(x1 - x0, y1 - y0)
        if L < min_len:
            continue
        ux, uy = (x1 - x0) / L, (y1 - y0) / L
        nx, ny = -uy, ux
        if not poly.contains(Point((x0 + x1) / 2 + nx * 1.5, (y0 + y1) / 2 + ny * 1.5)):
            nx, ny = -nx, -ny
        out.append(((x0, y0), (ux, uy), (nx, ny), L))
    return out


def _wall_cell(m, x, y, nx, ny):
    """the outermost cell of the outline at (x, y) along the inward normal: (r, c, the cell behind it where a window
    may be set a metre into it, the cell in front). Every set piece's windows and recesses go into that cell, so this
    decides for all of them: only on a face along the grid and between two cells of the same straight wall. On a face
    off the grid the viewer joins the steps' outer corners into one slanted wall (chamfer.ts), and a reveal there is a
    hole in the steps it cannot join; beside a corner or a step it would leave that cell standing alone"""
    D, W = m.shape
    f = lambda o: (int(math.floor(y + ny * o)), int(math.floor(x + nx * o)))  # noqa: E731
    ok = lambda rc: 0 <= rc[0] < D and 0 <= rc[1] < W  # noqa: E731
    straight = lambda rc: ok(rc) and m[rc] and sum(  # noqa: E731
        ok(q) and m[q] for q in ((rc[0] - 1, rc[1]), (rc[0] + 1, rc[1]), (rc[0], rc[1] - 1), (rc[0], rc[1] + 1))) >= 3
    for o in np.arange(-1.5, 2.6, 0.5):
        rc = f(o)
        if ok(rc) and m[rc]:
            inner, front = f(o + 1), f(o - 1)
            dr, dc = int(round(nx)), int(round(-ny))  # (along the face)
            if not (ok(inner) and m[inner]) or _off_grid(-ny, nx) or not (
                    straight((rc[0] - dr, rc[1] - dc)) and straight((rc[0] + dr, rc[1] + dc))):
                inner = None
            return rc[0], rc[1], inner, front if ok(front) and front != rc else None
    return None


def _open(V, front, z):
    """open air in front of a wall voxel (not a neighbour's wall or roof)"""
    return front is None or V[z, front[0], front[1]] == 0


def _windows(V, G, gg, m, eave, spec, ids):
    """windows 1 m wide and 2 m high in bays along each straight face, a metre into the wall (flush on a face off the
    grid, a reveal there would be a hole in its steps), storeys counted down from the eaves (as many as fit, or
    `storeys`); on the Fuerstenbau (painted) an ochre sill and lintel to each; with shutters a red one beside each,
    high on the left and low on the right (the red and white chevrons of Niederhaus)"""
    bay, storey = spec["win"]
    painted = spec.get("painted")
    n_storeys = spec.get("storeys", 99)
    n = 0
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg):
        nb = int((L - 3.0) // bay) + 1
        if nb < 1:
            continue
        span = (nb - 1) * bay
        for i in range(nb):
            t = L / 2 - span / 2 + i * bay
            hit = _wall_cell(m, x0 + ux * t, y0 + uy * t, nx, ny)
            if hit is None:
                continue
            r, c, inner, front = hit
            g0 = G[r, c]
            k = 0
            while True:
                zt = eave - 2 - int(round(k * storey))  # the window's top voxel
                k += 1
                if zt - 1 < g0 + 1 or k > n_storeys:
                    break
                if not (_open(V, front, zt - 1) and _open(V, front, zt)):
                    continue
                if inner is not None:  # set a metre in: the reveal's shadow reads from afar
                    V[zt - 1:zt + 1, r, c] = 0
                    V[zt - 1:zt + 1, inner[0], inner[1]] = ids["glass"]
                else:
                    V[zt - 1:zt + 1, r, c] = ids["glass"]
                if painted:
                    V[zt - 2, r, c] = ids["ochre"]
                    if zt + 1 < eave - 1:
                        V[zt + 1, r, c] = ids["ochre"]
                if spec.get("shutters"):
                    for side, z in ((-1, zt), (1, zt - 1)):
                        s = _wall_cell(m, x0 + ux * (t + side), y0 + uy * (t + side), nx, ny)
                        if s is not None and V[z, s[0], s[1]] == ids["white"] and _open(V, s[3], z):
                            V[z, s[0], s[1]] = ids["arms"]
                n += 1
    return n


def _quoins(V, G, gg, m, eave, ochre):
    """the painted corner stones: every other metre up each outer corner, in the corner's outermost cell"""
    for r, c in _outer_corners(gg, m):
        for z in range(G[r, c] + 1, eave - 1):
            if (z - G[r, c]) % 2 == 0:
                V[z, r, c] = ochre


def _outer_corners(gg, m):
    """the outermost cell of each outer corner of the outline where two faces meet: not on a step of the wall a short
    edge makes, nor in an inner corner, nor at a bend of a face (a quoin or pilaster there is a stripe down the
    middle of a wall): [(r, c)]"""
    from shapely.geometry import Point
    poly = gg if gg.geom_type == "Polygon" else max(gg.geoms, key=lambda p: p.area)
    poly = poly.simplify(1.2)
    D, W = m.shape
    n4 = _n4(m)
    pts = list(poly.exterior.coords)[:-1]
    out = []
    for k, (x, y) in enumerate(pts):
        (xa, ya), (xb, yb) = pts[k - 1], pts[(k + 1) % len(pts)]
        la, lb = math.hypot(xa - x, ya - y), math.hypot(xb - x, yb - y)
        if min(la, lb) < 5.0:  # (_faces' shortest face)
            continue
        ua, ub = ((xa - x) / la, (ya - y) / la), ((xb - x) / lb, (yb - y) / lb)
        if ua[0] * ub[0] + ua[1] * ub[1] < -0.7:  # all but straight on: no corner
            continue
        if not poly.contains(Point(x + (ua[0] + ub[0]) * 0.5, y + (ua[1] + ub[1]) * 0.5)):
            continue  # an inner corner
        cand = [(int(math.floor(y)) + dr, int(math.floor(x)) + dc) for dr in (-1, 0) for dc in (-1, 0)]
        cand = [(r, c) for r, c in cand if 0 <= r < D and 0 <= c < W and m[r, c]]
        if cand:
            out.append(min(cand, key=lambda rc: n4[rc]))
    return out


def _face_toward(gg, want):
    """the longest straight outer face whose outward normal points most along `want` (dx east, dy south)"""
    best = None
    for f in _faces(gg, 4.0):
        (_, _), _, (nx, ny), L = f
        s = -(nx * want[0] + ny * want[1])
        if s > 0.7 and (best is None or L > best[3]):
            best = f
    return best


def _clock(V, gg, m, eave, ids):
    """a clock face 3 m across under the eaves of the gate tower's outer and court faces"""
    for want in ((0, -1), (0, 1), (1, 0), (-1, 0)):
        f = _face_toward(gg, want)
        if f is None:
            continue
        (x0, y0), (ux, uy), (nx, ny), L = f
        for s in (-1, 0, 1):
            x, y = x0 + ux * (L / 2 + s), y0 + uy * (L / 2 + s)
            hit = _wall_cell(m, x, y, nx, ny)
            if hit is None:
                continue
            r, c, _, _ = hit
            for dz in (-1, 0, 1):
                z = eave - 4 + dz
                V[z, r, c] = ids["hands"] if (s == 0 and dz == 0) else ids["clock"]


def _arms(V, gg, m, eave, ids):
    """the coat of arms and the year 1499 painted on the Schachnerbau's south face: a red field in an ochre frame"""
    f = _face_toward(gg, (0, 1))
    if f is None:
        return
    (x0, y0), (ux, uy), (nx, ny), L = f
    for s in range(-2, 3):
        x, y = x0 + ux * (L / 2 + s), y0 + uy * (L / 2 + s)
        hit = _wall_cell(m, x, y, nx, ny)
        if hit is None:
            continue
        r, c, _, _ = hit
        for z in range(eave - 9, eave - 3):
            frame = abs(s) == 2 or z in (eave - 9, eave - 4)
            V[z, r, c] = ids["ochre"] if frame else ids["arms"]


def _dormers(V, m, eave, ridge, n, ids):
    """n small dormers along the roof's long axis, on both slopes, a third of the way up"""
    rr, cc = np.nonzero(m)
    if len(rr) < 20:
        return
    pts = np.c_[cc + 0.5, rr + 0.5]
    mu = pts.mean(0)
    w, v = np.linalg.eigh(np.cov((pts - mu).T))
    ax, cr = v[:, 1], v[:, 0]
    s = (pts - mu) @ ax
    t = (pts - mu) @ cr
    half = (t.max() - t.min()) / 2
    z = eave + max(1, int((ridge - eave) * 0.3))
    for i in range(n):
        u = s.min() + (s.max() - s.min()) * (i + 1) / (n + 1)
        for side in (-1, 1):
            for du in (-1, 0, 1):
                p = mu + ax * (u + du) + cr * side * (half * 0.55)
                c, r = int(p[0]), int(p[1])
                if 0 <= r < m.shape[0] and 0 <= c < m.shape[1] and m[r, c]:
                    q = mu + ax * (u + du) + cr * side * (half * 0.55 + 1)
                    rq, cq = int(q[1]), int(q[0])
                    V[z:z + 2, r, c] = ids["white"]
                    V[z + 2, r, c] = ids["tile"]
                    if du == 0 and 0 <= rq < m.shape[0] and 0 <= cq < m.shape[1]:
                        V[z, rq, cq] = ids["glass"]


def _chimneys(V, m, ridge, n, white):
    rr, cc = np.nonzero(m)
    if len(rr) < 20:
        return
    e = ndimage.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
    ridge_cells = np.argwhere(e >= e.max() - 1.5)
    order = np.argsort(ridge_cells[:, 0] * 1000 + ridge_cells[:, 1])
    ridge_cells = ridge_cells[order]
    for i in range(n):
        r, c = ridge_cells[int((i + 0.5) * len(ridge_cells) / n)]
        nz = np.nonzero(V[:, r, c])[0]
        top = int(nz[-1]) + 1 if len(nz) else ridge
        V[top - 1:top + 2, r, c] = white


def _lantern(V, m, eave, ids):
    """the viewing tower's top: round, white, windows all round it, under a flat grey cap"""
    rr, cc = np.nonzero(m)
    y, x = rr.mean() + 0.5, cc.mean() + 0.5
    for r in range(int(y) - 4, int(y) + 5):
        for c in range(int(x) - 4, int(x) + 5):
            d = math.hypot(r + 0.5 - y, c + 0.5 - x)
            if d > 3.2:
                continue
            V[eave + 1:eave + 5, r, c] = ids["white"]
            if d > 2.2 and (r + c) % 2 == 0:
                V[eave + 2:eave + 4, r, c] = ids["glass"]
            V[eave + 5, r, c] = ids["sheet"]
            if d < 1.0:
                V[eave + 6:eave + 8, r, c] = ids["sheet"]


def _bell_tower(V, G, ids, r0, c0, bell):
    """the Georgskapelle's bell tower: yellow, square, an onion of copper, a lantern and a gold cross"""
    x, y, h = bell["x"] - c0, bell["y"] - r0, bell["half"]
    gz = int(G[int(y), int(x)])
    top = gz + bell["top"]
    for r in range(int(y) - h, int(y) + h):
        for c in range(int(x) - h, int(x) + h):
            V[G[r, c]:top, r, c] = ids["chapel"]
            V[top, r, c] = ids["chapel"]
            if top - 4 > G[r, c] and (r in (int(y) - h, int(y) + h - 1)) != (c in (int(x) - h, int(x) + h - 1)):
                if (r - int(y) + h) in (1, 2) or (c - int(x) + h) in (1, 2):
                    V[top - 4:top - 2, r, c] = ids["glass"]  # the bell openings
    # the onion: a bulb wider than the tower's half, pinched to a neck
    cx, cy = int(x), int(y)
    prof = [1.6, 2.4, 2.6, 2.3, 1.6, 0.9, 0.6]
    for k, rad in enumerate(prof):
        z = top + 1 + k
        for r in range(cy - 3, cy + 3):
            for c in range(cx - 3, cx + 3):
                if math.hypot(r + 0.5 - cy, c + 0.5 - cx) <= rad:
                    V[z, r, c] = ids["copper"]
    zl = top + 1 + len(prof)
    V[zl:zl + 2, cy - 1:cy + 1, cx - 1:cx + 1] = ids["copper"]
    V[zl + 2:zl + 4, cy, cx] = ids["gold"]


def _round_tower(V, G, x, y, rad, h, ids):
    """a round tower of rubble stone, its top a crenellated ring round an open platform"""
    gz = int(G[int(y), int(x)])
    top = gz + h
    n = 0
    for r in range(int(y - rad) - 1, int(y + rad) + 2):
        for c in range(int(x - rad) - 1, int(x + rad) + 2):
            d = math.hypot(r + 0.5 - y, c + 0.5 - x)
            if d > rad:
                continue
            g0 = int(G[r, c])
            if top <= g0:
                continue
            V[g0:top, r, c] = ids["stone"]
            if d > rad - 1.0:
                V[top, r, c] = ids["cap"]
                ang = math.atan2(r + 0.5 - y, c + 0.5 - x)
                if int((ang + math.pi) * rad / 1.0) % 2 == 0:
                    V[top + 1, r, c] = ids["cap"]
            n += 1
    return 1 if n else 0


def _stump(V, G, m, top, ids):
    """a tower cut down to a terrace: rubble walls from each column's ground up to `top` round its edge, a parapet of
    the lighter stone on them, and inside a garden a metre under the parapet's foot on the walls' masonry"""
    e = ndimage.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
    for r, c in zip(*np.nonzero(m)):
        g0 = int(G[r, c])
        if top <= g0 + 1:
            continue
        col = V[:, r, c]
        if e[r, c] < 1.5:
            col[g0:top] = ids["stone"]
            col[top] = ids["cap"]
        else:
            col[g0:top - 2] = ids["stone"]
            col[top - 2] = ids["lawn"]
