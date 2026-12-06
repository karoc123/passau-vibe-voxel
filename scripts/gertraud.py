"""Look at what you build: `node tools/preview.mjs gertraud` (in web/, ~70 s) rebuilds only this piece and puts it from
every side and at eye height beside the photographs below (data/cache/preview/gertraud/sheet.png).

St. Gertraud, the Innstadt's parish church on the Inn bank across from the Schaiblingsturm, built by hand over the
open data (passau.gertraud) as St. Paul (stpaul.py) is: OSM's outline and LoD2's heights read at build time, the hand
work in the silhouette, the roofs, the tower and its spire, the openings and the colours.

The data builds it as a grey-white block whose roof rises in steps, under a black pyramid stepped in coarse blocks.
The photographs show a white church framed in rose: rose pilasters at the corners and between the bays, a rose
cornice under the eaves, an oval window high in each bay over a round-arched one, one roof of red tiles over the nave
gabled at the west front and hipped at the east onto the lower hipped choir. The tower stands in the middle of the
west front, flush with it: white with rose corner pilasters, a door at its foot, a round window level with the
front's ovals, small arched windows over the eaves; over the nave's ridge the belfry: on each face a pair of louvred
round-arched lights under a rose hood, a white clock in a dark ring over them, the cornice, and over it a slim, steep
dark slate spire rising from four gablets, a gold ball and cross on its tip. The front either side of the tower: an
oval window over a round-arched one, the gable's rose verge over them.

OSM maps the church (way 37091832, its choir narrower at the east end) and the tower as a part (120540144, a 6.4 m
square in the front's middle). LoD2 holds the eaves (about 15 m), the nave's ridge (about 23 m), the choir's lower
ridge and the tower's tip (about 43 m over the ground); the belfry starts at the ridge (the photographs).

Sources (open): OSM's outlines, LoD2's heights. Photographs on Wikimedia Commons:
  "St. Gertraud und Mariahilf.jpg" (Aconcagua, CC BY-SA 3.0): from the Altstadt's Innkai -- the north side and the
    west front, the ovals, the tower's stages, the clocks, the spire over its gablets
  "Passau, die Kirche St. Gertraud.jpg" (Dguendel, CC BY 3.0): from the east above -- the nave's roof hipped onto the
    choir's, the belfry's paired lights and clocks, the rose corner pilasters
  "Passau, Inn, Schaiblingsturm und Kirche St. Gertraud.jpg" (Dguendel, CC BY 3.0): the spire over the Inn from the
    Schaiblingsturm
"""
import math

import numpy as np
from scipy import ndimage

from constants import M_SOLID
from station import _buildings, _clear, _edt, _outline, _vz
from stpaul import (DOOR, LOUVRE, PLINTH, ROSE, TRIM, WHITE, _bays, _cornice, _ctx, _paint, _pilasters,
                    _walked, _windows)
from veste import CLOCK, GLASS, GOLD, HANDS, STONE, TILE, _faces, _smooth, _wall_cell, smooth

CREDITS = ("Wikimedia Commons: 'St. Gertraud und Mariahilf.jpg' (Aconcagua, CC BY-SA 3.0), 'Passau, die Kirche "
           "St. Gertraud.jpg' and 'Passau, Inn, Schaiblingsturm und Kirche St. Gertraud.jpg' (Dguendel, CC BY 3.0)")

SLATE = ((74, 80, 90), M_SOLID)  # the spire's dark slate (as roof the renderer tiles it brown)

# what it is built in and reads: rows r0..r1, columns c0..c1 of the project grid (passau.SET_PIECES)
BOX = (1045, 1098, 1990, 2050)
CHURCH = 37091832
TOWER = 120540144  # the tower's square (building:part), flush with the west front


def build(vol, g, pal, osm, lod2, ways, note):
    """as stpaul.build"""
    from aoi import C0, R0
    ctx = _ctx(vol, g, pal, lod2, BOX, dict(
        field=WHITE, frame=ROSE, trim=TRIM, tile=TILE, spire=SLATE, louvre=LOUVRE, door=DOOR, plinth=PLINTH,
        stone=STONE, glass=GLASS, gold=GOLD, clock=CLOCK, hands=HANDS))
    V0 = ctx["V"].copy()
    planes = np.full((3, ctx["D"], ctx["W"]), np.nan, np.float32)
    what = _church(ctx, osm, C0 - BOX[2], R0 - BOX[0], np.asarray(ways), planes)
    note(f"St. Gertraud: {what}; after {CREDITS}")
    return (ctx["V"] != V0).any(axis=0), planes


