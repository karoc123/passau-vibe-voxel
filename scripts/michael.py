"""Look at what you build: `node tools/preview.mjs michael` (in web/, ~30 s) rebuilds only this piece and puts it from
every side and at eye height beside the photographs below (data/cache/preview/michael/sheet.png).

St. Michael, the Jesuits' church over the Inn (1677), built by hand over the open data (passau.michael) with St. Paul's
builders (stpaul.py): OSM's outlines and LoD2's heights read at build time, the hand work in the silhouette, the
roofs, the towers and their caps, the openings and the colours.

The data builds it as one lumpy block, pink and orange, the towers two orange slabs without caps. The photographs
show a salmon-rose church framed in white: white pilasters between the bays and at the corners, a white cornice
under the eaves, a tall round-arched window in each bay and a round one over it under the cornice; one roof of red
tiles over the nave, gabled at the west, a lower one hipped over the choir, the nave's gable standing over it. The
west front stands between two towers, white, its gable a white pediment over the roof. The towers, white too,
rise two stages over the eaves, the upper one set back, corner pilasters and cornices standing out, an
arched window in the lower stage and a louvred opening in the belfry, and low green copper caps with a finial. A
slender dark tower with a pointed green cap stands on the choir's hip. Against the south side of the nave's west end
a lower rose chapel with a red roof hipped to the south, east of it white wings under grey-green roofs and a white
turret with a red pyramid.

OSM maps the church (way 98607522) with the nave, the towers and the chapel as parts; LoD2 has the same masses two
metres further south, the south tower six (its part, 153226186, lies in the nave). The church here stands on
LoD2's masses: the towers where LoD2 rises over the ridge in the west half, squared and set as they stand; the
nave and the choir as rectangles over its cells, the choir where they narrow; the chapel the same over its own;
the wings on LoD2's cells as they are. The eaves and ridges are LoD2's, the towers' finials its tops.

Sources (open): OSM's outlines, LoD2's heights. Photographs on Wikimedia Commons:
  "Kirche St. Michael samt Inn, Passau, 07.07.2018.jpg" (Liberaler Humanist, CC BY-SA 3.0): the south side whole
    from the Inn -- the towers and their caps, the rose nave framed in white, the chapel, the east tower, the wings
  "Passau, Veste Oberhaus, Blick zur Kirche St. Michael.jpg" (Dguendel, CC BY 3.0): from the north, above -- the
    nave's roof over the choir's, the arched and the round windows, a tower
  "Passau, St. Michael (1).jpg" (Cmcmcm1, CC BY-SA 4.0): the west front from below -- rose fields in white, the
    portal, the windows, the pediment between the towers
  "Glockenturm, St. Michael.jpg" (Rosa-Maria Rinkl, CC BY-SA 4.0): a tower's stages, the upper set back
  "St. Michael Veste Oberhaus.jpg" (Aconcagua, CC BY-SA 3.0) and "20230213 St. Michael Passau 01.jpg" (Flocci
    Nivis, CC BY 4.0): the church from the Oberhaus and from Mariahilf, its roofs and towers in the town
"""
import math

import numpy as np
from scipy import ndimage

from constants import M_SOLID
from station import _buildings, _clear, _edt, _outline, _vz
from stpaul import (DOOR, LOUVRE, PLINTH, WHITE, _bays, _cornice, _ctx, _hall, _hipped, _pilasters, _walked,
                    _windows)
from veste import COPPER, GLASS, GOLD, SHEET, STONE, TILE, _faces, _smooth, _wall_cell, smooth

CREDITS = ("Wikimedia Commons: 'Kirche St. Michael samt Inn, Passau, 07.07.2018.jpg' (Liberaler Humanist, CC BY-SA "
           "3.0), 'Passau, Veste Oberhaus, Blick zur Kirche St. Michael.jpg' (Dguendel, CC BY 3.0), 'Passau, St. "
           "Michael (1).jpg' (Cmcmcm1, CC BY-SA 4.0), 'Glockenturm, St. Michael.jpg' (Rosa-Maria Rinkl, CC BY-SA "
           "4.0), 'St. Michael Veste Oberhaus.jpg' (Aconcagua, CC BY-SA 3.0), '20230213 St. Michael Passau 01.jpg' "
           "(Flocci Nivis, CC BY 4.0)")

