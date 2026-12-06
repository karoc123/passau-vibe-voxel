"""Look at what you build: `node tools/preview.mjs stpaul` (in web/, ~30 s) rebuilds only this piece and puts it from
every side and at eye height beside the photographs below (data/cache/preview/stpaul/sheet.png).

St. Paul, the Altstadt's parish church (Carlo Antonio Carlone, 1678), built by hand over the open data
(passau.stpaul), as Mariahilf (mariahilf.py) and the castles (veste.py) are: OSM's outlines and LoD2's heights read at
build time, the hand work in the silhouette, the roofs, the tower and its spire, the openings and the colours.

The data builds it as one red block under a lumpy roof with a tall red shaft at its west end. The photographs show a
white church framed in rose: rose pilasters between the bays and at the corners, a rose cornice under the eaves, a
tall round-arched window in each bay, one roof of plain red tiles over the nave gabled at both ends and a lower one
hipped over the choir, so the nave's white east gable stands over the choir's roof. The west front is a white screen
gable with a rose verge and stone urns at its corners, an oval window either side of the tower. The tower stands in
the middle of the front, half out of it: rose and white, a door at its foot, a louvred round-arched opening in each
face of its top stage, a clock over each opening under a pediment, and over the pediments a tall pyramid of dark
weathered copper with a gold ball and cross.

OSM maps the church (way 100542162) with the tower's front half in it and the tower's outline as a part (100542159,
6.4 m deep and 8.1 m wide: the rest of its square stands in the nave); the tower here is that square whole. LoD2
holds the nave's eaves and ridge and the choir's lower ridge (where it falls along the axis, the choir begins), and
the tower's tip; the cornice under the spire is a spire's height (the surface model, DOM20: the shaft's full width up
to 43 m, the tip at 51 m) under it.

Sources (open): OSM's outlines (the church, its tower), LoD2's heights, DOM20 for the tower's profile, DOP20 for the
roof's colour. Photographs on Wikimedia Commons:
  "Church of St. Paul in Passau.jpg" (High Contrast, CC BY 3.0 de): the north side whole -- white walls, rose
    pilasters and cornice, the round-arched windows, the nave's gable over the choir's hipped roof, the tower
  "Passau St Paul Turm.jpg" (Andreas Praefcke, CC BY 3.0): the tower's top stage -- the louvred arches, the clocks
    under the pediments, the copper pyramid, ball and cross
  "Stadtpfarrkirche St. Paul, Passau.jpg" and "Kirche St. Paul, Passau.jpg" (Rosa-Maria Rinkl, CC BY-SA 4.0): the
    west front -- the tower in its middle, the screen gable with its volutes, oval windows and urns
  "St. Paul und Dom St. Stephan (Passau).jpg" (Aconcagua, CC BY-SA 3.0): the church beside the Dom from the Oberhaus
  "20230214 St. Paul Passau.jpg" and "20230212 St. Paul Passau 01.jpg" (Flocci Nivis, CC BY 4.0): the roofs from
    above, the Paulusbogen and the church's door beside it
"""
import math

import numpy as np
from scipy import ndimage

from constants import M_CLOCK, M_LAMP, M_LEAF, M_ROOF, M_SOLID, M_WOOD
from station import _buildings, _clear, _edt, _outline, _vz
from veste import (CLOCK, GLASS, GOLD, HANDS, STONE, TILE, _faces, _outer_corners, _pal, _smooth,
                   _wall_cell, smooth)

CREDITS = ("Wikimedia Commons: 'Church of St. Paul in Passau.jpg' (High Contrast, CC BY 3.0 de), 'Passau St Paul "
           "Turm.jpg' (Andreas Praefcke, CC BY 3.0), 'Stadtpfarrkirche St. Paul, Passau.jpg' and 'Kirche St. Paul, "
           "Passau.jpg' (Rosa-Maria Rinkl, CC BY-SA 4.0), 'St. Paul und Dom St. Stephan (Passau).jpg' (Aconcagua, "
           "CC BY-SA 3.0), '20230214 St. Paul Passau.jpg' and '20230212 St. Paul Passau 01.jpg' (Flocci Nivis, "
           "CC BY 4.0)")

