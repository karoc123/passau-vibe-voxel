"""Two airfields inland, so the planes are not only at the water (backlog 2026-12, the owner's sites in the map's
outer part, on open fields, apart, no houses in the approach): a grass strip (Schalding rechts der Donau, by the A 3's
rest area) for the gyroplane and the jet, and a longer paved one (Oberstadel, a farm's field among the woods north of
the Danube) for the fighter and the bomber. No paraglider: it launches only off a drop (the stand finder's), and none
is near either field. None of it is in the open data: a field is a row of FIELDS.

A field is laid out in its strip's frame: `along` (m) from the strip's middle in its take-off direction (`heading`, the
sim's: 0 flies +z, south; 90 +x, east), `right` (m) to the right of it. Its strip, its apron and the pads of its
buildings are levelled to one height (`level`, m a.s.l.: the median of the terrain model under the strip, so cut and
fill about even), the ground round them sloped back to the terrain at 1 in 2 (ground.py's pass `airfield`, the last on
the terrain); what stood there is cleared and the hangar, the tower and the windsock built (build, after the set
pieces). The planes' stands are the finder's (web/src/sim/stand-finder.ts), at the strip's take-off end, from
meta.json `airfields` (meta).

A strip's length is what its planes' takeoff runs need with room to stop (web: sim/crafts/*, the runs measured with the
flight law at full throttle: the jet 270 m, the bomber 185 m, the fighter 80 m, the gyroplane 30 m).
"""
import math

import numpy as np

from constants import M_GLASS, M_METAL, M_SOLID

FIELDS = (
    dict(key="schalding", name="Flugfeld Schalding", kind="grass", at=(-5713.0, -796.4), heading=210.0, length=400,
         width=30, level=352,
         # (the planes at the take-off end, along and right of the strip's middle; the jet's wing tip 4 m in from
         # the mown edge)
         planes=(("gyroplane", -180, 8), ("jet", -180, -8)),
         # the pad of the hangar and the tower east of the strip's south end, gravel, levelled with it
         apron=(-200, -120, 15, 48, "gravel"),
         hangar=(-196, -172, 24, 42, 5, 7.5), tower=(-150, 30), windsock=(-60, 22),
         # to the rest area's access road past the strip's south end
         access=((-200, 30), (-226, 8))),
    dict(key="oberstadel", name="Flugplatz Oberstadel", kind="paved", at=(-1992.0, -723.0), heading=300.0, length=500,
         width=24, shoulder=10, level=385,
         # (the bomber's right tip over the shoulder, the fighter 40 m on: clear of the bomber's wing as it rolls by,
         # and of its stand's room)
         planes=(("bomberPlane", -225, 8), ("fighter", -185, -10)),
         # the apron south of the strip, towards the farm, concrete, levelled with it
         apron=(-150, -70, -70, -22, "concrete"),
         hangar=(-146, -118, -66, -46, 6, 9), tower=(-100, -34), windsock=(-230, -26),
         # to the farm's lane east of the farm
         access=((-110, -70), (-105, -152))),
)

GRASS_BAND = 6  # m: the mown stripes' width across the grass strip
BANK = 2  # the slope round the levelled ground: 1 m of height per BANK m
REACH = 24  # m: the most the bank reaches past the levelled ground


def frame(f):
    """the field's middle (project grid) and its take-off direction and right, unit vectors in (x, z)"""
    h = math.radians(f["heading"])
    return f["at"], (math.sin(h), math.cos(h)), (-math.cos(h), math.sin(h))


def point(f, along, right):
    """a point of the field's frame in the project grid"""
    (x, z), u, v = frame(f)
    return x + u[0] * along + v[0] * right, z + u[1] * along + v[1] * right


def half_width(f):
    return f["width"] / 2 + f.get("shoulder", 0)


def _local(f, r0, c0, shape):
    """the field's frame at every cell's middle of a raster whose first cell is the project grid's (r0, c0)"""
    (x, z), u, v = frame(f)
    rr, cc = np.mgrid[0:shape[0], 0:shape[1]]
    dx, dz = cc + c0 + 0.5 - x, rr + r0 + 0.5 - z
    return dx * u[0] + dz * u[1], dx * v[0] + dz * v[1]


def _box(a, s, a0, a1, s0, s1):
    return (a >= a0) & (a < a1) & (s >= s0) & (s < s1)


def levelled(f, a, s):
    """the cells levelled: the strip (and its shoulders, 10 m past its ends), the apron"""
    L, hw = f["length"] / 2 + 10, half_width(f)
    return _box(a, s, -L, L, -hw, hw) | _box(a, s, *f["apron"][:4])


