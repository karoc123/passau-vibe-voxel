"""Four airfields inland, spread over the map, so the planes are not only at the water (the owner's sites, on open
fields, apart, no houses close in the approach): a grass strip (Schalding rechts der Donau, by the A 3's rest area) for
the bomber, a longer paved one (Oberstadel, a farm's field among the woods north of the Danube) for the jet, a glider
club's grass strip (Außernreuth, on the Grubweg plateau) and a farm's gravel strip (Ingling, south of the Inn) for a
gyroplane each. Every plane but the seaplanes stands on one of them, the seaplanes on the water only (the stand
finder's rule, the gate stands' check). No paraglider: it launches only off a drop (the stand finder's), and none is
near a field. None of it is in the open data: a field is a row of FIELDS. At night the strips' edge lights, the
aprons' floodlights (their masts among the street lamps, the wash over the apron meta.json `floods`) and the towers'
cabs are lit.

A field is laid out in its strip's frame: `along` (m) from the strip's middle in its take-off direction (`heading`, the
sim's: 0 flies +z, south; 90 +x, east), `right` (m) to the right of it. Its strip, its apron and the pads of its
buildings are levelled to one height (`level`, m a.s.l.: the median of the terrain model under the strip, so cut and
fill about even), the ground round them sloped back to the terrain at 1 in 2 (ground.py's pass `airfield`, the last on
the terrain); what stood there is cleared and the buildings, the windsock and the lights built (build, after the set
pieces). The planes' stands are the finder's (web/src/sim/stand-finder.ts), at the strip's take-off end, from
meta.json `airfields` (meta).

A strip's length is what its planes' takeoff runs need with room to stop (web: sim/crafts/*, the runs measured with the
flight law at full throttle: the jet 270 m, the bomber 185 m, the fighter 80 m, the gyroplane 30 m).
"""
import math

import numpy as np

from constants import M_CLOCK, M_LAMP, M_METAL, M_SOLID

