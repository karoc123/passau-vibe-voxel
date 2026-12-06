"""A set piece (passau.SET_PIECES) built again alone, in seconds, as the level-1 node files the viewer loads in place
of the shipped ones: web/tools/preview.mjs renders them beside the piece's photographs (the one command an agent runs).

  uv run python scripts/preview.py NAME [--fresh] [--ped AZ ...]

The volume as the set pieces find it (every stage before them, over the piece's box and a halo) comes from one region
build cut short (passau.PASSAU_SNAP: about a minute), kept in data/cache/preview/ until --fresh: the set piece's own
code is all that runs again. Then, in a process whose region is the box itself (VOXEL_REGION: OSM and the Project
views come out in the box's cells), passau.build over it; its columns go into the committed nodes' (the box's cells
replaced, the rest as shipped), foliage apart as the export splits it. The stages after the set pieces (debris, height
crop, the floating pieces) do not run: a voxel they would drop shows here.

Writes data/cache/preview/NAME/nodes.json: the box (map cells), its ground and top, the nodes' files (gzip, base64: the shipped ones with the box's cells
replaced), and an
eye per --ped bearing (default 225: from the south-west): a cell at 1.7 m over open ground facing the piece.
"""
import base64
import json
import math
import os
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CACHE = ROOT / "data/cache/preview"
TILES = ROOT / "web/public/data"


def _map_box(name):
    import aoi
    import passau
    if name not in passau.SET_PIECES:
        raise SystemExit(f"no set piece {name!r}: one of {', '.join(sorted(passau.SET_PIECES))}")
    r0, r1, c0, c1 = passau.SET_PIECES[name]
    return r0 - aoi.MAP_R0, r1 - aoi.MAP_R0, c0 - aoi.MAP_C0, c1 - aoi.MAP_C0


def _region_dir(box):
    """the cached region whose core holds the box's centre (its cut of OSM covers the halo round it)"""
    r = (box[0] + box[1]) // 2 // 1024 * 1024
    c = (box[2] + box[3]) // 2 // 1024 * 1024
    d = ROOT / f"data/cache/regions/{r}_{c}"
    if not (d / "osm.json").exists():
        raise SystemExit(f"{d}/osm.json missing: tools/wt.sh setup links the regions (or build them once)")
    return d, r, c


def snapshot(name, box, fresh):
    """the volume and the ground over the box before the set pieces, from one region build stopped at them"""
    import aoi
    import region
    path = CACHE / f"snap_{name}.npz"
    if path.exists() and not fresh:
        return path
    d, rr, rc = _region_dir(box)
    al = 128
    core = (box[0] // al * al, -(-box[1] // al) * al, box[2] // al * al, -(-box[3] // al) * al)
    H = region.HALO
    reg = (max(0, rr - H, core[0] - H), min(aoi.MAP_D, rr + 1024 + H, core[1] + H),
           max(0, rc - H, core[2] - H), min(aoi.MAP_W, rc + 1024 + H, core[3] + H))
    out = CACHE / "run"
    out.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, VOXEL_REGION=",".join(map(str, reg)), VOXEL_CORE=",".join(map(str, core)), VOXEL_OUT=str(out),
               VOXEL_OSM=str(d / "osm.json"), VOXEL_FEATURE_TABLE=str(ROOT / "data/cache/features.json"),
               PASSAU_SNAP=str(path), PYTHONUNBUFFERED="1")
    t = time.time()
    print(f"preview: the volume before the set pieces over {reg} (once; --fresh again)", flush=True)
    with open(out / "log.txt", "w") as log:
        p = subprocess.run([sys.executable, str(HERE / "voxelize.py")], env=env, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT)
    if p.returncode or not path.exists():
        raise SystemExit(f"the region build failed: {out / 'log.txt'}")
    print(f"preview: snapshot in {time.time() - t:.0f} s", flush=True)
    return path


