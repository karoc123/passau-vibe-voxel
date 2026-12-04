"""Mariahilf built by hand over the open data (passau.mariahilf), as the castles (veste.py) and the station
(station.py) are: the outlines OSM's, the heights LoD2's at build time, and what the data cannot give drawn after
photographs. Two pieces: the pilgrimage church on the hill over the Innstadt, and the covered stair up to it.

The Wallfahrtsstiege (1628, 321 steps; OSM's covered steps, two buildings over them): OSM has the gallery as a
building 3 m high over its steps, so the build stood a solid block of wall on them and nobody could climb them. Here
it is a gallery along the steps' line, its floor the terrain under the line fitted to rise all the way (never down:
the steps), a tread a metre high where it climbs, 3 m of room over it under a white vault, white walls with small
windows, a grey sheet roof that steps up with it. At its top it runs on through the Paulinerkloster's ground floor
(OSM's monastery over the steps, `layer=1`) and out onto the forecourt by the church's front. OSM's covered steps
are left out of the ground and the footpaths unless a passage is carved for them (ways.underground): the gallery's
walking levels go to traffic.py as an underpass's do (passau.walked), so the walk up follows the treads.

The church (1627, Francesco Garbanino): a white nave under a dark roof, gabled at its west front and hipped at the
choir, ochre-yellow pilasters at the corners and a yellow cornice, windows in bays; the two towers flanking the west
gable, white with yellow quoins, a clock under a louvred opening on each face, and on each a double onion of green
copper: a broad bulb, an open lantern on four posts, a smaller bulb, a gold finial. OSM maps the towers as two small
outlines at the west front; LoD2 holds their tops (the lower bulb), the shafts end a lantern and a bulb under it.

Sources (open): OSM's outlines and tags (way 28212164 the steps, 458121338 and 174669200 their buildings, 133499155
the church, 133499173 and 133499167 its towers, 133499156 the monastery), LoD2's heights, DGM1's terrain, DOP20 (the
gallery's grey roof). Photographs on Wikimedia Commons:
  "Wallfahrtskirche Mariahilf (Passau).jpg" (Ricardalovesmonuments, CC BY-SA 4.0): the front and the south side --
    white render, yellow pilasters and cornice, the dark nave roof, the towers' clocks, louvres and double onions
  "Passau-Innstadt, Maria-Hilf (1).jpg" (Cmcmcm1, CC BY-SA 4.0), "20230213 Wallfahrtskirche Mariahilf Passau 01.jpg"
    (Flocci Nivis, CC BY 4.0): the west front and the towers' lanterns and finials
  "Passau, Wallfahrtskirche Mariahilf 02.JPG" (Mattana, CC BY-SA 3.0), "20230214 Wallfahrtskirche Mariahilf
    Passau.jpg" (Flocci Nivis, CC BY 4.0): the hill from the Altstadt -- the church over the monastery, the white
    gallery with its grey roof down the slope
  "Wallfahrtskirche Mariahilf (Passau) Aufgang.JPG" (Thomas Ledl, CC BY-SA 4.0): the gallery inside -- the stone
    treads, white walls and vault
"""
import math

import numpy as np
from scipy import ndimage

from constants import M_LAMP, M_LEAF, M_ROOF, M_SOLID, M_WOOD
from station import _buildings, _clear, _edt, _outline, _vz
from veste import (CLOCK, COPPER, GLASS, GOLD, HANDS, STONE, WHITE, _faces, _outer_corners, _pal, _smooth, _wall_cell,
                   smooth)

CREDITS = ("Wikimedia Commons: 'Wallfahrtskirche Mariahilf (Passau).jpg' (Ricardalovesmonuments, CC BY-SA 4.0), "
           "'Passau-Innstadt, Maria-Hilf (1).jpg' (Cmcmcm1, CC BY-SA 4.0), '20230213 Wallfahrtskirche Mariahilf "
           "Passau 01.jpg' and '20230214 Wallfahrtskirche Mariahilf Passau.jpg' (Flocci Nivis, CC BY 4.0), 'Passau, "
           "Wallfahrtskirche Mariahilf 02.JPG' (Mattana, CC BY-SA 3.0), 'Wallfahrtskirche Mariahilf (Passau) "
           "Aufgang.JPG' (Thomas Ledl, CC BY-SA 4.0)")

