"""The Universität Passau's campus on the Inn built by hand over the open data (passau.campus), as the castles
(veste.py), the dams (dams.py) and the station (station.py) are: the outlines OSM's, the heights LoD2's at build time,
what the data cannot give drawn after photographs. A part of the campus is a row of PLACES (two: the campus spans two
regions' cores, and a set piece must lie whole in each region that builds it).

The campus of the 1980s and 90s (Werner Fauser's plan) between the Innstraße and the Inn: rendered blocks under
shallow zinc roofs. Each stands on its OSM outline, its roof LoD2's own surface cell by cell (the skillions and pitches
of its many mapped parts: a 3 x 3 median of LoD2's heights, the roof a voxel of grey zinc, the edge a dark coping), the
walls in its render: cream for most, coral for the Audimax and the Studierendenhaus (the Mensa), terracotta for the
Philosophicum, the IT-Zentrum grey panels between bands of glass. Windows drawn on every straight face, a row a
storey, by the photographs: large dark-green framed windows on the cream blocks, the Philosophicum's narrow ones under
a row of round windows (2 x 2 m: a voxel ring would not read) and its ivy-grown ground storey, the Informatik's small
round windows under its eaves, the Audimax's tall slits, the Mensa's glass dining hall along its ground floor, the
library's glass top storey. A way mapped through an outline on the ground floor (the IT-Zentrum's covered paths)
keeps 3 m of headroom.

Nikolakloster, the Augustinian canons' house of the 17th century (the university's since 1978): its roof stays the
pipeline's (LoD2's planes, drawn smooth: a voxel stair would be the worse roof), and so do its walls' storeys of
framed windows (the shader's: drawn as voxels they read worse on its slanted fronts); the walls take its cream render,
and its baroque portal stands on its south front. The Innsteg-Aula (the Exerzierhaus of 1891, the garrison's): red
brick on a granite plinth, tall round-headed windows a metre in, a lighter brick frieze under its eaves, a slate-grey
roof.

Sources (open): OSM's outlines, parts and tags, LoD2's heights. Photographs on Wikimedia Commons:
  "Universitaet Passau 01.jpg" to "15.jpg" (Aconcagua, CC BY-SA 3.0): Nikolakloster's fronts, the Philosophicum's
    terracotta, round windows and ivy, the cream blocks' framed windows and zinc roofs, the Audimax's coral street
    front and slits, the Mensa's glass hall, the IT-Zentrum's panels and glass
  "Passau GO79 Universität.JPG", "Passau GO80 Universität.JPG" (Gras-Ober, CC BY-SA 3.0): the Philosophicum and
    Nikolakloster from the Innstraße, the portal
  "Ehemaliges Exerzierhaus Passau.JPG" (Konrad Lackerbeck, CC0), "Universität Passau - Innpromenade.jpg" (Mr
    Thinktank, CC BY 2.0): the Innsteg-Aula's brick, windows and plinth
  "UP FMI.jpg", "UP Mensa.jpg", "UP NKN.jpg", "UP ZB und WIWI.jpg", "St Nikolakloster Passau.jpg" (Kurt Seebauer,
    CC BY-SA 3.0): the Informatik's round windows, the Philosophicum, the library's glass storey, Nikolakloster's roof
  "Audimax Uni Passau vom Campus.JPG", "Nordosteingang FIM Uni Passau.JPG" (Tobias K., CC0): the Audimax, the
    Informatik
"""
import math

import numpy as np
from scipy import ndimage

from constants import M_CLASSIC, M_GLASS, M_LAMP, M_LEAF, M_ROOF, M_SOLID, M_TENEMENT, M_WALL, M_WOOD
from station import _clear, _edt
from veste import GLASS, _pal, _smooth, _wall_cell, smooth