# (the photographs' salmon is pale; St. Paul's rose, a little warmer. Darker read as brick under the sun)
FIELD = ((236, 198, 182), M_SOLID)  # the render between the white frames
SHAFT = ((92, 94, 96), M_SOLID)  # the east tower's dark shaft

BOX = (735, 845, 2250, 2365)
CHURCH = 98607522
NAVE = 290675101
TOWERS = (153226186, 153226187)
CHAPEL = 290675108
WINGS = (290675106, 290675104)  # the aisle and the turret east of the chapel
CAP = 4  # m of the towers' copper caps over their cornices (the photographs: low, under a third of the belfry)
FINIAL = 2  # m of the gold finial over the cap: the towers' top LoD2's


def build(vol, g, pal, osm, lod2, ways, note):
    """as stpaul.build"""
    from aoi import C0, R0
    ctx = _ctx(vol, g, pal, lod2, BOX, dict(
        field=FIELD, frame=WHITE, tile=TILE, copper=COPPER, gold=GOLD, glass=GLASS, louvre=LOUVRE, door=DOOR,
        plinth=PLINTH, stone=STONE, sheet=SHEET, shaft=SHAFT))
    V0 = ctx["V"].copy()
    planes = np.full((3, ctx["D"], ctx["W"]), np.nan, np.float32)
    what = _church(ctx, osm, C0 - BOX[2], R0 - BOX[0], np.asarray(ways), planes)
    note(f"St. Michael: {what}; after {CREDITS}")
    return (ctx["V"] != V0).any(axis=0), planes


def _rect(s0, s1, v0, v1, ax, nv):
    from shapely.geometry import Polygon
    return Polygon([s * ax + v * nv for s, v in ((s0, v0), (s1, v0), (s1, v1), (s0, v1))])