def _church(ctx, osm, dx, dy, ways, planes):
    V, G, Z, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["D"], ctx["W"]
    ch = _outline(osm, CHURCH, dx, dy, D, W)
    tw = _outline(osm, TOWER, dx, dy, D, W)
    if ch is None or tw is None:
        return "WARNING no OSM outline of the church or its tower: not built"
    _, gg, m_ch = ch
    _, sq, tower = tw
    rr, cc = np.nonzero(m_ch)
    P = np.c_[cc + 0.5, rr + 0.5]
    _, vec = np.linalg.eigh(np.cov((P - P.mean(0)).T))
    ax = vec[:, 1] if vec[0, 1] > 0 else -vec[:, 1]
    nv = np.array([-ax[1], ax[0]])
    walk = _walked(osm, dx, dy, D, W)
    on_way = int((m_ch & (ways | walk)).sum())
    nave = m_ch & ~tower & ~ways & ~walk
    tower = tower & ~ways & ~walk
    shapes = {"nave": (gg, nave), "tower": (sq, tower)}
    _smooth(shapes)
    nave, tower = shapes["nave"][1], shapes["tower"][1]
    nave &= ~tower
    assert not ((nave | tower) & walk).any(), "St. Gertraud: the church stands on a mapped way"
    m = nave | tower
    tp = np.array(sq.exterior.coords)[:-1]
    centre = tp.mean(0)
    hs = max(np.ptp(tp @ ax), np.ptp(tp @ nv)) / 2
    others = _buildings(osm, {CHURCH, TOWER}, dx, dy, D, W)
    n_clear = _clear(ctx, ndimage.binary_dilation(m, iterations=2) & ~(others & ~m))

    h = _hall(ctx, nave, m, ax, nv, planes, ndimage.binary_dilation(tower, iterations=3))
    eave, ridge = h["eave"], h["ridge"]
    n_ledge = _cornice(ctx, m, eave - 1, walk | ways, others)
    n_win = _windows(ctx, gg, nave, sq, ax, eave, drop=7, tall=5)
    n_oval = _ovals(ctx, gg, nave, sq, ax, eave - 3)
    _pilasters(ctx, gg, nave, eave, ax)
    n_front = _front(ctx, h, centre @ nv, hs, eave)
    smooth("St. Gertraud: the nave", V, G, gg, nave, m, eave, BOX[::2])

    tz = Z[tower & np.isfinite(Z)]
    tip = _vz(ctx, tz.max()) + 3 if len(tz) else ridge + 22  # (LoD2's tip: the spire's top; the cross over it)
    tip = max(tip, ridge + 18)
    band = ridge
    _tower(ctx, tower, centre, ax, nv, hs, eave, band, tip, walk | ways, others)
    smooth("St. Gertraud: the tower", V, G, sq, tower, m, eave - 1, BOX[::2])
    return (f"the church on its outline ({n_clear} columns cleared first, {on_way} cells by a mapped way left out; "
            f"axis {math.degrees(math.atan2(-ax[1], ax[0])):.1f} deg north of east; eaves {eave}, nave's ridge "
            f"{ridge}, choir's {h['ridge_c']} over the volume's floor, the choir from {h['split'] - h['s_w']:.0f} m "
            f"along its {h['s_e'] - h['s_w']:.0f} m; {n_win} arched windows and {n_oval} ovals along the sides, "
            f"{n_front} of each on the front, {n_ledge} cells of cornice), the tower {2 * hs:.1f} m square, its "
            f"belfry from {band}, the cross's top at {tip}")