CREDITS = dict(
    campus=("Wikimedia Commons: 'Universitaet Passau 01.jpg' to '15.jpg' (Aconcagua, CC BY-SA 3.0), 'UP FMI.jpg', "
            "'UP Mensa.jpg', 'UP ZB und WIWI.jpg' (Kurt Seebauer, CC BY-SA 3.0), 'Audimax Uni Passau vom Campus.JPG', "
            "'Nordosteingang FIM Uni Passau.JPG' (Tobias K., CC0)"),
    nikola=("Wikimedia Commons: 'Universitaet Passau 05.jpg' to '12.jpg' (Aconcagua, CC BY-SA 3.0), 'Passau GO79 "
            "Universität.JPG', 'Passau GO80 Universität.JPG' (Gras-Ober, CC BY-SA 3.0), 'Ehemaliges Exerzierhaus "
            "Passau.JPG' (Konrad Lackerbeck, CC0), 'Universität Passau - Innpromenade.jpg' (Mr Thinktank, CC BY 2.0), "
            "'UP NKN.jpg', 'St Nikolakloster Passau.jpg' (Kurt Seebauer, CC BY-SA 3.0)"),
)

CREAM = ((226, 216, 192), M_SOLID)  # the campus' render (plain: its windows are drawn, not the shader's storeys)
CORAL = ((216, 136, 124), M_SOLID)  # the Audimax's and the Mensa's
TERRA = ((192, 100, 76), M_SOLID)  # the Philosophicum's
PANEL = ((116, 118, 120), M_SOLID)  # the IT-Zentrum's grey panels
ZINC = ((116, 122, 126), M_ROOF)  # the standing-seam roofs
COPING = ((72, 76, 80), M_SOLID)  # their dark edge
PANE = ((44, 64, 56), GLASS[1])  # the dark-green framed windows
HALL = ((150, 176, 172), M_GLASS)  # glass storeys and halls (the shader's mullions and floors)
IVY = ((76, 104, 50), M_SOLID)  # the Philosophicum's ivy (not M_LEAF: that is foliage, kept and counted as trees)
NKWALL = (228, 224, 204)  # Nikolakloster's render (in its walls' own materials)
FRAME = ((150, 140, 124), M_SOLID)  # the portal's stone
DOOR = ((84, 64, 48), M_SOLID)
BRICK = ((156, 76, 56), M_SOLID)  # the Innsteg-Aula's
BRICK2 = ((184, 104, 80), M_SOLID)  # its frieze
GRANITE = ((150, 146, 138), M_SOLID)
SLATE = ((88, 90, 96), M_ROOF)

# a block's look: wall, roof and coping; windows (bay m apart along a face, w x h m, a row a storey of `storey` m from
# the ground, the first `sill` m over the floor); options: `port` a row of 2 x 2 round windows under the eaves (and no
# other windows in the top storey), `slit` tall slits (the windows `slit` storeys high), `hall` a glass band from the
# ground `hall` m high, `crown` the top storey a glass band, `bands` glass bands round every storey (no windows),
# `ivy` the ground storey ivy-grown, `deep` the windows a metre in
MODERN = dict(wall="cream", roof="zinc", rim="coping", bay=3.2, w=2, h=2, storey=3.6, sill=1.0)
PLACES = dict(
    campus=dict(
        name="Universität Passau, the campus on the Inn",
        box=(1327, 1822, 831, 1256),  # rows r0..r1, columns c0..c1 of the project grid (passau.SET_PIECES)
        blocks=(
            ("way", 25031284, "Wirtschaftswissenschaften", dict(MODERN)),
            ("way", 8107033, "Zentralbibliothek", dict(MODERN, crown=True)),
            ("way", 8107030, "Studierendenhaus", dict(MODERN, wall="coral", hall=4)),
            ("way", 8106971, "Audimax", dict(MODERN, wall="coral", w=1, slit=2, bay=2.4)),
            ("way", 22959397, "Informatik und Mathematik", dict(MODERN, port=True)),
            ("way", 188748831, "Zentrum für Medien und Kommunikation", dict(MODERN, crown=True)),
            ("way", 23823337, "Juridicum", dict(MODERN)),
            ("way", 23823334, "Verwaltung", dict(MODERN, bay=2.8)),
            ("relation", 34213, "IT-Zentrum", dict(MODERN, wall="panel", bands=True)),
        ),
    ),
    nikola=dict(
        name="Universität Passau, Nikolakloster, the Philosophicum and the Innsteg-Aula",
        box=(1092, 1362, 1276, 1496),
        blocks=(
            ("way", 8107032, "Philosophicum", dict(MODERN, wall="terra", w=1, bay=2.4, port=True, ivy=3)),
            ("way", 8106960, "Innsteg-Aula", dict(wall="brick", roof="slate", rim="brick2", bay=3.4, w=1, h=3,
                                                   storey=8.0, sill=1.6, deep=True, plinth=1, frieze=True)),
        ),
        # (its roof and the shader's facade kept: its walls' materials given its render)
        cloister=("relation", 15228, dict(recolour=(M_WALL, M_TENEMENT, M_CLASSIC, M_SOLID))),
    ),
)