# (colours the shipped palette holds, so the preview shows them as built. The photographs' rose is pale: a stronger
# one, under the sun and the tone curve, read as brick red; the white as grey beside the Dom's)
WHITE = ((240, 236, 228), M_SOLID)  # the walls' lime render
ROSE = ((228, 184, 184), M_SOLID)  # the pilasters, cornices, frames and the tower's walls
TRIM = ((240, 236, 232), M_SOLID)  # the tower's cornices and frames, the scrolls' eyes, the clocks' rims
SPIRE = ((112, 120, 120), M_SOLID)  # the spire's weathered grey-green (the photographs; as roof the renderer tiled it brown)
LOUVRE = ((108, 108, 112), M_SOLID)  # (darker read as a hole through the tower)
DOOR = ((96, 66, 46), M_SOLID)
PLINTH = ((176, 172, 164), M_SOLID)

# what it is built in and reads: rows r0..r1, columns c0..c1 of the project grid (passau.SET_PIECES)
BOX = (545, 650, 1700, 1810)
CHURCH = 100542162
TOWER = 100542159  # the tower's front half (building:part)
PARTS = (480065227,)  # the nave as a part (OSM's gabled roof over it): the church's own
BAY = 5.6  # m between the windows along the long faces
SPIRE_H = 20  # m from the shaft's cornice to the cross's top (DOM20: the full width to 8 m under the tip; the
# photographs: the clocks' pediments over the cornice, the spire about as tall as the shaft is wide, ball and cross)


def build(vol, g, pal, osm, lod2, ways, note):
    """vol, g: passau.Project views; lod2: (Z m a.s.l., building id, dtm) over BOX, as passau._lod2_abs gives them;
    ways: the mapped streets and paths on the ground over BOX (bool; the walls stand beside them). Returns the columns
    of the box it changed (bool, the box's shape) and its roofs' planes over the box (passau._PLANES: roof_z, gx, gy)"""
    from aoi import C0, R0
    ctx = _ctx(vol, g, pal, lod2, BOX, dict(
        field=WHITE, frame=ROSE, trim=TRIM, tile=TILE, spire=SPIRE, louvre=LOUVRE, door=DOOR, plinth=PLINTH,
        stone=STONE, glass=GLASS, gold=GOLD, clock=CLOCK, hands=HANDS))
    V0 = ctx["V"].copy()
    planes = np.full((3, ctx["D"], ctx["W"]), np.nan, np.float32)
    what = _church(ctx, osm, C0 - BOX[2], R0 - BOX[0], np.asarray(ways), planes)
    note(f"St. Paul: {what}; after {CREDITS}")
    return (ctx["V"] != V0).any(axis=0), planes


def _ctx(vol, g, pal, lod2, box, colours):
    """what a church's builders share over its box: the volume and the ground there (V, G), LoD2's heights (Z, m
    a.s.l.) and the offset to the volume's z (off), the colours' palette ids, the materials clearing leaves standing"""
    r0, r1, c0, c1 = box
    G = g[r0:r1, c0:c1].astype(int)
    Z, _, dtm = (np.asarray(a) for a in lod2)
    ids = {k: _pal(pal, v) for k, v in colours.items()}
    mats = np.array([e[3] for e in pal.entries] + [0] * 256)
    return dict(V=vol[:, r0:r1, c0:c1], G=G, Z=Z, off=float(np.median(G - dtm)), ids=ids,
                keep=np.isin(mats, (M_LEAF, M_WOOD, M_LAMP)), D=G.shape[0], W=G.shape[1])


