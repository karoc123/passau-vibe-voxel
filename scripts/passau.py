"""Passau's curated set pieces, on top of what DOM20 + OSM give (called from landmarks.details).

Rows and columns below are the project grid's (scripts/aoi.py: column = EPSG:25832 easting - 827371, row = 5390500 -
northing; the Dom at column 1980, row 733); centres are read off the DOM20 surface model, which stands ~3 m south-east
of the OSM outlines here. A set piece is built in a region (scripts/region.py) only if the region holds all of its
box (SET_PIECES); the volume, the ground and LoD2 are handed to it as Project views, indexed in the project grid.
"""
import math

import numpy as np

import bartholomaeus
import campus
import dams
import gertraud
import mariahilf
import michael
import niedernburg
import rathaus
import salvator
import station
import stpaul
import veste
from constants import M_CLASSIC as CLASSIC, M_METAL as METAL, M_ROOF as ROOF, M_WINDOW as WINDOW

# each set piece's reach, rows r0..r1, columns c0..c1 of the project grid (what it reads and writes, with a margin)
SET_PIECES = dict(dom=(675, 815, 1880, 2085), niederhaus=veste.CASTLES["niederhaus"]["box"], oberhaus=veste.BOX,
                  poststeg=(810, 950, 968, 1048), **{k: d["box"] for k, d in dams.DAMS.items()},
                  **{k: d["box"] for k, d in station.PLACES.items()}, **{k: d["box"] for k, d in campus.PLACES.items()},
                  mariahilf=mariahilf.BOX, stpaul=stpaul.BOX, michael=michael.BOX,
                  rathaus=rathaus.BOX, bartholomaeus=bartholomaeus.BOX,
                  niedernburg=niedernburg.BOX, salvator=salvator.BOX, gertraud=gertraud.BOX)


# the mapped streets and paths on the ground (and through a building), as a Project view of a bool raster: the set
# pieces' walls stand beside them, not across them (build sets it; None: nothing is kept open)
_WAYS = [None]


def _on_way(r, c):
    return _WAYS[0] is not None and bool(_WAYS[0][r, c])


# the region's columns a castle, a dam, a station or the campus was built over by hand (build sets it): their roofs are
# no longer LoD2's planes, so voxelize.py ships no roof plane for them (a plane met there by chance capped an eave with a
# slope, and the mesher closed it down to the next roof's cap in the roof's colour: a tile-red band down the
# Niederhaus' south front)
_HAND = [None]


# the ways a set piece built a covered passage for (Mariahilf's stair) and their walking level per column of the region
# (-1 elsewhere): OSM's covered ways are out of the footpaths unless the volume holds their passage (ways.underground),
# so voxelize.py adds these to the underpasses' (underpass.Walked)
_WALK = [None]

# the roof planes a set piece built its roof to (St. Paul's), per column of the region: the surface's height at the
# column's middle (cells over the volume's floor) and its rise per metre east and south, NaN elsewhere. The hand-built
# columns ship no LoD2 plane (_HAND); these go in their place, so the roof caps draw the slopes the voxels step down
_PLANES = [None]


def walked():
    """(way ids, walking levels: int16, the region's shape) of the set pieces' passages, or None before build"""
    return None if _WALK[0] is None else (_WALK[0][0], _WALK[0][1].a)


def hand_planes():
    """(roof_z, gx, gy), float32 each of the region's shape, of the set pieces' own roofs, or None before build"""
    return None if _PLANES[0] is None else tuple(_PLANES[0].a)


def hand_built():
    """the region's columns (bool, the region's shape) the castles, dams, station.py's places and the campus were built
    over by hand, or None before build"""
    return None if _HAND[0] is None else _HAND[0].a


class Project:
    """an array of the region (aoi.py) indexed by the project grid's rows and columns (its last two axes): integers,
    slices with both ends, integer arrays. Out of the region is an error, not numpy's wrap-around."""

    def __init__(self, a):
        from aoi import C0, R0
        self.a, self.r0, self.c0 = a, R0, C0
        self.shape, self.dtype, self.ndim = a.shape, a.dtype, a.ndim

    def inside(self, r, c):
        return 0 <= r - self.r0 < self.a.shape[-2] and 0 <= c - self.c0 < self.a.shape[-1]

    def _ix(self, idx):
        idx = idx if isinstance(idx, tuple) else (idx,)
        assert len(idx) == self.ndim, "index all axes"
        out = list(idx)
        for ax, o, n in ((self.ndim - 2, self.r0, self.a.shape[-2]), (self.ndim - 1, self.c0, self.a.shape[-1])):
            v = idx[ax]
            if isinstance(v, slice):
                assert v.start is not None and v.stop is not None and v.step is None, "rows and columns by both ends"
                assert o <= v.start and v.stop - o <= n, "out of the region"
                out[ax] = slice(v.start - o, v.stop - o)
            else:
                v = np.asarray(v) - o
                assert v.size == 0 or (v.min() >= 0 and v.max() < n), "out of the region"
                out[ax] = v if v.ndim else int(v)
        return tuple(out)

    def __getitem__(self, idx):
        return self.a[self._ix(idx)]

    def __setitem__(self, idx, v):
        self.a[self._ix(idx)] = v