YELLOW = ((228, 188, 92), M_SOLID)  # the pilasters, quoins and cornices
SLATE = ((112, 104, 98), M_ROOF)  # the nave's dark roof (DOP20: brown-grey)
GALLERY = ((108, 112, 106), M_ROOF)  # the gallery's grey sheet roof (DOP20)
TREAD = ((168, 164, 156), M_SOLID)  # the granite treads
LOUVRE = ((84, 80, 76), M_SOLID)  # the towers' louvred openings

# what it is built in and reads: rows r0..r1, columns c0..c1 of the project grid (passau.SET_PIECES)
BOX = (1100, 1362, 2280, 2412)
STEPS = 28212164  # the covered steps, mapped downhill
GALLERY_IDS = (174669200, 458121338)  # OSM's buildings over them (cleared: the gallery stands on the steps' line)
MONASTERY = 133499156  # over the steps' top (layer 1): the gallery runs on through its ground floor
CHURCH = 133499155
TOWERS = (133499173, 133499167)
ROOM = 3  # m of room over a tread
INNER, OUTER = 1.6, 3.05  # m from the steps' line: the room, the walls (thick enough to close on a diagonal)
OUT = 3.0  # m the room runs on past the steps' top end, out of the monastery onto the forecourt
WINDOW = 6  # m between the gallery's windows
TOWER_HALF = 2  # a tower's shaft: 2 * TOWER_HALF + 1 cells square
BAY = 4.0  # m between the nave's windows


def build(vol, g, pal, osm, lod2, note):
    """vol, g: passau.Project views; lod2: (Z m a.s.l., building id, dtm) over BOX, as passau._lod2_abs gives them.
    Returns the columns of the box it changed (bool, the box's shape) and the gallery's walking level over the box
    (the first free voxel over a tread; -1 elsewhere): traffic.py walks the covered steps there"""
    from aoi import C0, R0
    r0, r1, c0, c1 = BOX
    V = vol[:, r0:r1, c0:c1]
    V0 = V.copy()
    G = g[r0:r1, c0:c1].astype(int)
    D, W = G.shape
    Z, B, dtm = (np.asarray(a) for a in lod2)
    off = float(np.median(G - dtm))
    ids = {k: _pal(pal, v) for k, v in dict(
        white=WHITE, yellow=YELLOW, slate=SLATE, gallery=GALLERY, tread=TREAD, stone=STONE, glass=GLASS,
        copper=COPPER, gold=GOLD, clock=CLOCK, hands=HANDS, louvre=LOUVRE).items()}
    mats = np.array([e[3] for e in pal.entries] + [0] * 256)
    keep = np.isin(mats, (M_LEAF, M_WOOD))  # (a tree over the gallery's roof stays, cut above it)
    ctx = dict(V=V, G=G, Z=Z, off=off, ids=ids, keep=np.isin(mats, (M_LEAF, M_WOOD, M_LAMP)), D=D, W=W,
               shape=lambda oid: _outline(osm, oid, C0 - c0, R0 - r0, D, W))
    out = [_church(ctx, osm, C0 - c0, R0 - r0)]
    level = np.full((D, W), -1, np.int16)
    out.append(_gallery(ctx, osm, C0 - c0, R0 - r0, keep, level))
    note(f"Mariahilf: {'; '.join(out)}; after {CREDITS}")
    return (V != V0).any(axis=0), level


# ---------------------------------------------------------------- the Wallfahrtsstiege


def _monotone(y):
    """the non-decreasing sequence nearest y (least squares: pool adjacent violators)"""
    blocks = []  # [sum, count]
    for v in y:
        blocks.append([float(v), 1])
        while len(blocks) > 1 and blocks[-2][0] / blocks[-2][1] > blocks[-1][0] / blocks[-1][1]:
            s, n = blocks.pop()
            blocks[-1][0] += s
            blocks[-1][1] += n
    return np.concatenate([np.full(n, s / n) for s, n in blocks])


