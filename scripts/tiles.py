"""Streamable voxel tiles for the viewer (web/src/stream.ts).

Level 1 is the city at 1 m; levels 2, 4 and 8 (LOD_LEVELS) are the same city in cells of 2, 4 and 8 m, drawn instead of
it far from the camera, where a metre is a pixel or less (web/src/city.ts: 4 m where 2 m would be, beyond ~3 km at the
default switch, the whole map from above or the far end of a view along the valley; there a quarter of 2 m's
triangles), and where the viewer's triangle budget is spent (8 m: the whole map for a fifth of 4 m's triangles).
Every node holds N x N cells (N = 128, so a node spans 128 * s metres) plus a 1-cell apron on each side for face
culling and AO at the node edge.

Node file  tiles/{s}/{nx}_{ny}.bin: the container of scripts/tilefile.py (gzip, a small header and tagged sections):
  cnts    uint16[(N+2)^2]   runs per column (apron included, row-major, row = south)
  grnd    uint8 [(N+2)^2]   ground level in metres (z of the first free voxel at level 1); at 2, 4 and 8 m the block's
                            corner column's, over water the river's surface (coarse_ground)
  runs    uint16[3 * sum]   (z0, len, palette) per run, z in cells of the level, bottom -> top
  plns    uint16[(N+2)^2]   levels 1, 2, 4 and 8 (not in 1f/): the roof plane of the column's top face, 0 for
                            none -- 1 + slope (2.5 degree steps) x 64 + downhill direction (64 steps), as
                            web/src/mesher.worker.ts lights it; at 2 m the most common plane of the column's 1 m
                            columns (a slope and its direction don't change with the cell size), at 4 m of its 4 x 4
  (bldg, flod, fols, spil: the buildings, the rivers' levels, foliage and window light per cell, added by tile_fields.py)
  room    uint16[4 * spans] level 1 only, in a node with rooms (scripts/interiors.py): (column, z0, len, fill) per span

Foliage at level 1 is its own file, loaded after every building (web/src/city.ts): tiles/1f/{nx}_{ny}.bin, the same
format, holding only trees, trunks and grass (`fol_ids`, `grass_ids`); in tiles/1/ trees and trunks are left out and
grass is bare earth (`bare_id`), the surface the grass is then drawn on.

Levels 2, 4 and 8 hold everything, foliage included (one file per node: far away the trees are not worth a second
mesh, and they come in with the city instead of after it).

Levels 2, 4 and 8 are downsampled from the volume with its rooms filled again (each voxel with the palette entry that
stood there before the room was carved, interiors.py): from afar a building with rooms is the solid one it was.
A cell is solid when at least a quarter of its block is; its colour is one seen from above (block_colour), so roofs
stay roofs and the street stays paving. Clock faces colour their whole block.
Levels 4 and 8 also keep a deck over open air that the level below has (downsample's finer).
"""
import time

import interiors
import constants
import tilefile

import numpy as np

N = tilefile.N
LEVELS = (1, 2, 4, 8)
LOD_LEVELS = (2, 4, 8)  # the distance levels: with roof planes, meshed like level 1 (slopes, chamfers)
# levels built from the level of half their cell size (downsample's finer): 4 from 2, 8 from 4
CASCADE = (4, 8)
# the materials of buildings' walls (voxelMaterial.ts MAT: SOLID, WALL, GLASS, FLOODLIT, CONCRETE, BRONZE, RIBBON, CLASSIC,
# WINDOW, TENEMENT; as web/src/tile-request.ts WALLS): a distance level's wall blocks wear their own colour (side_walls)
WALL_MATS = constants.WALL_MATS


