"""Look at what you build: `node tools/preview.mjs bartholomaeus` (in web/, ~30 s) rebuilds only this piece and puts it
from every side and at eye height beside the photographs below (data/cache/preview/bartholomaeus/sheet.png).

St. Bartholomäus, the Ilzstadt's parish church (its nave of the early 15th century, the choir of its middle, the tower
late Romanesque), built by hand over the open data (passau.bartholomaeus) with St. Paul's builders (stpaul.py): OSM's
outline and LoD2's heights read at build time, the hand work in the silhouette, the roofs, the tower and its spire, the
openings and the colours.

The photographs show a plain white Gothic church under one steep roof of bright red tiles: its ridge runs on unbroken
from the nave over the narrower choir, whose end is a polygon under a faceted hip, a gold cross on its tip; the choir's
eaves lie lower than the nave's, and where the nave is wider than the choir (to the north) its roof flattens into a
band over the extra width, hipped down where the choir begins. Tall pointed windows between plain walls, no frames.
Along the south side a low lean-to under green copper with the door and small round-headed windows, at its east end
a sacristy under a red lean-to; at the west end south of the tower a low wing hipped to the west. The tower stands at
the west end, white and plain: slit windows, on each face a clock (a white ring of numerals round a big red disc, gold
hands) under a round-headed belfry opening, a thin grey eaves, and a tall spire of dark slate, square and flared at its
foot, octagonal above, with a gold ball and cross.

OSM maps the church (way 30413130) and the tower as a part (139024444, 10 m square); LoD2 has the tower 8 m square
to 24 m, its tip 36 m, the ridge ~19 m over the ground. The tower here is a 9 m square on the grid (the axis is 9 deg
off it: on the grid the dials are drawn cell for cell) between OSM's part and LoD2's; the walls on OSM's outline, the
roofs' heights LoD2's; the spire as tall as the photographs show it beside the shaft's width (LoD2's tip lies under it:
its points miss a slender spike), the cornice at LoD2's shaft top.

Sources (open): OSM's outline, LoD2's heights. Photographs on Wikimedia Commons:
  "St. Batholomäus (Passau-Ilzstadt) 02.JPG" and "... 03.JPG" (MoatlNdb, CC BY 3.0): the church from the cemetery --
    the continuous ridge, the polygonal choir and its faceted hip, the nave's lower band, the tower and its spire
  "St. Batholomäus (Passau-Ilzstadt) 01.JPG" (MoatlNdb, CC BY 3.0): the tower from the west, the nave's gable behind it
  "Passau-Ilzstadt, St. Bartholomäus (1).jpg", "(2)" and "(4)" (Cmcmcm1, CC BY-SA 4.0): the south side -- the lean-to
    with the door, the tall pointed windows, the west wing, the clock and the spire's flared foot
  "Passau, Veste Oberhaus, Blick zur Kirche St. Bartholomäus.jpg" and "Passau, die Kirche St. Bartholomäus.jpg"
    (Dguendel, CC BY 3.0): from the Oberhaus and from Mariahilf -- the roofs and the tower in the Ilzstadt
  "Passau, Niederhaus und Bartholomäuskirche 1.jpeg" (Aisano, CC BY-SA 3.0): the south side over the Niederhaus
"""
import math

import numpy as np
from scipy import ndimage

from constants import M_SOLID
from michael import _rect
from rathaus import SPIRE as TILE
from station import _buildings, _clear, _edt, _outline, _vz
from stpaul import DOOR, LOUVRE, PLINTH, TRIM, WHITE, _cornice, _ctx, _dial, _hipped, _walked, _windows
from veste import ARMS, CLOCK, COPPER, GLASS, GOLD, HANDS, _smooth, smooth