def build(vol, g, pal, osm, lod2, note, k):
    """vol, g: passau.Project views; lod2: (Z m a.s.l., building id, dtm) over the place's box, as passau._lod2_abs
    gives them; k: a key of PLACES. Returns the columns of the box whose roof it built (bool, the box's shape): not
    Nikolakloster's, whose roof is still LoD2's planes"""
    from aoi import C0, R0
    import passau
    place = PLACES[k]
    r0, r1, c0, c1 = place["box"]
    V = vol[:, r0:r1, c0:c1]
    G = g[r0:r1, c0:c1].astype(int)
    D, W = G.shape
    Z, B, dtm = (np.asarray(a) for a in lod2)
    ways = np.zeros((D, W), bool)
    if passau._WAYS[0] is not None:
        ways = np.asarray(passau._WAYS[0][r0:r1, c0:c1])
    ids = {n: _pal(pal, v) for n, v in dict(
        cream=CREAM, coral=CORAL, terra=TERRA, panel=PANEL, zinc=ZINC, coping=COPING, pane=PANE, hall=HALL, ivy=IVY,
        frame=FRAME, door=DOOR, brick=BRICK, brick2=BRICK2,
        granite=GRANITE, slate=SLATE).items()}
    mats = np.array([e[3] for e in pal.entries] + [0] * 256)
    ctx = dict(pal=pal, V=V, G=G, Z=Z, B=B, off=float(np.median(G - dtm)), ids=ids, mats=mats, ways=ways, D=D, W=W,
               keep=np.isin(mats, (M_LEAF, M_WOOD, M_LAMP)), dx=C0 - c0, dy=R0 - r0, at=(r0, c0))
    mine = {b[:2] for b in place["blocks"]} | ({place["cloister"][:2]} if "cloister" in place else set())
    others = _others(osm, ctx, mine)
    bridges = _bridges(osm, ctx)
    ctx["ground_ways"] = _ground_ways(osm, ctx)
    V0 = V.copy()
    out = []
    for typ, oid, name, st in place["blocks"]:
        s = _shape(osm, ctx, typ, oid)
        if s is None:
            out.append(f"WARNING no OSM outline for {name} ({typ} {oid})")
            continue
        gg, m = s
        out.append(f"{name} ({_block(ctx, gg, m & ~others, st, others | bridges)})")
    roofs = (V != V0).any(axis=0)  # (the blocks' columns and the ring cleared round them)
    if "cloister" in place:
        typ, oid, st = place["cloister"]
        s = _shape(osm, ctx, typ, oid)
        out.append("WARNING no OSM outline for Nikolakloster" if s is None else _cloister(ctx, *s, st, others))
    note(f"{place['name']}: " + "; ".join(out) + f"; after {CREDITS[k]}")
    return roofs