def _window(f, R0, C0, D, W, pad):
    """the field's bounding box within the region (rows r0..r1, columns c0..c1 of the region), or None"""
    L, hw = f["length"] / 2 + 10 + pad, max(half_width(f), *map(abs, f["apron"][2:4])) + pad
    pts = [point(f, a_, s_) for a_ in (-L, L) for s_ in (-hw, hw)]
    xs, zs = [p[0] for p in pts], [p[1] for p in pts]
    c0, c1 = max(0, int(min(xs)) - C0), min(W, int(max(xs)) + 2 - C0)
    r0, r1 = max(0, int(min(zs)) - R0), min(D, int(max(zs)) + 2 - R0)
    return None if c0 >= c1 or r0 >= r1 else (r0, r1, c0, c1)


def level(ctx):
    """ground.py's pass: each field's strip and apron at its level, the ground round them sloped back to the terrain
    (the caps' source there too, ctx.src: the level to the centimetre, not the terrain model under the fill)"""
    from scipy import ndimage
    from aoi import C0, R0
    g = ctx.g.copy()
    for f in FIELDS:
        win = _window(f, R0, C0, ctx.D, ctx.W, REACH)
        if win is None:
            continue
        r0, r1, c0, c1 = win
        a, s = _local(f, R0 + r0, C0 + c0, (r1 - r0, c1 - c0))
        inside = levelled(f, a, s)
        if not inside.any():
            continue
        lv = int(round(f["level"] - ctx.BASE))
        d = ndimage.distance_transform_edt(~inside)
        nat = g[r0:r1, c0:c1]
        made = np.where(d <= REACH, lv + np.clip(nat - lv, -d / BANK, d / BANK), nat)
        g[r0:r1, c0:c1] = np.round(made).astype(g.dtype)
        ctx.src[r0:r1, c0:c1][inside] = lv
        ctx.note(f"airfield {f['key']}: {int(inside.sum())} cells at {f['level']} m, "
                 f"cut {max(0, int((nat - lv)[inside].max()))} m, fill {max(0, int((lv - nat)[inside].max()))} m")
    return g


def paint(gcol, explicit, C):
    """the strips', aprons' and access ways' ground colours (voxelize.ground_classes; drawn: natural ground leaves
    them): mown stripes on grass; asphalt with its edge lines, centre line, threshold bars and aiming blocks; grass
    shoulders; the apron's gravel or concrete; a gravel way to the road"""
    from shapely.geometry import LineString
    from aoi import C0, R0
    import rasterio.features
    from affine import Affine
    D, W = gcol.shape
    for f in FIELDS:
        win = _window(f, R0, C0, D, W, 40)
        if win is None:
            continue
        r0, r1, c0, c1 = win
        a, s = _local(f, R0 + r0, C0 + c0, (r1 - r0, c1 - c0))
        L, w2 = f["length"] / 2, f["width"] / 2
        out = np.zeros(a.shape, np.int32)
        shoulder = levelled(f, a, s) & ~_box(a, s, *f["apron"][:4])
        out[shoulder] = C["grass"]
        strip = _box(a, s, -L, L, -w2, w2)
        if f["kind"] == "grass":
            band = np.floor((s + w2) / GRASS_BAND).astype(int) % 2
            out[strip] = np.where(band[strip] == 0, C["grass"], C["grass2"])
            # (white markers along its edges every 50 m)
            mk = (np.abs(np.abs(s) - (w2 - 1)) < 1) & (np.mod(a + L, 50) < 2) & strip
            out[mk] = C["mark"]
        else:
            out[strip] = C["asphalt"]
            mk = strip & (np.abs(s) >= w2 - 1.5)  # edge lines
            mk |= strip & (np.abs(s) < 0.75) & (np.mod(a, 30) < 18) & (np.abs(a) < L - 50)  # centre line
            to_end = L - np.abs(a)
            mk |= strip & (to_end > 6) & (to_end < 36) & (np.mod(s + w2, 3) < 1.5) & (np.abs(s) > 2) & (np.abs(s) < w2 - 3)
            mk |= strip & (to_end > 120) & (to_end < 165) & (np.abs(np.abs(s) - 6) < 2)  # aiming blocks
            out[mk] = C["mark"]
        out[_box(a, s, *f["apron"][:4])] = C[f["apron"][4]]
        # the way to the road: gravel, 4 m wide, on the ground as it lies
        way = LineString([(x - C0 - c0, z - R0 - r0) for x, z in (point(f, *p) for p in f["access"])])
        m = rasterio.features.rasterize([(way.buffer(2, cap_style="flat"), 1)], out_shape=a.shape,
                                        transform=Affine.identity(), dtype=np.uint8)
        out[(m > 0) & (out == 0)] = C["gravel"]
        k = out > 0
        gcol[r0:r1, c0:c1][k] = out[k]
        explicit[r0:r1, c0:c1][k] = 1