CREDITS = ("Wikimedia Commons: 'St. Batholomäus (Passau-Ilzstadt) 01.JPG', '02.JPG' and '03.JPG' (MoatlNdb, "
           "CC BY 3.0), 'Passau-Ilzstadt, St. Bartholomäus (1).jpg', '(2)' and '(4)' (Cmcmcm1, CC BY-SA 4.0), "
           "'Passau, Veste Oberhaus, Blick zur Kirche St. Bartholomäus.jpg' and 'Passau, die Kirche St. "
           "Bartholomäus.jpg' (Dguendel, CC BY 3.0), 'Passau, Niederhaus und Bartholomäuskirche 1.jpeg' (Aisano, "
           "CC BY-SA 3.0)")

SLATE = ((96, 100, 108), M_SOLID)  # the spire's dark blue-grey slate (as a roof the renderer would tile it)

BOX = (315, 370, 2655, 2725)
CHURCH = 30413130
TOWER = 139024444
SIDE = 9  # m: the tower's square (odd: a middle column for the dials)
SPIRE_H = 15  # m from the tower's eaves to the spire's apex (the photographs: 1.7 times the shaft's width)
DIAL = 2.5  # m: the clocks' radius (the photographs' is 1.6: larger, it reads from across the Ilz)
LEAN = 3.0  # m: the depth of the lean-to along the south side (LoD2: the nave's tall wall that far in from OSM's)


def build(vol, g, pal, osm, lod2, ways, note):
    """as stpaul.build"""
    from aoi import C0, R0
    ctx = _ctx(vol, g, pal, lod2, BOX, dict(
        field=WHITE, frame=TRIM, tile=TILE, slate=SLATE, louvre=LOUVRE, door=DOOR, plinth=PLINTH, glass=GLASS,
        gold=GOLD, clock=CLOCK, hands=HANDS, red=ARMS, copper=COPPER))
    V0 = ctx["V"].copy()
    planes = np.full((3, ctx["D"], ctx["W"]), np.nan, np.float32)
    what = _church(ctx, osm, C0 - BOX[2], R0 - BOX[0], np.asarray(ways), planes)
    note(f"St. Bartholomäus: {what}; after {CREDITS}")
    return (ctx["V"] != V0).any(axis=0), planes