def _shape(osm, ctx, typ, oid):
    """(geometry in the box's cells, mask) of an OSM way's or relation's outline, or None"""
    from shapely.affinity import translate
    from ways import cells
    for i, ty, t, geom in osm.areas:
        if ty == typ and i == oid:
            gg = translate(geom, ctx["dx"], ctx["dy"])
            m = np.zeros((ctx["D"], ctx["W"]), bool)
            m[cells(gg, ctx["D"], ctx["W"])] = True
            return gg, m
    return None


def _others(osm, ctx, mine):
    """the cells of the box's other buildings (OSM's buildings and parts, but a part within one of `mine`)"""
    from shapely.affinity import translate
    from ways import cells
    D, W, dx, dy = ctx["D"], ctx["W"], ctx["dx"], ctx["dy"]
    own = [geom.buffer(0.5) for i, typ, t, geom in osm.areas if (typ, i) in mine]
    m = np.zeros((D, W), bool)
    for i, typ, t, geom in osm.areas:
        if not (t.get("building") or t.get("building:part")) or (typ, i) in mine:
            continue
        x0, y0, x1, y1 = geom.bounds
        if x1 + dx < 0 or x0 + dx > W or y1 + dy < 0 or y0 + dy > D:
            continue
        if t.get("building:part") and any(o.contains(geom.representative_point()) for o in own):
            continue
        m[cells(translate(geom, dx, dy), D, W)] = True
    return m


def _bridges(osm, ctx):
    """the cells under the mapped bridges (the footbridges over the Innstraße and the campus' brook), 2 m wider:
    what is cleared round a block leaves them standing"""
    from shapely.affinity import translate
    from ways import cells, way_width
    D, W, dx, dy = ctx["D"], ctx["W"], ctx["dx"], ctx["dy"]
    m = np.zeros((D, W), bool)
    for _, t, line in osm.lines:
        if not t.get("highway") or t.get("bridge") in (None, "no"):
            continue
        x0, y0, x1, y1 = line.bounds
        if x1 + dx >= -5 and x0 + dx <= W + 5 and y1 + dy >= -5 and y0 + dy <= D + 5:
            band = translate(line, dx, dy).buffer(max(way_width(t), 2.0) / 2 + 2.0, cap_style="flat")
            m[cells(band, D, W)] = True
    return m


def _ground_ways(osm, ctx):
    """the cells of the ways mapped on the ground floor (no layer, level, bridge or tunnel over or under it: the
    Philosophicum's corridor on its first floor and the Audimax's ramp under it are no passage)"""
    from shapely.affinity import translate
    from ways import cells, way_width
    D, W, dx, dy = ctx["D"], ctx["W"], ctx["dx"], ctx["dy"]
    m = np.zeros((D, W), bool)
    for _, t, line in osm.lines:
        if not t.get("highway") or way_width(t) <= 0 or any(t.get(k) not in (None, "no", "0") for k in (
                "layer", "level", "bridge", "tunnel")):
            continue
        x0, y0, x1, y1 = line.bounds
        if x1 + dx >= 0 and x0 + dx <= W and y1 + dy >= 0 and y0 + dy <= D:
            m[cells(translate(line, dx, dy).buffer(way_width(t) / 2, cap_style="flat"), D, W)] = True
    return m


def _faces(gg, min_len=4.0):
    """each straight face of the outline, the courtyards' too: (start point, unit along, unit inward normal, length)"""
    from shapely.geometry import Point
    polys = [gg] if gg.geom_type == "Polygon" else list(gg.geoms)
    out = []
    for poly in polys:
        poly = poly.simplify(1.2)
        for ring in [poly.exterior, *poly.interiors]:
            pts = list(ring.coords)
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