def _gallery(ctx, osm, dx, dy, keep, level):
    from shapely.affinity import translate
    from shapely.geometry import LineString, Point
    from ways import cells
    V, G, ids, D, W = ctx["V"], ctx["G"], ctx["ids"], ctx["D"], ctx["W"]
    line = next((translate(ln, dx, dy) for i, t, ln in osm.lines if i == STEPS), None)
    if line is None:
        return "WARNING no OSM line of the steps: the gallery not built"
    pts = list(line.coords)[::-1]  # (mapped downhill: from its foot up)
    (xa, ya), (xb, yb) = pts[-2], pts[-1]
    L_ = math.hypot(xb - xa, yb - ya)
    pts.append((xb + (xb - xa) / L_ * OUT, yb + (yb - ya) / L_ * OUT))
    run = LineString(pts)
    top_s = run.length - OUT  # (the steps' top end: past it the room only, under the monastery or open)
    # the floor: the ground under the line every metre, fitted to rise all the way, a whole metre at a time
    ss = np.arange(0.0, run.length + 0.5, 1.0)
    gl = []
    for s in ss:
        x, y = run.interpolate(s).coords[0]
        gl.append(G[min(max(int(y), 0), D - 1), min(max(int(x), 0), W - 1)])
    gl = ndimage.median_filter(np.array(gl, float), size=5, mode="nearest")
    floor = np.round(_monotone(gl)).astype(int)
    rr, cc = cells(run.buffer(OUTER + 0.5, cap_style="flat"), D, W)
    taken = ctx["shape"](MONASTERY)
    mon = taken[2] if taken is not None else np.zeros((D, W), bool)
    church = ctx.get("church_cells", np.zeros((D, W), bool))
    others = _buildings(osm, set(GALLERY_IDS) | {MONASTERY, CHURCH, *TOWERS}, dx, dy, D, W)
    # what stood there first: OSM's gallery buildings (the build's solid block), trees and lamps kept
    old = np.zeros((D, W), bool)
    for oid in GALLERY_IDS:
        s_ = ctx["shape"](oid)
        if s_ is not None:
            old |= s_[2]
    n_old = _clear(ctx, old & ~others & ~mon & ~church)
    n_room = n_wall = n_win = 0
    lo, hi = 10 ** 9, -1
    for r, c in zip(rr.tolist(), cc.tolist()):
        p = Point(c + 0.5, r + 0.5)
        d = run.distance(p)
        if d > OUTER:
            continue
        s = run.project(p)
        w = int(floor[min(int(round(s)), len(floor) - 1)])  # the walking level: the first free voxel over the tread
        col = V[:, r, c]
        g0 = G[r, c]
        inside = mon[r, c] or church[r, c]  # (under the monastery: its walls and floors over the room stay)
        if d <= INNER:
            seg = col[w:]
            if inside:
                col[w:w + ROOM] = 0
                if col[w + ROOM] == 0 and col[w + ROOM + 1:].any():
                    col[w + ROOM] = ids["white"]
            else:
                drop = ~keep[seg] if s <= top_s else np.ones(len(seg), bool)
                drop[:ROOM + 3] = True  # (the room and the roof over it: no crown, no trunk)
                seg[drop] = 0
            col[min(g0, w - 1):w - 1] = ids["stone"]  # (the foundation where the floor stands over the hillside)
            col[w - 1] = ids["tread"]
            level[r, c] = w
            lo, hi = min(lo, w), max(hi, w)
            n_room += 1
            if s <= top_s and not inside:
                col[w + ROOM] = ids["white"]  # the vault
                col[w + ROOM + 1] = ids["gallery"]
                if d < 0.9:
                    col[w + ROOM + 2] = ids["gallery"]  # (the ridge)
        elif s <= top_s and not inside and not others[r, c]:
            seg = col[min(g0, w):]
            drop = ~keep[seg]
            drop[:max(w + ROOM + 3 - min(g0, w), 0)] = True
            seg[drop] = 0
            col[min(g0, w - 1):w - 1] = ids["stone"]
            col[w - 1:w + ROOM + 1] = ids["white"]
            col[w + ROOM + 1] = ids["gallery"]
            # a small window every WINDOW m, in the outer face where the hillside leaves it open
            if d > OUTER - 0.9 and int(s) % WINDOW == WINDOW // 2 and g0 <= w + 1 and 0.5 < s < top_s - 2:
                col[w + 1:w + 3] = ids["glass"]
                n_win += 1
            n_wall += 1
    return (f"the Wallfahrtsstiege's gallery along the steps ({run.length:.0f} m, its floor from {lo} to {hi} m over "
            f"the volume's floor), {n_room} cells of room, {n_wall} of wall, {n_win} window cells; {n_old} columns of "
            f"OSM's gallery buildings cleared")


# ---------------------------------------------------------------- the church