def _hall(ctx, nave, m, ax, nv, planes, near_tower):
    """the nave and its choir over the cells `nave`: walls in the field's colour to the eaves, the nave's roof gabled
    at the front (a white gable wall with a rose verge) and hipped at the east end down onto the choir's lower hipped
    roof; their planes into `planes`"""
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
    rr, cc = np.nonzero(nave)
    Pc = np.c_[cc + 0.5, rr + 0.5]
    s_of = np.full((D, W), np.nan)
    v_of = np.full((D, W), np.nan)
    s_of[rr, cc] = Pc @ ax
    v_of[rr, cc] = Pc @ nv
    e = _edt(nave)
    fin = np.isfinite(Z)
    eave = _vz(ctx, float(np.percentile(Z[nave & (e < 1.5) & fin], 40)))
    ridge = _vz(ctx, float(np.percentile(Z[nave & fin & ~near_tower], 98)))  # (LoD2's tower spills onto the nave)
    eave = min(eave, ridge - 6)
    s = s_of[nave]
    s_w, s_e = np.percentile(s, 0.5), np.percentile(s, 99.5)
    v_lo, v_hi = np.percentile(v_of[nave], 1), np.percentile(v_of[nave], 99)
    vc, half = (v_lo + v_hi) / 2, (v_hi - v_lo) / 2 + 0.5
    # the choir: where the outline narrows past the nave's middle (OSM: both its walls step in by 3 m)
    sb = np.floor(s_of - s_w)
    span = {}
    for k in range(int(s_e - s_w) + 1):
        vv = v_of[nave & (sb == k)]
        if len(vv):
            span[k] = (vv.min(), vv.max())
    ref = np.median([span[k] for k in span if k < 0.5 * (s_e - s_w)], axis=0)
    split = s_w + 0.75 * (s_e - s_w)
    for k in sorted(span):
        if k >= 0.5 * (s_e - s_w) and (span[k][0] > ref[0] + 1.5 or span[k][1] < ref[1] - 1.5):
            split = s_w + k
            break
    choir = nave & (s_of >= split)
    cv_lo, cv_hi = np.percentile(v_of[choir], 2), np.percentile(v_of[choir], 98)
    vc_c, half_c = (cv_lo + cv_hi) / 2, (cv_hi - cv_lo) / 2 + 0.5
    ridge_c = min(max(_vz(ctx, np.percentile(Z[choir & fin], 98)) if (choir & fin).any() else ridge - 3, eave + 4),
                  ridge - 2)
    k_n = (ridge - eave) / half
    k_c = (ridge_c - eave) / half_c
    s_hip = split + half  # (the nave's hip comes down to the eaves a half width past the choir's start)
    west = nave & (s_of < s_w + 1.4)  # the front's gable wall
    edge = m & (_edt(m) < 1.5)
    top = np.full((D, W), -1)
    for r, c in zip(*np.nonzero(nave)):
        v, s_ = v_of[r, c], s_of[r, c]
        slope = eave + 1 + k_n * (half - abs(v - vc))
        hip = eave + 1 + k_n * (s_hip - s_)
        surf, grad = (slope, -k_n * np.sign(v - vc) * nv) if slope <= hip else (hip, -k_n * ax)
        if choir[r, c]:
            cs, cg = _hipped(v, s_, vc_c, half_c, s_e + 0.5, eave + 1, k_c, ax, nv)
            if cs > surf:
                surf, grad = cs, cg
        top[r, c] = max(int(round(surf)) - 1, eave)
        if surf > eave + 1.5 and not west[r, c]:
            planes[:, r, c] = (surf, grad[0], grad[1])
    for r, c in zip(*np.nonzero(nave)):
        col = V[:, r, c]
        g0 = G[r, c]
        if eave <= g0 + 2:
            continue
        col[g0:eave] = ids["field"]
        t = top[r, c]
        if west[r, c]:
            col[eave:t + 1] = ids["field"]
            col[t + 1] = ids["frame"]  # (the verge)
        else:
            col[eave:t + 1] = ids["tile"]
        if edge[r, c]:
            col[g0:g0 + 2] = ids["plinth"]
            col[eave - 2] = ids["frame"]  # the frieze under the cornice
    return dict(eave=eave, ridge=ridge, ridge_c=ridge_c, top=top, west=west, choir=choir, vc=vc, half=half,
                v_of=v_of, s_of=s_of, split=split, s_w=s_w, s_e=s_e)


def _hipped(v, s, vc, half, s_end, base, k, ax, nv):
    slope = base + k * (half - abs(v - vc))
    hip = base + k * (s_end - s)
    return (slope, -k * np.sign(v - vc) * nv) if slope <= hip else (hip, -k * ax)


def _oval_at(V, ids, cells, zc):
    """an oval window three cells along its face (cells: the outer cells left, middle, right): three high in the
    middle, one at the sides, in a rose frame; only on the field's colour"""
    for k, (r, c) in enumerate(cells):
        mid = k == 1
        z0, z1 = (zc - 1, zc + 1) if mid else (zc, zc)
        for z in range(z0, z1 + 1):
            if V[z, r, c] == ids["field"]:
                V[z, r, c] = ids["glass"]
        for z in (z0 - 1, z1 + 1):
            _paint(V, (r, c), z, z, ids["field"], ids["frame"])