def downsample(vol, s, face_ids=(), wall_ids=None, finer=None):
    """wall_ids (a distance level): palette entries of buildings' walls, see side_walls. finer (levels 4 and 8, CASCADE):
    the level of half the cell size, already downsampled: a slab of it over open air stays (see below)"""
    H, D, W = vol.shape
    Hs, Ds, Ws = -(-H // s), -(-D // s), -(-W // s)
    out = np.zeros((Hs, Ds, Ws), np.uint16)
    need = s ** 3 // 4
    band = max(1, 256 // s)  # block rows per pass: bounded memory on a large volume
    for rb in range(0, Ds, band):
        r0, r1 = rb * s, min((rb + band) * s, D)
        sub = vol[:, r0:r1, :]
        pad = ((0, Hs * s - H), (0, (-(r1 - r0)) % s), (0, Ws * s - W))
        sub = np.pad(sub, pad)
        hb, db, wb = sub.shape[0] // s, sub.shape[1] // s, sub.shape[2] // s
        blk = sub.reshape(hb, s, db, s, wb, s)
        occ = (blk != 0).sum((1, 3, 5), dtype=np.int32)
        col = block_colour(blk)
        if finer is not None:
            # A deck over open air (a footbridge, a gangway; a bridge over a road) is a quarter or less of the 4 m
            # blocks it lies in, but solid at 2 m: it stood there until the switch to 4 m, and there went. The 4 m
            # level keeps such a slab -- 3 of the 4 cells of either 2 m layer of the block solid -- where nothing
            # solid is under the block (not for the thin top of the ground or a roof: that would lift them). 8 m from
            # 4 m alike.
            f = finer[:, rb * 2:(rb + db) * 2, :]
            f = np.pad(f, ((0, hb * 2 - f.shape[0]), (0, db * 2 - f.shape[1]), (0, wb * 2 - f.shape[2])))
            lay = (f != 0).reshape(hb, 2, db, 2, wb, 2).sum((3, 5), dtype=np.int32).max(1)  # (hb, db, wb)
            under = np.zeros_like(occ, bool)
            under[1:] = occ[:-1] >= need
            res = np.where((occ >= need) | ((lay >= 3) & ~under), col, 0)
        else:
            res = np.where(occ >= need, col, 0)
        # a thin surface (ground or roof in the block's bottom layer) is too sparse to keep its own block, which
        # left the block below showing what lies under it (brown soil along the plazas): that block wears it instead
        up = np.zeros_like(col)
        up[:-1] = np.where(res[1:] == 0, col[1:], 0)
        res = np.where((res != 0) & (up != 0), up, res)
        if len(face_ids):  # markings on a wall (clock faces) colour the whole block, not just its top voxel
            fv = blk.max((1, 3, 5), where=np.isin(blk, face_ids), initial=0)
            res = np.where((res != 0) & (fv > 0), fv, res)
        out[:, rb:rb + db, :] = res
    if wall_ids is not None and len(wall_ids):
        side_walls(out, vol, s, wall_ids)
    return out


def block_colour(blk):
    """blk (hb, s, db, s, wb, s): each block's colour, 0 for none. The colours seen of it from above are its columns'
    topmost voxels; of those, the one with the most voxels in the block (ties: the one topping more columns, then the
    higher palette entry). A roof or the street tops every column of its block and is its colour; a thin painted thing
    keeps its paint where a part of another colour beside it tops a column or two: the topmost voxel alone made the
    cranes' masts half the colour of their treads at 2 and 4 m"""
    hb, s, db, _, wb, _ = blk.shape
    # each of the block's s x s columns' topmost voxel
    top = np.zeros((hb, db, s, wb, s), np.uint16)
    for dz in range(s - 1, -1, -1):
        top = np.where(top == 0, blk[:, dz], top)
    top = top.transpose(0, 1, 3, 2, 4).reshape(hb, db, wb, s * s)
    hi = top.max(3)
    lo = np.where(top == 0, np.uint16(65535), top).min(3)
    col = hi.copy()
    mixed = np.nonzero((hi != 0) & (lo != hi))
    if not len(mixed[0]):
        return col
    step = max(1, 2 ** 21 // s ** 3)
    for a in range(0, len(mixed[0]), step):
        i, j, k = (m[a:a + step] for m in mixed)
        n = len(i)
        t = top[i, j, k].astype(np.int64)  # (n, s*s)
        b = blk[i, :, j, :, k, :].reshape(n, -1).astype(np.int64)  # (n, s^3)
        row = np.arange(n, dtype=np.int64)[:, None] << 16
        kb = np.sort((row + b)[b != 0])
        kt, ct = np.unique((row + t)[t != 0], return_counts=True)
        cb = np.searchsorted(kb, kt, "right") - np.searchsorted(kb, kt, "left")
        score = cb * (s * s + 1) + ct
        r = kt >> 16
        o = np.lexsort((score, r))
        last = np.r_[r[o][1:] != r[o][:-1], True]
        col[i[r[o][last]], j[r[o][last]], k[r[o][last]]] = (kt[o][last] & 0xFFFF).astype(np.uint16)
    return col


def level_of(vol, s, face, wall_ids):
    """vol at level s as export() builds it: a CASCADE level from the level of half its cell size"""
    if s == 1:
        return vol
    fin = level_of(vol, s // 2, face, wall_ids) if s in CASCADE else None
    return downsample(vol, s, face, wall_ids if s in LOD_LEVELS else None, fin)


def side_walls(out, vol, s, wall_ids):
    """A block takes the colour of its topmost voxel: on a wall under a roof that was the roof's wherever a roof voxel
    reached into it (a gable's slope, a deep eave), or the roof's thin layer over it was worn down a block, and from
    afar the town read orange, its walls banded with roof colour. A block of a facade -- open air beside it, and beside
    the block under it on the same side (a roof's riser has solid under it) -- with walls for half of it wears its
    commonest wall voxel instead -- the top block of a facade too, under the eave: half wall, its side is mostly wall
    at 1 m, and as roof it laid a 2 m band of roof colour along every eave (seen from above, the roof's outline gives up
    those blocks' width; from afar the facades are what is seen). Measured on the overview, the share of roof-orange
    pixels at 2 m over the same at 1 m: +10 % before, +7 % after; close in on the old town +6 % before, +2 % after.
    out: the level (s m blocks of vol) as downsample made it, changed in place. A block's wall voxel is computed only for
    the blocks it can change (solid, a facade): over every block it was a third of the whole build's time."""
    solid = out != 0
    face = np.zeros_like(solid)
    for ax, sh in ((1, 1), (1, -1), (2, 1), (2, -1)):
        o = ~np.roll(solid, sh, axis=ax)  # open air on that side (the map's edge: none)
        if ax == 1:
            o[:, 0 if sh > 0 else -1, :] = False
        else:
            o[:, :, 0 if sh > 0 else -1] = False
        face[1:] |= o[1:] & o[:-1]
    zi, yi, xi = np.nonzero(solid & face)
    is_wall = np.zeros(65536, bool); is_wall[np.asarray(wall_ids, np.int64)] = True
    H, D, W = vol.shape
    # a block's s^3 voxels in the order (dz, dy, dx), 0 beyond the volume
    dz, dy, dx = (a.ravel() for a in np.meshgrid(np.arange(s), np.arange(s), np.arange(s), indexing="ij"))
    step = max(1, 2 ** 22 // s ** 3)  # blocks at a time: bounded memory
    for a in range(0, len(zi), step):
        z_, y_, x_ = zi[a:a + step], yi[a:a + step], xi[a:a + step]
        Z, Y, X = z_[:, None] * s + dz, y_[:, None] * s + dy, x_[:, None] * s + dx
        f = np.where((Z < H) & (Y < D) & (X < W), vol[np.minimum(Z, H - 1), np.minimum(Y, D - 1), np.minimum(X, W - 1)], 0)
        f = f.astype(np.uint16)
        # the block's commonest wall voxel where walls are at least half of what is in it (ties: the first in that order)
        w = is_wall[f]
        nw, nz = w.sum(1), (f != 0).sum(1)
        best, bestn = np.zeros(len(z_), np.uint16), np.zeros(len(z_), np.int32)
        for k in range(s ** 3):
            c = f[:, k]
            n = ((f == c[:, None]) & w).sum(1)
            better = w[:, k] & (n > bestn)
            best = np.where(better, c, best); bestn = np.where(better, n, bestn)
        wm = np.where((nw > 0) & (2 * nw >= nz), best, 0).astype(np.uint16)
        k = wm != 0
        out[z_[k], y_[k], x_[k]] = wm[k]


def coarse_ground(vol, g, vs, s, water_ids):
    """the ground metres of level s's columns (vs: vol downsampled): a block's corner column's; of a column holding
    water, the river's surface at 1 m -- the highest ground of the block's columns whose top is water (where a block
    holds two, at a dam, the upper pool's: its top water block is the upper pool's) -- which the mesher sinks the
    water's top to and World.waterColumn reads. A block on the shore took the bank's ground at its corner and its water
    stood a metre over the river: a ship's height jumped when its node was replaced"""
    gs = g[::s, ::s]
    if not len(water_ids):
        return gs
    wet = np.zeros(65536, bool)
    wet[list(water_ids)] = True
    H, D, W = vol.shape
    top = np.take_along_axis(vol, np.clip(g.astype(np.intp) - 1, 0, H - 1)[None], 0)[0]
    gp = np.pad(np.where(wet[top] & (g > 0), g, 0).astype(np.int32), ((0, (-D) % s), (0, (-W) % s)))
    high = gp.reshape(gp.shape[0] // s, s, gp.shape[1] // s, s).max((1, 3))
    return np.where(wet[vs].any(0) & (high > 0), high, gs).astype(g.dtype)


def downsample_planes(planes, s):
    """the roof plane per s x s block of 1 m columns: the most common code among them, where at least half of them have
    one (0 elsewhere)"""
    if planes is None or s == 1:
        return planes
    D, W = planes.shape
    p = np.pad(planes, ((0, (-D) % s), (0, (-W) % s)))
    blk = p.reshape(p.shape[0] // s, s, p.shape[1] // s, s).transpose(0, 2, 1, 3).reshape(p.shape[0] // s, p.shape[1] // s, s * s)
    nz = (blk != 0).sum(2)
    best, bestn = np.zeros(blk.shape[:2], np.uint16), np.zeros(blk.shape[:2], np.int32)
    for k in range(s * s):
        c = blk[:, :, k]
        n = (blk == c[:, :, None]).sum(2)
        better = (c != 0) & (n > bestn)
        best = np.where(better, c, best); bestn = np.where(better, n, bestn)
    return np.where(2 * nz >= s * s, best, 0).astype(np.uint16)


def plane_window(planes, r0, c0, keep=None):
    """the roof plane codes of a node and its apron (r0, c0: the window's first row and column at its level), as bytes
    (keep: apron_kept's, the cells left 0 where it is False)"""
    if planes is None:
        return b""
    D, W = planes.shape
    pw = np.zeros((N + 2, N + 2), np.uint16)
    ra, rb, ca, cb = max(r0, 0), min(r0 + N + 2, D), max(c0, 0), min(c0 + N + 2, W)
    if ra < rb and ca < cb:
        pw[ra - r0:rb - r0, ca - c0:cb - c0] = planes[ra:rb, ca:cb]
    if keep is not None:
        pw[~keep] = 0
    return pw.tobytes()


def apron_kept(built, r0, c0):
    """which cells of a node's window (N + 2 square from row r0, column c0 of `built`, a level's built cells) are kept:
    its own cells that are built, and the apron's beside one of them (what lies beside an empty cell is the map's edge
    there, whatever is beyond: the same bytes in every cover)"""
    S = N + 2
    b = np.zeros((S, S), bool)
    ra, rb, ca, cb = max(r0, 0), min(r0 + S, built.shape[0]), max(c0, 0), min(c0 + S, built.shape[1])
    if ra < rb and ca < cb:
        b[ra - r0:rb - r0, ca - c0:cb - c0] = built[ra:rb, ca:cb]
    own = b[1:-1, 1:-1]
    keep = b.copy()
    keep[0, 1:-1] &= own[0]
    keep[-1, 1:-1] &= own[-1]
    keep[1:-1, 0] &= own[:, 0]
    keep[1:-1, -1] &= own[:, -1]
    keep[0, 0] &= own[0, 0]
    keep[0, -1] &= own[0, -1]
    keep[-1, 0] &= own[-1, 0]
    keep[-1, -1] &= own[-1, -1]
    return keep


def column_runs(vol_win):
    """vol_win (H, R, C) -> counts (R*C,), runs (n, 3) bottom -> top, row-major columns."""
    H = vol_win.shape[0]
    cols = vol_win.reshape(H, -1).T
    n = cols.shape[0]
    b = np.zeros((n, H + 1), bool)
    b[:, 0] = True
    b[:, 1:H] = cols[:, 1:] != cols[:, :-1]
    b[:, H] = True
    fi = np.flatnonzero(b)
    ci, zi = fi // (H + 1), fi % (H + 1)
    same = ci[:-1] == ci[1:]
    s_ci, s_z0, s_z1 = ci[:-1][same], zi[:-1][same], zi[1:][same]
    val = cols[s_ci, s_z0]
    k = val != 0
    s_ci, s_z0, s_z1, val = s_ci[k], s_z0[k], s_z1[k], val[k]
    counts = np.bincount(s_ci, minlength=n)
    return counts.astype(np.uint16), np.stack([s_z0, s_z1 - s_z0, val], 1).astype(np.uint16)


HALO = 16  # map cells around a window's core that export_window reads (window.py): a level-8 node's apron (8 m) and
# side_walls' look at the block beside it (8 m); the coarser levels' blocks, and the cascade within them, are aligned


def manifest(D, W, levels=None):
    """per level its nodes across and down (meta.json tiles.levels)"""
    return [dict(s=s, nx=-(-(-(-W // s)) // N), ny=-(-(-(-D // s)) // N)) for s in levels or LEVELS]


def export(vol, g, out, note, face_ids=(), fol_ids=(), grass_ids=(), bare_id=0, planes=None, wall_ids=None,
           windows=None, levels=None, rooms=None, *, water_ids):
    """vol (H, D, W) level-1 voxels, g (D, W) ground level, planes (D, W) roof plane codes or None -> node files;
    wall_ids: the palette entries of buildings' walls (the distance levels' colours, side_walls). windows: the cover
    of the map to work in (window.py; default one window, the whole map): each window's nodes come from its region of
    vol alone, the bytes are the same. rooms: interiors.runs()' spans over the map, or None (export_window). Returns the
    manifest for meta.json."""
    import window as wmod
    D, W = g.shape
    levels = manifest(D, W, levels)
    remove_stale(out, levels, note, split=bool(len(fol_ids)))
    stats = {lv["s"]: [0, 0, 0] for lv in levels}
    for w in windows or wmod.cover(D, W):
        ra, rb, ca, cb = region = w.region(HALO)
        st = export_window(vol[:, ra:rb, ca:cb], g[ra:rb, ca:cb], None if planes is None else planes[ra:rb, ca:cb],
                           region, w, out, face_ids, fol_ids, grass_ids, bare_id, wall_ids, [lv["s"] for lv in levels],
                           None if rooms is None else rooms - np.array([ra, ca, 0, 0, 0]), water_ids=water_ids)
        for s in st:
            stats[s] = [a + b for a, b in zip(stats[s], st[s])]
    for lv in levels:
        tot, nruns, ftot = stats[lv["s"]]
        note(f"tiles level {lv['s']}: {lv['nx']}x{lv['ny']} nodes, {nruns} runs, {tot / 2 ** 20:.1f} MB gz"
             + (f", foliage {ftot / 2 ** 20:.1f} MB gz" if lv["s"] == 1 and len(fol_ids) else ""))
    return dict(N=N, levels=levels, bytes=sum(st_[0] for st_ in stats.values()))


def has_node(s, tx, ty, boxes):
    """whether node (tx, ty) of level s holds a built cell (boxes: window.Window.boxes, None: the whole map)"""
    if boxes is None:
        return True
    n = N * s
    return any(r0 < (ty + 1) * n and r1 > ty * n and c0 < (tx + 1) * n and c1 > tx * n for r0, r1, c0, c1 in boxes)


def remove_stale(out, levels, note, split=True, boxes=None):
    """node files of an earlier, larger map are not in the new manifest, nor those of a block no longer built: they go,
    so the folder holds this build only"""
    for lv in levels:
        s, nx, ny = lv["s"], lv["nx"], lv["ny"]
        dirs = [str(s)] + (["1f"] if s == 1 and split else [])
        for d in dirs:
            (out / d).mkdir(parents=True, exist_ok=True)
        stale = [f for d in dirs for f in (out / d).glob("*.bin")
                 if not (lambda tx, ty: tx < nx and ty < ny and has_node(s, tx, ty, boxes))(*map(int, f.stem.split("_")))]
        for f in stale:
            f.unlink()
        if stale:
            note(f"tiles level {s}: {len(stale)} stale node files removed")


def room_section(rooms, r0, c0):
    """the room section of the node window whose first row and column (apron included) are r0, c0 in rooms' rows and
    columns (rooms: interiors.runs()' spans), as bytes; b"" when none of them lies in it"""
    if rooms is None or not len(rooms):
        return b""
    S = N + 2
    rr, cc = rooms[:, 0] - r0, rooms[:, 1] - c0
    k = (rr >= 0) & (rr < S) & (cc >= 0) & (cc < S)
    if not k.any():
        return b""
    sp = np.stack([rr[k] * S + cc[k], rooms[k, 2], rooms[k, 3], rooms[k, 4]], 1)
    return sp[np.lexsort((sp[:, 1], sp[:, 0]))].astype(np.uint16).tobytes()


OWN = ("cnts", "grnd", "runs", "plns", "room")  # the sections export_window writes (the others: tile_fields.py)


def same_voxels(f, sec):
    """whether the node file f holds the voxel sections sec (OWN) already: then it is left as it is, with the sections
    tile_fields.py added (their inputs unchanged, or its stamp runs it again), its bytes and mtime"""
    if not f.exists():
        return False
    try:
        old = tilefile.read(f, N)
    except Exception:  # (a broken file: written again)
        return False
    return all(old.get(t) == sec.get(t) for t in OWN)


def export_window(vol, g, planes, region, win, out, face_ids=(), fol_ids=(), grass_ids=(), bare_id=0, wall_ids=None,
                  levels=None, rooms=None, *, water_ids):
    """The node files (of the given levels) whose first column and row lie in the window's core (window.Window), from
    the window's region = (ra, rb, ca, cb), win.region(HALO) or more, of the level-1 volume (vol: (H, rb - ra, cb - ca)),
    the ground (g) and the roof plane codes (planes, or None). The same bytes as a whole-map export: a node at level s
    is its own blocks and the 1-cell apron round them, and a block is the voxels in it, the block under it and, for its
    colour on a facade (side_walls), whether the blocks beside it are solid. rooms: the rooms carved in vol
    (interiors.runs()' spans, in vol's rows and columns, or None): level 1's room sections, and filled in vol while the
    coarser levels are made (vol is as it was after). Returns per level [bytes, runs, foliage bytes] written."""
    ra, rb, ca, cb = region
    assert ra % max(LEVELS) == 0 and ca % max(LEVELS) == 0, "region not aligned to the coarsest level's blocks"
    D, W = win.D, win.W
    built = win.built(region)
    if built is not None:  # (a block not built is empty, as beyond the map: its nodes are not written, and its cells
        # in a node's apron or beside a facade are air; copies, vol is the caller's)
        R, C = rb - ra, cb - ca
        if vol.shape[1:] != (R, C):  # (a region of voxelize.py ends short of its partial block's end: what a node
            # holds there is not built, nor beside a built cell of it: its apron is kept only beside one, apron_kept)
            assert vol.shape[1] <= R and vol.shape[2] <= C, "the volume is larger than the region"
            pad = ((0, R - vol.shape[1]), (0, C - vol.shape[2]))
            vol, g = np.pad(vol, ((0, 0),) + pad), np.pad(g, pad)
            planes = None if planes is None else np.pad(planes, pad)
        vol = np.where(built, vol, np.uint16(0))
        g = np.where(built, g, 0).astype(g.dtype)
        planes = None if planes is None else np.where(built, planes, 0).astype(planes.dtype)
        if rooms is not None and len(rooms):
            rooms = rooms[built[rooms[:, 0], rooms[:, 1]]]
    face = np.array(sorted(face_ids), np.uint16)
    if len(fol_ids):
        is_fol = np.zeros(65536, bool); is_fol[list(fol_ids)] = True; is_fol[list(grass_ids)] = True
        is_grass = np.zeros(65536, bool); is_grass[list(grass_ids)] = True
    stats, done = {}, {}
    levels = levels or LEVELS
    filled, saved = False, None  # (the rooms, filled for the coarser levels: interiors.fill)
    try:
        for s in levels:
            t_lv = time.time()
            if s > 1 and not filled:
                filled, saved = True, interiors.fill(vol, rooms)
            fin = done.get(s // 2) if s in CASCADE else None
            if s in CASCADE and fin is None:
                fin = level_of(vol, s // 2, face, wall_ids)
            vs = vol if s == 1 else downsample(vol, s, face, wall_ids if s in LOD_LEVELS else None, fin)
            del fin
            if s * 2 in CASCADE:
                done[s] = vs
            gs = g if s == 1 else coarse_ground(vol, g, vs, s, water_ids)
            ps = downsample_planes(planes, s) if s == 1 or s in LOD_LEVELS else None
            Hs = vs.shape[0]
            t_ds = time.time() - t_lv
            Ds, Ws = -(-D // s), -(-W // s)  # the map at this level
            oy, ox = ra // s, ca // s  # the region's corner at this level
            split = s == 1 and len(fol_ids)
            tot, nruns, ftot = 0, 0, 0
            for ty in range(win.r0 // (N * s), -(-win.r1 // (N * s))):
                for tx in range(win.c0 // (N * s), -(-win.c1 // (N * s))):
                    if not win.holds(ty * N * s, tx * N * s):
                        continue
                    if built is not None and not built[ty * N * s - ra:(ty + 1) * N * s - ra, tx * N * s - ca:(tx + 1) * N * s - ca].any():
                        continue  # (no node in a block not built)
                    r0, c0 = ty * N - 1, tx * N - 1
                    nw = np.zeros((Hs, N + 2, N + 2), np.uint16)
                    gw = np.zeros((N + 2, N + 2), np.uint8)
                    rr0, rr1, cc0, cc1 = max(r0, 0), min(r0 + N + 2, Ds), max(c0, 0), min(c0 + N + 2, Ws)
                    assert rr0 >= oy and cc0 >= ox and rr1 - oy <= vs.shape[1] and cc1 - ox <= vs.shape[2], "halo too small"
                    if rr0 < rr1 and cc0 < cc1:
                        nw[:, rr0 - r0:rr1 - r0, cc0 - c0:cc1 - c0] = vs[:, rr0 - oy:rr1 - oy, cc0 - ox:cc1 - ox]
                        gw[rr0 - r0:rr1 - r0, cc0 - c0:cc1 - c0] = np.clip(gs[rr0 - oy:rr1 - oy, cc0 - ox:cc1 - ox], 0, 255)
                    keep = None
                    if built is not None:  # (the apron beside a cell of the node not built: empty, whatever is there)
                        keep = apron_kept(built[::s, ::s], r0 - oy, c0 - ox)
                        nw[:, ~keep] = 0
                        gw[~keep] = 0
                    top = int(np.nonzero(nw.reshape(Hs, -1).any(1))[0].max()) + 1 if nw.any() else 1
                    nw = nw[:top]
                    if split:
                        f = is_fol[nw]
                        fol = np.where(f, nw, 0).astype(np.uint16)
                        nw = np.where(f, np.where(is_grass[nw], bare_id, 0), nw).astype(np.uint16)
                        fc, fr = column_runs(fol)
                        ff = out / "1f" / f"{tx}_{ty}.bin"
                        fb = tilefile.encode(ff, dict(cnts=fc.tobytes(), grnd=gw.tobytes(), runs=fr.tobytes()))
                        tilefile.write(ff, None, fb)  # (tile_fields.py only repacks these: they stay as written)
                        ftot += len(fb)
                    counts, runs = column_runs(nw)
                    sec = dict(cnts=counts.tobytes(), grnd=gw.tobytes(), runs=runs.tobytes())
                    if ps is not None:
                        # (beyond the region only beyond the map, where plane_window gives 0 as before)
                        sec["plns"] = plane_window(ps, r0 - oy, c0 - ox, keep)
                    if s == 1 and (rm := room_section(rooms, r0 - oy, c0 - ox)):
                        sec["room"] = rm
                    f = out / str(s) / f"{tx}_{ty}.bin"
                    data = tilefile.encode(f, sec)
                    if not same_voxels(f, sec):
                        tilefile.write(f, sec, data)
                    tot += len(data)  # (the voxel sections' file, as written: the notes and meta.json tiles.bytes)
                    nruns += len(runs)
            stats[s] = [tot, nruns, ftot]
            print(f"[stage] tiles level {s}: downsample {t_ds:.1f} s, nodes {time.time() - t_lv - t_ds:.1f} s", flush=True)
            del vs, ps
            done.pop(s // 2, None)
    finally:
        interiors.unfill(vol, saved)
    return stats