def _church(ctx, osm, dx, dy):
    import shapely
    from shapely.geometry import LineString
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
    ch = ctx["shape"](CHURCH)
    if ch is None:
        return "WARNING no OSM outline of the church: not built"
    t, gg, m = ch
    # the towers: squares of the grid on OSM's outlines' centres
    towers = []
    tm = np.zeros((D, W), bool)
    for oid in TOWERS:
        s_ = ctx["shape"](oid)
        if s_ is None:
            continue
        cx, cy = s_[1].centroid.x, s_[1].centroid.y
        r, c = int(cy), int(cx)
        towers.append((r, c, s_[2]))
        tm[r - TOWER_HALF:r + TOWER_HALF + 1, c - TOWER_HALF:c + TOWER_HALF + 1] = True
    # (OSM's outline rasterized with one-cell bumps and notches: on the long faces off the grid each was a block or a
    # hole in the steps the viewer joins into one slanted wall)
    nave = m & ~tm
    _smooth({"nave": (gg, nave)})
    nave &= ~tm
    m = nave | tm
    ctx["church_cells"] = m
    others = _buildings(osm, {CHURCH, *TOWERS}, dx, dy, D, W)
    n_clear = _clear(ctx, ndimage.binary_dilation(m | tm, iterations=2) & ~(others & ~m & ~tm))
    # the nave's heights: the ridge LoD2's top over its inner cells; the eaves its lower quarter, but at least 60 % of
    # the ridge's height over the ground (the photographs: the cornice 11 m up, the roof steep; LoD2's hipped roof
    # comes down to 5 m over the slope's high side)
    e = _edt(nave)
    inner = nave & (e >= 2.5) & np.isfinite(Z)
    zs = Z[inner]
    gz = int(np.median(G[nave]))
    ridge = _vz(ctx, np.percentile(zs, 97))
    eave = min(max(_vz(ctx, np.percentile(zs, 25)), gz + int(round(0.6 * (ridge - gz)))), ridge - 3)
    # the nave's axis (its long side), west to east; the roof is gabled at the west front: the outline smeared
    # westwards along the axis, the distance to its edge the slope's
    rr, cc = np.nonzero(nave)
    P = np.c_[cc + 0.5, rr + 0.5]
    mu = P.mean(0)
    _, vec = np.linalg.eigh(np.cov((P - mu).T))
    ax = vec[:, 1] if vec[0, 1] > 0 else -vec[:, 1]  # (east)
    ext = nave.copy()
    for k in range(1, 25):
        sh = ndimage.shift(nave.astype(np.uint8), (-ax[1] * k, -ax[0] * k), order=0) > 0
        ext |= sh
    ee = _edt(ext)
    em = float(ee[nave].max())
    # the gable: the west face's cells (the outline's edge facing west; along the long faces off the grid that edge is
    # every step of them, and the gable's white went up through the roof's eave there in a sawtooth)
    west = nave & ~(ndimage.shift(nave.astype(np.uint8), (ax[1] * 1.2, ax[0] * 1.2), order=0) > 0)
    wf = max(_faces(gg, 4.0), key=lambda f: f[2][0] * ax[0] + f[2][1] * ax[1])  # (inward normal most east)
    seg = LineString([wf[0], (wf[0][0] + wf[1][0] * wf[3], wf[0][1] + wf[1][1] * wf[3])])
    rr, cc = np.nonzero(west)
    west[rr, cc] = shapely.distance(seg, shapely.points(cc + 0.5, rr + 0.5)) < 2.0
    edge = nave & (e < 1.5)
    for r, c in zip(*np.nonzero(nave)):
        col = V[:, r, c]
        g0 = G[r, c]
        if eave <= g0 + 1:
            continue
        top = eave + int(round((ridge - eave) * min((ee[r, c] - 1) / max(em - 1, 1), 1.0)))
        col[g0:eave] = ids["white"]
        if edge[r, c]:
            col[eave - 1] = ids["yellow"]  # the cornice
        if west[r, c]:
            col[eave:top] = ids["white"]  # the gable
            col[top] = ids["yellow"]  # (its verge)
        else:
            col[eave:top + 1] = ids["slate"]
    n_win = _windows(ctx, gg, nave, gz, eave)
    _corners(ctx, gg, nave, eave)
    smooth("Mariahilf: the nave", V, G, gg, nave, m, eave, BOX[::2])
    # the towers: the shafts' cornice 3 m over the nave's ridge (the photographs: a clock and a louvre over it); LoD2's
    # top over them (its building there ends at the lower bulb) for the note
    shaft = ridge + 3
    tops = []
    for r, c, _ in towers:
        tops.append(_tower(ctx, r, c, shaft))
    tz = np.concatenate([Z[tw[2] & np.isfinite(Z)] for tw in towers] + [np.zeros(0)])
    return (f"the church on its outline ({n_clear} columns cleared first; eaves {eave}, ridge {ridge} m over the "
            f"volume's floor, {n_win} windows), {len(towers)} towers, the shafts to {shaft}, the finials to "
            f"{max(tops, default=0)} (LoD2 over them: {_vz(ctx, tz.max()) if len(tz) else '-'})")