def _church(ctx, osm, dx, dy, ways, planes):
    from ways import cells
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
    ch = _outline(osm, CHURCH, dx, dy, D, W)
    if ch is None:
        return "WARNING no OSM outline of the church: not built"
    _, gg, m_osm = ch
    # the axis along the outline's longest edge (the nave's north wall), pointing east; v across it, to the south
    pts = np.array(gg.exterior.coords)
    e = np.diff(pts, axis=0)
    k = int(np.argmax(np.hypot(e[:, 0], e[:, 1])))
    ax = e[k] / np.hypot(*e[k])
    ax = ax if ax[0] > 0 else -ax
    nv = np.array([-ax[1], ax[0]])
    s_p, v_p = pts @ ax, pts @ nv
    # the parts from OSM's corners: the choir's walls from its apse's (the east 6 m), the nave's north wall the
    # outline's northmost, the choir from where it steps in; the nave's west gable where the north wall begins (west
    # of it the tower and the wing); its south wall LEAN in from OSM's (the lean-to there); the sacristy where the
    # outline stands out further south along the choir
    s_w, s_e = s_p.min(), s_p.max()
    apse = s_p > s_e - 6
    vc_lo, vc_hi = v_p[apse].min(), v_p[apse].max()
    v_n = v_p.min()
    split = s_p[v_p < vc_lo - 1].max()
    s_nw = s_p[v_p < v_n + 1].min()
    mid = (s_p > s_nw + 2) & (s_p < split - 2)
    v_so = float(np.median(v_p[mid & (v_p > vc_hi)]))  # the lean-to's outer wall
    v_ws = v_so - LEAN
    sac = v_p > v_so + 1
    sac_s0, sac_s1, sac_v = s_p[sac].min(), s_p[sac].max(), v_p[sac].max()
    v_wing = v_p[s_p < s_nw - 0.5].max()
    walk = _walked(osm, dx, dy, D, W)

    # the tower: a square on the grid, its middle between OSM's part and LoD2's mass over it, a metre off that if it
    # keeps it off the ways
    fin = np.isfinite(Z)
    Zv = np.where(fin, Z + ctx["off"], 0.0)
    H = Zv - G
    tw = _outline(osm, TOWER, dx, dy, D, W)
    near = ndimage.binary_dilation(tw[2] if tw is not None else m_osm, iterations=3)
    lab, n = ndimage.label((H >= 20) & near)
    if n == 0:
        return "WARNING no LoD2 mass over 20 m at the tower: not built"
    mass = lab == 1 + int(np.argmax(ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))))
    rr, cc = np.nonzero(mass)
    cy, cx = rr.mean() + 0.5, cc.mean() + 0.5
    if tw is not None:
        cy, cx = (cy + tw[1].centroid.y) / 2, (cx + tw[1].centroid.x) / 2
    h = SIDE // 2
    best = None
    for sr in (0, -1, 1):
        for sc in (0, -1, 1):
            r0, c0 = int(math.floor(cy)) + sr, int(math.floor(cx)) + sc
            sq = np.zeros((D, W), bool)
            sq[r0 - h:r0 + h + 1, c0 - h:c0 + h + 1] = True
            hit = int((sq & (walk | ways)).sum())
            if best is None or hit < best[0]:
                best = (hit, r0, c0, sq)
    on_way, r0, c0, tower = best
    assert on_way == 0, "St. Bartholomäus: the tower stands on a mapped way"
    corners = np.array([(c0 + a * (h + 0.5), r0 + b * (h + 0.5)) for a in (-0.98, 1.98) for b in (-0.98, 1.98)])
    v_ts = float((corners @ nv).max())  # the tower's south face across the axis (the wing south of it)

    # the parts as rectangles in the axis' frame (the apse OSM's own corners), on the grid, off the ways
    from shapely.geometry import Polygon
    shapes = {
        "nave": _rect(s_nw, split + 0.01, v_n, v_ws, ax, nv),
        "choir": Polygon(pts[(s_p >= split - 0.5) & (v_p <= vc_hi + 0.5)].tolist()).convex_hull.union(
            _rect(split, s_p[apse].min(), vc_lo, vc_hi, ax, nv)),
        "lean": _rect(s_nw - 1.0, sac_s0 + 0.01, v_ws - 0.01, v_so, ax, nv),
        "sacristy": _rect(sac_s0, sac_s1, v_ws - 0.01, sac_v, ax, nv),
        "wing": _rect(s_w, s_nw + 0.01, v_ts - 1.0, v_wing, ax, nv),
    }
    masks = {}
    for key, poly in shapes.items():
        mk = np.zeros((D, W), bool)
        mk[cells(poly, D, W)] = True
        masks[key] = (poly, mk & ~ways & ~walk & ~tower)
    lost = int(sum((mk & (ways | walk)).sum() for _, mk in masks.values()))
    _smooth(masks)
    order = ("nave", "choir", "sacristy", "lean", "wing")
    taken = tower.copy()
    for key in order:
        masks[key][1][taken] = False
        taken |= masks[key][1]
    nave, choir, lean, sacr, wing = (masks[k][1] for k in ("nave", "choir", "lean", "sacristy", "wing"))
    hall = nave | choir
    m = taken
    assert not (m & walk).any(), "St. Bartholomäus: the church stands on a mapped way"
    others = _buildings(osm, {CHURCH, TOWER}, dx, dy, D, W)
    n_clear = _clear(ctx, (ndimage.binary_dilation(m, iterations=2) | m_osm) & ~(others & ~m))

    hts = _roofs(ctx, nave, choir, hall, ax, nv, dict(s_nw=s_nw, split=split, s_e=s_e, v_n=v_n, v_ws=v_ws,
                                                      vc_lo=vc_lo, vc_hi=vc_hi), planes)
    e_n, e_c, ridge = hts["e_n"], hts["e_c"], hts["ridge"]
    n_ledge = _cornice(ctx, hall, e_c - 1, walk | ways | ~ndimage.binary_dilation(choir), others)
    # the pointed windows a metre under the eaves, 4 m tall: over the lean-to's copper on the south
    n_win = _windows(ctx, shapes["nave"], hall, shapes["choir"].union(shapes["wing"]), ax, e_n, drop=1, tall=4)
    n_win += _windows(ctx, shapes["choir"], hall, shapes["nave"], ax, e_c, drop=1, tall=4)
    smooth("St. Bartholomäus: the nave and choir", V, G, shapes["nave"].union(shapes["choir"]), hall, m, e_c,
           BOX[::2])
    n_door = _lean(ctx, lean, sacr, wing, ax, nv, dict(s_nw=s_nw, sac_s0=sac_s0, v_ws=v_ws, v_so=v_so, s_w=s_w,
                                                         v_wing=v_wing, sac_v=sac_v, e_c=e_c), planes)
    # the tower
    tz = Zv[tower & fin]
    cornice = max(int(round(np.percentile(tz, 25))), ridge + 4)  # LoD2's shaft top: its tip's spike is a few cells
    apex = cornice + SPIRE_H
    _tower(ctx, r0, c0, cornice, apex, walk | ways, others)
    return (f"the church on OSM's outline ({n_clear} columns cleared first, {lost} cells by a mapped way left out; "
            f"axis {math.degrees(math.atan2(ax[1], ax[0])):.1f} deg off east; ridge {ridge}, the nave's eaves {e_n}, "
            f"the choir's {e_c} m over the volume's floor, the choir from {split - s_w:.0f} m along its "
            f"{s_e - s_w:.0f} m; {n_win} windows, {n_ledge} cells of cornice, {n_door} door), the tower {SIDE} m "
            f"square at row {r0 + BOX[0]}, column {c0 + BOX[2]}, its eaves at {cornice}, the spire's apex {apex}")