HANGAR_WALL, HANGAR_ROOF, HANGAR_DOOR = ((196, 200, 202), M_METAL), ((112, 118, 124), M_METAL), ((140, 150, 158), M_METAL)
TOWER, TOWER_GLASS, TOWER_ROOF = ((233, 231, 224), M_SOLID), ((169, 195, 207), M_GLASS), ((90, 94, 98), M_METAL)
POLE, SOCK, SOCK_BAND = ((58, 62, 66), M_METAL), ((228, 106, 46), M_SOLID), ((239, 237, 230), M_SOLID)
DOOR_H = 5  # m: the hangar's sliding door, on its side towards the strip


def build(vol, g, pal, note):
    """each field's buildings, after what stood on its levelled ground and bank is cleared (crops, hedges, a tree):
    the hangar (metal walls, a gabled roof whose ridge runs along the strip, its door towards the strip), the tower (a
    white shaft, a glazed cab, a dark roof, a mast) and the windsock (a pole, the sock in orange and white)"""
    from scipy import ndimage
    from aoi import C0, R0
    Hv, D, W = vol.shape
    for f in FIELDS:
        win = _window(f, R0, C0, D, W, REACH)
        if win is None:
            continue
        r0, r1, c0, c1 = win
        a, s = _local(f, R0 + r0, C0 + c0, (r1 - r0, c1 - c0))
        inside = levelled(f, a, s)
        if not inside.any():
            continue
        near = ndimage.distance_transform_edt(~inside) <= REACH
        cleared = 0
        for r, c in zip(*np.nonzero(near)):
            z0 = int(g[r0 + r, c0 + c])
            cleared += int(np.count_nonzero(vol[z0:, r0 + r, c0 + c]))
            vol[z0:, r0 + r, c0 + c] = 0
        a0, a1, s0, s1, wall, ridge = f["hangar"]
        door_s = s0 if abs(s0) < abs(s1) else s1
        hw_, hr_, hd_ = pal(*HANGAR_WALL), pal(*HANGAR_ROOF), pal(*HANGAR_DOOR)
        for r, c in zip(*np.nonzero(_box(a, s, a0, a1, s0, s1))):
            ar, sr = a[r, c], s[r, c]
            top = int(round(wall + (ridge - wall) * (1 - abs(2 * (sr - s0) / (s1 - s0) - 1))))
            z0 = int(g[r0 + r, c0 + c])
            col = vol[:, r0 + r, c0 + c]
            col[z0:min(Hv, z0 + top - 1)] = hw_
            if z0 + top - 1 < Hv:
                col[z0 + top - 1] = hr_
            if abs(sr - door_s) < 1.5 and a0 + 2 <= ar < a1 - 2:
                col[z0:min(Hv, z0 + DOOR_H)] = hd_
        tw, tg, tr, pole = pal(*TOWER), pal(*TOWER_GLASS), pal(*TOWER_ROOF), pal(*POLE)
        x, z = (int(math.floor(v)) for v in point(f, *f["tower"]))
        for dz in range(-2, 3):
            for dx in range(-2, 3):
                r, c = z - R0 + dz, x - C0 + dx
                if not (0 <= r < D and 0 <= c < W):
                    continue
                z0, col = int(g[r, c]), vol[:, r, c]
                if abs(dx) <= 1 and abs(dz) <= 1:
                    col[z0:z0 + 6] = tw  # the shaft
                col[z0 + 6:z0 + 9] = tg  # the cab
                col[z0 + 9] = tr
                if dx == 0 and dz == 0:
                    col[z0 + 10:z0 + 13] = pole  # the mast
        x, z = (int(math.floor(v)) for v in point(f, *f["windsock"]))
        r, c = z - R0, x - C0
        if 0 <= r < D and 0 <= c < W:
            z0 = int(g[r, c])
            vol[z0:z0 + 6, r, c] = pole
            for k, e in enumerate((SOCK, SOCK_BAND, SOCK)):  # (the wind from the west, the Danube valley's)
                if c + 1 + k < W:
                    vol[z0 + 5, r, c + 1 + k] = pal(*e)
        note(f"airfield {f['key']}: {cleared} voxels cleared off its ground, hangar, tower and windsock built")


def meta(origin, base):
    """meta.json `airfields` (map cells; origin: the map's corner in the project grid): each field's strip from its
    take-off end (start) to its far end, its width, its ground's top (m over the volume's floor), its take-off heading
    (rad), its planes' stands (type, place, heading)"""
    out = []
    for f in FIELDS:
        L, h = f["length"] / 2, round(math.radians(f["heading"]), 4)

        def m(p):
            return [round(p[0] - origin[0], 2), round(p[1] - origin[1], 2)]
        out.append(dict(key=f["key"], name=f["name"], kind=f["kind"], start=m(point(f, -L, 0)), end=m(point(f, L, 0)),
                        width=f["width"], y=int(round(f["level"] - base)), heading=h,
                        planes=[dict(t=t, x=m(point(f, a_, s_))[0], z=m(point(f, a_, s_))[1], h=h)
                                for t, a_, s_ in f["planes"]]))
    return out
