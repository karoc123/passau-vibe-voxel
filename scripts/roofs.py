"""Buildings by rule (the map config's `roofs`: `{"rules": true, "look": "slopes" | "steps"}`, off when absent): the
surveyed houses are restless less from noise than from their architecture -- dormers, chimneys, half-hips, planes a
metre apart, outlines with every dent of the cadastre -- each rounded to the 1 m grid on its own. Decided per building
from its tags, footprint and survey alone:

- a landmark (a church, a castle and what stands in its grounds, a tower, a curated building, one drawn by its OSM
  parts, a dome or a cone) keeps its outline and roof as surveyed;
- any other building whose outline one or two rectangles cover well (in its own axes: an L or a T is two) is drawn as
  those rectangles, with straight walls, and gets a roof of one type: flat (a parapet round a hall's or a large one's),
  shed, gable, hip or mansard, from LoD2's roof type, its size and its use, each rectangle from its own surveyed eaves
  to its ridge;
- the rest keeps its surveyed roof, tidied: the LoD2 planes over all of it, a plane patch of a few cells (a dormer, a
  cheek) continued from the plane beside it, flat decks within 1.2 m of a larger one on its level, single cells standing
  out of or sunk into their four neighbours put level with them.

Two looks of the same roofs: "slopes" (the voxels the planes rounded, the roof caps draw exactly the planes) and
"steps" (even voxel steps, a whole metre every 1-4 cells or 1-3 m a cell, no plane: no caps, the voxels lit as voxels).
Never smoothed: every cell holds a plane's height or a level.

Before any rule, lod2_cells decides per cell whether a roof is LoD2's or the surface model's (on every map).

usage: uv run python scripts/roofs.py --test   (the synthetic checks of lod2_cells)"""
import sys

import numpy as np
from scipy import ndimage

SACRED = {"cathedral", "church", "chapel", "basilica", "synagogue", "mosque", "temple", "shrine", "monastery"}
LANDMARK_BUILDINGS = SACRED | {"castle", "fortress", "palace", "tower", "bell_tower", "gatehouse", "city_gate", "ruins"}
LANDMARK_HISTORIC = {"castle", "fort", "fortress", "church", "chapel", "monastery", "tower", "city_gate", "citywalls",
                     "ruins", "palace", "manor", "monument"}
LANDMARK_MAN_MADE = {"tower", "water_tower", "chimney", "lighthouse", "observatory", "bell_tower"}
SITE_HISTORIC = {"castle", "fort", "fortress", "monastery"}
# a hall: its flat roof keeps a parapet (supermarkets, stores, works: seen from the air)
HALL_BUILDINGS = {"retail", "supermarket", "commercial", "industrial", "warehouse", "hangar", "manufacture",
                  "service", "sports_hall", "storage_tank"}
# LoD2's roofType (AdV): the rule's type; None: domes, cones, arches and towers' roofs stay as surveyed; "data": a mixed
# or unknown form, decided by the survey's slopes
TYPES = {1000: "flat", 2100: "shed", 2200: "gable", 3100: "gable", 3200: "hip", 3300: "hip", 3400: "mansard",
         3500: "hip", 3600: None, 3700: None, 3800: "flat", 3900: None, 4000: None, 5000: "data", 9999: "data", 0: "data"}
COVER = 0.85  # of the outline (in its own axes, dents closed) its one or two rectangles cover at least
SECOND = 0.12  # a second rectangle's share of the outline, at least (less: a bump, dropped)
FLAT_RISE = 1.5  # m from eaves to ridge under which a rectangle's roof is flat
HALL_AREA = 600  # cells: a flat roof this large has a parapet whatever its use
STEPS = ((1, 4), (1, 3), (1, 2), (1, 1), (2, 1), (3, 1))  # (rise m, run cells) of an even step
MANSARD = (0.35, 2.0)  # a mansard's steep lower part: its share of the half-width and its rise per metre
PATCH = 10  # cells: a plane patch of fewer is a dormer or a cheek
LEVEL_SNAP = 1.2  # m: flat decks this close to a larger one's level take it
TALL = (30.0, 600)  # m over the ground and cells under which a building is a tower
AGREE = 3.5  # m between LoD2's roof and the surface model within which the two agree
REACH = 2  # cells: how far the surface model's step between two roofs lies off LoD2's