def _tops(ctx, m):
    """each cell's top voxel (the roof's) by LoD2: its heights within the outline, the cells it misses or has at the
    ground (a cell half off the footprint) filled from the nearest it has, a 3 x 3 median over them"""
    Z, G, off = ctx["Z"], ctx["G"], ctx["off"]
    h = Z + off
    ok = m & np.isfinite(Z) & (h - G >= 2.5)
    if ok.sum() < 4:
        return None
    idx = ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True)
    filled = h[idx[0], idx[1]]
    sm = ndimage.median_filter(filled, size=3)
    return np.where(m, np.round(sm).astype(int) - 1, 0)


def _block(ctx, gg, m, st, keep_out):
    """one block on its outline: walls, roof, windows. Returns what was done"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    _smooth({"block": (gg, m)})  # (OSM's outline's one-cell bumps and notches: veste.smooth)
    m &= ~keep_out
    T = _tops(ctx, m)
    if T is None:
        return "WARNING no LoD2 roof: not built"
    # what stood there goes, a ring of 2 m round it too (the pipeline's walls stand on LoD2's footprint, off OSM's
    # outline), but other buildings, the bridges and what is mapped on the ground there
    n_clear = _clear(ctx, ndimage.binary_dilation(m, iterations=2) & ~keep_out & ~(ctx["ways"] & ~m))
    e = _edt(m)
    edge = e < 1.5
    wall, roof, rim = ids[st["wall"]], ids[st["roof"]], ids[st["rim"]]
    passage = m & ctx["ground_ways"]
    for r, c in zip(*np.nonzero(m)):
        g0, top = G[r, c], int(T[r, c])
        if top <= g0 + 2:
            continue
        col = V[:, r, c]
        col[g0:top] = wall
        col[top] = rim if edge[r, c] else roof
        if st.get("plinth"):
            col[g0:g0 + st["plinth"]] = ids["granite"]
        if st.get("frieze") and edge[r, c] and (r + c) % 2 == 0:
            col[top - 1] = ids["brick2"]
        if passage[r, c]:
            col[g0:g0 + 3] = 0  # (a mapped way through it: walked under)
    n_win = _windows(ctx, gg, m, T, st)
    # the walls' faces checked (veste.smooth), but beside a mapped way's passage (cut as the way runs), a neighbour, a
    # bridge or a cell LoD2 has no roof over (cut as they lie), and up to the lowest roof round each cell (over it a
    # step of LoD2's roof is no notch in the wall)
    cut = ndimage.binary_dilation(passage | keep_out | (m & (T <= G + 2)))
    solid = m & ~cut
    low = ndimage.minimum_filter(np.where(solid, T, 1 << 20), 3)
    smooth(f"campus block {st['wall']}", V, G, gg, solid, solid | cut, np.where(low < 1 << 20, low, 0), ctx["at"])
    if st.get("ivy"):
        for r, c in zip(*np.nonzero(m & edge)):
            g0 = G[r, c]
            k = int(round(st["ivy"] + 1.5 * math.sin(r * 0.7 + c * 1.3)))  # (grown up unevenly)
            seg = V[g0:g0 + k, r, c]
            seg[seg == wall] = ids["ivy"]
    msg = f"{int(m.sum())} cells, {n_clear} columns cleared, {n_win} windows"
    if passage.any():
        msg += f", {int(passage.sum())} cells over a mapped way left open 3 m"
    return msg


def _windows(ctx, gg, m, T, st):
    """windows along each straight face, a row a storey from the ground; none where something stands in front (a
    neighbour, a bridge), none in a wall too low"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    pane = ids["hall"] if st.get("bands") else ids["pane"]
    storey, bay, w, h = st["storey"], st["bay"], st["w"], st["h"]
    n = 0
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg):
        # the face's columns, a metre apart, and each one's place in its bay
        for tt in np.arange(0.5, L, 1.0):
            hit = _wall_cell(m, x0 + ux * tt, y0 + uy * tt, nx, ny)
            if hit is None:
                continue
            r, c, inner, front = hit
            g0, top = G[r, c], int(T[r, c])
            if top <= g0 + 3 or tt < 1.0 or tt > L - 1.0:
                continue
            col = V[:, r, c]

            def put(z0, z1, what):
                z1 = min(z1, top - 1)
                if z1 <= z0:
                    return 0
                if front is not None and (V[z0:z1, front[0], front[1]] != 0).any():
                    return 0
                if st.get("deep") and inner is not None:
                    col[z0:z1] = 0
                    V[z0:z1, inner[0], inner[1]] = what
                else:
                    col[z0:z1] = what
                return 1

            if st.get("hall"):
                n += put(g0, g0 + st["hall"], ids["hall"])
            if st.get("bands"):
                for z in np.arange(g0 + st["sill"], top - 1, storey):
                    n += put(int(z), int(z) + 2, pane)
                continue
            crown = top - int(round(storey)) if st.get("crown") or st.get("port") else top
            if st.get("crown"):
                n += put(crown + 1, top - 1, ids["hall"])
            if st.get("port") and (tt + 0.5 * bay) % (2 * bay) < 2:
                n += put(top - 3, top - 1, pane)
            if (tt + 0.5 * bay) % bay >= w:
                continue
            k = 0
            while True:
                z0 = int(round(g0 + k * storey + st["sill"])) + (int(st["hall"]) if st.get("hall") else 0)
                zz = z0 + (int(round(st["slit"] * storey)) - 1 if st.get("slit") else h)
                if zz > crown - 1:
                    break
                n += put(z0, zz, pane)
                k += st.get("slit", 1)
    return n