def _church(ctx, osm, dx, dy, ways, planes):
    from shapely.ops import unary_union
    from ways import cells
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
    ours = [_outline(osm, i, dx, dy, D, W) for i in (CHURCH, NAVE, *TOWERS, CHAPEL, *WINGS)]
    if ours[0] is None:
        return "WARNING no OSM outline of the church: not built"
    osm_m = np.any([o[2] for o in ours if o is not None], axis=0)
    fin = np.isfinite(Z)
    Zv = np.where(fin, Z + ctx["off"], 0.0)  # LoD2's heights in the volume's z
    H = Zv - G  # and over the ground
    near = ndimage.binary_dilation(osm_m, iterations=4)
    lab, n = ndimage.label((H >= 20) & near)
    if n == 0:
        return "WARNING no LoD2 mass over 20 m at the church: not built"
    body = lab == 1 + int(np.argmax(ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))))
    rr, cc = np.nonzero(body)
    P = np.c_[cc + 0.5, rr + 0.5]
    _, vec = np.linalg.eigh(np.cov((P - P.mean(0)).T))
    ax = vec[:, 1] if vec[0, 1] > 0 else -vec[:, 1]  # the nave's axis, pointing east
    nv = np.array([-ax[1], ax[0]])
    X, Y = np.meshgrid(np.arange(W) + 0.5, np.arange(D) + 0.5)
    S, Vc = X * ax[0] + Y * ax[1], X * nv[0] + Y * nv[1]
    walk = _walked(osm, dx, dy, D, W)

    # the towers: LoD2 over the ridge in the west half, each squared on its cells, both as wide as the wider
    s_mid = float(np.median(S[body]))
    ridge_h = float(np.percentile(H[body & (S > s_mid)], 95))
    tl, tn = ndimage.label(body & (S < s_mid) & (H > ridge_h + 3))
    sizes = ndimage.sum(np.ones_like(tl), tl, range(1, tn + 1))
    picks = [1 + int(k) for k in np.argsort(sizes)[::-1][:2] if sizes[k] >= 12]
    if len(picks) != 2:
        return f"WARNING LoD2 shows {len(picks)} towers over the ridge, not two: not built"
    boxes = [(S[tl == k].min(), S[tl == k].max(), Vc[tl == k].min(), Vc[tl == k].max()) for k in picks]
    hs = max(max(b[1] - b[0], b[3] - b[2]) + 1 for b in boxes) / 2
    s_w = min(b[0] for b in boxes) - 0.5  # the front's line
    towers = sorted(((s_w + hs, (b[2] + b[3]) / 2) for b in boxes), key=lambda t: t[1])  # (s, v) of their middles
    s_t = s_w + 2 * hs  # their east faces
    sqs = [_rect(cs - hs, cs + hs, cv - hs, cv + hs, ax, nv) for cs, cv in towers]

    # the nave and the choir: rectangles over LoD2's cells east of the towers, the choir from where they narrow (as
    # _hall finds it: the nave's east gable stands there)
    rest = body & (S > s_t)
    s_e = float(np.percentile(S[body], 99.5)) + 0.5
    span = {}
    for k in range(int(s_e - s_t)):
        vv = Vc[rest & (np.floor(S - s_t) == k)]
        if len(vv) > 3:
            span[k] = (np.percentile(vv, 2), np.percentile(vv, 98))
    ref = np.median([span[k] for k in span if k < 0.5 * (s_e - s_t)], axis=0)
    split = s_t + next((k for k in sorted(span) if k >= 0.5 * (s_e - s_t) and
                        (span[k][0] > ref[0] + 1.5 or span[k][1] < ref[1] - 1.5)), 0.62 * (s_e - s_t))
    ch = np.median([span[k] for k in span if s_t + k >= split], axis=0)
    hall_g = unary_union([
        _rect(s_w, s_t + 0.01, towers[0][1] + hs - 0.01, towers[1][1] - hs + 0.01, ax, nv),  # the front between them
        _rect(s_t, split + 0.01, ref[0] - 0.5, ref[1] + 0.5, ax, nv),
        _rect(split, s_e, ch[0] - 0.5, ch[1] + 0.5, ax, nv)])
    shapes = {"hall": (hall_g, np.zeros((D, W), bool))}
    shapes["hall"][1][cells(hall_g, D, W)] = True
    for i, sq in enumerate(sqs):
        shapes[i] = (sq, np.zeros((D, W), bool))
        shapes[i][1][cells(sq, D, W)] = True
    on_way = 0
    for _, m_ in shapes.values():
        on_way += int((m_ & (ways | walk)).sum())
        m_ &= ~ways & ~walk
    _smooth(shapes)
    hall = shapes["hall"][1]
    tower_ms = [shapes[i][1] & ~hall for i in range(2)]
    m = hall | tower_ms[0] | tower_ms[1]
    assert not (m & walk).any(), "St. Michael: the church stands on a mapped way"

    # the lower parts on LoD2's cells: the chapel (the mass over 8 m most in OSM's chapel), the wings east of it
    low, ln = ndimage.label((H >= 8) & near & ~ndimage.binary_dilation(m) & ~ways & ~walk)
    chapel = np.zeros((D, W), bool)
    if ours[4] is not None and ln:
        hit = ndimage.sum(ours[4][2], low, range(1, ln + 1))
        if hit.max() > 0:
            chapel = low == 1 + int(np.argmax(hit))
    others = _buildings(osm, {CHURCH, NAVE, *TOWERS, CHAPEL, *WINGS}, dx, dy, D, W)
    wings = (H >= 8) & near & ~m & ~ndimage.binary_dilation(chapel) & (S > s_t) & ~ways & ~walk & ~others
    union = m | chapel | wings
    n_clear = _clear(ctx, (ndimage.binary_dilation(union, iterations=2) | osm_m) & ~(others & ~union))

    h = _hall(ctx, hall, m, ax, nv, planes)
    eave, ridge = h["eave"], h["ridge"]
    for tm in tower_ms:
        for r, c in zip(*np.nonzero(tm)):
            V[G[r, c]:eave, r, c] = ids["field"]
    n_ledge = _cornice(ctx, m, eave - 1, walk | ways, others)
    # the arched windows lower than St. Paul's: the round ones over them under the cornice
    n_win = _windows(ctx, hall_g, hall, unary_union(sqs), ax, eave, drop=8)
    n_win += sum(_windows(ctx, sq, tm, sq.buffer(-hs), ax, eave, drop=8) for sq, tm in zip(sqs, tower_ms))
    n_ocu = _oculi(ctx, hall_g, hall, unary_union(sqs), ax, eave)
    _pilasters(ctx, hall_g, hall, eave, ax)
    _pilasters(ctx, sqs[0], tower_ms[0], eave, ax)
    _pilasters(ctx, sqs[1], tower_ms[1], eave, ax)
    vf = (towers[0][1] + towers[1][1]) / 2
    _front(ctx, h, Vc, vf, towers[1][1] - hs - vf, eave, ridge)
    smooth("St. Michael: the nave", V, G, hall_g, hall, m, eave, BOX[::2])
    tips = []
    for (cs, cv), sq, tm in zip(towers, sqs, tower_ms):
        tz = Zv[tm & fin]
        tip = max(int(round(tz.max())), ridge + 8)
        _tower(ctx, tm, cs * ax + cv * nv, ax, nv, hs, eave, tip, walk | ways, others)
        smooth("St. Michael: a tower", V, G, sq, tm, m, eave - 1, BOX[::2])
        tips.append(tip)
    e_tip = _east_tower(ctx, h, hall, Zv, planes)
    # the front and the towers white, the rose the nave's alone (the photographs from the Inn); after the windows,
    # which go only into the field
    for mk in (*tower_ms, h["west"]):
        sub = V[:, mk]
        sub[sub == ids["field"]] = ids["frame"]
        V[:, mk] = sub

    what_c = _chapel(ctx, chapel, union, ax, walk | ways, others, planes)
    _wings(ctx, wings, Zv)
    return (f"the church on LoD2's masses ({n_clear} columns cleared first, {on_way} cells by a mapped way left out; "
            f"axis {math.degrees(math.atan2(ax[1], ax[0])):.1f} deg off east; eaves {eave}, the nave's ridge {ridge}, "
            f"the choir's {h['ridge_c']} m over the volume's floor, the choir from {split - s_w:.0f} m along its "
            f"{s_e - s_w:.0f} m; {n_win} arched windows, {n_ocu} round ones, {n_ledge} cells of cornice), the towers "
            f"{2 * hs:.0f} m square, their finials at {tips}, the east tower's tip at {e_tip}; {what_c}; "
            f"{int(wings.sum())} cells of wings")