class _Palette:
    """voxelize.Palette's ids over the snapshot's entries (the registry as the region found it)"""

    def __init__(self, entries):
        self.entries = [tuple(int(v) for v in e) for e in entries]
        self.index = {e: i for i, e in enumerate(self.entries)}
        self.new = []

    def __call__(self, rgb, mat=None, q=4):
        from constants import M_SOLID
        mat = M_SOLID if mat is None else mat
        if isinstance(rgb, str):
            h = rgb.lstrip("#")
            h = "".join(c * 2 for c in h) if len(h) == 3 else h
            rgb = tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
        key = (*(min(255, int(round(v / q)) * q) for v in rgb), mat)
        if key not in self.index:
            self.index[key] = len(self.entries)
            self.entries.append(key)
            self.new.append(key)
        return self.index[key]


def _osm(name, osm_path):
    """OSM in the box's cells (its region's cut), parsed once per cut and overrides"""
    import pickle
    import overrides
    from osm import OSM
    st = osm_path.stat()
    key = f"{st.st_mtime_ns}-{st.st_size}-{overrides.tree_sha()}-{os.environ['VOXEL_REGION']}"
    pk = CACHE / name / "osm.pkl"
    if pk.exists():
        k, o = pickle.load(open(pk, "rb"))
        if k == key:
            return o
    o = OSM(str(osm_path))
    pickle.dump((key, o), open(pk, "wb"))
    return o


def _dense(sec, S, H):
    """a node file's columns -> (H, S, S)"""
    counts = np.frombuffer(sec["cnts"], np.uint16).astype(np.int64)
    runs = np.frombuffer(sec["runs"], np.uint16).reshape(-1, 3).astype(np.int64)
    v = np.zeros((H, S * S), np.uint16)
    n = runs[:, 1]
    at = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)
    v[np.repeat(runs[:, 0], n) + at, np.repeat(np.repeat(np.arange(S * S), counts), n)] = np.repeat(runs[:, 2], n)
    return v.reshape(H, S, S)