def _ovals(ctx, gg, m, sq, ax, zc):
    """an oval window high in each bay of the long and the east faces, over the arched windows (the photographs: a
    row of them under the north side's cornice). Returns their count"""
    from shapely.geometry import Point
    V, ids = ctx["V"], ctx["ids"]
    n = 0
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 5.0):
        if nx * ax[0] + ny * ax[1] > 0.8 or sq.buffer(0.6).contains(Point(x0 + ux * L / 2, y0 + uy * L / 2)):
            continue
        for t in _bays(L):
            hits = [_wall_cell(m, x0 + ux * (t + k), y0 + uy * (t + k), nx, ny) for k in (-1, 0, 1)]
            if any(h is None for h in hits) or len({h[:2] for h in hits}) < 3:
                continue
            _oval_at(V, ids, [h[:2] for h in hits], zc)
            n += 1
    return n


def _front(ctx, h, tv, hs, eave):
    """the west front either side of the tower (tv: its middle across the nave, hs: its half width): an oval window
    level with the sides' ones over a round-arched window, on the front's outer cells. Returns the windows a side"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    west, v_of, s_of, s_w = h["west"], h["v_of"], h["s_of"], h["s_w"]
    rr, cc = np.nonzero(west)
    n = 0
    for sgn in (-1, 1):
        d = (v_of[rr, cc] - tv) * sgn
        side = d >= hs
        if side.sum() < 4:
            continue
        dm = (hs + d[side].max()) / 2  # the half's middle
        # the outermost cell of each step of the face (the least s per v-strip)
        face = {}
        for r, c, dd in zip(rr[side], cc[side], d[side]):
            key = int(math.floor(dd - dm + 0.5))
            if key not in face or s_of[r, c] < s_of[face[key]]:
                face[key] = (r, c)
        if not all(k in face for k in (-1, 0, 1)):
            continue
        cells = [face[k * sgn] for k in (-1, 0, 1)]
        _oval_at(V, ids, cells, eave - 3)
        # the round-arched window: 3 wide, its crown 7 under the eaves, 5 high, a rose sill and keystone
        zt = eave - 7
        zb = zt - 4
        g0 = max(G[r, c] for r, c in cells)
        if zb < g0 + 2:
            continue
        for k, (r, c) in enumerate(cells):
            z1 = zt if k == 1 else zt - 1
            V[zb:z1 + 1, r, c] = ids["glass"]
            if k != 1:
                _paint(V, (r, c), zt, zt, ids["field"], ids["frame"])
            _paint(V, (r, c), zb - 1, zb - 1, ids["field"], ids["frame"])
        _paint(V, cells[1], zt + 1, zt + 1, ids["field"], ids["frame"])
        n += 1
    return n


def _tower(ctx, tower, centre, ax, nv, hs, eave, band, tip, keep_off, others):
    """the tower on its square: white with rose corner pilasters; a door at its west foot under an arch, a window over
    it, a round window level with the front's ovals, two small arched windows over the eaves; from `band` (at the
    nave's ridge) the belfry: in each face two louvred lights under a rose hood, a clock over them (a white dial in a
    rose panel, dark hands), the cornice as a white ledge; then four small slate gablets at the foot of the slim
    octagonal slate spire, a gold ball and cross"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    D, W = tower.shape
    edge = tower & (_edt(tower) < 1.5)
    cornice = band + 10
    zc_clock = band + 7
    for r, c in zip(*np.nonzero(tower)):
        p = np.array([c + 0.5, r + 0.5]) - centre
        u, v = float(p @ ax), float(p @ nv)
        col = V[:, r, c]
        g0 = G[r, c]
        col[g0:cornice + 1] = ids["field"]
        col[cornice + 1] = ids["trim"]  # (the cornice's top round the spire's foot)
        if not edge[r, c]:
            continue
        a = v if abs(u) >= abs(v) else u  # (along the face)
        face_w = abs(u) >= abs(v) and u < 0
        col[g0:g0 + 2] = ids["plinth"]
        corner = hs - abs(a) < 0.8
        if corner:
            col[g0 + 2:cornice] = ids["frame"]
        for z in (eave - 2, band, cornice - 1):
            col[z] = ids["frame"]
        col[cornice] = ids["trim"]
        # a small slate gablet in each face's middle against the spire's foot (as wide as the whole face, they made
        # the spire a blunt block as wide as the tower)
        if abs(a) < 1.6:
            col[cornice + 1:cornice + 3 - int(abs(a) > 0.6) + 1] = ids["spire"]
        if corner:
            continue
        if face_w and abs(a) <= 1.5:  # the door: 3 m wide, 4 high and its arch, in a stone frame
            col[g0:g0 + 4] = ids["door"]
            col[g0 + 4] = ids["door"] if abs(a) < 1.0 else ids["stone"]
            col[g0 + 5] = ids["door"] if abs(a) < 0.5 else ids["stone"]
            if abs(a) < 0.5:
                col[g0 + 6] = ids["stone"]
        if face_w and abs(a) <= 1.0 and eave - 9 > g0 + 7:  # a window over the door, its arch
            col[eave - 10:eave - 7] = ids["glass"]
            col[eave - 7] = ids["glass"] if abs(a) < 0.5 else ids["frame"]
            col[eave - 11] = ids["frame"]
        if face_w and abs(a) <= 1.2:  # the round window level with the front's ovals
            zc = eave - 3
            if abs(a) < 0.6:
                col[zc - 1:zc + 2] = ids["glass"]
                col[zc - 2] = col[zc + 2] = ids["frame"]
            else:
                col[zc] = ids["glass"]
                col[zc - 1] = col[zc + 1] = ids["frame"]
        if abs(a) < 0.6:  # two small arched windows over the eaves, under the belfry
            for z0 in (eave + 1, eave + 5):
                if z0 + 3 < band:
                    col[z0:z0 + 3] = ids["glass"]
                    col[z0 - 1] = col[z0 + 3] = ids["frame"]
        # the belfry: two louvred lights, a metre wide and three high, a rose pier between, a rose hood over them
        zb, zt = band + 1, band + 3
        if 0.5 <= abs(a) < 1.6:
            col[zb:zt + 1] = ids["louvre"]
        if abs(a) < 2.2:
            col[zt + 1] = ids["frame"]
            col[band] = ids["frame"]
        elif abs(a) < 2.8:
            col[zb:zt + 2] = ids["frame"]
        # the clock: 5 m across, a white dial on a rose panel, a dark mark at 6 and dark hands (from afar
        # a clock, not a dot: a white disc on the white wall was lost, a dark rim round it read as a black blot)
        if abs(a) < 2.8:
            col[zc_clock - 3:zc_clock + 3] = ids["frame"]
        for dz in range(-2, 3):
            d = math.hypot(a, dz)
            if d <= 2.6:
                hand = d < 0.5 or (abs(a) < 0.5 and 0 < dz <= 1.5) or (abs(dz) < 0.5 and 0 < a <= 1.6)
                mark = d > 1.5 and abs(a) < 0.5 and dz < 0  # (at 6 only: the face's steps off the grid show two
                # layers of cells, and a mark at 9 or 3 ran into the hands, a bar across the dial)
                col[zc_clock + dz] = ids["hands" if hand or mark else "clock"]
    # the band under the belfry and the main cornice as ledges a metre out
    ring = ndimage.binary_dilation(tower) & ~tower & ~keep_off & ~others
    for r, c in zip(*np.nonzero(ring)):
        for z in (band, cornice):
            if V[z, r, c] == 0:
                V[z, r, c] = ids["trim"]
    # the spire: an octagon on the deck, narrowing evenly to its apex, then the ball and the cross
    r_c, c_c = int(math.floor(centre[1])), int(math.floor(centre[0]))
    base = cornice + 1
    apex = tip - 3
    R = int(hs) + 2
    for z in range(base, apex + 1):
        f = (z - base) / max(apex - base, 1)
        hw = (hs - 1.4) * (1 - f) + 0.4 * f  # (slim: its foot two thirds of the tower's width, the photographs)
        for r in range(r_c - R, r_c + R + 1):
            for c in range(c_c - R, c_c + R + 1):
                if not (0 <= r < D and 0 <= c < W):
                    continue
                p = np.array([c + 0.5, r + 0.5]) - centre
                pu, pv = abs(float(p @ ax)), abs(float(p @ nv))
                if max(pu, pv) <= hw and pu + pv <= 1.35 * hw:
                    V[z, r, c] = ids["spire"]
    V[base:apex + 1, r_c, c_c] = ids["spire"]  # (its axis: the octagon's last layers miss a cell off its middle)
    V[apex + 1, r_c, c_c] = ids["gold"]
    V[apex + 2:tip + 1, r_c, c_c] = ids["gold"]
    across = (0, 1) if abs(nv[0]) >= abs(nv[1]) else (1, 0)
    for k in (-1, 1):
        V[tip - 1, r_c + k * across[0], c_c + k * across[1]] = ids["gold"]