FIELDS = (
    dict(key="schalding", name="Flugfeld Schalding", kind="grass", at=(-5713.0, -796.4), heading=210.0, length=400,
         width=30, level=352,
         # (the planes at the take-off end, along and right of the strip's middle: the bomber on the middle, its
         # wing tips 6 m in from the mown edges)
         planes=(("bomberPlane", -180, 0),),
         # the pad of the hangar and the tower east of the strip's south end, gravel, levelled with it
         apron=(-200, -120, 15, 48, "gravel"),
         hangar=(-196, -172, 24, 42, 5, 7.5), tower=(-150, 30), windsock=(-60, 22),
         # (the apron's floodlights at its far corners)
         masts=((-198, 47), (-122, 47)),
         # to the rest area's access road past the strip's south end
         access=((-200, 30), (-226, 8))),
    dict(key="oberstadel", name="Flugplatz Oberstadel", kind="paved", at=(-1992.0, -723.0), heading=300.0, length=500,
         width=24, shoulder=10, level=385,
         # (the jet on the longest strip, off the middle towards the shoulder)
         planes=(("jet", -225, 6),),
         # the apron south of the strip, towards the farm, concrete, levelled with it
         apron=(-150, -70, -70, -22, "concrete"),
         hangar=(-146, -118, -66, -46, 6, 9), tower=(-100, -34), windsock=(-230, -26),
         masts=((-149, -69), (-71, -69)),
         # to the farm's lane east of the farm
         access=((-110, -70), (-105, -152))),
    # A glider club's grass strip on the Grubweg plateau, in the field between the lanes of Außernreuth and Sieglgut:
    # the field allows 360 m between the two lanes (the owner's 460 m on heading 35 crossed both); 1.9 % down to the
    # SSE, the take-off way (houses 180 m out, none within 300 m past the NNW end; the map's edge 450 m past it).
    # No hangar: a house of four containers with the cab on its roof, the gliders in their trailers beside the apron.
    dict(key="aussernreuth", name="Segelfluggelände Außernreuth", kind="grass", at=(2500.0, -1495.0), heading=30.0,
         length=360, width=25, level=407,
         planes=(("gyroplane", -160, 5),),
         # the apron west of the strip's middle, grass as the field
         apron=(-70, 10, 20, 62, "grass"),
         clubhouse=(-40, -28, 44, 54), tower_look="roof", tower=(-34, 52), windsock=(-120, -20),
         trailers=tuple((-62, s_) for s_ in (30, 34, 38, 42, 46)),
         masts=((-69, 61), (9, 61)),
         # to the Außernreuth lane west of the field
         access=((-30, 62), (-30, 148))),
    # A farm's gravel strip south of the Inn at Ingling, in the field between the Güterweg Hörl and the wooded slope,
    # 370 m north of the owner's spot: there the 110 kV and the 30 kV lines from the power station cross the land and
    # the Güterweg cuts it (the owner's 490 m crossed the lane, 12 m of fall). 280 m, 1.6 % down to the north; take-off
    # to the south, over the lane 17 m past the end and open fields (the lines 260 m out, no house within 380 m); the
    # wooded slope past the north end. A barn of corrugated sheet for the hangar, a wooden hut on posts for the tower.
    dict(key="ingling", name="Flugfeld Ingling", kind="gravel", at=(410.0, 2790.0), heading=355.0, length=280,
         width=20, level=320,
         planes=(("gyroplane", -120, 0),),
         # the yard west of the strip's north half, gravel, levelled with it
         apron=(-100, -40, 14, 46, "gravel"),
         hangar=(-96, -76, 22, 40, 4, 8), hangar_look="barn", tower=(-56, 24), tower_look="hut", windsock=(0, -16),
         masts=((-99, 45), (-41, 45)),
         # along the strip's west side to the Güterweg past its south end
         access=((-40, 30), (148, 30))),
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
        if f["kind"] in ("grass", "gravel"):
            if f["kind"] == "grass":
                band = np.floor((s + w2) / GRASS_BAND).astype(int) % 2
                out[strip] = np.where(band[strip] == 0, C["grass"], C["grass2"])
            else:
                out[strip] = C["gravel"]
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
# a farm's barn of corrugated sheet: ox-red walls in ribs of two shades, a dark roof, a weathered door (solid: a red
# metal glows at night, voxelMaterial.ts, as a warning light)
BARN_WALL, BARN_RIB, BARN_ROOF, BARN_DOOR = (((150, 62, 48), M_SOLID), ((128, 52, 40), M_SOLID), ((84, 88, 86), M_METAL),
                                             ((150, 146, 138), M_METAL))
TOWER, TOWER_ROOF = ((233, 231, 224), M_SOLID), ((90, 94, 98), M_METAL)
# the cab's glazing, lit at night (the clock faces' material: a face that glows evenly after dark, and keeps its colour
# in the coarse tiles)
CAB = ((169, 195, 207), M_CLOCK)
HUT, HUT_DARK = ((136, 98, 64), M_SOLID), ((98, 70, 46), M_SOLID)
CONTAINERS = (((70, 110, 82), M_METAL), ((78, 100, 124), M_METAL))
TRAILER, TRAILER_BAND = ((236, 236, 230), M_METAL), ((60, 64, 70), M_METAL)
POLE, SOCK, SOCK_BAND = ((58, 62, 66), M_METAL), ((228, 106, 46), M_SOLID), ((239, 237, 230), M_SOLID)
LAMP = ("#ffe2a8", M_LAMP)  # (voxelize.C["lamp"]: the street lamps' heads)
DOOR_H = 5  # m: the hangar's sliding door, on its side towards the strip
EDGE_EVERY = 50  # m: the strip's edge lights, 1 m out from its edges, a pair at each end
MAST_H = 9  # m: an apron floodlight's head over the ground
CONTAINER_W, CONTAINER_H = 2.5, 3  # m: a container's width across, its height
TRAILER_L, TRAILER_W, TRAILER_H = 9, 2, 2  # m: a glider's trailer, along the strip


def _cells(a, s, box):
    """the window's cells (rows, columns) in a box of the field's frame, and their along and right"""
    rr, cc = np.nonzero(_box(a, s, *box))
    return rr, cc, a[rr, cc], s[rr, cc]


def _hangar(f, vol, g, a, s, r0, c0, pal):
    """the hangar: walls, a gabled roof whose ridge runs along the strip, its door on the side towards the strip;
    grey sheet, or (hangar_look barn) a barn of red corrugated sheet whose ribs run up the walls"""
    Hv = vol.shape[0]
    a0, a1, s0, s1, wall, ridge = f["hangar"]
    barn = f.get("hangar_look") == "barn"
    door_s = s0 if abs(s0) < abs(s1) else s1
    w1, w2, roof, door = (pal(*BARN_WALL), pal(*BARN_RIB), pal(*BARN_ROOF), pal(*BARN_DOOR)) if barn else \
        (pal(*HANGAR_WALL), pal(*HANGAR_WALL), pal(*HANGAR_ROOF), pal(*HANGAR_DOOR))
    for r, c, ar, sr in zip(*_cells(a, s, (a0, a1, s0, s1))):
        top = int(round(wall + (ridge - wall) * (1 - abs(2 * (sr - s0) / (s1 - s0) - 1))))
        z0, col = int(g[r0 + r, c0 + c]), vol[:, r0 + r, c0 + c]
        col[z0:min(Hv, z0 + top - 1)] = w2 if barn and int(math.floor(ar + sr)) % 2 else w1
        if z0 + top - 1 < Hv:
            col[z0 + top - 1] = roof
        if abs(sr - door_s) < 1.5 and a0 + 2 <= ar < a1 - 2:
            col[z0:min(Hv, z0 + DOOR_H)] = door


def _clubhouse(f, vol, g, a, s, r0, c0, pal):
    """a club's house of containers side by side, each its own colour, windows in a band on the side towards the
    strip (lit at night as the cab); its roof's height (m over the ground)"""
    a0, a1, s0, s1 = f["clubhouse"]
    near = s0 if abs(s0) < abs(s1) else s1
    glass = pal(*CAB)
    for r, c, ar, sr in zip(*_cells(a, s, (a0, a1, s0, s1))):
        z0, col = int(g[r0 + r, c0 + c]), vol[:, r0 + r, c0 + c]
        k = int((sr - min(s0, s1)) // CONTAINER_W)
        col[z0:z0 + CONTAINER_H] = pal(*CONTAINERS[k % len(CONTAINERS)])
        if abs(sr - near) < 1 and a0 + 1 <= ar < a1 - 1 and int(ar - a0) % 3 != 0:
            col[z0 + 1] = glass
    return CONTAINER_H


def _trailers(f, vol, g, a, s, r0, c0, pal):
    """the gliders' trailers parked in a row: long white boxes along the strip, a dark band at the foot"""
    body, band = pal(*TRAILER), pal(*TRAILER_BAND)
    for ta, ts in f["trailers"]:
        box = (ta - TRAILER_L / 2, ta + TRAILER_L / 2, ts - TRAILER_W / 2, ts + TRAILER_W / 2)
        for r, c, _, _ in zip(*_cells(a, s, box)):
            z0, col = int(g[r0 + r, c0 + c]), vol[:, r0 + r, c0 + c]
            col[z0] = band
            col[z0 + 1:z0 + TRAILER_H] = body


def _tower(f, vol, g, R0, C0, pal, base):
    """the tower at f["tower"]: its cab glazed and lit, a dark roof, a mast. tower_look `tower`: a white shaft 6 m up,
    a cab of 5 x 5 m; `hut`: a wooden hut of 3 x 3 m on four posts 4 m up, windows all round; `roof`: a cab of 3 x 3 m
    on the house it stands on (base m up)"""
    _, D, W = vol.shape
    look = f.get("tower_look", "tower")
    tw, cab, tr, pole, wood, dark = (pal(*TOWER), pal(*CAB), pal(*TOWER_ROOF), pal(*POLE), pal(*HUT), pal(*HUT_DARK))
    x, z = (int(math.floor(v)) for v in point(f, *f["tower"]))
    n = 2 if look == "tower" else 1
    for dz in range(-n, n + 1):
        for dx in range(-n, n + 1):
            r, c = z - R0 + dz, x - C0 + dx
            if not (0 <= r < D and 0 <= c < W):
                continue
            z0, col = int(g[r, c]), vol[:, r, c]
            if look == "tower":
                if abs(dx) <= 1 and abs(dz) <= 1:
                    col[z0:z0 + 6] = tw  # the shaft
                col[z0 + 6:z0 + 9] = cab
                top = z0 + 9
            elif look == "hut":
                corner = abs(dx) == 1 and abs(dz) == 1
                if corner:
                    col[z0:z0 + 4] = dark  # the posts
                col[z0 + 4] = dark  # the floor
                col[z0 + 5] = wood
                col[z0 + 6] = wood if corner else cab
                col[z0 + 7] = wood
                top = z0 + 8
            else:
                col[z0 + base:z0 + base + 2] = cab
                top = z0 + base + 2
            col[top] = tr
            if dx == 0 and dz == 0:
                col[top + 1:top + 4] = pole  # the mast


def _lights(f, i, vol, g, R0, C0, pal, lamps, keys):
    """the strip's edge lights (lamp heads on the ground 1 m out from its edges, about every EDGE_EVERY m from end to
    end) and the apron's floodlight masts (a pole, a lamp head MAST_H m up, each with a street lamp's pool of light:
    in lamps and keys, voxelize.py's lists); how many of each"""
    _, D, W = vol.shape
    lamp, pole = pal(*LAMP), pal(*POLE)
    L, out = f["length"] / 2, f["width"] / 2 + 1
    n = int(round(2 * L / EDGE_EVERY))
    edge = 0
    for k in range(n + 1):
        for side in (-1, 1):
            x, z = (int(math.floor(v)) for v in point(f, -L + 2 * L * k / n, side * out))
            r, c = z - R0, x - C0
            if 0 <= r < D and 0 <= c < W:
                vol[int(g[r, c]), r, c] = lamp
                edge += 1
    masts = 0
    for k, (ma, ms) in enumerate(f["masts"]):
        x, z = (int(math.floor(v)) for v in point(f, ma, ms))
        r, c = z - R0, x - C0
        if 0 <= r < D and 0 <= c < W:
            z0 = int(g[r, c])
            vol[z0:z0 + MAST_H, r, c] = pole
            vol[z0 + MAST_H, r, c] = lamp
            lamps.append((c, r, z0 + MAST_H))
            keys.append([3, i, k])
            masts += 1
    return edge, masts


def build(vol, g, pal, note, lamps, keys):
    """each field's buildings, after what stood on its levelled ground and bank is cleared (crops, hedges, a tree, a
    lamp: lamps and keys, voxelize.py's lists, lose it): the hangar, a club's container house and its gliders' trailers
    where it has them, the tower with its lit cab, the windsock (a pole, the sock in orange and white), the lights"""
    from scipy import ndimage
    from aoi import C0, R0
    _, D, W = vol.shape
    for i, f in enumerate(FIELDS):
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
        gone = [j for j, (c, r, _) in enumerate(lamps) if r0 <= r < r1 and c0 <= c < c1 and near[r - r0, c - c0]]
        for j in reversed(gone):
            del lamps[j], keys[j]
        if "hangar" in f:
            _hangar(f, vol, g, a, s, r0, c0, pal)
        base = _clubhouse(f, vol, g, a, s, r0, c0, pal) if "clubhouse" in f else 0
        if "trailers" in f:
            _trailers(f, vol, g, a, s, r0, c0, pal)
        _tower(f, vol, g, R0, C0, pal, base)
        x, z = (int(math.floor(v)) for v in point(f, *f["windsock"]))
        r, c = z - R0, x - C0
        if 0 <= r < D and 0 <= c < W:
            z0 = int(g[r, c])
            vol[z0:z0 + 6, r, c] = pal(*POLE)
            for k, e in enumerate((SOCK, SOCK_BAND, SOCK)):  # (the wind from the west, the Danube valley's)
                if c + 1 + k < W:
                    vol[z0 + 5, r, c + 1 + k] = pal(*e)
        edge, masts = _lights(f, i, vol, g, R0, C0, pal, lamps, keys)
        note(f"airfield {f['key']}: {cleared} voxels cleared off its ground ({len(gone)} lamps), its buildings, "
             f"{edge} edge lights and {masts} floodlight masts built")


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


def floods(origin):
    """meta.json `floods` (map cells: x, y, r; web/src/lamplight.ts: an even wash of light out to 0.7 of 1.35 r): each
    apron floodlit at night, by discs along its longer side, each washing its shorter side's width"""
    out = []
    for f in FIELDS:
        a0, a1, s0, s1 = f["apron"][:4]
        la, ls = a1 - a0, abs(s1 - s0)
        n = max(1, math.ceil(max(la, ls) / min(la, ls)))
        for k in range(n):
            t = (k + 0.5) / n
            p = point(f, a0 + la * t, (s0 + s1) / 2) if la >= ls else point(f, (a0 + a1) / 2, s0 + (s1 - s0) * t)
            out.append([round(p[0] - origin[0], 1), round(p[1] - origin[1], 1), round(min(la, ls) / 2 / 0.9, 1)])
    return out