def _windows(ctx, gg, m, gz, eave):
    """a window a bay along each straight face, two rows: glass 1 m wide, 2 high, set a metre in; none where the face is
    against another building (no open air in front)"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    n = 0
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 5.0):
        nb = int((L - 3) // BAY) + 1
        span = (nb - 1) * BAY
        for i in range(nb):
            tt = L / 2 - span / 2 + i * BAY
            hit = _wall_cell(m, x0 + ux * tt, y0 + uy * tt, nx, ny)
            if hit is None:
                continue
            r, c, inner, front = hit
            for z0 in (G[r, c] + 2, G[r, c] + 2 + (eave - G[r, c]) // 2):
                if z0 + 2 >= eave - 1:
                    continue
                if front is not None and V[z0 + 1, front[0], front[1]] != 0:
                    continue
                if inner is not None:
                    V[z0:z0 + 2, r, c] = 0
                    V[z0:z0 + 2, inner[0], inner[1]] = ids["glass"]
                else:
                    V[z0:z0 + 2, r, c] = ids["glass"]
                n += 1
    return n


def _corners(ctx, gg, m, eave):
    """yellow pilasters up the outer corners of the outline: the corner's cell and the wall's cells either side"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    D, W = m.shape
    edge = m & (_edt(m) < 1.5)
    for r0, c0 in _outer_corners(gg, m):
        for r, c in ((r0, c0), (r0 - 1, c0), (r0 + 1, c0), (r0, c0 - 1), (r0, c0 + 1)):
            if 0 <= r < D and 0 <= c < W and edge[r, c]:
                seg = V[G[r, c]:eave, r, c]
                seg[seg == ids["white"]] = ids["yellow"]


def _tower(ctx, r, c, shaft):
    """a tower: a white square shaft on its ground with yellow quoins and cornice, a clock and a louvred opening on each
    face; on it a double onion of copper -- the broad bulb, an open lantern on four posts, the small bulb -- and a gold
    finial"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    h = TOWER_HALF
    for dr in range(-h, h + 1):
        for dc in range(-h, h + 1):
            rr, cc = r + dr, c + dc
            col = V[:, rr, cc]
            g0 = G[rr, cc]
            corner = abs(dr) == h and abs(dc) == h
            side = abs(dr) == h or abs(dc) == h
            col[g0:shaft + 1] = ids["white"]
            if corner:
                col[g0:shaft] = ids["yellow"]
            elif side and (abs(dr) == h - 1 or abs(dc) == h - 1):
                col[g0:shaft][np.arange(g0, shaft) % 2 == 0] = ids["yellow"]  # (the quoins, a metre each)
            if side:
                col[shaft - 1:shaft + 1] = ids["yellow"]  # the cornice
                if dr == 0 or dc == 0:
                    col[shaft - 5:shaft - 2] = ids["louvre"]
                    col[shaft - 9:shaft - 6] = ids["clock"]
                    col[shaft - 8] = ids["hands"]
    # the broad bulb, the lantern's posts and cap, the small bulb, the finial (radii in m from the shaft's middle)
    z = shaft + 1
    for prof, what in (([2.6, 3.1, 2.9, 2.0], "bulb"), ([1.5, 1.5], "posts"), ([2.0], "bulb"),
                       ([1.5, 1.9, 1.3], "bulb")):
        for rad in prof:
            for dr in range(-4, 5):
                for dc in range(-4, 5):
                    dd = math.hypot(dr, dc)
                    if what == "posts":
                        if abs(dr) == 1 and abs(dc) == 1:
                            V[z, r + dr, c + dc] = ids["copper"]
                    elif dd <= rad:
                        V[z, r + dr, c + dc] = ids["copper"]
            z += 1
    V[z, r, c] = ids["copper"]
    V[z + 1:z + 3, r, c] = ids["gold"]
    return z + 2