def _roofs(ctx, nave, choir, hall, ax, nv, g, planes):
    """the nave and the choir under one ridge: the choir's slopes (U) run on over the nave, and where the nave is wider
    its own flatter slopes from its eaves (B, hipped down where the choir begins) take over; the choir's end a faceted
    hip over its polygon. White walls to the roof; the planes into `planes`"""
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
    fin = np.isfinite(Z)
    X, Y = np.meshgrid(np.arange(W) + 0.5, np.arange(D) + 0.5)
    S, Vc = X * ax[0] + Y * ax[1], X * nv[0] + Y * nv[1]
    edge_h = hall & (_edt(hall) < 1.5)
    ridge = _vz(ctx, np.percentile(Z[hall & fin], 98))
    e_c = _vz(ctx, np.percentile(Z[choir & edge_h & fin], 40))
    north = nave & edge_h & (Vc < g["v_n"] + 1.5)
    e_n = _vz(ctx, np.percentile(Z[north & fin], 40)) if (north & fin).any() else e_c + 2
    e_c = min(e_c, ridge - 6)
    e_n = min(max(e_n, e_c), ridge - 4)
    vc, half_c = (g["vc_lo"] + g["vc_hi"]) / 2, (g["vc_hi"] - g["vc_lo"]) / 2 + 0.5
    k_u = (ridge - e_c) / half_c
    vn_c, half_n = (g["v_n"] + g["v_ws"]) / 2, (g["v_ws"] - g["v_n"]) / 2 + 0.5
    k_b = 0.6 * (ridge - e_n) / half_n
    s_a = g["s_e"] + 0.5 - half_c  # the apse's middle: its faces at half_c from it, east and on the diagonals
    r2 = math.sqrt(0.5)
    top = np.full((D, W), -1)
    for r, c in zip(*np.nonzero(hall)):
        s, v = S[r, c], Vc[r, c]
        dv = v - vc
        if s > s_a:  # the apse's facets
            cands = [(abs(dv), np.sign(dv) * nv), ((s - s_a) * r2 + abs(dv) * r2, r2 * ax + r2 * np.sign(dv) * nv),
                     (s - s_a, ax)]
            d, nrm = max(cands, key=lambda t: t[0])
            surf, grad = e_c + 1 + k_u * (half_c - d), -k_u * nrm
        else:
            surf, grad = ridge + 1 - k_u * abs(dv), -k_u * np.sign(dv) * nv
        if nave[r, c]:
            b, bg = _hipped(v, s, vn_c, half_n, g["split"], e_n + 1, k_b, ax, nv)
            if b > surf:
                surf, grad = b, bg
        top[r, c] = max(int(round(surf)) - 1, min(e_c, e_n))
        if surf > min(e_c, e_n) + 1.5:
            planes[:, r, c] = (surf, grad[0], grad[1])
    e_lo = min(e_c, e_n)
    gable = nave & (S < g["s_nw"] + 1.2)
    for r, c in zip(*np.nonzero(hall)):
        col = V[:, r, c]
        g0, t = G[r, c], top[r, c]
        if t <= g0 + 2:
            continue
        if edge_h[r, c] or gable[r, c]:
            col[g0:t] = ids["field"]
            col[g0:g0 + 1] = ids["plinth"]
        else:
            col[g0:e_lo] = ids["field"]
            col[e_lo:t] = ids["tile"]
        col[t] = ids["tile"]
    # the gold cross on the apse's hip
    rr, cc = np.nonzero(choir)
    i = int(np.argmin(np.hypot(S[rr, cc] - s_a, Vc[rr, cc] - vc)))
    r, c = rr[i], cc[i]
    V[top[r, c] + 1:top[r, c] + 3, r, c] = ids["gold"]
    return dict(ridge=ridge, e_c=e_c, e_n=e_n, top=top)