def _oculi(ctx, gg, m, sq, ax, eave):
    """a round window over each bay's arched one, under the frieze: glass 3 m wide and 2 high, a sill in the frame's
    colour (on the faces _windows takes)"""
    from shapely.geometry import Point
    V, ids = ctx["V"], ctx["ids"]
    n = 0
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 5.0):
        if nx * ax[0] + ny * ax[1] > 0.8 or sq.buffer(0.6).contains(Point(x0 + ux * L / 2, y0 + uy * L / 2)):
            continue
        for t in _bays(L):
            hits = [_wall_cell(m, x0 + ux * (t + k), y0 + uy * (t + k), nx, ny) for k in (-1, 0, 1)]
            if any(h is None for h in hits) or any(h[3] is not None and V[eave - 4, h[3][0], h[3][1]] != 0
                                                   for h in hits):
                continue
            for k, (r, c, _, _) in zip((-1, 0, 1), hits):
                if V[eave - 4, r, c] == ids["field"]:
                    V[eave - 4:eave - 2, r, c] = ids["glass"]
                    V[eave - 5, r, c] = ids["frame"]
                    if k == 0:
                        V[eave - 2, r, c] = ids["frame"]
            n += 1
    return n


def _front(ctx, h, Vc, vf, hw, eave, ridge):
    """the west front between the towers (vf: its middle across the nave, hw: its half width): its gable a white
    pediment standing a metre over the roof, an oval window in it; under the eaves pilasters (the front white, as
    _church makes it), the portal in a stone frame in the middle, a tall arched window over it, round ones beside"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    west, top = h["west"], h["top"]
    zo = (eave + ridge) // 2
    for r, c in zip(*np.nonzero(west)):
        col = V[:, r, c]
        g0 = G[r, c]
        a = Vc[r, c] - vf  # across the front from its middle
        col[eave:top[r, c] + 2] = ids["frame"]
        if abs(a) < 1.0:
            col[zo:zo + 2] = ids["glass"]
        if abs(a) > hw - 1.2 or 3.0 <= abs(a) < 4.2:  # the pilasters
            col[g0 + 2:eave - 2] = ids["frame"]
        if abs(a) <= 1.5:  # the portal: 3 m wide, 5 high and its arch
            col[g0:g0 + 5] = ids["door"]
            col[g0 + 5] = ids["door"] if abs(a) < 1.0 else ids["stone"]
            col[g0 + 6] = ids["stone"]
            col[eave - 13:eave - 8] = ids["glass"]  # the window over it
            col[eave - 8] = ids["glass"] if abs(a) < 1.0 else ids["frame"]
            col[eave - 14] = ids["frame"]
        elif abs(a) <= 2.5:
            col[g0:g0 + 7] = ids["stone"]
        if 5.0 <= abs(a) < 7.0 and abs(a) < hw - 1.2:  # a round window either side
            col[eave - 4:eave - 2] = ids["glass"]
            col[eave - 5] = ids["frame"]


def _tower(ctx, tm, centre, ax, nv, hs, eave, tip, keep_off, others):
    """a front tower on its square: over the eaves a stage with an arched window in each face, its cornice a ledge, a
    belfry set back a metre with a louvred opening in each face, its cornice; white, the corner pilasters standing
    out; over it the low copper cap, the gold finial at `tip`"""
    V, ids = ctx["V"], ctx["ids"]
    D, W = tm.shape
    cornice = tip - CAP - FINIAL
    band = eave + int(round((cornice - eave) * 0.55))
    up = hs - 1.0  # the belfry's half width
    r_c, c_c = int(math.floor(centre[1])), int(math.floor(centre[0]))
    R = int(hs) + 2
    for r in range(r_c - R, r_c + R + 1):
        for c in range(c_c - R, c_c + R + 1):
            if not (0 <= r < D and 0 <= c < W):
                continue
            p = np.array([c + 0.5, r + 0.5]) - centre
            u, v = float(p @ ax), float(p @ nv)
            d = max(abs(u), abs(v))
            a = v if abs(u) >= abs(v) else u  # along the face
            col = V[:, r, c]
            if tm[r, c]:
                col[eave:band] = ids["frame"]
                col[band] = ids["frame"]
                col[eave - 2] = ids["frame"]
                if d > hs - 1:  # the stage's faces
                    if hs - abs(a) < 1.2:
                        col[eave:band] = ids["frame"]
                    elif abs(a) <= 1.0:
                        col[eave + 2:band - 2] = ids["glass"]
                        col[band - 2] = ids["glass"] if abs(a) < 0.5 else ids["frame"]
                        col[eave + 1] = ids["frame"]
            elif d <= hs + 0.8 and not keep_off[r, c] and not others[r, c] and col[band] == 0:
                col[band] = ids["frame"]  # (the stage's cornice a metre out)
            if d <= up:
                col[band + 1:cornice] = ids["frame"]
                col[cornice] = ids["frame"]
                if d > up - 1:
                    if up - abs(a) < 1.2:
                        col[band + 1:cornice] = ids["frame"]
                    elif abs(a) <= 1.0:
                        col[band + 2:cornice - 2] = ids["louvre"]
                        col[cornice - 2] = ids["louvre"] if abs(a) < 0.5 else ids["frame"]
            elif d <= up + 0.8 and col[cornice] == 0:
                col[cornice] = ids["frame"]
            for z in range(cornice + 1, cornice + CAP + 1):
                f = (z - cornice - 1) / CAP
                if d <= (up + 0.3) * (1 - f) ** 1.4 + 0.3:
                    col[z] = ids["copper"]
    V[cornice + CAP + 1:tip + 1, r_c, c_c] = ids["gold"]


def _east_tower(ctx, h, hall, Zv, planes):
    """the slender tower on the choir's hip: where LoD2 rises over the choir's ridge, 3 m square, a dark shaft from the
    roof, a white cornice, a pointed copper cap and a gold tip; returns the tip's z (None: LoD2 shows none)"""
    V, ids = ctx["V"], ctx["ids"]
    spike = h["choir"] & (Zv > h["ridge_c"] + 1.5)
    if not spike.any():
        return None
    rr, cc = np.nonzero(spike)
    r0, c0 = int(round(rr.mean())), int(round(cc.mean()))
    tip = max(int(round(Zv[spike].max())) + 2, h["ridge"] + 3)
    for r in range(r0 - 1, r0 + 2):
        for c in range(c0 - 1, c0 + 2):
            if not hall[r, c]:
                continue
            col = V[:, r, c]
            col[h["eave"]:tip - 4] = ids["shaft"]
            col[tip - 5] = ids["frame"]
            col[tip - 4:tip - 2] = ids["copper"]
            planes[:, r, c] = np.nan
    V[tip - 2:tip, r0, c0] = ids["copper"]
    V[tip, r0, c0] = ids["gold"]
    return tip


