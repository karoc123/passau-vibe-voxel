"""Look at what you build: `node tools/preview.mjs salvator` (in web/, ~3 min the first time, then ~1 min) rebuilds
only this piece and puts it from every side and at eye height beside the photographs below
(data/cache/preview/salvator/sheet.png).

St. Salvator, the late Gothic church (1479-1492) at the Ilz mouth under the Oberhaus rock, beside Veste Niederhaus,
built by hand over the open data (passau.salvator) with St. Paul's builders (stpaul.py): OSM's outline and LoD2's
heights read at build time, the hand work in the silhouette, the roof, the windows, the buttresses and the colours.

The data builds it as a squat grey block under a rounded orange lump. The photographs show white lime walls under a
tall, steep roof of red plain tiles, higher than the walls: one roof over the nave, gabled to the west against the
rock, hipped round the polygonal apse at the east end over the Ilz; a slim ridge turret on it; tall pointed windows
between buttresses that step back as they rise; on the Ilz side the walls stand on the high base the falling ground
leaves under the church's floor. The yellow house north of it (OSM way 112665938) shares the church's north wall but
is a house of its own, three storeys under a half-hipped roof well below the church's eaves: it keeps its own build
and colours, and the church's white wall rises clear over its roof.

LoD2 has the church's eaves at ~28 m and its ridge at ~45 m over the volume's floor (the walls 13-19 m over the
falling ground), the ridge along the outline's axis, the hip falling from it over the apse: the roof here rises from
every wall but the west one at one pitch, so the apse's faces get the hip's facets and the west face its gable. The
strip OSM maps south of the nave's line beside the apse (the sacristy) is a lower annex under its own hipped roof.

Sources (open): OSM's outline (way 112665937) and the yellow house's, LoD2's heights. Photographs on Wikimedia Commons:
  "Passau St Salvator 1.jpg" (Aconcagua, CC BY-SA 3.0): the church from above, the roof's height over the walls, the
    ridge turret, the yellow house beside it
  "Ilzmündung mit Veste Niederhaus und Kirche St. Salvator.jpg" (Rolf Kranz, CC BY-SA 4.0): from the Danube at the
    Ilz mouth -- the apse, the white walls on their base, the windows and buttresses, Niederhaus beside it
  "Passau-Ilzstadt, St. Salvator (3).jpg" (Cmcmcm1, CC BY-SA 4.0): close up from the street -- the pointed windows,
    the buttresses' set-offs, the tiles
"""
import math

import numpy as np
from scipy import ndimage

from station import _buildings, _clear, _edt, _outline, _vz
from stpaul import DOOR, LOUVRE, PLINTH, SPIRE, WHITE, _ctx, _walked
from veste import GLASS, GOLD, STONE, TILE, _faces, _smooth, _wall_cell, smooth

CREDITS = ("Wikimedia Commons: 'Passau St Salvator 1.jpg' (Aconcagua, CC BY-SA 3.0), 'Ilzmündung mit Veste "
           "Niederhaus und Kirche St. Salvator.jpg' (Rolf Kranz, CC BY-SA 4.0), 'Passau-Ilzstadt, St. Salvator (3).jpg'"
           " (Cmcmcm1, CC BY-SA 4.0)")

# what it is built in and reads: rows r0..r1, columns c0..c1 of the project grid (passau.SET_PIECES). Inside Veste
# Oberhaus' box and beside Niederhaus': passau.build asserts it leaves the castles' columns as they built them
BOX = (370, 500, 2460, 2600)
CHURCH = 112665937
BAY = 5.0  # m between the windows along the long faces
TURRET_AT = 0.97  # the ridge turret's place along the ridge from the west gable (0) to the hip's foot (1): at the
# ridge's east end, over the apse (the photographs from the Ilz and the Danube: the spike on the roof's peak)
TURRET_SHAFT = 2  # m of its louvred shaft over the ridge
TURRET_SPIRE = 4  # m of its spire over the shaft (the photographs: a small spike, not a tower)