def _hex(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def _octagon(dx, dy, R):
    a, b = max(abs(dx), abs(dy)), min(abs(dx), abs(dy))
    return a <= R and a + b <= 1.42 * R, a, b


def _cupola(vol, g, cy, cx, z0, R, drum, rise, mats, lantern=3, clear=None, fill_from=None, base_R=None, roof=None):
    """An octagonal drum of half-width R from z0 (m over the ground at the centre) up `drum` m with a tall window in
    each main face, a copper dome over it rising `rise` m, a lantern and a gold cross. Everything the surface model
    left above z0 within `clear` m of the centre goes first (its dome was a stepped pyramid in the wall's colour).
    With `fill_from`, an octagonal base of half-width base_R (default R) stands from there up to z0, under a copper
    skirt where the drum is narrower."""
    wall, win, copper, gold = mats
    g0 = int(g[int(cy), int(cx)])
    zb, zd = g0 + z0, g0 + z0 + drum
    base_R = base_R or R
    clear = clear or base_R + 3
    n = 0
    for r in range(int(cy - clear) - 1, int(cy + clear) + 2):
        for c in range(int(cx - clear) - 1, int(cx + clear) + 2):
            dy, dx = r + 0.5 - cy, c + 0.5 - cx
            d = math.hypot(dx, dy)
            if d > clear:
                continue
            col = vol[:, r, c]
            col[zb:] = 0
            in_base, _, _ = _octagon(dx, dy, base_R)
            inside, a, b = _octagon(dx, dy, R)
            if fill_from is not None and not in_base and roof is not None:
                # the surface model's crossing tower is wider than the octagon: down to the roofs round it
                zc = g0 + fill_from + 2
                if col[zc:zb].any():
                    col[zc:zb] = 0
                    nz = np.nonzero(col[:zc])[0]
                    if len(nz):
                        col[nz[-1]] = roof
            if in_base and fill_from is not None:  # no gap under the drum where the model's own drum was narrower
                nz = np.nonzero(col[:zb])[0]
                lo = max(int(nz[-1]) + 1 if len(nz) else g0 + fill_from, g0 + fill_from)
                col[lo:zb] = wall
                if not inside:
                    col[zb - 1] = copper  # the skirt round the drum's foot
                a_, b_ = max(abs(dx), abs(dy)), min(abs(dx), abs(dy))
                rim = not _octagon(dx, dy, base_R - 1)[0]
                if rim and (b_ < 1.0 or abs(a_ - b_) < 0.75) and zb - g0 - fill_from >= 9:  # a window in each face
                    seg = col[zb - 8:zb - 2]
                    seg[seg != 0] = win
            if inside:  # the octagon
                col[zb:zd] = wall
                if a > R - 1 and b < 1.0 and drum >= 6:
                    col[zb + 2:zd - 2] = win
                n += 1
            for k in range(rise):
                if d <= R * math.sqrt(max(0.0, 1 - ((k + 0.3) / rise) ** 2)) + 0.3:
                    col[zd + k] = copper
            zl = zd + rise
            if d <= 1.5:
                col[zl - 1:zl + lantern] = wall
            if d <= 1.2:
                col[zl + lantern] = copper
            if d < 0.75:
                col[zl + lantern + 1] = copper
                col[zl + lantern + 2:zl + lantern + 4] = gold
    return g0, n


_LOD2 = {}


def lod2_rel():
    """LoD2 roof heights over the DTM and building ids (scripts/lod2.py), the region's, as Project views; None without
    data/lod2.npz."""
    if "z" not in _LOD2:
        from pathlib import Path
        import region
        if not Path("data/lod2.npz").exists():
            return None, None
        z = region.load_npz("data/lod2.npz", ("z", "bid"))
        dtm = region.load_npz("data/prep.npz", ("dtm",))["dtm"]
        _LOD2["z"], _LOD2["bid"] = Project(np.nan_to_num(z["z"] - dtm, nan=0.0)), Project(z["bid"])
        _LOD2["zabs"], _LOD2["dtm"] = Project(z["z"]), Project(dtm)
    return _LOD2["z"], _LOD2["bid"]


def _fill_from_lod2(vol, g, box, bid_at, wall, roof, min_h=6):
    """The cells of one LoD2 building in `box` (r0, r1, c0, c1) that the voxels left empty (the OSM outline stands
    ~3 m north-west of the surface model here, and the voxels follow it): walls up to the LoD2 roof, a roof voxel on
    top. Returns the number of cells filled."""
    lz, bid = lod2_rel()
    if lz is None:
        return 0
    r0, r1, c0, c1 = box
    want = bid[r0:r1, c0:c1] == bid[bid_at]
    n = 0
    for r, c in zip(*np.nonzero(want)):
        r, c = r + r0, c + c0
        h = int(round(lz[r, c]))
        gz = int(g[r, c])
        if h < min_h or vol[gz:, r, c].any() or _on_way(r, c):
            continue  # (LoD2's footprint of the Dom reaches over the Zengergasse along its south side and under its bridge)
        vol[gz:gz + h - 1, r, c] = wall
        vol[gz + h - 1, r, c] = roof
        n += 1
    return n


def _tall_windows(vol, g, cells, wall_ids, win, period=5, width=2, split_over=20, tall=None):
    """Tall windows in every outer face of the given cells: in each vertical run of wall voxels with open air in front
    (a facade, a clerestory over an aisle roof) of 9 m and more, 3 m in from either end; a run over `split_over` m
    gets two windows one above the other (a church's lower and upper row), unless the cell is in `tall` (a gothic
    choir: one window the full height). Window columns every `period` m along the face, `width` wide."""
    wall_ids = np.asarray(list(wall_ids))
    n = 0
    for r, c in cells:
        col = vol[:, r, c]
        gz = int(g[r, c])
        for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            t = c if dr else r
            if t % period >= width:
                continue
            out = vol[:, r + dr, c + dc]
            face = np.isin(col, wall_ids) & (out == 0)
            face[:gz + 1] = False
            z = gz + 1
            while z < len(col):
                if not face[z]:
                    z += 1
                    continue
                lo = z
                while z < len(col) and face[z]:
                    z += 1
                hi = z - 1  # the run lo..hi
                L = hi - lo + 1
                if L < 9:
                    continue
                if L > split_over and not (tall is not None and tall(r, c)):
                    h1 = (L - 9) // 2
                    spans = ((lo + 3, lo + 3 + h1), (hi - 2 - h1, hi - 2))
                else:
                    spans = ((lo + 3, hi - 2),)
                for z0, z1 in spans:
                    col[z0:z1] = np.where(np.isin(col[z0:z1], wall_ids), win, col[z0:z1])
                    n += 1
    return n


def _fill(vol, g, g0, r0, r1, c0, c1, z0, z1, v):
    """Cells rows r0..r1-1, cols c0..c1-1, from z0 to z1-1 m over the church's ground level g0 (from the cell's own
    ground where that stands higher or lower: nothing hangs, nothing is buried)."""
    for r in range(r0, r1):
        for c in range(c0, c1):
            lo = int(g[r, c]) if z0 <= 0 else g0 + z0
            vol[lo:g0 + z1, r, c] = v


def _ledge(vol, g0, cells, z, v):
    """A cornice: one voxel at height z on each given cell where nothing stands (the band round a tower or front)."""
    for r, c in cells:
        if vol[g0 + z, r, c] == 0:
            vol[g0 + z, r, c] = v


def _ring(r0, r1, c0, c1):
    """The cells just outside the box rows r0..r1-1, cols c0..c1-1 (no corners)."""
    return [(r0 - 1, c) for c in range(c0, c1)] + [(r1, c) for c in range(c0, c1)] + \
        [(r, c0 - 1) for r in range(r0, r1)] + [(r, c1) for r in range(r0, r1)]


def _opening(vol, g0, face, along, z0, z1, v, arch=False, depth=1):
    """A window or door in an axis-aligned face. face = ('r', row, out) or ('c', col, out): the face's outer cells
    and the direction (+1/-1) the face looks; along = the cells along the face it spans. The face's voxels from z0 to
    z1-1 become v (depth of them), with an arch: one more voxel over the middle cell(s) when the span is odd/even."""
    ax, k, out = face
    for i, t in enumerate(along):
        top = z1 + (1 if arch and (len(along) % 2 == 1 and i == len(along) // 2 or
                                    len(along) % 2 == 0 and i in (len(along) // 2 - 1, len(along) // 2) and len(along) > 2)
                    else 0)
        for d in range(depth):
            r, c = (k - out * d, t) if ax == "r" else (t, k - out * d)
            col = vol[:, r, c]
            seg = col[g0 + z0:g0 + top]
            seg[seg != 0] = v


def _west_end(vol, g, pal, mats, roof, dx):
    """The Dom's west end built anew (DOP20, LoD2, Wikipedia): the surface model gave the towers' faces and the front
    between them in patches of the neighbours' colours, the aisle roofs' red over the towers' feet, the clerestory as a
    ragged ledge. Two square towers 12 m wide to 45 m with cornices and windows on each storey; between them the
    white front standing 2 m forward, three storeys under a cornice at 30 m and the gable of the nave's roof, a portal,
    a great arched window over it and an oculus; the nave behind it 16 m wide to 30 m under a roof to 38 m, its
    aisles under lean-to roofs from 16 m to 21 m, nine bays of arched windows in the clerestory and in the aisles."""
    win = mats[1]
    wall = pal((246, 244, 232), CLASSIC)
    cornice = pal((214, 206, 188), CLASSIC)
    door = pal((78, 56, 40), 0)
    lz, bid = lod2_rel()
    J, H = bid[748, 1960 + dx], bid[722, 1940 + dx]
    g0 = int(g[745, 1940 + dx])
    C = lambda c: c + dx  # noqa: E731
    # the church's old voxels here go: its west end and the towers, rows 714-772, cols 1929-1996
    n_clear = 0
    for r in range(714, 773):
        for c in range(C(1929), C(1997)):
            if (c < C(1949) or 727 <= r < 766) and not (r > 770 and c >= C(1945)):
                b = bid[r, c]
                gz = int(g[r, c])
                if b not in (0, J, H) and 3 < lz[r, c] < 40:
                    # a neighbour (not a stub of a tower LoD2 drew as its own building): only what the old towers
                    # left over its roof goes
                    gz += int(round(lz[r, c])) + 1
                if vol[gz:, r, c].any():
                    vol[gz:, r, c] = 0
                    n_clear += 1
    # the aisles: lean-to roofs from 16 m at their outer walls to 21-22 m at the nave's
    NA, NV, SA = (729, 736), (736, 752), (752, 764)  # north aisle, nave, south aisle (rows, end exclusive)
    c0, c1 = C(1931), C(1997)
    for r in range(*NA):
        top = 16 + round((r - NA[0]) * 5 / (NA[1] - 1 - NA[0]))
        _fill(vol, g, g0, r, r + 1, c0, c1, 0, 16, wall)
        _fill(vol, g, g0, r, r + 1, c0, c1, 16, top + 1, roof)
    for r in range(*SA):
        top = 16 + round((SA[1] - 1 - r) * 6 / (SA[1] - 1 - SA[0]))
        a0 = c0 if r < 759 else C(1945)  # (south of the front the tower stands at the aisle's end)
        _fill(vol, g, g0, r, r + 1, a0, c1, 0, 16, wall)
        _fill(vol, g, g0, r, r + 1, a0, c1, 16, top + 1, roof)
    # the nave: walls to 30 m, a pitched roof to 37-38
    for r in range(*NV):
        top = 30 + min(r - NV[0], NV[1] - 1 - r)
        _fill(vol, g, g0, r, r + 1, c0, c1, 0, 30, wall)
        _fill(vol, g, g0, r, r + 1, c0, c1, 30, top + 1, roof)
    # the towers: 12 x 12 m to 45 m
    towers = ((717, 729), (759, 771))
    tc0, tc1 = C(1933), C(1945)
    for r0, r1 in towers:
        _fill(vol, g, g0, r0, r1, tc0, tc1, 0, 45, wall)
    # the front between them, 2 m forward of the towers: to the cornice at 30 m over its whole width, the gable over
    # the nave
    F0, F1 = 729, 759
    _fill(vol, g, g0, F0, F1, c0, tc0, 0, 30, wall)
    for r in range(*NV):
        top = 30 + min(r - NV[0], NV[1] - 1 - r)
        _fill(vol, g, g0, r, r + 1, c0, c0 + 2, 30, top + 2, wall)
        vol[g0 + top + 1, r, c0] = cornice  # the gable's coping
    apex = 30 + (NV[1] - NV[0]) // 2
    mid = (NV[0] + NV[1]) // 2  # rows mid-1, mid: the middle
    for r in (mid - 1, mid):
        vol[g0 + apex + 1:g0 + apex + 3, r, c0] = wall  # a plinth for the cross
    vol[g0 + apex + 3:g0 + apex + 6, mid - 1, c0] = mats[3]
    vol[g0 + apex + 4, mid - 2:mid + 1, c0] = mats[3]
    # cornices: round the towers at 15, 29 and 44 m; across the front at 15 and 29 m
    for r0, r1 in towers:
        for z in (15, 29, 44):
            _ledge(vol, g0, _ring(r0, r1, tc0, tc1), z, cornice)
    for z in (15, 29):
        _ledge(vol, g0, [(r, c0 - 1) for r in range(F0, F1)] + [(F0 - 1, c) for c in range(c0, tc0)] +
               [(F1, c) for c in range(c0, tc0)], z, cornice)
    # the eaves: a cornice under the nave's and the aisles' roofs along both sides
    for c in range(tc1, c1):
        for r, z in ((NA[0] - 1, 15), (SA[1], 15)):
            if vol[g0 + z, r, c] == 0:
                vol[g0 + z, r, c] = cornice
    for c in range(tc0, c1):
        for r, z in ((NV[0] - 1, 29), (NV[1], 29)):
            if vol[g0 + z, r, c] == 0:
                vol[g0 + z, r, c] = cornice
    # the front's openings: the portal (recessed, its door), the great window over it, side windows, the oculus
    face = ("c", c0, -1)
    _opening(vol, g0, face, range(mid - 3, mid + 3), 0, 8, 0, arch=True)
    for r in range(mid - 3, mid + 3):
        top = 9 if r in (mid - 1, mid) else 8
        vol[g0:g0 + top, r, c0 + 1] = door
    _opening(vol, g0, face, range(mid - 2, mid + 2), 17, 26, win, arch=True)
    for rr in (range(F0 + 3, F0 + 5), range(F1 - 5, F1 - 3)):
        _opening(vol, g0, face, rr, 4, 11, win, arch=True)
        _opening(vol, g0, face, rr, 18, 25, win, arch=True)
    _opening(vol, g0, face, range(mid - 1, mid + 1), 32, 34, win)
    # the towers' windows: one storey each between the cornices, on every face that stands free
    n_win = 0
    for (r0, r1) in towers:
        rm = (r0 + r1) // 2
        cm = (tc0 + tc1) // 2
        faces = [(("c", tc0, -1), range(rm - 1, rm + 1)), (("c", tc1 - 1, 1), range(rm - 1, rm + 1)),
                 (("r", r0, -1), range(cm - 1, cm + 1)), (("r", r1 - 1, 1), range(cm - 1, cm + 1))]
        for f, along in faces:
            ax, k, out = f
            for z0, z1 in ((5, 12), (18, 26), (32, 41)):
                # free: open air in front of the window's middle
                t = along[0]
                r, c = (k + out, t) if ax == "r" else (t, k + out)
                if vol[g0 + z0:g0 + z1 + 1, r, c].any():
                    continue
                _opening(vol, g0, f, along, z0, z1, win, arch=True)
                n_win += 1
    # nine bays of arched windows: the clerestory over the aisles' roofs and the aisles' own walls
    for cm in range(C(1949), C(1994), 6):
        along = range(cm - 1, cm + 2)
        for f, z0, z1 in ((("r", NV[0], -1), 23, 28), (("r", NV[1] - 1, 1), 24, 28),
                          (("r", NA[0], -1), 4, 11), (("r", SA[1] - 1, 1), 4, 11)):
            ax, k, out = f
            if vol[g0 + z0:g0 + z1 + 1, k + out, cm].any():
                continue
            _opening(vol, g0, f, along, z0, z1, win, arch=True)
            n_win += 1
    return n_clear, n_win, [((r0 + r1) / 2, (tc0 + tc1) / 2) for r0, r1 in towers]


def _stair_turret(vol, g, pal, mats, r0, r1, c0, c1, h, cap):
    """The stair tower in the corner of the south transept and the choir (DOP20: a small square under grey sheet metal;
    LoD2 drew it a lean-to in the roofs' red): what stood there goes, white walls to h m with slit windows, a pyramid
    cap of grey sheet metal `cap` m high. The church's own higher walls round it stay."""
    win = mats[1]
    metal = pal((122, 128, 132), METAL)
    g0 = int(g[(r0 + r1) // 2, (c0 + c1) // 2])
    for r in range(r0, r1):
        for c in range(c0, c1):
            col = vol[:, r, c]
            nz = np.nonzero(col[g0:])[0]
            if (len(nz) and nz[-1] > h + cap + 1) or _on_way(r, c):
                continue  # (the Zengergasse passes under the bridge to the Residenz at its foot: it stays open)
            col[g0:] = 0
            col[int(g[r, c]):g0 + h] = mats[0]
            ring = min(r - r0, r1 - 1 - r, c - c0, c1 - 1 - c)
            if ring == 0 and (r - r0 == (r1 - r0) // 2 or c - c0 == (c1 - c0) // 2):
                for z in range(4, h - 2, 5):
                    col[g0 + z:g0 + z + 2] = win
            col[g0 + h:g0 + h + min(ring + 1, cap)] = metal


def dom(vol, g, pal, note):
    """Dom St. Stephan (Wikipedia; DOP20 2024; DOM20; LoD2): white baroque, two west towers of 68 m -- square shafts to
    45 m, an octagonal belfry and a green copper dome with a lantern each (1896) -- and the crossing dome on its
    octagonal drum over the gothic east end (transept and choir, 1407-1530). The surface model has their masses, 6 m
    short and without the lanterns; OSM gives one wall and one roof colour for the whole church, and its outline stands
    ~3 m north-west of the church: the voxels missed a strip of the south side, the choir's south flank and its apse,
    and OSM's onion over the crossing (a part drawn 3 m off) stood beside the dome as a white stump."""
    from aoi import I0
    dx = I0 - 1980
    mats = (pal(_hex("#ece7da"), CLASSIC), pal((44, 46, 50), WINDOW), pal(_hex("#7fa595"), ROOF, q=12), pal(_hex("#c9a24a"), METAL))
    wall, roof = pal((248, 248, 236), CLASSIC), pal(_hex("#cb8d6f"), ROOF)  # (its tiles in DOP20, 210,163,141, dehazed as voxelize.ROOF_DEHAZE)
    win = pal((58, 70, 68), WINDOW)
    box = (715, 775, 1920 + dx, 2045 + dx)
    lz, bid = lod2_rel()
    # OSM's onion over the crossing, drawn 3 m off: anything over the LoD2 roof by more than 3 m around the crossing
    # (the new dome is built below)
    n_cut = 0
    if lz is not None:
        for r in range(726, 768):
            for c in range(1986 + dx, 2020 + dx):
                lim = int(g[r, c]) + int(round(lz[r, c])) + 3
                if lz[r, c] > 0 and vol[lim:, r, c].any():
                    vol[lim:, r, c] = 0
                    nz = np.nonzero(vol[:, r, c])[0]
                    vol[nz[-1], r, c] = roof
                    n_cut += 1
    n_fill = _fill_from_lod2(vol, g, box, (748, 1960 + dx), wall, roof)
    # the roof's tiles as the choir has them (lod2_roofs: the ortho's own red), for the rebuilt nave and aisles
    tops = [int(vol[np.nonzero(vol[:, r, c])[0][-1], r, c]) for r in range(735, 760) for c in range(2014 + dx, 2034 + dx)]
    tiles = [t for t in tops if pal.entries[t][3] == ROOF and pal.entries[t][0] > pal.entries[t][2] + 30]
    if tiles:
        roof = max(set(tiles), key=tiles.count)
    n_clear, n_west, tw = _west_end(vol, g, pal, mats, roof, dx)
    n_fill += _fill_from_lod2(vol, g, (764, 766, 1971 + dx, 1997 + dx), (748, 1960 + dx), wall, roof)
    # windows on the church's own outer walls east of the nave: tall gothic ones in the choir east of the crossing
    cells = [(r + box[0], c + box[2]) for r, c in zip(*np.nonzero(bid[box[0]:box[1], box[2]:box[3]] == bid[748, 1960 + dx]))
             if c + box[2] >= 1997 + dx and math.hypot(r + box[0] + 0.5 - 747.5, c + box[2] + 0.5 - 2004.5 - dx) > 9.5] \
        if bid is not None else []
    n_win = _tall_windows(vol, g, cells, {wall, mats[0]}, win, tall=lambda r, c: c >= 2012 + dx) + n_west
    for cy, cx in tw:
        g0 = _cupola(vol, g, cy, cx, z0=45, R=4.8, drum=10, rise=7, mats=mats, clear=8.5)[0]
        # a balustrade round the shaft's top, the belfry standing back from it
        for r in range(int(cy - 6), int(cy + 6)):
            for c in range(int(cx - 6), int(cx + 6)):
                edge = min(r - int(cy - 6), int(cy + 6) - 1 - r, c - int(cx - 6), int(cx + 6) - 1 - c) == 0
                if edge and vol[g0 + 44, r, c] and vol[g0 + 45, r, c] == 0:
                    vol[g0 + 45, r, c] = mats[0]
    # the crossing: an octagon 15 m across to 48 m (the surface model's ring there), the drum 12 m across with its
    # windows, the dome to ~62 m and the lantern over it
    _cupola(vol, g, 747.5, 2004.5 + dx, z0=48, R=6.2, drum=7, rise=7, mats=mats, lantern=4, clear=11.5, fill_from=36, base_R=7.5, roof=roof)
    _stair_turret(vol, g, pal, mats, 758, 765, 2012 + dx, 2018 + dx, 19, 4)
    n_east = _tidy_east(vol, g, pal, (720, 770, 1997 + dx, 2045 + dx), bid[748, 1960 + dx] if bid is not None else None,
                        roof, wall)
    note(f"Dom St. Stephan: east end tidied ({n_east} cells)")
    note(f"Dom St. Stephan: OSM's crossing onion cut ({n_cut} cells), {n_fill} cells of the church filled from LoD2, "
         f"{n_clear} cells of its west end rebuilt (towers, front, nave, aisles), {n_win} windows; two tower cupolas "
         f"and the crossing dome rebuilt (copper, lanterns, crosses), the stair tower by the choir")


def _tidy_east(vol, g, pal, box, church, roof, wall):
    """The Dom's gothic east end (transept, choir, the low roofs in the angle between them) as the surface model left
    it, tidied: (1) its pale grey roof voxels (the ortho's glare on the tiles) in the church's red; (2) the low roofs in
    the angle north of the choir, a stair of 1 m steps (32-40 m), levelled: a roof cell 1-3 m off the median of its
    5 x 5 neighbourhood takes it; (3) the eaves: along the footprint's edge the run of tiles on top starts at the level
    most of its neighbours along the wall (7 x 7) start at -- tiles hung lower down the wall become wall, wall standing
    up into the eave becomes tiles. Returns the cells changed."""
    from scipy import ndimage
    if church is None:
        return 0
    r0, r1, c0, c1 = box
    B = lod2_rel()[1][r0:r1, c0:c1]
    sub = vol[:, r0:r1, c0:c1]
    G = g[r0:r1, c0:c1].astype(int)
    mats = np.array([e[3] for e in pal.entries] + [0] * 64)
    rgb = np.array([e[:3] for e in pal.entries] + [(0, 0, 0)] * 64, np.int32)
    m = B == church
    n = 0
    # (1) pale grey tiles
    pale = (mats == ROOF) & (rgb.min(-1) >= 150) & (rgb.max(-1) - rgb.min(-1) < 30)
    hit = pale[sub] & m[None]
    n += int(hit.sum())
    sub[hit] = roof
    top = sub.shape[0] - 1 - np.argmax(sub[::-1] != 0, axis=0)
    tid = np.take_along_axis(sub, top[None], 0)[0]
    # (1b) the church's walls filled up from LoD2 left bare white tops where the roof over them was lower: a stair of
    # white steps in the angle between the north transept and the choir. The top of such a column is tiles
    bare = ndimage.binary_dilation(m, iterations=1) & (tid == wall) & (top - G >= 6)
    for r, c in zip(*np.nonzero(bare)):
        sub[top[r, c], r, c] = roof
    n += int(bare.sum())
    tid = np.take_along_axis(sub, top[None], 0)[0]
    # (2) low roof steps levelled (only well below the choir's eave: the low roofs, not the main roofs' slopes)
    low = m & (mats[tid] == ROOF) & (top < 45)
    H = np.where(low, top, np.nan)
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        med = ndimage.generic_filter(H, np.nanmedian, size=5, mode="constant", cval=np.nan)
    for r, c in zip(*np.nonzero(low & np.isfinite(med))):
        t, mz = int(top[r, c]), int(round(med[r, c]))
        if 1 <= abs(t - mz) <= 3:
            col = sub[:, r, c]
            if t > mz:
                col[mz + 1:] = 0
            else:
                col[t:mz] = np.where(col[t:mz] == 0, wall, col[t:mz])
            col[mz] = roof
            top[r, c] = mz
            n += 1
    # (3a) the choir (east of the low roofs, c0 + 17 on): one eave all round its walls and the apse -- the tiles sagged
    # 5-8 m down the apse's corners onto a stair of bare wall. Its edge ring (the outline's last metre and the surface
    # model's wall a metre outside it) within 8 m under or 3 m over the eave ends at the eave in one tile
    e = ndimage.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
    edge = m & (e < 1.5)
    choir = np.zeros_like(m)
    choir[:, 17:] = True
    ring = choir & (edge | (ndimage.binary_dilation(m) & ~m & (top - G >= 6))) & ((mats[tid] == ROOF) | (tid == wall))
    ring[758 - r0:766 - r0, :21 + 1] = False  # (the stair turret by the choir, built above)
    rb_c = []
    for r, c in zip(*np.nonzero(ring & m & (mats[tid] == ROOF))):
        col = sub[:, r, c]
        z = int(top[r, c])
        while z > G[r, c] and mats[col[z - 1]] == ROOF:
            z -= 1
        rb_c.append(z)
    if len(rb_c) >= 10:
        vals, cnt = np.unique(rb_c, return_counts=True)
        E = int(vals[cnt.argmax()])
        for r, c in zip(*np.nonzero(ring)):
            t = int(top[r, c])
            if E - 8 <= t <= E + 3 and t != E:
                col = sub[:, r, c]
                seg = col[G[r, c]:E]
                seg[(seg == 0) | (mats[seg] == ROOF)] = wall
                col[E] = roof
                col[E + 1:] = 0
                top[r, c] = E
                n += 1
        tid = np.take_along_axis(sub, top[None], 0)[0]
    # (3) eaves along the edge
    tid = np.take_along_axis(sub, top[None], 0)[0]
    rb = np.full(m.shape, -1)
    for r, c in zip(*np.nonzero(edge & (mats[tid] == ROOF))):
        col = sub[:, r, c]
        z = int(top[r, c])
        while z > G[r, c] and mats[col[z - 1]] == ROOF:
            z -= 1
        rb[r, c] = z
    for r, c in zip(*np.nonzero(rb >= 0)):
        w = rb[max(r - 3, 0):r + 4, max(c - 3, 0):c + 4]
        w = w[w >= 0]
        if len(w) < 4:
            continue
        vals, cnt = np.unique(w, return_counts=True)
        mode = int(vals[cnt.argmax()])
        z = int(rb[r, c])
        if cnt.max() < 3 or z == mode or abs(z - mode) > 4 or mode > top[r, c]:
            continue
        col = sub[:, r, c]
        if z < mode:
            seg = col[z:mode]
            seg[mats[seg] == ROOF] = wall
        else:
            seg = col[mode:z]
            seg[np.isin(mats[seg], (1, 20, 22))] = roof
        n += 1
    return n


def _lod2_abs(box):
    """LoD2 roof heights in voxel z (the grid's own levels, as g has them) and building ids over box."""
    r0, r1, c0, c1 = box
    lod2_rel()
    return _LOD2["zabs"][r0:r1, c0:c1], _LOD2["bid"][r0:r1, c0:c1], _LOD2["dtm"][r0:r1, c0:c1]


def castle(vol, g, pal, note, osm, k):
    """Veste Oberhaus or Veste Niederhaus, built by hand over the data (scripts/veste.py: the ranges, towers, parts and
    sources), its columns marked as built by hand"""
    c = veste.CASTLES[k]
    r0, r1, c0, c1 = c["box"]
    _HAND[0][r0:r1, c0:c1] |= veste.build(vol, g, pal, osm, _lod2_abs(c["box"]), note, c)


def dam(vol, g, pal, note, osm, k):
    """A dam built by hand over the data (scripts/dams.py: its weir, powerhouse, parts and sources), its columns marked
    as built by hand"""
    d = dams.DAMS[k]
    r0, r1, c0, c1 = d["box"]
    _HAND[0][r0:r1, c0:c1] |= dams.build(vol, g, pal, osm, _lod2_abs(d["box"]), note, d)


def place(vol, g, pal, note, osm, k):
    """Passau Hbf, the ZOB or the Schanzl, built by hand over the data (scripts/station.py), its columns marked as built
    by hand"""
    p = station.PLACES[k]
    r0, r1, c0, c1 = p["box"]
    _HAND[0][r0:r1, c0:c1] |= station.build(vol, g, pal, osm, _lod2_abs(p["box"]), note, k)


def campus_part(vol, g, pal, note, osm, k):
    """A part of the Universität Passau's campus, built by hand over the data (scripts/campus.py), the columns whose
    roof it built marked as built by hand"""
    p = campus.PLACES[k]
    r0, r1, c0, c1 = p["box"]
    _HAND[0][r0:r1, c0:c1] |= campus.build(vol, g, pal, osm, _lod2_abs(p["box"]), note, k)


def _curtain(vol, g, line, wall, h, step, cap):
    """A curtain wall along `line` (grid coords): `h` m of masonry on the ground under a capping course of `cap`.
    Cells where something already stands (a building, a tower) keep it; a mapped way's cells stay open (OSM draws the
    wall through its gateways: the Veste's gates and sally ports). Returns the cells built."""
    n, seen = 0, set()
    for k, t in enumerate(np.arange(0, line.length, step)):
        x, y = line.interpolate(t).coords[0]
        r, c = int(y), int(x)
        if (r, c) in seen or not vol.inside(r, c):
            continue
        seen.add((r, c))
        gz = int(g[r, c])
        if vol[gz:gz + h + 2, r, c].any() or _on_way(r, c):
            continue
        vol[gz:gz + h, r, c] = wall
        vol[gz + h, r, c] = cap
        n += 1
    return n


def _parapets(vol, g, line, wall, cap, step=0.5, drop=3):
    """A bastion's or a terrace's retaining wall. The terrain model rounds its face off into a slope of 2-4 m: where
    the ground falls `drop` m or more across the line within 3 m, the two cells before the top edge stand as stone up
    to the edge's level (a sheer face, as the photographs show it), a metre of parapet on the outer one under a coping
    of `cap`; the mapped ways along its foot kept clear. Lower steps get their face in stone (it was the slope's grass
    and soil). Returns the cells built up."""
    n, done, faced = 0, set(), set()
    for t in np.arange(0.5, line.length - 0.5, step):
        (x0, y0), (x1, y1) = line.interpolate(t - 0.5).coords[0], line.interpolate(t + 0.5).coords[0]
        L = math.hypot(x1 - x0, y1 - y0) or 1
        nx, ny = -(y1 - y0) / L, (x1 - x0) / L
        x, y = line.interpolate(t).coords[0]
        prof = []
        for o in np.arange(-3, 3.01, 1.0):
            r, c = int(y + ny * o), int(x + nx * o)
            if vol.inside(r, c):
                prof.append((int(g[r, c]), o, r, c))
        if len(prof) < 7:
            continue
        for gz, o, r, c in prof:
            if (r, c) in faced or not (vol.inside(r - 1, c - 1) and vol.inside(r + 1, c + 1)):
                continue
            faced.add((r, c))
            lo = int(min(g[r - 1, c], g[r + 1, c], g[r, c - 1], g[r, c + 1]))
            if gz - lo >= 2:
                vol[lo:gz - 1, r, c] = wall
        hi, lo = max(p[0] for p in prof), min(p[0] for p in prof)
        if hi - lo < drop:
            continue
        up = prof if prof[-1][0] > prof[0][0] else prof[::-1]  # from the low side up
        k = next(i for i, p in enumerate(up) if p[0] >= hi - 1)
        top = up[k][0]
        front = [p for p in up[max(k - 2, 0):k]]
        for i, (gz, o, r, c) in enumerate(front):
            if (r, c) in done or _on_way(r, c) or gz >= top or vol[gz:top + 2, r, c].any():
                continue
            done.add((r, c))
            vol[gz:top, r, c] = wall
            if i == 0:
                vol[top, r, c] = wall
                vol[top + 1, r, c] = cap
            n += 1
    return n


def fortresses(vol, g, pal, note, osm):
    """Veste Oberhaus and Veste Niederhaus read as a town of white houses on the hill: OSM's walls (barrier=wall, the
    curtain wall down the slope between the two) were not built at all, and the bastions' retaining walls stood bare.
    Curtain walls 4 m high, the bastions' faces and parapets on them, in the grey-brown rubble stone of the
    photographs under a lighter stone coping (scripts/veste.py: its sources)."""
    from shapely.affinity import translate
    from shapely.geometry import box
    from aoi import C0, I0, R0
    dx = I0 - 1980
    area = box(2150 + dx, 130, 2700 + dx, 600)  # the hill from Oberhaus down to the Niederhaus' point
    wall, cap = pal(*veste.STONE), pal(*veste.STONE_CAP)
    n_w = n_p = 0
    for _, t, line in osm.lines:
        line = translate(line, C0, R0)  # (the region's cells to the project grid's: exact, whole metres)
        if not line.intersects(area):
            continue
        b = t.get("barrier")
        x0, y0, x1, y1 = line.bounds
        # the fortress's own walls: the castles' outlines, those on the hilltop, and the curtain wall down to the
        # Niederhaus -- not the garden walls along the Danube's road under the hill or in the Ilzstadt
        if not (t.get("historic") or (y1 < 440 and x1 < 2500 + dx) or (x0 >= 2450 + dx and x1 <= 2600 + dx)):
            continue
        if b in ("wall", "city_wall"):
            n_w += _curtain(vol, g, line, wall, 4, 0.5, cap)
        elif b == "retaining_wall":
            n_p += _parapets(vol, g, line, wall, cap)
    note(f"fortresses: {n_w} cells of curtain wall, {n_p} of the bastions' and terraces' walls built up")


def poststeg(vol, g, note):
    """The Poststeg, the footbridge over the station's tracks (DOP20, DOM20): level at ~11.5 m over the tracks from the
    stair tower on Bahnhofstraße to the slope up to Spitalhofstraße, which stands 6 m over the tracks; there stairs take
    it down to the pavement (OSM's Bahnsteg). The deck's height profile was smoothed over 25 m and ran the last 40 m
    down to the tracks, into the foot of the 6 m slope. The deck is lifted back to its level, and a landing and a
    flight of steps go down at its south end."""
    from aoi import I0
    dx = I0 - 1980
    c0, c1 = 998 + dx, 1018 + dx
    ref = [int(np.nonzero(vol[g[r, c]:, r, c])[0][-1]) + int(g[r, c])
           for r in range(840, 860) for c in range(c0, c1) if vol[g[r, c]:g[r, c] + 14, r, c].any()]
    if not ref:
        return
    top = int(np.median(ref))  # the deck's top voxel in the north half
    moved, last = 0, None
    for r in range(860, 910):
        for c in range(c0, c1):
            gz = int(g[r, c])
            if gz > top - 4:
                continue
            nz = np.nonzero(vol[gz:top + 1, r, c])[0]
            if not len(nz) or nz[-1] + gz >= top:
                continue
            vals = vol[gz + nz, r, c].copy()
            vol[gz + nz, r, c] = 0
            vals = vals[-2:]  # (the deck's two voxels, not what stood under it)
            vol[top - len(vals) + 1:top + 1, r, c] = vals
            moved += 1
            last = (r, c, int(vals[-1]))
    if last is None:
        note("Poststeg: deck already level")
        return
    # the steps: as wide as the deck's end, one metre down per metre south until the ground
    r_end = last[0]
    cols = [c for c in range(c0, c1) if vol[top, r_end, c]]
    lo, hi = min(cols), max(cols)
    cols = range(max(lo, hi - 2), max(lo, hi - 2) + 3)
    tread = last[2]
    steps = 0
    for k in range(1, 16):
        r = r_end + k
        zt = top - k
        if all(zt < int(g[r, c]) for c in cols):
            break
        for c in cols:
            if zt >= int(g[r, c]):
                vol[int(g[r, c]):zt + 1, r, c] = tread
        steps += 1
    note(f"Poststeg: {moved} deck cells lifted back to level, {steps} steps down at its south end")


def _snap(path, vol, g, pal):
    """each set piece wholly in this region: its box of the volume and the ground, and the palette (scripts/preview.py)"""
    from aoi import C0, D, R0, W
    out = dict(entries=np.array(pal.entries, np.int32))
    for k, (r0, r1, c0, c1) in SET_PIECES.items():
        if R0 <= r0 and r1 <= R0 + D and C0 <= c0 and c1 <= C0 + W:
            out[f"{k}_vol"] = vol[:, r0 - R0:r1 - R0, c0 - C0:c1 - C0]
            out[f"{k}_g"] = g[r0 - R0:r1 - R0, c0 - C0:c1 - C0]
    np.savez(path, **out)


def build(vol, g, pal, note, osm=None):
    import os
    if os.environ.get("PASSAU_SNAP"):  # the volume as the set pieces find it, so preview.py rebuilds one in seconds
        _snap(os.environ["PASSAU_SNAP"], vol, g, pal)
        raise SystemExit(0)  # (before the export writes any tile)
    from aoi import C0, D, R0, W
    _WAYS[0] = None
    if osm is not None:
        import tunnels
        from ways import cells, underground, way_width
        m = np.zeros(g.shape, bool)
        for _, t, line in osm.lines:
            hw = t.get("highway")
            # (a covered way on the ground is walked there under its roof: the Veste's gateways through its walls)
            on_ground = not underground({k: v for k, v in t.items() if k != "covered"}) or tunnels.through_building(t)
            if not hw or t.get("area") == "yes" or not on_ground \
                    or t.get("bridge") not in (None, "no") or way_width(t) <= 0:
                continue
            rr, cc = cells(line.buffer(way_width(t) / 2, cap_style="flat"), *g.shape)
            m[rr, cc] = True
        # (a way OSM ends at a door or a gate in a wall goes through it: the door's metre round the node stays open too;
        # only a wall's, a door in a house's outline is the house's)
        walls = [ln for _, t, ln in osm.lines if t.get("barrier") in ("wall", "city_wall")]
        for _, t, pt in osm.nodes:
            if (t.get("barrier") in ("entrance", "gate") or t.get("entrance")) and any(ln.distance(pt) < 0.1 for ln in walls):
                rr, cc = cells(pt.buffer(1.0), *g.shape)
                m[rr, cc] = True
        _WAYS[0] = Project(m)
    _HAND[0] = Project(np.zeros(g.shape, bool))
    _WALK[0] = (set(), Project(np.full(g.shape, -1, np.int16)))
    _PLANES[0] = Project(np.full((3, *g.shape), np.nan, np.float32))
    vol, g = Project(vol), Project(g)

    def here(k):
        r0, r1, c0, c1 = SET_PIECES[k]
        return R0 <= r0 and r1 <= R0 + D and C0 <= c0 and c1 <= C0 + W

    if here("dom"):
        dom(vol, g, pal, note)
    for k in ("niederhaus", "oberhaus"):
        if here(k) and osm is not None:
            castle(vol, g, pal, note, osm, k)
    for k in dams.DAMS:
        if here(k) and osm is not None:
            dam(vol, g, pal, note, osm, k)
    for k in station.PLACES:
        if here(k) and osm is not None:
            place(vol, g, pal, note, osm, k)
    for k in campus.PLACES:
        if here(k) and osm is not None:
            campus_part(vol, g, pal, note, osm, k)
    if here("mariahilf") and osm is not None:
        r0, r1, c0, c1 = mariahilf.BOX
        built, level = mariahilf.build(vol, g, pal, osm, _lod2_abs(mariahilf.BOX), note)
        _HAND[0][r0:r1, c0:c1] |= built
        _WALK[0][0].add(mariahilf.STEPS)
        _WALK[0][1][r0:r1, c0:c1] = np.maximum(_WALK[0][1][r0:r1, c0:c1], level)
    for k, mod in (("stpaul", stpaul), ("michael", michael), ("rathaus", rathaus),
                   ("bartholomaeus", bartholomaeus), ("niedernburg", niedernburg),
                   ("salvator", salvator), ("gertraud", gertraud)):
        if here(k) and osm is not None:
            r0, r1, c0, c1 = mod.BOX
            ways = _WAYS[0][r0:r1, c0:c1] if _WAYS[0] is not None else np.zeros((r1 - r0, c1 - c0), bool)
            # (boxes overlap: St. Salvator's lies in the Oberhaus' and beside the Niederhaus'. A church built later
            # leaves every column an earlier set piece built as it was)
            taken = _HAND[0][r0:r1, c0:c1].copy()
            before = vol[:, r0:r1, c0:c1][:, taken].copy()
            built, planes = mod.build(vol, g, pal, osm, _lod2_abs(mod.BOX), ways, note)
            assert np.array_equal(vol[:, r0:r1, c0:c1][:, taken], before), \
                f"{k}: changed {int((vol[:, r0:r1, c0:c1][:, taken] != before).any(axis=0).sum())} columns an " \
                f"earlier set piece built"
            _HAND[0][r0:r1, c0:c1] |= built
            _PLANES[0][:, r0:r1, c0:c1] = np.where(np.isfinite(planes), planes, _PLANES[0][:, r0:r1, c0:c1])
    if here("poststeg"):
        poststeg(vol, g, note)
    if osm is not None:
        fortresses(vol, g, pal, note, osm)