def _chapel(ctx, chapel, union, ax_c, keep_off, others, planes):
    """the chapel on LoD2's cells, squared to its axis: rose walls framed in white, arched windows, a roof of tiles
    gabled against the nave and hipped at its far end"""
    from shapely.ops import unary_union
    from ways import cells
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
    if chapel.sum() < 30:
        return "no chapel in LoD2"
    rr, cc = np.nonzero(chapel)
    P = np.c_[cc + 0.5, rr + 0.5]
    # (square to the church, not to its own cells: its faces then run with the church's and meet them without a pocket)
    ax = np.array([-ax_c[1], ax_c[0]])
    rest = union & ~chapel
    if (np.c_[np.nonzero(rest)[1] + 0.5, np.nonzero(rest)[0] + 0.5].mean(0) - P.mean(0)) @ ax > 0:
        ax = -ax  # pointing away from the church: the hip there
    nv = np.array([-ax[1], ax[0]])
    s, v = P @ ax, P @ nv
    # (its near end run into the church and cut by it: it meets the church along the church's wall, not in steps)
    s0, s1 = np.percentile(s, 1) - 4, np.percentile(s, 99) + 0.5
    v0, v1 = np.percentile(v, 2) - 0.5, np.percentile(v, 98) + 0.5
    gg = unary_union([_rect(s0, s1, v0, v1, ax, nv)])
    m = np.zeros((D, W), bool)
    m[cells(gg, D, W)] = True
    m &= ~(union & ~chapel) & ~keep_off
    shapes = {"chapel": (gg, m)}
    _smooth(shapes)
    m = shapes["chapel"][1]
    fin = np.isfinite(Z)
    eave = _vz(ctx, np.percentile(Z[m & (_edt(m) < 1.5) & fin], 40))
    # (the ridge on its own LoD2 cells clear of the church: by the church's wall LoD2 has the church's heights, and
    # the chapel's roof stood twice as steep as the photographs')
    own = chapel & fin & ~ndimage.binary_dilation(rest, iterations=3)
    ridge = max(_vz(ctx, np.percentile(Z[own if own.sum() > 10 else chapel & fin], 95)), eave + 3)
    vc, half = (v0 + v1) / 2, (v1 - v0) / 2
    k = (ridge - eave) / half
    edge = _edt(m) < 1.5
    for r, c in zip(*np.nonzero(m)):
        p = np.array([c + 0.5, r + 0.5])
        surf, grad = _hipped(p @ nv, p @ ax, vc, half, s1, eave + 1, k, ax, nv)
        col = V[:, r, c]
        g0 = G[r, c]
        col[g0:eave] = ids["field"]
        col[eave:max(int(round(surf)) - 1, eave) + 1] = ids["tile"]
        if edge[r, c]:
            col[g0:g0 + 2] = ids["plinth"]
            col[eave - 2] = ids["frame"]
        if surf > eave + 1.5:
            planes[:, r, c] = (surf, grad[0], grad[1])
    _cornice(ctx, m, eave - 1, keep_off, others)
    n = _windows(ctx, gg, m, gg.buffer(-50), np.zeros(2), eave)
    _pilasters(ctx, gg, m, eave, np.zeros(2))
    smooth("St. Michael: the chapel", V, G, gg, m, union | m, eave, BOX[::2])
    return f"the chapel {s1 - s0:.0f} by {v1 - v0:.0f} m, eaves {eave}, ridge {ridge}, {n} windows"