def _cloister(ctx, gg, m, st, others):
    """Nikolakloster's walls in its own render under its roof: the pipeline's wall voxels (LoD2's footprint, up to
    2 m off OSM's outline) take its colour, each keeping its material (the shader's storeys of framed windows read
    right on it); its baroque portal on the south front. The columns' tops stay as they were"""
    V, G, ids, mats, pal = ctx["V"], ctx["G"], ctx["ids"], ctx["mats"], ctx["pal"]
    recol = {}
    near = ndimage.binary_dilation(m, iterations=2) & ~others
    mine = np.zeros(m.shape, bool)
    for r, c in zip(*np.nonzero(near)):
        col = V[:, r, c]
        g0 = G[r, c]
        roof = np.nonzero(mats[col[g0:]] == M_ROOF)[0]
        if not len(roof) or roof[0] < 6:
            continue
        seg = col[g0:g0 + int(roof[0])]
        for v in np.unique(seg):
            if mats[v] in st["recolour"] and v not in recol:
                recol[v] = pal(NKWALL, int(mats[v]))
        for v, w in recol.items():
            seg[seg == v] = w
        mine[r, c] = True
    n = 0
    f = _longest(gg, (0, 1))
    if f is not None:
        (x0, y0), (ux, uy), (nx, ny), L = f
        for tt in np.arange(L / 2 - 2.5, L / 2 + 2.6, 1.0):
            hit = _wall_cell(mine, x0 + ux * tt, y0 + uy * tt, nx, ny)
            if hit is None:
                continue
            r, c = hit[:2]
            g0 = G[r, c]
            V[g0:g0 + 6, r, c] = ids["frame"]
            if abs(tt - L / 2) < 1.6:
                V[g0:g0 + 4, r, c] = ids["door"]
            n += 1
    return f"Nikolakloster ({int(mine.sum())} columns' walls in its render under its roof, a portal {n} m wide)"


def _longest(gg, want):
    """the longest face whose outward normal points most along `want` (dx east, dy south)"""
    best = None
    for f in _faces(gg, 8.0):
        nx, ny = f[2]
        if -(nx * want[0] + ny * want[1]) > 0.7 and (best is None or f[3] > best[3]):
            best = f
    return best