def build(name, box, snap):
    """passau.build over the box alone -> nodes.json"""
    import caps
    import passau
    import tilefile
    import tiles
    from constants import M_GRASS, M_LEAF, M_SOIL, M_WOOD
    t0 = time.time()
    z = np.load(snap)
    vol, g = z[f"{name}_vol"].copy(), z[f"{name}_g"].copy()
    pal = _Palette(z["entries"])
    d, _, _ = _region_dir(box)
    osm = _osm(name, d / "osm.json")
    t1 = time.time()
    notes = []
    before = vol.copy()
    passau.build(vol, g, pal, lambda *a: notes.append(" ".join(map(str, a))), osm)
    t2 = time.time()
    for n in notes:
        print("  " + n)
    zz, rr, cc = np.nonzero((vol != before) & (vol != 0))  # (what the piece built: the views frame it)
    piece = [int(box[0] + rr.min()), int(box[0] + rr.max() + 1), int(box[2] + cc.min()), int(box[2] + cc.max() + 1),
             int(zz.min()), int(zz.max() + 1)] if len(zz) else None

    meta = json.load(open(TILES / "meta.json"))
    shipped = meta["palette"]
    N = meta["tiles"]["N"]
    S = N + 2
    ent = pal.entries
    # (the export's split: leaves and wood to the foliage file, grass there too and bare soil in its place)
    fol = np.array([e[3] in (M_LEAF, M_GRASS) or (e[3] == M_WOOD) for e in ent], bool)
    grass = np.array([e[3] == M_GRASS for e in ent], bool)
    bare = pal("#a8977c", M_SOIL)
    lut = np.arange(len(ent), dtype=np.uint16)
    unknown = []
    for i in range(len(shipped), len(ent)):  # a colour the shipped palette lacks: its nearest of the same material
        r, gg, b, m = ent[i]
        same = [(abs(r - e[0]) + abs(gg - e[1]) + abs(b - e[2]), j) for j, e in enumerate(shipped) if e[3] == m]
        lut[i] = min(same)[1] if same else 1
        unknown.append("#%02x%02x%02x" % (r, gg, b))
    if unknown:
        print(f"preview: {len(unknown)} colours not in the shipped palette, shown as their nearest ({', '.join(unknown[:8])}"
              f"{' ...' if len(unknown) > 8 else ''}); the next data build adds them")
    vol = lut[vol]
    own = _own_roof(vol, ent, passau.hand_planes())
    fv = np.where(fol[vol], vol, 0).astype(np.uint16)
    bv = np.where(fol[vol], np.where(grass[vol], bare, 0), vol).astype(np.uint16)
    H = max(meta["H"], vol.shape[0])
    r0, r1, c0, c1 = box
    nodes, ground = [], {}
    for ty in range((r0 + 1) // N - 1, (r1 + 1) // N + 2):
        for tx in range((c0 + 1) // N - 1, (c1 + 1) // N + 2):
            nr0, nc0 = ty * N - 1, tx * N - 1  # (the dense node's first map row and column: its apron)
            a, b_ = max(r0, nr0), min(r1, nr0 + S)
            c, e = max(c0, nc0), min(c1, nc0 + S)
            if a >= b_ or c >= e:
                continue
            base = TILES / f"tiles/1/{tx}_{ty}.bin"
            if not base.exists():
                continue
            sec = tilefile.read(base, N)
            out = dict(tx=tx, ty=ty)
            for kind, part, src in (("base", sec, bv), ("foliage", None, fv)):
                if kind == "foliage":
                    fp = TILES / f"tiles/1f/{tx}_{ty}.bin"
                    if not fp.exists() and not src[:, a - r0:b_ - r0, c - c0:e - c0].any():
                        out["foliage"] = None
                        continue
                    part = tilefile.read(fp, N) if fp.exists() else dict(cnts=np.zeros(S * S, np.uint16).tobytes(), runs=b"",
                                                                       grnd=sec["grnd"])
                dn = _dense(part, S, H)
                dn[:, a - nr0:b_ - nr0, c - nc0:e - nc0] = 0
                dn[:src.shape[0], a - nr0:b_ - nr0, c - nc0:e - nc0] = src[:, a - r0:b_ - r0, c - c0:e - c0]
                cnt, runs = tiles.column_runs(dn)
                cols = dict(counts=cnt.tobytes(), runs=runs.astype("<u2").tobytes(), ground=part["grnd"])
                if kind == "base":
                    inside = np.zeros((S, S), bool)
                    inside[a - nr0:b_ - nr0, c - nc0:e - nc0] = True
                    if "plns" in sec:  # (the roofs LoD2 gave the cells before: none of the hand-built piece's)
                        pl = np.frombuffer(sec["plns"], np.uint16).reshape(S, S).copy()
                        pl[inside] = 0
                        cols["planes"] = pl.tobytes()
                    rc = [np.zeros(0, np.int64), np.zeros(0, np.int64), np.zeros((0, 4), np.int64)]
                    if sec.get("roof"):
                        col, zt, q = caps.decode_roof(sec["roof"])
                        k = ~inside.reshape(-1)[col]
                        rc = [col[k], zt[k], q[k]]
                    if own is not None:  # (the piece's own roof planes, as the region build caps them)
                        oq, ot, ok = own
                        yy, xx = np.nonzero(ok[a - r0:b_ - r0, c - c0:e - c0])
                        if len(yy):
                            ry, rx = yy + a - r0, xx + c - c0
                            rc = [np.r_[rc[0], (yy + a - nr0) * S + xx + c - nc0], np.r_[rc[1], ot[ry, rx]],
                                  np.r_[rc[2], oq[:, ry, rx].T]]
                            if "planes" in cols:
                                pl = np.frombuffer(cols["planes"], np.uint16).reshape(S, S).copy()
                                pl[yy + a - nr0, xx + c - nc0] = own_codes(passau.hand_planes())[ry, rx]
                                cols["planes"] = pl.tobytes()
                    if len(rc[0]):
                        cols["roofCaps"] = caps.encode_roof(*rc)
                    ground[(tx, ty)] = [np.frombuffer(sec["grnd"], np.uint8).reshape(S, S), dn > 0, nr0, nc0]
                    # (the shipped file's other sections kept; of those that name columns, none in the box: its
                    # rooms and ground caps were the shipped voxels')
                    secs = dict(sec)
                    secs.pop("plns", None)
                    secs.pop("roof", None)
                    if sec.get("room"):
                        sp = np.frombuffer(sec["room"], np.uint16).reshape(-1, 4)
                        secs["room"] = sp[~inside.reshape(-1)[sp[:, 0]]].tobytes()
                    if sec.get("caps"):
                        col, zt, q = caps.decode(sec["caps"])
                        k = ~inside.reshape(-1)[col]
                        secs["caps"] = caps.encode(col[k], zt[k], q[k])
                else:  # (the trunks and crowns stand in the eye's way too)
                    ground[(tx, ty)][1] |= dn > 0
                    secs = dict(part)
                secs.update({t: cols[k] for k, t in (("counts", "cnts"), ("runs", "runs"), ("ground", "grnd"),
                                                     ("planes", "plns"), ("roofCaps", "roof")) if k in cols})
                # the node's file as the export would write it: the page and its meshers load it in place of the
                # shipped one (tools/preview.mjs serves it), as they load any node
                out[kind] = base64.b64encode(tilefile.encode(f"{tx}_{ty}.bin", secs)).decode()
            nodes.append(out)

    gv = g.astype(float)
    solid = (bv > 0)
    zs = np.nonzero(solid.any(axis=(1, 2)))[0]
    built = solid & (np.arange(vol.shape[0])[:, None, None] > g[None])
    tops = np.nonzero(built.any(axis=(1, 2)))[0]
    res = dict(name=name, box=list(box), piece=piece, H=int(H), ground=float(np.median(gv)), top=int(tops.max() + 1 if len(tops) else zs.max() + 1),
               bottom=int(np.percentile(gv, 10)), nodes=nodes, notes=notes, unknown=unknown,
               eyes=[_eye(piece[:4] if piece else box, ground, az, float(np.median(gv)), piece[5] if piece else gv.max() + 20) for az in PED[0]],
               seconds=dict(load=round(t1 - t0, 2), build=round(t2 - t1, 2), columns=round(time.time() - t2, 2)))
    (CACHE / name).mkdir(parents=True, exist_ok=True)
    json.dump(res, open(CACHE / name / "nodes.json", "w"))
    print(f"preview: {name} built in {t2 - t1:.1f} s ({len(nodes)} nodes, load {t1 - t0:.1f} s, columns {time.time() - t2:.1f} s)")


PED = [[225.0]]


def _own_roof(vol, ent, planes):
    """the caps of the piece's own roof planes (passau.hand_planes over the box) as caps.region_roofs gives them:
    (corners [4, R, C] in 1/64 cell, the runs' tops [R, C], the cells capped [R, C]), or None"""
    import caps
    if planes is None or not np.isfinite(planes[0]).any():
        return None
    rz, gx, gy = (np.asarray(p, np.float64) for p in planes)
    H = vol.shape[0]
    filled = vol > 0
    top = np.where(filled.any(0), H - np.argmax(filled[::-1], 0), 0)
    tv = np.take_along_axis(vol, np.maximum(top - 1, 0)[None], 0)[0]
    roof = caps.roof_ids([list(e) for e in ent])[tv] & (top > 0)
    F = caps.roof_fields(rz, gx, gy, np.isfinite(rz).astype(np.int64), np.where(top > 0, top, -1), roof)
    q = np.clip(F["q"], top[None] * 64 - caps.ROOF_LIM, top[None] * 64 + caps.ROOF_LIM)
    flat = (q == top[None] * 64).all(0)
    return q, top, F["part"] & (~flat | F["keep"])


def own_codes(planes):
    """voxelize.py plane_codes over the piece's own planes"""
    gx_, gy_ = np.nan_to_num(planes[1]), np.nan_to_num(planes[2])
    k = np.minimum(30, np.floor(np.arctan(np.hypot(gx_, gy_)) / (np.pi / 72) + 0.5)).astype(np.int32)
    az = (np.floor(np.arctan2(-gy_, -gx_) / (np.pi / 32) + 0.5).astype(np.int32) + 64) % 64
    return np.where(np.isfinite(planes[1]) & (k >= 4), 1 + k * 64 + az, 0).astype(np.uint16)


def _eye(box, ground, az, gz, top):
    """where one stands to see the piece from bearing az (compass, where the eye is seen from the piece): the nearest
    cell under open sky, from 25 m (or 0.7 of its height) out from the piece's side that way, else nearer, with nothing between it and the
    piece at eye height (map cells x, z; height y), else the first such cell under open sky, else a point that far out"""
    def at(x, y):
        r, c = int(math.floor(y)), int(math.floor(x))
        for gr, occ, nr0, nc0 in ground.values():
            i, j = r - nr0, c - nc0
            if 1 <= i < occ.shape[1] - 1 and 1 <= j < occ.shape[2] - 1:
                return int(gr[i, j]), occ[:, i, j]
        return None, None

    r0, r1, c0, c1 = box
    cy, cx = (r0 + r1) / 2, (c0 + c1) / 2
    dx, dy = math.sin(math.radians(az)), -math.cos(math.radians(az))
    edge = min((c1 - c0) / 2 / max(abs(dx), 1e-6), (r1 - r0) / 2 / max(abs(dy), 1e-6))  # (the piece's side that way)
    back = max(25, 0.7 * (top - gz))  # (a step back from its wall, more for a tall one: the view up it, not under it)
    open_ = None
    out = np.arange(edge + back, edge + back + 90, 1.0)
    for dist in np.concatenate([out, np.arange(edge + back - 1, edge + 12, -1.0)]):  # (then nearer: the nodes loaded may end first)
        x, y = cx + dx * dist, cy + dy * dist
        g0, col = at(x, y)
        if col is None:
            continue
        solid = np.nonzero(col[:g0 + 2])[0]
        floor = int(solid.max()) + 1 if len(solid) else g0
        if col[floor:].any():  # (open sky: the viewer keeps its camera over roofs and trees)
            continue
        eye = floor + 1.7
        open_ = open_ or [x, eye, y, az]
        clear = True
        for ty in (eye, eye + (top - eye) * 0.35, top):  # (nothing in the way: along the street, to the view's middle, up)
            for t in np.arange(1.0, dist - edge, 1.0):  # (up to the piece's side)
                _, c2 = at(x - dx * t, y - dy * t)
                z = int(eye + (ty - eye) * t / dist)
                if c2 is not None and c2[max(0, z - 1):z + 2].any():
                    clear = False
                    break
        if clear:
            return [x, eye, y, az]
    if open_:
        return open_
    d = edge + back
    return [cx + dx * d, gz + 1.7, cy + dy * d, az]


def main(argv):
    args = [a for a in argv if not a.startswith("--")]
    if not args:
        raise SystemExit(__doc__)
    name = args[0]
    if "--ped" in argv:
        i = argv.index("--ped")
        PED[0] = [float(a) for a in argv[i + 1:] if not a.startswith("--")] or PED[0]
    if os.environ.get("PREVIEW_BUILD"):
        return build(name, _map_box(name), Path(os.environ["PREVIEW_BUILD"]))
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / name).mkdir(exist_ok=True)
    box = _map_box(name)
    snap = snapshot(name, box, "--fresh" in argv)
    env = dict(os.environ, VOXEL_REGION=",".join(map(str, box)), VOXEL_CORE=",".join(map(str, box)), PREVIEW_BUILD=str(snap),
               PYTHONUNBUFFERED="1")
    env.pop("VOXEL_OSM", None)
    raise SystemExit(subprocess.run([sys.executable, __file__, *argv], env=env, cwd=ROOT).returncode)


if __name__ == "__main__":
    sys.path.insert(0, str(HERE))
    os.chdir(ROOT)
    main(sys.argv[1:])
