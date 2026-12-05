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
from veste import (CLOCK, GLASS, GOLD, HANDS, STONE, TILE, WHITE, _faces, _outer_corners, _pal, _smooth,
                   _wall_cell, smooth)

CREDITS = ("Wikimedia Commons: 'Church of St. Paul in Passau.jpg' (High Contrast, CC BY 3.0 de), 'Passau St Paul "
           "Turm.jpg' (Andreas Praefcke, CC BY 3.0), 'Stadtpfarrkirche St. Paul, Passau.jpg' and 'Kirche St. Paul, "
           "Passau.jpg' (Rosa-Maria Rinkl, CC BY-SA 4.0), 'St. Paul und Dom St. Stephan (Passau).jpg' (Aconcagua, "
           "CC BY-SA 3.0), '20230214 St. Paul Passau.jpg' and '20230212 St. Paul Passau 01.jpg' (Flocci Nivis, "
           "CC BY 4.0)")

ROSE = ((214, 148, 136), M_SOLID)  # the pilasters, cornices, frames and the tower's stages
SPIRE = ((80, 100, 94), M_ROOF)  # the spire's dark weathered copper
LOUVRE = ((72, 70, 68), M_SOLID)
DOOR = ((96, 66, 46), M_SOLID)
PLINTH = ((176, 172, 164), M_SOLID)

# what it is built in and reads: rows r0..r1, columns c0..c1 of the project grid (passau.SET_PIECES)
BOX = (545, 650, 1700, 1810)
CHURCH = 100542162
TOWER = 100542159  # the tower's front half (building:part)
PARTS = (480065227,)  # the nave as a part (OSM's gabled roof over it): the church's own
BAY = 5.6  # m between the windows along the long faces
SPIRE_H = 9  # m from the shaft's cornice to the spire's tip (DOM20: 43 to 51 m; the photographs: as tall as the shaft is wide)


def build(vol, g, pal, osm, lod2, ways, note):
    """vol, g: passau.Project views; lod2: (Z m a.s.l., building id, dtm) over BOX, as passau._lod2_abs gives them;
    ways: the mapped streets and paths on the ground over BOX (bool; the walls stand beside them). Returns the columns
    of the box it changed (bool, the box's shape)"""
    from aoi import C0, R0
    r0, r1, c0, c1 = BOX
    V = vol[:, r0:r1, c0:c1]
    V0 = V.copy()
    G = g[r0:r1, c0:c1].astype(int)
    D, W = G.shape
    Z, B, dtm = (np.asarray(a) for a in lod2)
    ids = {k: _pal(pal, v) for k, v in dict(
        white=WHITE, rose=ROSE, tile=TILE, spire=SPIRE, louvre=LOUVRE, door=DOOR, plinth=PLINTH, stone=STONE,
        glass=GLASS, gold=GOLD, clock=CLOCK, hands=HANDS).items()}
    mats = np.array([e[3] for e in pal.entries] + [0] * 256)
    ctx = dict(V=V, G=G, Z=Z, off=float(np.median(G - dtm)), ids=ids, keep=np.isin(mats, (M_LEAF, M_WOOD, M_LAMP)),
               D=D, W=W)
    what = _church(ctx, osm, C0 - c0, R0 - r0, np.asarray(ways))
    note(f"St. Paul: {what}; after {CREDITS}")
    return (V != V0).any(axis=0)