def _lean(ctx, lean, sacr, wing, ax, nv, g, planes):
    """the low parts along the south side: the lean-to under copper with the door and small round-headed windows, the
    sacristy under a red lean-to from the choir's eaves, the west wing hipped to the west and the south. Returns the
    doors"""
    V, G, ids, D, W = ctx["V"], ctx["G"], ctx["ids"], ctx["D"], ctx["W"]
    X, Y = np.meshgrid(np.arange(W) + 0.5, np.arange(D) + 0.5)
    S, Vc = X * ax[0] + Y * ax[1], X * nv[0] + Y * nv[1]
    n_door = 0
    if lean.any():
        g0 = int(np.median(G[lean]))
        e_l = g0 + 3  # the copper's edge (the photographs: over the door's head, under the windows' sills)
        door_s = g["s_nw"] + 0.42 * (g["sac_s0"] - g["s_nw"])
        outer = lean & ~ndimage.binary_erosion(lean) & (Vc > g["v_ws"] + 0.8)
        for r, c in zip(*np.nonzero(lean)):
            col = V[:, r, c]
            t = e_l + (1 if Vc[r, c] < g["v_ws"] + 1.5 else 0)
            col[G[r, c]:t] = ids["field"]
            col[t] = ids["copper"]
            if outer[r, c]:
                a = S[r, c] - door_s
                if abs(a) < 1.0:  # the door, square-headed in a stone frame
                    col[G[r, c]:G[r, c] + 3] = ids["door"]
                    col[G[r, c] + 3] = ids["plinth"]
                    n_door += abs(a) < 0.5
                elif abs(a) < 1.6:
                    col[G[r, c]:G[r, c] + 4] = ids["plinth"]
                elif int(round(a)) % 3 == 0:  # the small round-headed windows
                    col[G[r, c] + 1:G[r, c] + 3] = ids["glass"]
    if sacr.any():
        e_lo = int(np.median(G[sacr])) + 4
        e_hi = max(g["e_c"] - 1, e_lo + 2)
        k = (e_hi - e_lo) / max(g["sac_v"] - g["v_ws"], 1.0)
        for r, c in zip(*np.nonzero(sacr)):
            surf = e_lo + 1 + k * (g["sac_v"] - Vc[r, c])
            col = V[:, r, c]
            t = max(int(round(surf)) - 1, e_lo)
            col[G[r, c]:e_lo] = ids["field"]
            col[e_lo:t + 1] = ids["tile"]
            if surf > e_lo + 1.5:
                planes[:, r, c] = (surf, -k * nv[0], -k * nv[1])
        for r, c in zip(*np.nonzero(sacr & ~ndimage.binary_erosion(sacr) & (Vc > g["sac_v"] - 1.2))):
            if (r + c) % 4 == 0:
                V[G[r, c] + 2:G[r, c] + 4, r, c] = ids["glass"]
    if wing.any():
        e_w = int(np.median(G[wing])) + 4
        k = 0.9
        for r, c in zip(*np.nonzero(wing)):
            # (hipped down to the west and to the south: _hipped along the axis reversed)
            surf, grad = _hipped(Vc[r, c], -S[r, c], g["v_wing"] - 20, 20, -g["s_w"], e_w + 1, k, -ax, nv)
            col = V[:, r, c]
            t = max(int(round(surf)) - 1, e_w)
            col[G[r, c]:e_w] = ids["field"]
            col[e_w:t + 1] = ids["tile"]
            if surf > e_w + 1.5:
                planes[:, r, c] = (surf, grad[0], grad[1])
    return n_door