def wall_clean(dsm):
    """The DSM is interpolated across vertical walls: a sample on a tower's edge reads 69, 95, 115 m between a 150 m
    roof and a 21 m podium. Taken as the cell's max, each became a 1 m column of partial height glued to
    the facade, ending mid-air (dark streaks down the towers). A sample on a step of 10 m or more (7x7), 3 m or more
    from both levels around it and steep goes to the nearer level. Returns (the DSM so cleaned, the samples snapped)"""
    # the two levels from 3.5 m around: a wall the DSM ramps across in 3-4 samples (12, 25, 36, 43 m
    # between a 4 m podium and a 50 m roof) snapped sample by sample to its ramp neighbours stayed a ramp
    lo = ndimage.minimum_filter(dsm, 7)
    hi = ndimage.maximum_filter(dsm, 7)
    mixed = (hi - lo >= 10) & (dsm - lo >= 3) & (hi - dsm >= 3)
    # and steep: 3 m or more to a 4-neighbour (6 m per metre; a pitched roof rises under 2) -- a ramp along a straight
    # wall repeats row after row, so similar neighbours along the wall do not make it a surface
    pad = np.pad(dsm, 1, mode="edge")
    steep = np.zeros(dsm.shape, bool)
    for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        steep |= np.abs(pad[1 + dr:1 + dr + dsm.shape[0], 1 + dc:1 + dc + dsm.shape[1]] - dsm) >= 3
    mixed &= steep
    # below a broad upper level only: spires, lanterns and stepped crowns (church towers, a hotel's crown)
    # were cut down to flat boxes; a wall edge has a roof beside it
    # (the upper level must survive a 6.5 m opening: a roof does, a spire's tip or a tower's stepped crown does not)
    mixed &= ndimage.maximum_filter(ndimage.grey_opening(dsm, size=(13, 13)), 7) >= hi - 3
    up = mixed & (dsm - lo >= hi - dsm)
    # a cell (2x2 samples) takes its highest: one sample snapped up pushed the wall out a cell, a sawtooth along every
    # wall top. Up only where at least two of the cell's samples go up
    n_up = up.reshape(dsm.shape[0] // 2, 2, dsm.shape[1] // 2, 2).sum((1, 3))
    up &= np.repeat(np.repeat(n_up >= 2, 2, 0), 2, 1)
    out = np.where(mixed, np.where(up, hi, lo), dsm)
    return out, int(mixed.sum())


def lod2_cells(top_dsm, lz, cand, tower, crowned):
    """The cells whose roof LoD2 gives (voxelize.py lod2_roofs), from the surface model's top `top_dsm` and LoD2's
    roof `lz` (m over the ground) on the building cells `cand`; tower: OSM maps a part taller than LoD2 there; crowned:
    a crown the laser saw stands over LoD2's roof. Per cell: LoD2's roof within AGREE of the surface model; or off it in
    a patch of under 30 cells (a chimney, an aerial, a crown over the roof up to 6 m above it; a notch where the samples
    fell down a wall); or under a crown, whatever its size; or on a strip by LoD2's own step (below). A tower or a spire
    LoD2 lacks (a big patch above it with no vegetation returns, OSM's heights) keeps the surface model.
    Returns (use, steps): all of them, and those of the strips by LoD2's own step."""
    dlt = top_dsm - lz
    use = cand & (np.abs(dlt) <= AGREE)
    # (a small tower or turret over the roof -- 6 m and more, or a part OSM maps taller -- is no chimney)
    for off, cap in ((cand & (dlt > AGREE) & (dlt <= 6) & ~tower, 30), (cand & (dlt < -AGREE), 30)):
        lab, n = ndimage.label(off)
        if n:
            use |= off & np.r_[False, ndimage.sum(off, lab, range(1, n + 1)) < cap][lab]
    # where LoD2 itself stands as high within REACH, the surface model's height is LoD2's step (between two roofs, by
    # a taller neighbour), a cell or two off: walls and ledges return as vegetation there too, so a crown is no reason
    # for LoD2's roof (a church tower's rim), and the step itself is the next rule's
    lz_near = ndimage.maximum_filter(np.where(np.isfinite(lz), lz, -1e9), size=2 * REACH + 1)
    beside = lz_near >= top_dsm - AGREE
    # (a tree over a low house stood as a tower of 20 m with the trunks inside and no wall on its inner side)
    use |= cand & (dlt > AGREE) & crowned & ~beside
    # and a sliver of the surface model left among them (1-2 cells, half its ring under the crown: a notch the
    # laser saw no crown in) is no pillar either: LoD2's roof
    off = cand & ~use & (dlt > AGREE) & ~beside
    lab, n = ndimage.label(off, np.ones((3, 3), bool))
    for i, sl_ in enumerate(ndimage.find_objects(lab)):
        if sl_ is None or sl_[0].stop - sl_[0].start > 2 or sl_[1].stop - sl_[1].start > 2:
            continue
        box = tuple(slice(max(s.start - 1, 0), s.stop + 1) for s in sl_)
        own = lab[box] == i + 1
        if own.sum() > 2:
            continue
        ring = ndimage.binary_dilation(own, np.ones((3, 3), bool)) & ~own
        if crowned[box][ring].sum() * 2 >= ring.sum():
            use[box] |= own
    # the surface model's step a cell or two off LoD2's stood as a strip on the lower roof at the higher one's height,
    # 10 m over LoD2 and as long as the step (-1102,1292); the other way round, as a trench along the higher roof's
    # edge. A patch off LoD2 that lies wholly beside LoD2's own roof at its height is that step: LoD2's roof, however
    # long. One reaching further (a storey added or taken off since the survey, a tower LoD2 lacks) keeps the surface
    # model.
    lz_low = -ndimage.maximum_filter(np.where(np.isfinite(lz), -lz, -1e9), size=2 * REACH + 1)
    steps = np.zeros_like(use)
    for off, near in ((cand & ~use & (dlt > AGREE), beside), (cand & ~use & (dlt < -AGREE), lz_low <= top_dsm + AGREE)):
        lab, n = ndimage.label(off, np.ones((3, 3), bool))
        if n:
            steps |= off & np.r_[False, ndimage.minimum(near, lab, range(1, n + 1)) > 0][lab]
    use |= steps
    return use, steps


SPIKE = dict(cells=40, rise=10.0, slender=3.0, over=6.0, window=11)


def spikes(v, lz, osm_h, veg):
    """A thin tall spike in the surface model over a building (a crane over a building site, a mast, a chimney stack)
    that neither LoD2 nor OSM has: the cells to bring down and the level round them. v: the surface model's top over
    the ground on one building's cells (NaN off it); lz, osm_h: LoD2's roof and OSM's height there (NaN: none); veg:
    the laser's canopy or green in the orthophoto (a crown over the roof is the crown rules', lod2_cells). A
    spike is a patch of at most SPIKE cells standing `over` m and more over the building round it (its 30th percentile
    within `window` cells), rising `rise` m and more and `slender` times its width over the cells round it; LoD2's or
    OSM's height within `over` m of its top makes it the building's own (a tower, a turret). A crane's mast stood as a
    tower of 40 m over a pit, its roof as the building's height; LoD2's roof and the rule's eaves followed it.
    Returns (mask, level): the spikes' cells and their own flanks, and the level to put them at."""
    inside = np.isfinite(v)
    out, lvl = np.zeros(v.shape, bool), np.zeros(v.shape, np.float32)
    if inside.sum() < 2 * SPIKE["cells"]:
        return out, lvl
    vf = np.where(inside, v, np.median(v[inside]))
    base = ndimage.percentile_filter(vf, 30, size=SPIKE["window"])
    cand = inside & (v > base + SPIKE["over"])
    lab, n = ndimage.label(cand, np.ones((3, 3), bool))
    for i, sl in enumerate(ndimage.find_objects(lab)):
        box = tuple(slice(max(s.start - 3, 0), s.stop + 3) for s in sl)
        own = lab[box] == i + 1
        k = int(own.sum())
        if k > SPIKE["cells"] or veg[box][own].mean() >= 0.3:
            continue
        vb, ib = v[box], inside[box]
        peak = float(np.max(vb[own]))
        ring = ndimage.binary_dilation(own, np.ones((3, 3), bool), iterations=2) & ib & ~cand[box]
        level = float(np.median(vb[ring])) if ring.any() else float(np.median(base[box][own]))
        rise, width = peak - level, 2 * np.sqrt(k / np.pi)
        if rise < SPIKE["rise"] or rise < SPIKE["slender"] * width:
            continue
        known = np.r_[lz[box][own], osm_h[box][own]]
        known = known[np.isfinite(known)]
        if known.size and known.max() >= peak - SPIKE["over"]:
            continue
        # (the smeared flanks of the spike too: what stands over the level round it next to the patch)
        cut = ndimage.binary_dilation(own, np.ones((3, 3), bool)) & ib & (vb > level + AGREE)
        out[box] |= cut
        lvl[box] = np.where(cut, level, lvl[box])
    return out, lvl


def _test_spikes(fails):
    """synthetic: a crane's mast over a pit and over a flat roof comes down; a tower LoD2 or OSM has, a broad block,
    a stubby turret stay"""
    def case(name, v, want_cut, lz=None, osm=None, veg=None):
        nan = np.full(v.shape, np.nan)
        m, lvl = spikes(v, nan if lz is None else lz, nan if osm is None else osm, np.zeros(v.shape, bool) if veg is None
                        else veg)
        got = np.where(m, lvl, v)
        left = np.nanmax(got[5:35, 5:45])  # (round the spike, off the hoarding)
        if want_cut and left > np.nanmedian(v) + 2:
            fails.append(f"spikes, {name}: not brought down (top {left:.1f})")
        if not want_cut and m.any():
            fails.append(f"spikes, {name}: {int(m.sum())} cells brought down")

    v = np.full((40, 50), 0.3)
    v[0, :] = v[-1, :] = v[:, 0] = v[:, -1] = np.nan
    v[2:4, 2:48] = 3.0  # a hoarding along the pit's edge
    mast = v.copy()
    mast[18:21, 20:23] = 40.0
    mast[17:22, 19:24] = np.maximum(mast[17:22, 19:24], 12.0)  # (the surface model's smear round it)
    case("a crane over a pit", mast, True)
    roof = np.where(np.isfinite(v), 14.0, np.nan)
    crane = roof.copy()
    crane[10:13, 30:33] = 45.0
    case("a crane over a flat roof", crane, True)
    lz = np.where(np.isfinite(v), 14.0, np.nan)
    lz[10:13, 30:33] = 44.0
    case("a chimney stack LoD2 has", crane, False, lz=lz)
    osm = np.full(v.shape, np.nan)
    osm[10:13, 30:33] = 46.0
    case("a tower OSM maps", crane, False, osm=osm)
    case("a crown over the roof", crane, False, veg=crane > 30)
    block = roof.copy()
    block[10:20, 10:20] = 40.0
    case("a tower block over its podium", block, False)
    turret = roof.copy()
    turret[10:13, 30:33] = 21.0
    case("a turret 7 m over the roof", turret, False)


def _test():
    """synthetic: two flat roofs of one building, 7 and 17 m, their step where LoD2 has it or 1-2 cells off in the
    surface model, both ways round and along both axes; and what must keep the surface model"""
    fails = []
    _test_spikes(fails)

    def case(name, lz, top, want_lz, tower=None, crowned=None):
        cand = np.isfinite(lz) & (lz > 2)
        z = np.zeros(lz.shape, bool)
        use, _ = lod2_cells(top, lz, cand, z if tower is None else tower, z if crowned is None else crowned)
        got = np.where(use, lz, top)
        bad = cand & (np.abs(got - np.where(want_lz, lz, top)) > 0.01)
        if bad.any():
            fails.append(f"{name}: {int(bad.sum())} cells wrong, first at {tuple(int(v[0]) for v in np.nonzero(bad))}")

    H, W_ = 60, 40  # (strips longer than a chimney's patch)
    for axis in (0, 1):
        for off in (-2, -1, 1, 2):
            lz = np.full((H, W_), 7.0)
            lz[:, 20:] = 17.0
            top = np.full((H, W_), 7.0)
            top[:, 20 + off:] = 17.0
            if axis:
                lz, top = lz.T.copy(), top.T.copy()
            case(f"step {off:+d} off LoD2's (axis {axis})", lz, top, np.ones(lz.shape, bool))
    # a step 3 cells off is the surface model's own: a storey LoD2 lacks
    lz = np.full((H, W_), 7.0)
    lz[:, 20:] = 17.0
    top = lz.copy()
    top[:, 17:20] = 17.0
    case("a wing 3 cells wider than LoD2's", lz, top, top == lz)
    # a tower LoD2 lacks beside LoD2's higher part, as high: its cells beyond REACH keep it whole
    top = lz.copy()
    top[8:16, 10:20] = 17.0
    case("a tower LoD2 lacks by its higher part", lz, top, top == lz)
    # a tower LoD2 lacks on the lower roof, nowhere near the higher part, under a crown it is no tower
    top = lz.copy()
    top[8:16, 2:10] = 30.0
    case("a tower LoD2 lacks on a low roof", lz, top, top == lz)
    cr = np.zeros(lz.shape, bool)
    cr[8:16, 2:10] = True
    case("a crown over a low roof", lz, top, np.ones(lz.shape, bool), crowned=cr)
    for f in fails:
        print("FAIL", f)
    print("roofs.py --test:", "ok" if not fails else f"{len(fails)} failed")
    return 1 if fails else 0


def config():
    import aoi
    return aoi.CONFIG.get("roofs", {})


def enabled():
    return bool(config().get("rules", False))


def look():
    return config().get("look", "slopes")


def sites_of(osm_areas):
    from shapely.strtree import STRtree
    return STRtree([g for _, _, t, g in osm_areas if (t.get("historic") in SITE_HISTORIC or t.get("amenity") ==
                    "place_of_worship" or t.get("landuse") == "religious") and g.geom_type in ("Polygon", "MultiPolygon")])


def _get(f, k):
    v = f["tags"].get(k)
    return v if v is not None or f.get("parent") is None else f["parent"]["tags"].get(k)


def landmark(f, sites, labels, own):
    if f["part"] or f.get("has_parts") or own(f):
        return True
    if (_get(f, "building") in LANDMARK_BUILDINGS or _get(f, "amenity") == "place_of_worship"
            or _get(f, "historic") in LANDMARK_HISTORIC or _get(f, "man_made") in LANDMARK_MAN_MADE
            or _get(f, "tower:type") or _get(f, "name") in labels):
        return True
    return len(sites.query(f["geom"].representative_point(), predicate="within")) > 0


def _code(lod2, rr, cc):
    if lod2 is None:
        return 0
    rt = lod2["rtype"][rr, cc]
    rt = rt[rt > 0]
    if not len(rt):
        return 0
    vals, n = np.unique(rt, return_counts=True)
    return int(vals[np.argmax(n)])


def _box(rr, cc, pad=1):
    r0, c0 = rr.min() - pad, cc.min() - pad
    m = np.zeros((rr.max() - r0 + 1 + pad, cc.max() - c0 + 1 + pad), bool)
    m[rr - r0, cc - c0] = True
    return m, r0, c0


def _largest_rect(M):
    """the largest all-True rectangle of M: (row0, row1, col0, col1), half-open; None if M is empty"""
    H, Wd = M.shape
    h = np.zeros(Wd, np.int64)
    best, out = 0, None
    for r in range(H):
        h = np.where(M[r], h + 1, 0)
        st = []
        for c in range(Wd + 1):
            cur = h[c] if c < Wd else 0
            start = c
            while st and st[-1][1] >= cur:
                s, hh = st.pop()
                if hh * (c - s) > best:
                    best, out = hh * (c - s), (r - hh + 1, r + 1, s, c)
                start = s
            st.append((start, cur))
    return out


class Frame:
    """a building's own axes on the project grid: ax along the longer side of its outline's smallest rectangle
    (rounded, so every region computes the same cells), perp across; u, v of a cell's centre from an integer origin"""

    def __init__(self, f, R0, C0):
        import shapely
        self.o = (int(f["cc"].min()) + C0, int(f["rr"].min()) + R0)
        # the outline from its own origin, snapped: in the region's coordinates it carries float noise of the region's
        # origin, enough to flip the smallest rectangle between two near-equal ones or a cell's centre on its edge to
        # either side, and two regions built the building differently
        d = np.array([C0 - self.o[0], R0 - self.o[1]], float)
        self.g = shapely.transform(f["geom"], lambda xy: np.round(xy + d, 6))
        ring = np.asarray(self.g.minimum_rotated_rectangle.exterior.coords)[:4]
        e = [ring[1] - ring[0], ring[2] - ring[1]]
        a = max(e, key=lambda v: np.hypot(*v))
        a = a / np.hypot(*a)
        if a[0] < -1e-9 or (abs(a[0]) <= 1e-9 and a[1] < 0):
            a = -a
        a = np.round(a, 6)
        self.ax = a / np.hypot(*a)
        self.perp = np.array([-self.ax[1], self.ax[0]])
        self.R0, self.C0 = R0, C0

    def uv(self, rr, cc):
        x, y = cc + self.C0 + 0.5 - self.o[0], rr + self.R0 + 0.5 - self.o[1]
        return x * self.ax[0] + y * self.ax[1], x * self.perp[0] + y * self.perp[1]


def rectangles(f, R0, C0):
    """(frame, [(u0, u1, v0, v1)]): the one or two rectangles (whole frame cells) that cover the outline, or None"""
    import rasterio.features
    from affine import Affine
    import shapely
    from shapely import affinity
    fr = Frame(f, R0, C0)
    # the outline itself in the frame, rasterized on its whole metres (the cells' centres turned into the frame leave
    # holes and ragged edges on its grid)
    a, b = fr.ax, fr.perp
    # (snapped again: a cell's centre can lie on the turned outline, a stair of whole cells at 45 degrees)
    g = shapely.transform(affinity.affine_transform(fr.g, [a[0], a[1], b[0], b[1], 0, 0]), lambda xy: np.round(xy, 6))
    minx, miny, maxx, maxy = g.bounds
    u0, v0 = int(np.floor(minx)) - 1, int(np.floor(miny)) - 1
    shp = (int(np.ceil(maxy)) - v0 + 2, int(np.ceil(maxx)) - u0 + 2)
    M = rasterio.features.rasterize([(g, 1)], out_shape=shp, transform=Affine.translation(u0, v0), dtype=np.uint8) > 0
    if not M.any():
        return None
    # (a dent of a metre: closed)
    M = ndimage.binary_fill_holes(ndimage.binary_closing(M, np.ones((3, 3), bool)) | M)
    n = int(M.sum())
    r1 = _largest_rect(M)
    if r1 is None:
        return None
    rects = [r1]
    rem = M.copy()
    rem[r1[0]:r1[1], r1[2]:r1[3]] = False
    r2 = _largest_rect(rem)
    if r2 is not None:
        a2 = (r2[1] - r2[0]) * (r2[3] - r2[2])
        touch = r2[0] <= r1[1] and r1[0] <= r2[1] and r2[2] <= r1[3] and r1[2] <= r2[3]
        if a2 >= max(12, SECOND * n) and touch and min(r2[1] - r2[0], r2[3] - r2[2]) >= 3:
            rects.append(r2)
    cov = sum((r[1] - r[0]) * (r[3] - r[2]) for r in rects) / n
    if cov < COVER or min(r1[1] - r1[0], r1[3] - r1[2]) < 3:
        return None
    return fr, [(r[2] + u0, r[3] + u0, r[0] + v0, r[1] + v0) for r in rects]


def _inside(fr, rects, rr, cc):
    u, v = fr.uv(rr, cc)
    iu, iv = np.floor(u), np.floor(v)
    return np.stack([(iu >= a) & (iu < b) & (iv >= c) & (iv < d) for a, b, c, d in rects])


def simplify_outlines(render, street, nd_max_b, lod2, sites, labels, own, R0, C0, core, note, report):
    """the outlines of the buildings the rule takes, straightened to their rectangles in place (f rr, cc; f["rule"] =
    (frame, rectangles)): a cell gained only where no other building and no street is, a cell lost only where no other
    building is beside it (a party wall stays where it is)"""
    D, W = street.shape
    owner = np.zeros((D, W), np.int32)
    for i, f in enumerate(render, 1):
        owner[f["rr"], f["cc"]] = np.where(owner[f["rr"], f["cc"]] == 0, i, owner[f["rr"], f["cc"]])
    n_s = n_add = n_drop = 0
    skip = {}
    for i, f in sorted(enumerate(render, 1), key=lambda t: (-len(t[1]["rr"]), t[1]["id"])):
        rr, cc = f["rr"], f["cc"]
        incore = core[0].start <= int(np.median(rr)) < core[0].stop and core[1].start <= int(np.median(cc)) < core[1].stop
        why = None
        if len(rr) < 12 or f["part"] or f["tags"].get("building") in ("roof", "carport", "canopy") or (f["minh"] or 0) >= 2:
            why = "small or on posts"
        elif landmark(f, sites, labels, own) or TYPES.get(_code(lod2, rr, cc), "data") is None \
                or (np.percentile(nd_max_b[rr, cc], 95) >= TALL[0] and len(rr) < TALL[1]):
            why = "landmark"
        got = rectangles(f, R0, C0) if why is None else None
        if got is None:
            if incore:
                skip[why or "no rectangles"] = skip.get(why or "no rectangles", 0) + 1
            continue
        fr, rects = got
        r0, r1, c0, c1 = max(rr.min() - 3, 0), min(rr.max() + 4, D), max(cc.min() - 3, 0), min(cc.max() + 4, W)
        br, bc = np.mgrid[r0:r1, c0:c1]
        br, bc = br.ravel(), bc.ravel()
        inn = _inside(fr, rects, br, bc).any(0)
        mine = owner[br, bc] == i
        free = (owner[br, bc] == 0) & (street[br, bc] == 0)
        other = (owner > 0) & (owner != i)
        nb_other = np.zeros(len(br), bool)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            r_, c_ = np.clip(br + dy, 0, D - 1), np.clip(bc + dx, 0, W - 1)
            nb_other |= other[r_, c_]
        keep = (inn & (mine | free)) | (mine & ~inn & nb_other)
        if not keep.any():  # its cells all another's and its rectangles under others or a street: nothing to build
            if incore:
                skip["nothing left"] = skip.get("nothing left", 0) + 1
            continue
        add, drop = keep & ~mine, mine & ~keep
        owner[br[add], bc[add]] = i
        owner[br[drop], bc[drop]] = 0
        f["rr"], f["cc"] = br[keep], bc[keep]
        f["rule"] = (fr, rects)
        if incore:
            n_s += 1
            n_add += int(add.sum())
            n_drop += int(drop.sum())
    report["counters"]["roof_rules_outlines"] = dict(buildings=n_s, cells_added=n_add, cells_dropped=n_drop, kept=skip)
    note(f"outlines straightened to their rectangles (in the core): {n_s} buildings, +{n_add} / -{n_drop} cells; kept:",
         skip)


def _rect_type(lod2, rr, cc, fr, code):
    """(type, the ridge runs along u, a shed's rising side) of one rectangle from the survey's planes over it: which of
    the four ways (along its axes) they fall, on an eighth of its cells or more. LoD2's roofType alone misleads: most
    of Haidenhof's gables are typed 2100 (shed)"""
    t0 = TYPES.get(code, "data")
    if t0 == "flat" or lod2 is None:
        return "flat", True, 1.0
    gx, gy, sl = lod2["gx"][rr, cc], lod2["gy"][rr, cc], lod2["slope"][rr, cc]
    k = np.isfinite(sl) & (sl >= 0.1)
    if k.sum() < 0.3 * len(rr):
        return "flat", True, 1.0
    gu = gx[k] * fr.ax[0] + gy[k] * fr.ax[1]
    gv = gx[k] * fr.perp[0] + gy[k] * fr.perp[1]
    g = np.hypot(gu, gv)
    share = {d: float(np.mean(x > 0.5 * g)) for d, x in (("+u", gu), ("-u", -gu), ("+v", gv), ("-v", -gv))}
    on = {d for d, x in share.items() if x >= 0.12}
    if on <= {"+v", "-v"} and len(on) == 2:
        t, along_u, rising = "gable", True, 1.0
    elif on <= {"+u", "-u"} and len(on) == 2:
        t, along_u, rising = "gable", False, 1.0
    elif len(on) == 1:
        d = next(iter(on))
        t, along_u, rising = "shed", d[1] == "v", 1.0 if d[0] == "+" else -1.0
    else:
        t, along_u, rising = "hip", None, 1.0
    if t0 == "mansard" and t in ("gable", "hip"):
        t = "mansard"
    return t, along_u, rising


def _rect_roof(t, du, dv, hu, hv, along_u, rising, E, ridge, steps, BASE):
    """heights (plane, voxels) and the plane's gradient in the frame (dh/du, dh/dv) of one rectangle's roof at its
    cells (du, dv from its middle); along_u: the ridge runs along u; rising: a shed's high side (+1: +v)"""
    if not along_u:
        du, dv, hu, hv = dv, du, hv, hu
    fu, fv = hu - np.abs(du), hv - np.abs(dv)
    sv = np.where(dv >= 0, 1.0, -1.0)
    su = np.where(du >= 0, 1.0, -1.0)
    if t == "shed":
        d = np.maximum(rising * dv + hv - 0.5, 0)
        gd = (np.zeros_like(d), np.full_like(d, rising))
    elif t in ("hip", "mansard"):
        across = fv <= fu
        d = np.maximum(np.minimum(fu, fv) - 0.5, 0)
        gd = (np.where(across, 0.0, -su), np.where(across, -sv, 0.0))
    else:
        d = np.maximum(fv - 0.5, 0)
        gd = (np.zeros_like(d), -sv)
    dmax = float(d.max())
    rise_ = ridge - E
    if t == "mansard":
        dm = max(1.0, round(MANSARD[0] * dmax))
        k1 = MANSARD[1]
        k2 = max((rise_ - k1 * dm) / max(dmax - dm, 1), 0.2)
        plane = E + k1 * np.minimum(d, dm) + k2 * np.maximum(d - dm, 0)
        kk = np.where(d < dm, k1, k2)
        lo = np.minimum(d, dm)
        vox = E + np.floor(k1 * lo + 1e-6) + np.floor(np.maximum(d - dm, 0) * k2 + 1e-6)
    else:
        rs, run = min(STEPS, key=lambda s: (abs(s[0] * np.floor(dmax / s[1] + 1e-6) - rise_), s[0], -s[1]))
        kk = np.full_like(d, rs / run)
        plane = E + kk * d
        vox = E + rs * np.floor(d / run + 1e-6)
    gu, gv = gd[0] * kk, gd[1] * kk
    if not along_u:
        gu, gv = gv, gu
    # (the slopes' voxels: the plane rounded as the roof caps round it, so they draw it unmoved)
    return plane, (BASE + np.round(plane - BASE) if not steps else vox), gu, gv


def apply(render, top, dtm, BASE, lod2, lod2_use, cell_maxh, gxa, gya, pitched, R0, C0, sites, labels, own, core,
          note, report):
    """the roofs over every rendered building (top: heights over the terrain, written in place; gxa, gya, pitched as
    voxelize.py keeps them; core: the region's core (row slice, column slice), where buildings are counted). Returns
    the rule roofs' plane (a.s.l., NaN elsewhere: the roof caps' heights), and their cells"""
    D, W = top.shape
    steps = look() == "steps"
    plane = np.full((D, W), np.nan, np.float32)
    ruled = np.zeros((D, W), bool)
    count = dict(landmark=0, flat=0, flat_parapet=0, shed=0, gable=0, hip=0, mansard=0, two_rectangles=0, tidied=0,
                 other=0)

    def tally(f, what, n=1):
        r, c = int(np.median(f["rr"])), int(np.median(f["cc"]))
        if core[0].start <= r < core[0].stop and core[1].start <= c < core[1].stop:
            count[what] += n

    for f in render:
        rr, cc = f["rr"], f["cc"]
        if len(rr) < 4 or f["tags"].get("building") in ("roof", "carport", "canopy") or (f["minh"] or 0) >= 2 \
                or f.get("pit"):
            tally(f, "other")
            continue
        if "rule" not in f:
            if landmark(f, sites, labels, own) or (np.percentile(top[rr, cc], 95) >= TALL[0] and len(rr) < TALL[1]) \
                    or TYPES.get(_code(lod2, rr, cc), "data") is None:
                tally(f, "landmark")
            else:
                tally(f, "tidied")
                _tidy(rr, cc, top, dtm, lod2, lod2_use, cell_maxh, gxa, gya, R0, C0)
            continue
        fr, rects = f["rule"]
        zabs = top[rr, cc].astype(np.float64) + dtm[rr, cc]
        ground = float(np.median(dtm[rr, cc]))
        code = _code(lod2, rr, cc)
        parapet = _get(f, "building") in HALL_BUILDINGS or _get(f, "shop") is not None or len(rr) >= HALL_AREA
        ins = _inside(fr, rects, rr, cc)
        u, v = fr.uv(rr, cc)
        best = np.full(len(rr), -np.inf)
        pl, gx, gy, vx = (np.zeros(len(rr)) for _ in range(4))
        types = []
        for j, (a, b, c, d) in enumerate(rects):
            m = ins[j]
            if not m.any():
                continue
            hu, hv = (b - a) / 2, (d - c) / 2
            du, dv = u - (a + b) / 2, v - (c + d) / 2
            zr = zabs[m]
            t, along_u, rising = _rect_type(lod2, rr[m], cc[m], fr, code)
            if along_u is None:
                along_u = hu >= hv
            # eaves: the rectangle's outer cells (a shed's low side), ridge: its 95th percentile
            fu_, fv_ = hu - np.abs(du[m]), hv - np.abs(dv[m])
            edge = (fv_ if along_u else fu_) < 1 if t not in ("hip", "mansard") else np.minimum(fu_, fv_) < 1
            if t == "shed":
                side = (rising * dv[m] if along_u else rising * du[m]) < 0
                edge &= side
            eaves = float(np.median(zr[edge])) if edge.any() else float(np.percentile(zr, 10))
            ridge = float(np.percentile(zr, 95))
            E = round(max(eaves, ground + 2))
            if t == "flat" or ridge - E < FLAT_RISE:
                t = "flat"
                lvl = round(max(float(np.median(zr)), ground + 2))
                p_, v_, gu, gv = np.full(m.sum(), float(lvl)), np.full(m.sum(), float(lvl)), np.zeros(m.sum()), np.zeros(m.sum())
            else:
                p_, v_, gu, gv = _rect_roof(t, du[m], dv[m], hu, hv, along_u, rising, E, ridge, steps, BASE)
            types.append((int(m.sum()), t))
            w = v_ > best[m]
            idx = np.flatnonzero(m)[w]
            best[idx] = v_[w]
            pl[idx], vx[idx] = p_[w], v_[w]
            gx[idx] = gu[w] * fr.ax[0] + gv[w] * fr.perp[0]
            gy[idx] = gu[w] * fr.ax[1] + gv[w] * fr.perp[1]
        lost = ~np.isfinite(best)
        if lost.any():
            k = np.flatnonzero(~lost)
            dd = (rr[lost, None] - rr[None, k]) ** 2 + (cc[lost, None] - cc[None, k]) ** 2
            near = k[np.argmin(dd, 1)]
            pl[lost], vx[lost], gx[lost], gy[lost] = pl[near], vx[near], gx[near], gy[near]
        t = max(types)[1] if types else "flat"
        flat = all(t_ == "flat" for _, t_ in types)
        parapet &= flat
        if parapet:
            m_, r0, c0 = _box(rr, cc, 1)
            rim = (ndimage.binary_dilation(~m_) & m_)[rr - r0, cc - c0]
            vx = np.where(rim, vx + 1, vx)
            pl = np.where(rim, pl + 1, pl)
        top[rr, cc] = vx - dtm[rr, cc]
        plane[rr, cc] = pl
        ruled[rr, cc] = True
        if steps:
            gxa[rr, cc] = gya[rr, cc] = np.nan
        else:
            gxa[rr, cc], gya[rr, cc] = gx, gy
        pitched[rr, cc] = np.hypot(gx, gy) >= 0.3
        tally(f, ("flat_parapet" if parapet else "flat") if flat else t)
        if len(rects) == 2:
            tally(f, "two_rectangles")
    report["counters"]["roof_rules"] = count
    note("roofs by rule (buildings in the core):", count)
    return plane, ruled


def _tidy(rr, cc, top, dtm, lod2, lod2_use, cell_maxh, gxa, gya, R0, C0):
    """the survey's roof of one building tidied in place"""
    if lod2 is not None and lod2_use[rr, cc].mean() >= 0.5:  # (one the two disagree on, rebuilt since: as it is)
        lz = lod2["z"][rr, cc]
        have = np.isfinite(lz)
        # LoD2's planes over all of it: what stood off them (a pillar of the surface model 30 cells and more, a patch
        # it disagreed on) is noise of the image matching -- unless OSM maps that part taller
        tall = np.nan_to_num(cell_maxh[rr, cc]) > lz - dtm[rr, cc] + 4
        k = have & ~lod2_use[rr, cc] & ~tall
        top[rr[k], cc[k]] = lz[k] - dtm[rr[k], cc[k]]
        gxa[rr[k], cc[k]], gya[rr[k], cc[k]] = lod2["gx"][rr[k], cc[k]], lod2["gy"][rr[k], cc[k]]
        _patches(rr[have], cc[have], top, dtm, lod2, gxa, gya, R0, C0)
    _speckle(rr, cc, top, dtm)


def _patches(rr, cc, top, dtm, lod2, gxa, gya, R0, C0):
    """small plane patches continued from the plane beside them, flat decks snapped to a larger one's level"""
    gx, gy = lod2["gx"][rr, cc], lod2["gy"][rr, cc]
    z = top[rr, cc].astype(np.float64) + dtm[rr, cc]
    a = z - gx * (cc + C0) - gy * (rr + R0)  # the plane's height at the project grid's origin (every region's the same)
    # (planes of one gradient at different heights are different patches: the intercept is part of the key)
    key = np.stack([np.round(gx * 20), np.round(gy * 20), np.round(a * 2)], 1)
    _, kid = np.unique(key, axis=0, return_inverse=True)
    kid = kid.ravel()
    m, r0, c0 = _box(rr, cc, 1)
    lab = np.zeros(m.shape, np.int32)
    nlab = 0
    for i in range(kid.max() + 1):
        s = kid == i
        b = np.zeros(m.shape, bool)
        b[rr[s] - r0, cc[s] - c0] = True
        L, n = ndimage.label(b)
        lab[b] = L[b] + nlab
        nlab += n
    if nlab < 2:
        return
    li = lab[rr - r0, cc - c0]
    size = np.bincount(li, minlength=nlab + 1)
    pg = np.zeros((nlab + 1, 3))
    for j in range(1, nlab + 1):
        s = li == j
        pg[j] = np.median(gx[s]), np.median(gy[s]), np.median(a[s])
    for j in np.argsort(size, kind="stable"):
        if j == 0 or size[j] >= PATCH:
            continue
        own = lab == j
        ring = ndimage.binary_dilation(own) & ~own & (lab > 0)
        nb = lab[ring]
        nb = nb[(nb != j) & (size[nb] >= PATCH)]
        if not len(nb):
            continue
        t = np.bincount(nb).argmax()
        s = li == j
        r_, c_ = rr[s], cc[s]
        zt = pg[t, 2] + pg[t, 0] * (c_ + C0) + pg[t, 1] * (r_ + R0)
        if np.abs(zt - z[s]).max() > 3:
            continue
        top[r_, c_] = zt - dtm[r_, c_]
        gxa[r_, c_], gya[r_, c_] = pg[t, 0], pg[t, 1]
        lab[own] = t
        li[s] = t
        size[t] += size[j]
        size[j] = 0
    flat = [j for j in range(1, nlab + 1) if size[j] and np.hypot(pg[j, 0], pg[j, 1]) < 0.08]
    kept = []
    for j in sorted(flat, key=lambda j: (-size[j], j)):
        s = li == j
        lv = float(np.median(top[rr[s], cc[s]] + dtm[rr[s], cc[s]]))
        near = [k for k in kept if abs(k - lv) <= LEVEL_SNAP]
        if near:
            top[rr[s], cc[s]] = near[0] - dtm[rr[s], cc[s]]
        else:
            kept.append(lv)


def _speckle(rr, cc, top, dtm):
    """a cell a whole metre over (or under) all four neighbours of its building that agree among themselves: level
    with them"""
    m, r0, c0 = _box(rr, cc, 1)
    h = np.full(m.shape, np.nan)
    h[rr - r0, cc - c0] = np.round(top[rr, cc] + dtm[rr, cc])
    nb = np.stack([np.roll(h, s, a) for a in (0, 1) for s in (-1, 1)])
    ok = np.isfinite(nb).all(0) & m
    lo, hi = np.nanmin(nb, 0), np.nanmax(nb, 0)
    spike = ok & (hi - lo <= 1) & ((h - hi >= 1) | (lo - h >= 1))
    ir, ic = np.nonzero(spike)
    if len(ir):
        med = np.median(nb[:, ir, ic], 0)
        top[ir + r0, ic + c0] = med - dtm[ir + r0, ic + c0]


if __name__ == "__main__":
    if sys.argv[1:] != ["--test"]:
        raise SystemExit(__doc__)
    sys.exit(_test())