def _church(ctx, osm, dx, dy, ways):
    from shapely.geometry import Polygon
    from ways import cells
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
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
    top = np.full((D, W), -1)
    for r, c in zip(*np.nonzero(nave)):
        if choir[r, c]:
            t = eave + k_c * min(half_c - abs(v_of[r, c] - vc_c), s_e + 0.5 - s_of[r, c])
        else:
            t = eave + k_n * (half - abs(v_of[r, c] - vc))
        top[r, c] = max(int(round(t)), eave)
    for r, c in zip(*np.nonzero(nave)):
        col = V[:, r, c]
        g0 = G[r, c]
        if eave <= g0 + 2:
            continue
        col[g0:eave] = ids["white"]
        t = top[r, c]
        if west[r, c] or gable[r, c]:
            col[eave:t + 1] = ids["white"]
            col[t] = ids["rose"]  # (the verge: in the roof line, a voxel over it steps in a sawtooth off the grid)
        else:
            col[eave:t + 1] = ids["tile"]
        if edge[r, c]:
            col[g0:g0 + 2] = ids["plinth"]
            col[eave - 2:eave] = ids["rose"]  # the cornice
    n_win = _windows(ctx, gg, nave, sq, ax, eave)
    _pilasters(ctx, gg, nave, eave, ax)
    n_urn = _front(ctx, gg, nave, ax, eave, top, centre)
    smooth("St. Paul: the nave", V, G, gg, nave, m, eave, BOX[::2])

    # the tower: the spire's tip LoD2's top over it (but well over the nave's ridge), the cornice a spire under it
    tz = Z[tower & fin]
    tip = _vz(ctx, tz.max()) if len(tz) else ridge + 16
    tip = max(tip, ridge + 14)
    cornice = tip - SPIRE_H
    _tower(ctx, tower, centre, ax, nv, hs, eave, cornice, tip)
    smooth("St. Paul: the tower", V, G, sq, tower, m, cornice - 1, BOX[::2])
    return (f"the church on its outline ({n_clear} columns cleared first, {on_way} cells by a mapped way left out, "
            f"the tower {back:.1f} m behind OSM's front; eaves {eave}, nave's ridge {ridge}, choir's {ridge_c} m over the volume's floor, the choir from "
            f"{split - s_w:.0f} m along its {s_e - s_w:.0f} m; {n_win} windows, {n_urn} urns), the tower "
            f"{side:.1f} m square, its cornice at {cornice}, the spire's tip at {tip}")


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


def _windows(ctx, gg, m, sq, ax, eave):
    """a tall round-arched window in each bay of the long and the east faces: glass 3 m wide and 6 high and a middle
    metre over it (the arch), a rose frame round it; flush on a face off the grid (a reveal there would be a hole in
    its steps), a metre in on one along it; none where something stands in front, none on the front (the tower and
    its oval windows)"""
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
            zt = eave - 5  # the arch's crown
            zb = zt - 6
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
                    _paint(V, (r, c), zt, zt, ids["white"], ids["rose"])  # (the arch's shoulders)
                _paint(V, (r, c), zb - 1, zb - 1, ids["white"], ids["rose"])  # (the sill)
            for k in (-2, 2):
                f = _wall_cell(m, x0 + ux * (t + k), y0 + uy * (t + k), nx, ny)
                if f is not None:
                    _paint(V, f[:2], zb - 1, zt - 1, ids["white"], ids["rose"])
            _paint(V, hits[1][:2], zt + 1, zt + 1, ids["white"], ids["rose"])
            n += 1
    return n


def _pilasters(ctx, gg, m, eave, ax):
    """rose pilasters, two metres wide, between the bays of each face and up the outer corners, from the plinth to the
    cornice"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    D, W = m.shape
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 5.0):
        if nx * ax[0] + ny * ax[1] > 0.8:
            continue
        ts = _bays(L)
        for t in [a + BAY / 2 for a in ts[:-1]]:
            for k in (-0.5, 0.5):
                h = _wall_cell(m, x0 + ux * (t + k), y0 + uy * (t + k), nx, ny)
                if h is not None:
                    _paint(V, h[:2], G[h[0], h[1]] + 2, eave - 3, ids["white"], ids["rose"])
    edge = m & (_edt(m) < 1.5)
    for r0, c0 in _outer_corners(gg, m):
        for r, c in ((r0, c0), (r0 - 1, c0), (r0 + 1, c0), (r0, c0 - 1), (r0, c0 + 1)):
            if 0 <= r < D and 0 <= c < W and edge[r, c]:
                _paint(V, (r, c), G[r, c] + 2, eave - 3, ids["white"], ids["rose"])


def _front(ctx, gg, m, ax, eave, top, tower_xy):
    """the west front: an oval window in the screen gable either side of the tower, a stone urn on a pedestal at each
    of its outer corners. Returns the urns"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 5.0):
        if nx * ax[0] + ny * ax[1] <= 0.8:
            continue
        for k in (-0.5, 0.5):
            h = _wall_cell(m, x0 + ux * (L / 2 + k), y0 + uy * (L / 2 + k), nx, ny)
            if h is None:
                continue
            r, c = h[:2]
            z = eave + max((top[r, c] - eave) // 2, 2)
            if z < top[r, c] and V[z, r, c] == ids["white"]:
                V[z, r, c] = ids["glass"]
                _paint(V, (r, c), z - 1, z - 1, ids["white"], ids["rose"])
                _paint(V, (r, c), z + 1, z + 1, ids["white"], ids["rose"])
    n = 0
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 5.0):
        if nx * ax[0] + ny * ax[1] <= 0.8:
            continue
        ends = [(x0 + ux * t, y0 + uy * t) for t in (0.8, L - 0.8)]
        x, y = max(ends, key=lambda p: math.hypot(p[0] - tower_xy[0], p[1] - tower_xy[1]))
        h = _wall_cell(m, x, y, nx, ny)
        if h is None:
            continue
        r, c = h[:2]
        z = top[r, c] + 1
        V[z - 1, r, c] = ids["rose"]  # (the pedestal over the verge)
        V[z:z + 2, r, c] = ids["stone"]
        n += 1
    return n