def _tower(ctx, r0, c0, cornice, apex, keep_off, others):
    """the tower on its square on the grid: white, slit windows, on each face a clock under a round-headed belfry
    opening, a grey eaves a metre out; the slate spire, square and flared at its foot, octagonal above, ball and
    cross"""
    V, G, ids, D, W = ctx["V"], ctx["G"], ctx["ids"], ctx["D"], ctx["W"]
    h = SIDE // 2
    zc = cornice - 6  # the dials' middle
    for r in range(r0 - h, r0 + h + 1):
        for c in range(c0 - h, c0 + h + 1):
            col = V[:, r, c]
            g = G[r, c]
            col[g:cornice] = ids["field"]
            col[g] = ids["plinth"]
            u, v = c - c0, r - r0
            fs = []
            if v == -h:
                fs.append(-u)  # the north face, seen from the north: west is right
            if v == h:
                fs.append(u)
            if u == -h:
                fs.append(v)
            if u == h:
                fs.append(-v)
            if len(fs) != 1:
                continue
            a = fs[0]
            for dz in range(-int(DIAL), int(DIAL) + 1):
                what = _dial(a, dz, DIAL)
                if what == "rim":  # white, its numerals dark at the quarters
                    col[zc + dz] = ids["hands"] if a == 0 or dz == 0 else ids["clock"]
                elif what is not None:
                    col[zc + dz] = ids["red" if what == "face" else "gold"]
            if a == 0:  # the belfry opening: round-headed, louvred, over the dial; slits down the shaft
                col[zc + 3:zc + 6] = ids["louvre"]
                for z in range(g + 4, zc - 3, 5):
                    col[z] = ids["glass"]
            elif abs(a) == 1:
                col[zc + 3:zc + 5] = ids["louvre"]
    # the eaves a metre out, grey
    for r in range(r0 - h - 1, r0 + h + 2):
        for c in range(c0 - h - 1, c0 + h + 2):
            if 0 <= r < D and 0 <= c < W and not keep_off[r, c] and not others[r, c]:
                V[cornice, r, c] = ids["plinth"]
    # the spire: flared at its foot over the eaves, square, then octagonal
    base = cornice + 1
    for z in range(base, apex + 1):
        f = (z - base) / (apex - base)
        w = (h + 0.5) * (1 - f) ** 1.05 + 0.9 * (1 - f) ** 8
        diag = w * (2.0 - 0.6 * min(f / 0.3, 1.0))  # (|u|+|v| bound: a square at the foot, an octagon from 30 %)
        for r in range(r0 - h - 1, r0 + h + 2):
            for c in range(c0 - h - 1, c0 + h + 2):
                u, v = abs(c - c0), abs(r - r0)
                if max(u, v) <= w and u + v <= diag:
                    V[z, r, c] = ids["slate"]
    V[apex + 1, r0, c0] = ids["gold"]  # the ball
    V[apex + 2:apex + 5, r0, c0] = ids["gold"]  # the cross
    V[apex + 3, r0, c0 - 1] = V[apex + 3, r0, c0 + 1] = ids["gold"]