def _church(ctx, osm, dx, dy, ways, planes):
    from shapely.geometry import Polygon
    from ways import cells
    V, G, Z, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["D"], ctx["W"]
    ch = _outline(osm, CHURCH, dx, dy, D, W)
    tw = _outline(osm, TOWER, dx, dy, D, W)
    if ch is None or tw is None:
        return "WARNING no OSM outline of the church or its tower: not built"
    _, gg, m_ch = ch
    # the nave's axis (its long side), pointing east; v across it
    rr, cc = np.nonzero(m_ch)
    P = np.c_[cc + 0.5, rr + 0.5]
    _, vec = np.linalg.eigh(np.cov((P - P.mean(0)).T))
    ax = vec[:, 1] if vec[0, 1] > 0 else -vec[:, 1]
    nv = np.array([-ax[1], ax[0]])
    # the mapped ways at the church, at any level (the footway onto the stair house's roof ends at the tower's door):
    # nothing of it within a metre of them, or the walkers' path climbs its wall (traffic.roof_z)
    walk = _walked(osm, dx, dy, D, W)
    # the tower: OSM's part is its front half; the square whole on it, its west face OSM's, or as far behind it as
    # keeps it off the ways
    tp = np.array(tw[1].exterior.coords)
    tu, tv = tp @ ax, tp @ nv
    side = max(tu.max() - tu.min(), tv.max() - tv.min())
    hs = side / 2
    cv = (tv.min() + tv.max()) / 2
    for back in np.arange(0.0, 1.6, 0.1):
        centre = (tu.min() + back + hs) * ax + cv * nv
        sq = Polygon([centre + a * hs * ax + b * hs * nv for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        tower = np.zeros((D, W), bool)
        tower[cells(sq, D, W)] = True
        if not (tower & walk).any():
            break
    on_way = int(((m_ch | tower) & (ways | walk)).sum())
    nave = m_ch & ~tower & ~ways & ~walk
    tower &= ~ways & ~walk
    # (the outline rasterized off the grid: one-cell bumps and notches would be blocks and holes in the faces' steps)
    shapes = {"nave": (gg, nave), "tower": (sq, tower)}
    _smooth(shapes)
    nave, tower = shapes["nave"][1], shapes["tower"][1]
    nave &= ~tower
    assert not ((nave | tower) & walk).any(), "St. Paul: the church stands on a mapped way"
    m = nave | tower
    others = _buildings(osm, {CHURCH, TOWER, *PARTS}, dx, dy, D, W)
    n_clear = _clear(ctx, ndimage.binary_dilation(m, iterations=2) & ~(others & ~m))

    h = _hall(ctx, nave, m, ax, nv, planes)
    eave, ridge = h["eave"], h["ridge"]
    n_ledge = _cornice(ctx, m, eave - 1, walk | ways, others)
    n_win = _windows(ctx, gg, nave, sq, ax, eave)
    _pilasters(ctx, gg, nave, eave, ax)
    n_urn, n_oval = _front(ctx, h["west"], h["v_of"], h["vc"], h["half"], centre @ nv, hs, eave, ridge, h["top"], ax)
    smooth("St. Paul: the nave", V, G, gg, nave, m, eave, BOX[::2])

    # the tower: the cross's top LoD2's top over it (but well over the nave's ridge); DOM20 has the shaft's full width
    # to 8 m under it: the cornice under the clocks' pediments, the spire rising from behind them
    tz = Z[tower & np.isfinite(Z)]
    tip = _vz(ctx, tz.max()) if len(tz) else ridge + 19
    tip = max(tip, ridge + 16)
    cornice = tip - SPIRE_H
    _tower(ctx, tower, centre, ax, nv, hs, eave, cornice, tip, walk | ways, others)
    smooth("St. Paul: the tower", V, G, sq, tower, m, eave - 1, BOX[::2])
    return (f"the church on its outline ({n_clear} columns cleared first, {on_way} cells by a mapped way left out, "
            f"the tower {back:.1f} m behind OSM's front; axis {math.degrees(math.atan2(ax[1], ax[0])):.1f} deg off "
            f"east; eaves {eave}, nave's ridge {ridge}, choir's {h['ridge_c']} m over the volume's floor, the choir "
            f"from {h['split'] - h['s_w']:.0f} m along its {h['s_e'] - h['s_w']:.0f} m; {n_win} windows, {n_ledge} "
            f"cells of cornice, the front's screen gable with {n_oval} oval windows and {n_urn} urns), the tower "
            f"{side:.1f} m square, its cornice at {cornice}, the cross's top at {tip}")


def _hall(ctx, nave, m, ax, nv, planes):
    """the nave and its choir over the cells `nave` (m: every cell of the church, for its plinth and frieze): walls
    in the field's colour to the eaves, the nave's roof gabled, the choir's lower and hipped at the east end, the
    nave's east gable standing over it; their planes into `planes`. Returns the heights and the places the rest of
    the church is built on"""
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
    # the heights: the eaves LoD2's along the outline's edge, the ridge its top over the nave
    rr, cc = np.nonzero(nave)
    Pc = np.c_[cc + 0.5, rr + 0.5]
    s_of = np.full((D, W), np.nan)
    v_of = np.full((D, W), np.nan)
    s_of[rr, cc] = Pc @ ax
    v_of[rr, cc] = Pc @ nv
    e = _edt(nave)
    fin = np.isfinite(Z)
    eave_m = float(np.percentile(Z[nave & (e < 1.5) & fin], 40))
    ridge_m = float(np.percentile(Z[nave & fin], 98))
    eave, ridge = _vz(ctx, eave_m), _vz(ctx, ridge_m)
    eave = min(eave, ridge - 6)
    s = s_of[nave]
    s_w, s_e = np.percentile(s, 0.5), np.percentile(s, 99.5)
    v_lo, v_hi = np.percentile(v_of[nave], 1), np.percentile(v_of[nave], 99)
    vc, half = (v_lo + v_hi) / 2, (v_hi - v_lo) / 2 + 0.5
    # the choir: where the outline first narrows past the nave's middle (its walls step in, the south one first;
    # the photographs and DOP20: the nave's east gable stands there over the choir's roof)
    sb = np.floor(s_of - s_w)
    span = {}
    for k in range(int(s_e - s_w) + 1):
        vv = v_of[nave & (sb == k)]
        if len(vv):
            span[k] = (vv.min(), vv.max())
    ref = np.median([span[k] for k in span if k < 0.5 * (s_e - s_w)], axis=0)
    split = s_w + 0.62 * (s_e - s_w)
    for k in sorted(span):
        if k >= 0.5 * (s_e - s_w) and (span[k][0] > ref[0] + 1.5 or span[k][1] < ref[1] - 1.5):
            split = s_w + k
            break
    choir = nave & (s_of >= split)
    # its roof hipped at the east end, lower than the nave's (LoD2's top over it), as wide as its walls
    cv_lo, cv_hi = np.percentile(v_of[choir], 2), np.percentile(v_of[choir], 98)
    vc_c, half_c = (cv_lo + cv_hi) / 2, (cv_hi - cv_lo) / 2 + 0.5
    ridge_c = min(max(_vz(ctx, np.percentile(Z[choir & fin], 98)) if (choir & fin).any() else ridge - 3, eave + 4),
                  ridge - 2)
    k_n = (ridge - eave) / half
    k_c = (ridge_c - eave) / half_c
    west = nave & (s_of < s_w + 1.4)  # the front's screen gable
    gable = nave & ~choir & (s_of >= split - 1.2)  # the nave's east gable over the choir's roof
    edge = m & (_edt(m) < 1.5)
    # the roofs as planes (their voxels step down them, the caps draw them): the nave's two slopes, the choir's two
    # and its hip; the surface at a column's middle is `surf`, its last tile under it
    top = np.full((D, W), -1)
    for r, c in zip(*np.nonzero(nave)):
        v, s_ = v_of[r, c], s_of[r, c]
        if choir[r, c]:
            surf, grad = _hipped(v, s_, vc_c, half_c, s_e + 0.5, eave + 1, k_c, ax, nv)
        else:
            surf, grad = eave + 1 + k_n * (half - abs(v - vc)), -k_n * np.sign(v - vc) * nv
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
        col[eave:t + 1] = ids["tile"]
        if gable[r, c]:
            col[eave:t] = ids["field"]  # (under the tiles' edge: the cap draws the roof over it)
        if edge[r, c]:
            col[g0:g0 + 2] = ids["plinth"]
            col[eave - 2] = ids["frame"]  # the frieze under the cornice
    return dict(eave=eave, ridge=ridge, ridge_c=ridge_c, top=top, west=west, gable=gable, choir=choir, vc=vc,
                half=half, v_of=v_of, s_of=s_of, split=split, s_w=s_w, s_e=s_e)


def _hipped(v, s, vc, half, s_end, base, k, ax, nv):
    """a hipped roof's surface and gradient at (s along ax, v across): two slopes of pitch k rising from `base` at its
    walls (`half` either side of vc), the hip rising from `base` at s_end"""
    slope = base + k * (half - abs(v - vc))
    hip = base + k * (s_end - s)
    return (slope, -k * np.sign(v - vc) * nv) if slope <= hip else (hip, -k * ax)


def _walked(osm, dx, dy, D, W):
    """the cells within a metre of a way mapped over the ground (not under it) in the box"""
    from shapely.affinity import translate
    from ways import cells, underground
    m = np.zeros((D, W), bool)
    for _, t, line in osm.lines:
        if not t.get("highway") or underground(t):
            continue
        x0, y0, x1, y1 = line.bounds
        if x1 + dx >= -2 and x0 + dx <= W + 2 and y1 + dy >= -2 and y0 + dy <= D + 2:
            m[cells(translate(line, dx, dy).buffer(1.0), D, W)] = True
    return m


def _bays(L):
    """the windows' places along a face of length L, BAY apart and centred"""
    nb = int((L - 2.5) // BAY) + 1
    span = (nb - 1) * BAY
    return [L / 2 - span / 2 + i * BAY for i in range(nb)] if nb > 0 else []


def _paint(V, at, z0, z1, frm, to):
    """the voxels from z0 to z1 (inclusive) in cell `at` that are `frm` turned to `to`"""
    seg = V[z0:z1 + 1, at[0], at[1]]
    seg[seg == frm] = to


def _cornice(ctx, m, z, keep_off, others):
    """a ledge a metre out round the walls at z, in the air beside them (not over a mapped way, not into another
    building): its shadow is the line under the eaves the photographs show. Returns its cells"""
    V, ids = ctx["V"], ctx["ids"]
    ring = ndimage.binary_dilation(m) & ~m & ~keep_off & ~others
    n = 0
    for r, c in zip(*np.nonzero(ring)):
        if V[z, r, c] == 0 and z > ctx["G"][r, c] + 3:
            V[z, r, c] = ids["frame"]
            n += 1
    return n


def _windows(ctx, gg, m, sq, ax, eave, drop=5, tall=6):
    """a tall round-arched window in each bay of the long and the east faces: glass 3 m wide and `tall` high and a
    middle metre over it (the arch), its crown `drop` under the eaves, a sill and a keystone in the frame's colour;
    flush on a face off the grid (a reveal there would be a hole in its steps), a metre in on one along it; none
    where something stands in front, none on the front (the tower and its oval windows)"""
    from shapely.geometry import Point
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    n = 0
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 5.0):
        if nx * ax[0] + ny * ax[1] > 0.8 or sq.buffer(0.6).contains(Point(x0 + ux * L / 2, y0 + uy * L / 2)):
            continue  # (the front: its inward normal points east)
        for t in _bays(L):
            hits = [_wall_cell(m, x0 + ux * (t + k), y0 + uy * (t + k), nx, ny) for k in (-1, 0, 1)]
            if any(h is None for h in hits) or len({h[:2] for h in hits}) < 3:
                continue
            g0 = max(G[h[0], h[1]] for h in hits)
            zt = eave - drop  # the arch's crown
            zb = zt - tall
            if zb < g0 + 3:
                continue
            if any(h[3] is not None and V[z, h[3][0], h[3][1]] != 0 for h in hits for z in (zb, zt)):
                continue
            for k, h in zip((-1, 0, 1), hits):
                r, c, inner, _ = h
                z1 = zt if k == 0 else zt - 1
                if inner is not None:
                    V[zb:z1 + 1, r, c] = 0
                    V[zb:z1 + 1, inner[0], inner[1]] = ids["glass"]
                else:
                    V[zb:z1 + 1, r, c] = ids["glass"]
                if k != 0:
                    _paint(V, (r, c), zt, zt, ids["field"], ids["frame"])  # (the arch's shoulders)
                _paint(V, (r, c), zb - 1, zb - 1, ids["field"], ids["frame"])  # (the sill)
            _paint(V, hits[1][:2], zt + 1, zt + 1, ids["field"], ids["frame"])  # (the keystone)
            n += 1
    return n


def _pilasters(ctx, gg, m, eave, ax):
    """rose pilasters, a metre wide, between the bays of each face, and up the outer corners, from the plinth to the
    frieze"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    D, W = m.shape
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 5.0):
        if nx * ax[0] + ny * ax[1] > 0.8:
            continue
        ts = _bays(L)
        for t in [a + BAY / 2 for a in ts[:-1]]:
            h = _wall_cell(m, x0 + ux * t, y0 + uy * t, nx, ny)
            if h is not None:
                _paint(V, h[:2], G[h[0], h[1]] + 2, eave - 3, ids["field"], ids["frame"])
    edge = m & (_edt(m) < 1.5)
    for r0, c0 in _outer_corners(gg, m):
        for r, c in ((r0, c0), (r0 - 1, c0), (r0 + 1, c0), (r0, c0 - 1), (r0, c0 + 1)):
            if 0 <= r < D and 0 <= c < W and edge[r, c]:
                _paint(V, (r, c), G[r, c] + 2, eave - 3, ids["field"], ids["frame"])


def _front(ctx, west, v_of, vc, half, tv, hs, eave, ridge, top, ax):
    """the west front's screen gable over the eaves, either side of the tower (tv: its middle across the nave, hs: its
    half width): a white wall standing over the roof behind it, its rose coping sweeping up from a scroll at the outer
    corner (a volute: a trim eye in a rose ring) to a pier against the tower at the ridge's height; an oval window in
    each half, a stone urn on a pedestal on each scroll and each pier. Returns (urns, oval windows)"""
    V, ids = ctx["V"], ctx["ids"]
    H = ridge - eave + 1  # the piers' height over the eaves
    n_urn = n_oval = 0
    rr, cc = np.nonzero(west)
    for sgn in (-1, 1):
        # the half's columns: x from the outer corner (0) to the tower's face (1)
        cols = [(r, c, (v_of[r, c] - tv) * sgn) for r, c in zip(rr, cc)]
        cols = [(r, c, d) for r, c, d in cols if d >= hs - 0.2]
        if not cols:
            continue
        d_out = max(d for _, _, d in cols)
        w = max(d_out - hs, 1.0)
        prof = {}
        for r, c, d in cols:
            x = min(max((d_out - d) / w, 0.0), 1.0)
            h = 3 + (H - 3) * x ** 1.8
            h = max(h, top[r, c] - eave + 2)
            if x > 0.85:
                h = H  # the pier
            h = int(round(h))
            prof[(r, c)] = (x, h)
            col = V[:, r, c]
            col[eave:eave + h] = ids["field"]
            col[eave + h - 1] = ids["frame"]
            col[eave - 1] = ids["frame"]  # (the front's cornice under it)
        # the scroll at the outer corner: a rose ring round a trim eye
        for (r, c), (x, h) in prof.items():
            if x <= 0.3:
                col = V[:, r, c]
                col[eave + 1:eave + 4] = ids["frame"]
                if 0.08 < x <= 0.22:
                    col[eave + 2] = ids["trim"]
        # the oval window, two metres wide and three high, in a rose frame, where the gable stands tall enough
        mid = [(r, c, x, h) for (r, c), (x, h) in prof.items() if 0.4 <= x <= 0.7 and h >= 7]
        if mid:
            zc = eave + max(3, min(h for *_, h in mid) // 2)
            xm = float(np.mean([x for _, _, x, _ in mid]))
            for r, c, x, h in mid:
                col = V[:, r, c]
                if abs(x - xm) <= 0.08:
                    col[zc - 1:zc + 2] = ids["glass"]
                    col[zc - 2] = col[zc + 2] = ids["frame"]
                else:
                    col[zc] = ids["glass"]
                    col[zc - 1] = col[zc + 1] = ids["frame"]
            n_oval += 1
        # urns: on the scroll's outermost column and on the pier's
        for pick in (min, max):
            (r, c), (x, h) = pick(prof.items(), key=lambda kv: kv[1][0])
            z = eave + h
            V[z, r, c] = ids["frame"]
            V[z + 1:z + 3, r, c] = ids["stone"]
            n_urn += 1
    return n_urn, n_oval


def _dial(a, dz, r):
    """what a clock's dial shows at (a along its face from its middle, left to right seen from outside; dz up from its
    middle) in m, r its radius: "rim" (the ring of the numerals), "face", "centre" (a disc round the hub, on dials
    8 m across and more), "hands" (the hub, the minute hand up, the hour hand to three), None off it. A ring a metre wide
    round a face of another colour and an L of hands: from afar a clock, not a dot. Every tower's clock is drawn by
    it, dial cell for dial cell (a, dz the cell's middle)"""
    d = float(np.hypot(a, dz))
    if d > r:
        return None
    if d > r - 1.0:
        return "rim"
    if d < 0.5 or (abs(a) < 0.5 and 0 < dz <= r - 1.5) or (abs(dz) < 0.5 and 0 < a <= max(1.0, r - 2.5)):
        return "hands"
    if r >= 4 and d <= 1.5:
        return "centre"
    return "face"


def _tower(ctx, tower, centre, ax, nv, hs, eave, cornice, tip, keep_off, others):
    """the tower on its square: rose walls trimmed in white: a band where the front's cornice runs past it, a cornice
    ledge under the belfry and the main one under the clocks, white edges on the corner pilasters; an arched door at
    its west foot in a stone frame, a window over it and a round one in the stage over the eaves; in each face of the
    belfry a louvred round-arched opening in a white frame; over the cornice on each face a clock in a segmental
    pediment; behind the pediments the copper pyramid, slightly flared, a gold ball and cross"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    D, W = tower.shape
    edge = tower & (_edt(tower) < 1.5)
    belfry = cornice - 10  # the band under the belfry
    for r, c in zip(*np.nonzero(tower)):
        p = np.array([c + 0.5, r + 0.5]) - centre
        u, v = float(p @ ax), float(p @ nv)
        col = V[:, r, c]
        g0 = G[r, c]
        col[g0:cornice + 3] = ids["frame"]  # (over the cornice: the attic the pediments stand on)
        if not edge[r, c]:
            continue
        a = v if abs(u) >= abs(v) else u  # (along the face)
        face_w = abs(u) >= abs(v) and u < 0  # the west face, onto the street
        crown = cornice + 3 + int(round(4 * math.sqrt(max(0.0, 1 - (a / hs) ** 2))))
        col[cornice + 1:crown + 1] = ids["frame"]
        col[crown] = ids["trim"]  # (the pediment's coping)
        col[g0:g0 + 2] = ids["plinth"]
        if hs - abs(a) < 1.2:  # the corner pilasters' white edges
            col[g0 + 2:cornice] = ids["trim"]
        for z in (eave - 2, belfry, cornice):
            col[z] = ids["trim"]
        if face_w and abs(a) <= 1.5:  # the door: 3 m wide, 4 high and its arch, in a stone frame
            col[g0:g0 + 4] = ids["door"]
            col[g0 + 4] = ids["door"] if abs(a) < 1.0 else ids["stone"]
            col[g0 + 5] = ids["door"] if abs(a) < 0.5 else ids["stone"]
            if abs(a) < 0.5:
                col[g0 + 6] = ids["stone"]
        elif face_w and abs(a) <= 2.5:
            col[g0 + 2:g0 + 6] = ids["stone"]
        if face_w and abs(a) <= 1.0:  # a window over the door, its arch
            col[eave - 8:eave - 5] = ids["glass"]
            col[eave - 5] = ids["glass"] if abs(a) < 0.5 else ids["trim"]
            col[eave - 9] = ids["trim"]
        if abs(a) <= 1.0 and eave + 3 < belfry - 2:  # the round window over the eaves
            zc = (eave + belfry) // 2
            if abs(a) < 0.5:
                col[zc - 1:zc + 1] = ids["glass"]
                col[zc - 2] = col[zc + 1] = ids["trim"]
            else:
                col[zc - 1:zc + 1] = ids["trim"]
        # the belfry's opening: louvres 2 m wide, its arch, a white frame round it
        zb, zt = belfry + 2, cornice - 3
        if abs(a) <= 1.0:
            col[zb:zt] = ids["louvre"]
            col[zt] = ids["louvre"] if abs(a) < 0.5 else ids["trim"]
            if abs(a) < 0.5:
                col[zt + 1] = ids["trim"]
            col[zb - 1] = ids["trim"]
        elif abs(a) <= 2.0:
            col[zb - 1:zt + 1] = ids["trim"]
        # the clock: a dark dial in a gold ring, 5 m across, gold hands (the photographs)
        zc = cornice + 4
        for dz in range(-2, 3):
            what = _dial(a, dz, 2.5)
            if what is not None:
                col[zc + dz] = ids["hands" if what == "face" else "gold"]
    # the main cornice and the belfry's band as ledges a metre out
    ring = ndimage.binary_dilation(tower) & ~tower & ~keep_off & ~others
    for r, c in zip(*np.nonzero(ring)):
        for z in (belfry, cornice):
            if V[z, r, c] == 0:
                V[z, r, c] = ids["trim"]
    # the spire: a square pyramid on the attic behind the pediments, its foot flared, then the ball and the cross
    r_c, c_c = int(math.floor(centre[1])), int(math.floor(centre[0]))
    apex = tip - 4
    base = cornice + 3
    R = int(hs) + 2
    for z in range(base, apex + 1):
        f = (z - base) / max(apex - base, 1)
        hw = (hs - 0.8) * (1 - f) ** 1.3 + 0.4
        for r in range(r_c - R, r_c + R + 1):
            for c in range(c_c - R, c_c + R + 1):
                if not (0 <= r < D and 0 <= c < W):
                    continue
                p = np.array([c + 0.5, r + 0.5]) - centre
                if max(abs(float(p @ ax)), abs(float(p @ nv))) <= hw and (V[z, r, c] == 0 or not edge[r, c]):
                    V[z, r, c] = ids["spire"]
    V[apex + 1, r_c, c_c] = ids["gold"]  # the ball
    V[apex + 2:tip + 1, r_c, c_c] = ids["gold"]  # the cross
    across = (0, 1) if abs(nv[0]) >= abs(nv[1]) else (1, 0)
    for k in (-1, 1):
        V[tip - 1, r_c + k * across[0], c_c + k * across[1]] = ids["gold"]