def build(vol, g, pal, osm, lod2, ways, note):
    """as stpaul.build"""
    from aoi import C0, R0
    ctx = _ctx(vol, g, pal, lod2, BOX, dict(
        white=WHITE, tile=TILE, glass=GLASS, plinth=PLINTH, stone=STONE, door=DOOR, louvre=LOUVRE, spire=SPIRE,
        gold=GOLD))
    V0 = ctx["V"].copy()
    planes = np.full((3, ctx["D"], ctx["W"]), np.nan, np.float32)
    what = _church(ctx, osm, C0 - BOX[2], R0 - BOX[0], np.asarray(ways), planes)
    note(f"St. Salvator: {what}; after {CREDITS}")
    return (ctx["V"] != V0).any(axis=0), planes


def _church(ctx, osm, dx, dy, ways, planes):
    from shapely.geometry import LineString, Point, Polygon
    from shapely.ops import nearest_points
    from ways import cells
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
    ch = _outline(osm, CHURCH, dx, dy, D, W)
    if ch is None:
        return "WARNING no OSM outline of the church: not built"
    _, gg, m_osm = ch
    # the axis: the west face is the outline's longest; ax its inward normal (east), nv across it (south)
    faces = _faces(gg, 5.0)
    (wx, wy), (ux, uy), (nx, ny), wl = max(faces, key=lambda f: f[3])
    ax = np.array([nx, ny])
    assert ax[0] > 0.7, f"St. Salvator: the longest face is not the west front (its inward normal {ax})"
    nv = np.array([-ax[1], ax[0]])
    west = LineString([(wx, wy), (wx + ux * wl, wy + uy * wl)])
    vw = sorted([wx * nv[0] + wy * nv[1], (wx + ux * wl) * nv[0] + (wy + uy * wl) * nv[1]])
    v_lo, v_hi = vw
    # the nave between the west front's ends; what OSM maps south of that line is the annex (the sacristy)
    s_all = [x * ax[0] + y * ax[1] for x, y in gg.exterior.coords]
    s_w, s_e = min(s_all), max(s_all)
    band = Polygon([a * ax + b * nv for a, b in ((s_w - 5, v_lo - 0.05), (s_e + 5, v_lo - 0.05),
                                                  (s_e + 5, v_hi + 0.05), (s_w - 5, v_hi + 0.05))])
    main_g = gg.intersection(band)
    if main_g.geom_type != "Polygon":
        main_g = max(main_g.geoms, key=lambda p: p.area)
    annex_g = gg.difference(band)
    walk = _walked(osm, dx, dy, D, W)

    def raster(geom):
        m = np.zeros((D, W), bool)
        if not geom.is_empty:
            m[cells(geom, D, W)] = True
        return m

    m_main, m_annex = raster(main_g), raster(annex_g) & ~raster(main_g)
    on_way = int(((m_main | m_annex) & (ways | walk)).sum())
    m_main &= ~ways & ~walk
    m_annex &= ~ways & ~walk
    shapes = {"main": (main_g, m_main), "annex": (annex_g, m_annex)}
    _smooth(shapes)
    m_main, m_annex = shapes["main"][1], shapes["annex"][1] & ~shapes["main"][1]
    m = m_main | m_annex
    assert not (m & walk).any(), "St. Salvator: the church stands on a mapped way"
    others = _buildings(osm, {CHURCH}, dx, dy, D, W)
    n_clear = _clear(ctx, (ndimage.binary_dilation(m, iterations=2) | m_osm) & ~(others & ~m))

    # the heights: the eaves LoD2's along the outline's edge, the ridge its top over the nave
    fin = np.isfinite(Z)
    e = _edt(m_main)
    S = S_of(ax, D, W)
    # (the low side eaves: the west gable and the apse's hip read higher in LoD2, and the photographs show a roof
    # taller than the walls under it)
    eave = _vz(ctx, float(np.percentile(Z[m_main & (e < 1.5) & fin & (S > s_w + 2.5)], 10)))
    ridge = _vz(ctx, float(np.percentile(Z[m_main & fin], 98)))
    half = (v_hi - v_lo) / 2
    ridge = max(ridge, eave + 8)
    k = (ridge - eave - 1) / half
    # the roof rises at pitch k from every wall but the west front (its gable)
    slopes = main_g.exterior.difference(west.buffer(0.3))
    top = np.full((D, W), -1)
    gable = np.zeros((D, W), bool)
    for r, c in zip(*np.nonzero(m_main)):
        p = Point(c + 0.5, r + 0.5)
        q = nearest_points(slopes, p)[0]
        d = min(p.distance(q), half)
        surf = eave + 1 + k * d
        top[r, c] = max(int(round(surf)) - 1, eave)
        gable[r, c] = west.distance(p) < 1.0
        if d > 0.3 and d < half - 0.3 and not gable[r, c]:
            g_ = (np.array([p.x - q.x, p.y - q.y]) / max(p.distance(q), 1e-6)) * k
            planes[:, r, c] = (surf, g_[0], g_[1])
    edge = m & (_edt(m) < 1.5)
    for r, c in zip(*np.nonzero(m_main)):
        col = V[:, r, c]
        g0 = G[r, c]
        col[g0:eave] = ids["white"]
        t = top[r, c]
        col[eave:t + 1] = ids["tile"]
        if gable[r, c]:
            col[eave:t] = ids["white"]
        if edge[r, c]:
            col[g0:g0 + 2] = ids["plinth"]
            if not gable[r, c]:
                col[eave - 1] = ids["plinth"]  # the grey cornice under the eaves (photograph 3)
    # the annex: lower walls, its own roof hipped from its free walls, under the nave's
    eave_a = eave - 6
    free = annex_g.exterior.difference(main_g.exterior.buffer(0.3)) if not annex_g.is_empty else None
    for r, c in zip(*np.nonzero(m_annex)):
        col = V[:, r, c]
        g0 = G[r, c]
        p = Point(c + 0.5, r + 0.5)
        d = p.distance(free) if free is not None and not free.is_empty else 0.0
        t = max(min(int(round(eave_a + 1 + k * d)) - 1, eave - 2), eave_a)
        col[g0:eave_a] = ids["white"]
        col[eave_a:t + 1] = ids["tile"]
        if edge[r, c]:
            col[g0:g0 + 2] = ids["plinth"]
            col[eave_a - 1] = ids["plinth"]

    floor = int(np.percentile(G[m_main & (S_of(ax, D, W) < s_w + 3)], 50))  # the nave's floor: the ground at the front
    n_win = _windows(ctx, main_g, m_main, eave, floor, west)
    portal = _portal(ctx, m_main, west, (wx, wy), (ux, uy), wl, ax, floor, eave)
    smooth("St. Salvator: the church", V, G, main_g, m_main, m, eave, BOX[::2])
    n_but = _buttresses(ctx, main_g, m, eave, west, ways | walk | (others & ~m))
    # the ridge turret, on the ridge between the gable and the hip's foot
    s_hip = s_e - half
    ts = s_w + TURRET_AT * (s_hip - s_w)
    tc = ts * ax + ((v_lo + v_hi) / 2) * nv
    _turret(ctx, tc, ridge)
    stair = _stair(ctx, m_main, m_annex, S, eave)
    return (f"the church on its outline ({n_clear} columns cleared first, {on_way} cells by a mapped way left out; "
            f"axis {math.degrees(math.atan2(-ax[1], ax[0])):.1f} deg north of east, the nave {half * 2:.1f} m wide; "
            f"eaves {eave}, ridge {ridge} m over the volume's floor, the nave's floor at {floor}, roof pitch "
            f"{math.degrees(math.atan(k)):.0f} deg; {n_win} pointed windows, {'a' if portal else 'no'} west portal, "
            f"{n_but} buttresses, the annex {int(m_annex.sum())} cells under eaves at {eave_a}), the ridge turret's "
            f"top at {ridge + TURRET_SHAFT + TURRET_SPIRE + 1}, {'a' if stair else 'no'} stair turret at the annex")