def _tower(ctx, tower, centre, ax, nv, hs, eave, cornice, tip):
    """the tower on its square: white panels between rose corner pilasters and rose bands (the front's cornice, a
    band under the top stage, the cornice under the spire), a door at its west foot and a window over it, in each
    face of its top stage a louvred round-arched opening and over it a clock under a pediment; over the pediments the
    copper pyramid, slightly flared, a gold ball and cross"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    edge = tower & (_edt(tower) < 1.5)
    bands = {eave - 2, eave - 1, cornice - 11, cornice - 10, cornice - 1, cornice}  # (the top stage over the middle)
    for r, c in zip(*np.nonzero(tower)):
        p = np.array([c + 0.5, r + 0.5]) - centre
        u, v = float(p @ ax), float(p @ nv)
        col = V[:, r, c]
        g0 = G[r, c]
        col[g0:cornice + 1] = ids["white"]
        if not edge[r, c]:
            continue
        a = v if abs(u) >= abs(v) else u  # (along the face)
        face_w = abs(u) >= abs(v) and u < 0  # the west face, onto the street
        if hs - abs(a) < 1.6:  # a corner pilaster
            col[g0 + 2:cornice + 1] = ids["rose"]
        for z in bands:
            col[z] = ids["rose"]
        col[g0:g0 + 2] = ids["plinth"]
        if face_w and abs(a) <= 1.0:
            col[g0:g0 + 4] = ids["door"]
            col[g0 + 4] = ids["door"] if abs(a) < 0.5 else ids["rose"]
            col[eave - 8:eave - 4] = ids["glass"]
            if abs(a) < 0.5 and eave + 5 < cornice - 11:
                col[eave + 2:eave + 5] = ids["glass"]
        if abs(a) <= 1.0:  # the louvred opening, its arch, and the clock over it
            col[cornice - 9:cornice - 4] = ids["louvre"]
            col[cornice - 4] = ids["louvre"] if abs(a) < 0.5 else ids["rose"]
        elif abs(a) <= 2.0:
            col[cornice - 9:cornice - 3] = ids["rose"]  # (its frame)
        if abs(a) <= 1.5:
            col[cornice - 4:cornice - 1] = ids["clock"]
            if abs(a) < 0.5:
                col[cornice - 3] = ids["hands"]
        # the pediment over each face, a triangle a metre deep
        for k in (1, 2, 3):
            if abs(a) <= hs - 1.5 * k:
                col[cornice + k] = ids["rose"]
    # the spire: a square pyramid on the shaft behind the pediments, its foot flared, then the ball and the cross
    r_c, c_c = int(math.floor(centre[1])), int(math.floor(centre[0]))
    D, W = tower.shape
    for z in range(cornice + 1, tip + 1):
        f = (z - cornice - 1) / max(tip - cornice - 1, 1)
        hw = (hs - 0.6) * (1 - f) ** 1.25 + 0.35
        R = int(hs) + 2
        for r in range(r_c - R, r_c + R + 1):
            for c in range(c_c - R, c_c + R + 1):
                if not (0 <= r < D and 0 <= c < W):
                    continue
                p = np.array([c + 0.5, r + 0.5]) - centre
                if max(abs(float(p @ ax)), abs(float(p @ nv))) <= hw:
                    V[z, r, c] = ids["spire"]
    V[tip + 1, r_c, c_c] = ids["gold"]  # the ball
    V[tip + 2:tip + 5, r_c, c_c] = ids["gold"]  # the cross
    across = (0, 1) if abs(nv[0]) >= abs(nv[1]) else (1, 0)
    for k in (-1, 1):
        V[tip + 3, r_c + k * across[0], c_c + k * across[1]] = ids["gold"]