def _wings(ctx, wings, Zv):
    """the low wings east of the chapel on LoD2's cells as they stand: white walls under grey-green roofs; the turret
    (over 18 m) under a red pyramid"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    turret = wings & (Zv - G >= 18)
    d = _edt(turret)
    et = int(round(np.percentile(Zv[turret], 10))) - 2 if turret.any() else 0
    for r, c in zip(*np.nonzero(wings)):
        col = V[:, r, c]
        z = int(round(Zv[r, c]))
        if turret[r, c]:
            col[G[r, c]:et] = ids["frame"]
            col[et:et + int(math.ceil(d[r, c]))] = ids["tile"]
        else:
            col[G[r, c]:z - 1] = ids["frame"]
            col[z - 1] = ids["sheet"]
    # a window every third cell of their outer faces, a storey apart: blank, they read as white boxes. Set in the wall
    # cell itself, not as a reveal: their faces run off the grid
    D, W = wings.shape
    for r, c in zip(*np.nonzero(wings & ~turret)):
        if (r + c) % 3:
            continue
        top = int(round(Zv[r, c])) - 3
        for z in range(int(G[r, c]) + 2, top, 3):
            if any(0 <= rr < D and 0 <= cc < W and V[z, rr, cc] == 0
                   for rr, cc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1))):
                V[z:z + 2, r, c] = ids["glass"]