def S_of(ax, D, W):
    X, Y = np.meshgrid(np.arange(W) + 0.5, np.arange(D) + 0.5)
    return X * ax[0] + Y * ax[1]


def _pointed(V, G, ids, hits, zb, zt):
    """a pointed window over the three wall cells `hits` (_wall_cell's, left to right): its sides' glass to two under
    the crown, the middle's to the crown, a stone sill; set a metre in where the face allows, flush elsewhere"""
    for j, h in enumerate(hits):
        r, c, inner, _ = h
        z1 = zt if j == 1 else zt - 2
        if inner is not None:
            V[zb:z1 + 1, r, c] = 0
            V[zb:z1 + 1, inner[0], inner[1]] = ids["glass"]
        else:
            V[zb:z1 + 1, r, c] = ids["glass"]
        if V[zb - 1, r, c] == ids["white"]:
            V[zb - 1, r, c] = ids["plinth"]


def _windows(ctx, gg, m, eave, floor, west):
    """tall pointed windows: in bays BAY apart along the long faces, one in each face of the apse; their crown three
    metres under the eaves, their sill a little over the nave's floor; none where something stands before the wall
    (the yellow house), none in the west front (the portal's)"""
    from shapely.geometry import Point
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    n = 0
    zt = eave - 3
    zb = max(floor + 3, zt - 11)
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 3.5):
        if west.distance(Point(x0 + ux * L / 2, y0 + uy * L / 2)) < 1.0:
            continue
        nb = max(1, int((L - 2.0) // BAY) + 1) if L >= 8 else 1
        ts = [L / 2 + (i - (nb - 1) / 2) * BAY for i in range(nb)]
        for t in ts:
            hits = [_wall_cell(m, x0 + ux * (t + j), y0 + uy * (t + j), nx, ny) for j in (-1, 0, 1)]
            if any(h is None for h in hits) or len({h[:2] for h in hits}) < 3:
                continue
            if zb < max(G[h[0], h[1]] for h in hits) + 3:
                continue
            if any(h[3] is not None and V[z, h[3][0], h[3][1]] != 0 for h in hits for z in (zb, zt)):
                continue
            _pointed(V, G, ids, hits, zb, zt)
            n += 1
    return n


def _portal(ctx, m, west, p0, u, L, ax, floor, eave):
    """the west front: a pointed portal in a stone frame at its middle, a tall pointed window over it"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    nx, ny = ax
    mid = L / 2
    hits = [_wall_cell(m, p0[0] + u[0] * (mid + j), p0[1] + u[1] * (mid + j), nx, ny) for j in (-2, -1, 0, 1, 2)]
    if any(h is None for h in hits) or len({h[:2] for h in hits}) < 5:
        return False
    g0 = max(int(G[h[0], h[1]]) for h in hits)
    for j, h in enumerate(hits):
        r, c = h[0], h[1]
        a = abs(j - 2)
        if a == 2:
            V[G[r, c]:g0 + 4, r, c] = ids["stone"]
        else:
            V[g0:g0 + (5 if a == 0 else 4), r, c] = ids["door"]
            V[g0 + (5 if a == 0 else 4), r, c] = ids["stone"]
    zt = eave - 1
    zb = max(g0 + 8, zt - 10)
    if zt - zb >= 4:
        _pointed(V, G, ids, hits[1:4], zb, zt)
    return True


def _buttresses(ctx, gg, m, eave, west, keep_off):
    """buttresses two metres deep against the walls: between the windows' bays on the long faces, at the apse's
    corners (along the bisector), diagonally at the west front's corners; white, a stone plinth, their faces stepping
    back twice as they rise to under the eaves, a stone weathering on each step. Only into open air (not over a mapped
    way, not into another house). Returns how many stood"""
    from shapely.geometry import Point
    V, G, ids, D, W = ctx["V"], ctx["G"], ctx["ids"], ctx["D"], ctx["W"]
    spots = []
    faces = _faces(gg, 3.5)
    for (x0, y0), (ux, uy), (nx, ny), L in faces:
        if west.distance(Point(x0 + ux * L / 2, y0 + uy * L / 2)) < 1.0 or L < 8:
            continue
        nb = max(1, int((L - 2.0) // BAY) + 1)
        for i in range(nb - 1):
            t = L / 2 + (i + 0.5 - (nb - 1) / 2) * BAY
            spots.append((x0 + ux * t, y0 + uy * t, -nx, -ny))
    poly = gg.simplify(1.2)
    cs = list(poly.exterior.coords)[:-1]
    for i, (x, y) in enumerate(cs):
        a, b = np.array(cs[i - 1]), np.array(cs[(i + 1) % len(cs)])
        p = np.array([x, y])
        e1, e2 = (p - a) / np.linalg.norm(p - a), (b - p) / np.linalg.norm(b - p)
        out = e1 - e2
        if np.linalg.norm(out) < 0.3:
            continue
        out /= np.linalg.norm(out)
        if not poly.contains(Point(*(p - out * 1.0))):  # (an inner corner)
            continue
        spots.append((x, y, out[0], out[1]))
    n = 0
    for x, y, ox, oy in spots:
        built = False
        tx, ty = -oy, ox
        for dep in (0.5, 1.5):
            top = eave - 3 if dep < 1 else eave - 7
            for w in (-0.4, 0.4):
                r, c = int(math.floor(y + oy * dep + ty * w)), int(math.floor(x + ox * dep + tx * w))
                if not (0 <= r < D and 0 <= c < W) or m[r, c] or keep_off[r, c]:
                    continue
                g0 = int(G[r, c])
                if top <= g0 + 3 or V[g0 + 1:top + 1, r, c].any():
                    continue
                V[g0:top, r, c] = ids["white"]
                V[g0:g0 + 2, r, c] = ids["plinth"]
                V[top, r, c] = ids["stone"]
                if dep < 1 and top - 5 > g0 + 3:
                    V[top - 5, r, c] = ids["stone"]
                built = True
        n += built
    return n


def _turret(ctx, tc, ridge):
    """the ridge turret: a dark slate shaft a metre square on the ridge, a louvre in it, its slim spike over it to a
    small cross"""
    V, ids, D, W = ctx["V"], ctx["ids"], ctx["D"], ctx["W"]
    r0, c0 = int(math.floor(tc[1])), int(math.floor(tc[0]))
    if not (0 <= r0 < D and 0 <= c0 < W):
        return
    col = V[:, r0, c0]
    z_sh = ridge + TURRET_SHAFT
    col[ridge:z_sh + 1] = ids["spire"]
    col[ridge + 1] = ids["louvre"]
    col[z_sh + 1:z_sh + TURRET_SPIRE] = ids["spire"]
    col[z_sh + TURRET_SPIRE:z_sh + TURRET_SPIRE + 2] = ids["louvre"]  # (dark: the photographs show no gilt)


def _stair(ctx, m_main, m_annex, S, eave):
    """the stair turret where the annex meets the nave (photograph 3): a white shaft to over the nave's eaves under
    a dark cone, on the annex cell farthest east against the nave"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    touch = m_annex & ndimage.binary_dilation(m_main)
    if not touch.any():
        return False
    rr, cc = np.nonzero(touch)
    i = int(np.argmax(S[rr, cc]))
    r, c = rr[i], cc[i]
    col = V[:, r, c]
    col[G[r, c]:eave + 1] = ids["white"]
    col[eave + 1:eave + 4] = ids["spire"]
    return True
