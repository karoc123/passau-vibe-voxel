"""Where voxelize.py's ground stands: the terrain model (DGM1) rounded to whole metres, then lifted where it dropped
under a structure that carries a road (a short tunnel's roof, a passage's bridge, a culvert, an abutment, a
bridgehead's plaza). The passes run in the order of GROUND_PASSES, each a function of a Ctx returning the new ground;
the cells each one changed are counted in the build's report ("ground passes: ..."). The two of phase "decks" need the
bridge decks (their cells and levels), which voxelize.py knows only after the buildings: they run there, on the ground
the "terrain" passes left, before anything stands on it.

All thresholds are in T. The shared pieces: dsm_low (the surface model's low end per cell: the deck or the road, not
the cars or railings on it), carriageway_mask, way_ends (a set of ways' end nodes: tunnel portals, bridge ends).

Four of the passes are one idea -- the terrain model dropped under a structure; lift to the street or the surface model
-- for four ways to tell the structure: a short road tunnel under streets (tunnel), a passage under a street on a
short bridge (passage), a carriageway the laser saw no ground under (sag), a bridge's end (bridgehead). The sag lift
needs data/laser.npz (its ground returns); without it, it does nothing. The sag lift does not subsume the other two
(the terrain passes over the fixtures with and without them, 2026-11-22): without the tunnel lift 48 cells of the
b85 fixture stay up to 3 m lower (project col -1012..-978, row 435..486); without the passage lift 27-120 cells per
fixture (haissengasse: the B 8 over the Donauradweg; gaissa, kachlet, altstadt) stay up to 4 m
lower. So all four stay.

None of them lifts in the corridor a railway or a carriageway keeps under a bridge (under_bridge, the first after the
terrain's own two: ctx.corridor). Which pass changed which cell: data/debug/ground_passes.npz (changed_bits).

Two passes are not lifts: under_deck takes the terrain model's guess out from under a mapped bridge (before the lifts:
they read the ground beside a deck), and grade, the last on the terrain, makes each carriageway's and each track's
voxels one surface along its line (after the lifts: its profile is the ground they left under the line). After it
pitches levels every sports ground, and airfield the airfields' strips.
"""
import numpy as np
from scipy import ndimage
from shapely.geometry import Point
from shapely.strtree import STRtree

from lines import TRACKS
from ways import MAIN_ROADS, ROADS, layer_of, level_of, num, on_bridge, underground, way_width

T = dict(
    # walls: the terrain's drop within a cell's neighbours that makes a wall (m); the share of it within 3 x 3 (else a
    # slope); a steep slope (rise per metre) smoothed over the hillside
    wall_drop=3, wall_share=0.65, steep=0.25,
    # tunnel: the longest short road tunnel (m); the street level from the surface ways this far past its footprint (m),
    # their spread at most (m); the footprint lifted when it lies this far under the street (m) (from 1 m where the
    # laser saw no ground: a deck), and on from it this far (m)
    tunnel_len=150, tunnel_clear=4, tunnel_spread=2, tunnel_depth=(1.5, 6), tunnel_reach=12,
    # passage: the band each side of the passage (m) the ways crossing it are lifted in, their ground this far past it
    # (m) on either side; lifted when this far under the line between (m); the surface model's low end from the
    # street's surface (m) and over the terrain model (m)
    pass_len=150, pass_band=8, pass_reach=4, pass_depth=(1, 6), pass_deck=(-1, 2), pass_over_dtm=0.4,
    # sag: the depth of a carriageway's trench under the surface model (m), the widest stretch (m), the rim taken with it
    # (m) from the depth (m), the surface model's spread over 3 x 3 (m), no lift within this of a tunnel's portal (m)
    sag_depth=(1, 7), sag_span=150, sag_side=6, sag_rim=0.4, sag_smooth=0.6, sag_portal=12,
    # open cut: a layer or level -1 way this far under the ground (m) this far to its sides (m), at least this long
    # (m); a minor road's line with ground returns on this share of its cells at least
    cut_depth=2, cut_side=(6, 24), cut_len=10, cut_open=0.6,
    # bridgehead: the ramp down from the deck (rise per metre), grown at most this far (m) from a bridge's end within
    # bh_seed (m); the terrain this far under the surface model (m), level within bh_flat over 3 x 3 (m); a piece of at
    # least bh_cells cells
    bh_grade=0.12, bh_reach=40, bh_seed=20, bh_depth=2, bh_flat=1.5, bh_cells=30,
    # under a bridge: the deck in the surface model within ub_deck (m) of its level at the crossing, at most ub_reach (m)
    # along the way each side of it; the line's ends ub_end (m) past it; a deck at least ub_gap (m) over the ground at
    # the crossing; cells up to ub_move (m) over the line lowered to it; the vehicle's clearance (m) over the line
    ub_deck=1.5, ub_reach=60, ub_end=3, ub_gap=2, ub_move=6, ub_clear=dict(rail=5, road=4),
    # under a deck: the ground the laser saw within ud_reach (m), the ud_k nearest of it; a bridge with air under this
    # share of it; lowered from ud_seed (m) too high, with what is ud_min (m) or more too high round that
    ud_reach=64, ud_k=16, ud_air=0.5, ud_seed=3, ud_min=1,
    # grade: a carriageway's line smoothed over gr_med (a median) and gr_mean (a mean) samples a metre apart; its cells
    # moved by gr_max (m) at most
    gr_med=5, gr_mean=9, gr_max=3,
    # a way's profile bent to meet a carriageway graded before it, faded out over this far (m); the strip beside a
    # carriageway at its level (m), the bank back to the terrain past it (m), a retaining wall instead where the
    # terrain stands this far off the street (m)
    gr_join=20, gr_side=2, gr_bank=4, gr_wall=2.5,
    # a track's line smoothed over these (a median, a mean; samples a metre apart): a railway climbs a few per mille,
    # and the windows of a street left the terrain model's metre steps in its ballast; the strip beside its bed (m)
    # at its level (between a yard's tracks)
    gr_rail_med=15, gr_rail_mean=31, gr_rail_side=1.5,
    # within bh_seed (m) of a bridge's end a line's sample this far (m) under the surface model's low end is no ground
    gr_end_dip=0.5,
    # pitches: the bank round a levelled pitch rises or falls 1 m per pitch_bank m, out to pitch_reach m at most;
    # pitches whose outlines lie within pitch_join m of each other and whose ground differs by under 1 m take one level
    pitch_bank=2, pitch_reach=12, pitch_join=1.5,
)
# the order the carriageways are graded in: at a junction the higher class keeps its level
GR_RANK = {"motorway": 8, "trunk": 7, "primary": 6, "secondary": 5, "tertiary": 4, "unclassified": 3, "residential": 3,
           "living_street": 2, "service": 1}
RAILS = ("rail", "light_rail", "tram", "narrow_gauge", "subway")


class Ctx:
    """what the passes read: the region's rasters and OSM (voxelize.py's names), and the ground they change (g)"""

    def __init__(self, **kw):
        self.__dict__.update(kw)
        self._low = {}

    def dsm_low(self, k=1, how="min"):
        """the surface model's lowest return per cell (m over BASE): a deck, not its cars or railings; over k x k
        cells, its minimum or median"""
        key = (k, how)
        if key not in self._low:
            lo = self.d4.min((1, 3)) - self.BASE if k == 1 else \
                (ndimage.minimum_filter if how == "min" else ndimage.median_filter)(self.dsm_low(), k)
            self._low[key] = lo
        return self._low[key]


def way_ends(osm, pred):
    """the end nodes (rounded to a millimetre) of the ways whose tags pass pred"""
    return {_node(p_) for _, t_, l_ in osm.lines if pred(t_) for p_ in (l_.coords[0], l_.coords[-1])}


def _node(p_):
    return round(p_[0], 3), round(p_[1], 3)


def on_ground(t):
    """a carriageway on the ground: a road class, not on a bridge nor underground (ways.underground: a tunnel, covered,
    a layer or a level below 0 ...; an open cut has its layer and level set to 0 by then). A level -1 ramp down to an
    underground car park had been graded by its own test (the layer's, not the level's) while the volume left it out:
    the ground beside it banked down into its trench, a fountain's basin by it stepped down with it"""
    return t.get("highway") in ROADS and t.get("bridge") in (None, "no") and not underground(t) and way_width(t) > 0


def on_track(t):
    """a track the viewer lays its rails on (lines.TRACKS: voxelize.py's beds), on the ground"""
    return t.get("railway") in TRACKS and not on_bridge(t) and not underground(t)


def carriageway_mask(ctx):
    """the carriageways on the ground (on_ground), their drawn width"""
    m = np.zeros((ctx.D, ctx.W), np.uint8)
    ctx.burn(m, [(l_.buffer(way_width(t_) / 2, cap_style="flat"), 1) for _, t_, l_ in ctx.osm.lines if on_ground(t_)])
    return m


# ---------------------------------------------------------------- phase "terrain"

def walls(ctx):
    """The terrain smoothed over 3 m, except at its walls: a box filter made every retaining wall (an underpass, a
    trench, a ramp's sides, a building pit, a deck's abutment) a 3 m ramp, and rounding cut the ramp into ragged 1-2 m
    stairs that zigzagged along the wall -- rubble along every sunken road. Where the terrain drops 3 m or more within
    a cell's neighbours, the cell takes the upper or the lower level around it (5 x 5, of the 3 x 3 median): the upper
    where the terrain smoothed over ~3 m stands above the middle of the two -- one clean contour along the wall (each
    cell deciding on its own sample flickered between the levels along a diagonal wall). Gentle slopes (embankments,
    the escarpment) stay smooth. Rounded to whole metres: the ground occupies z in [0, g)."""
    dtm, dtm_s, note = ctx.dtm, ctx.dtm_s, ctx.note
    med = ndimage.median_filter(dtm, 3)
    lo, hi = ndimage.minimum_filter(med, 5), ndimage.maximum_filter(med, 5)
    wall = (ndimage.maximum_filter(dtm, 3) - ndimage.minimum_filter(dtm, 3) >= T["wall_drop"]) & (hi - lo >= T["wall_drop"])
    # a steep natural slope is no wall: the hillsides under Oberhaus and Mariahilf climb 3 m within a few metres too,
    # and snapped to two levels they stood as cliffs of 4-8 m. A wall takes its whole drop within its 3 x 3 cells, a
    # slope (even 45 deg) spreads it: in 3 x 3 under 0.65 of the drop over 5 x 5 is a slope
    near = ndimage.maximum_filter(med, 3) - ndimage.minimum_filter(med, 3)
    wall &= near >= T["wall_share"] * (hi - lo)
    note("ground: wall cells snapped to their level:", int(wall.sum()))
    # on a slope the 1 m terrain's jitter (crowns' pits, boulders, a filtering seam) rounded to ragged contours: a
    # stair of 1 m steps that zigzagged up the hillside in pale specks. Where the ground is steep and no wall, smoothed
    # over ~4 m: even terraces along the contour lines
    gs = ndimage.gaussian_filter(dtm, 1.5)
    gy, gx = np.gradient(ndimage.gaussian_filter(dtm, 2.0))
    steep = ndimage.binary_dilation(np.hypot(gx, gy) > T["steep"], iterations=2) & ~ndimage.binary_dilation(wall, iterations=3)
    note("ground: steep cells smoothed over the hillside:", int(steep.sum()))
    gf = np.where(wall, np.where(ndimage.gaussian_filter(dtm, 1.5) >= (lo + hi) / 2, hi, lo), np.where(steep, gs, dtm_s))
    return np.round(gf - ctx.BASE).astype(np.int32)


def pits(ctx):
    """rounding a smooth slope leaves single cells 1 m under all eight neighbours (38.49 to 38, round 38.51 to 39): a
    dark hole in a pavement or a lawn every few metres; such a cell takes their level"""
    g = ctx.g.copy()
    pit = ndimage.minimum_filter(g, footprint=np.array([[1, 1, 1], [1, 0, 1], [1, 1, 1]])) - g == 1
    g[pit] += 1
    ctx.note("ground: rounding pits lifted:", int(pit.sum()))
    ctx.note(f"ground: BASE={ctx.BASE} m a.s.l., g range {g.min()}..{g.max()}")
    return g


def tunnel(ctx):
    """The street over a road tunnel: the terrain model's ground can sag metres over a short tunnel, and the trams and
    cars on it dipped into the cut. A short tunnelled carriageway (under 150 m) crossed by surface ways: the street
    level is where those ways stand 4 m clear of it on either side; its footprint lower than that by 1.5-6 m (1-6 m
    where the laser saw no ground under it), where the surface model sees the street over it, is lifted to it (or to
    the surface model, a deck over the street's ground)"""
    from shapely.ops import unary_union
    osm, g, D, W = ctx.osm, ctx.g.copy(), ctx.D, ctx.W
    # (a railway too: a road under the tracks on a structure OSM tags only as the road's tunnel, the terrain model
    # humped under the deck and the tracks on its slopes -- Stelzhamerstrasse at Auerbach, -1282, 1156)
    surf = [l_ for _, t_, l_ in osm.lines if (t_.get("highway") or t_.get("railway") in RAILS) and t_.get("tunnel") is None
            and layer_of(t_) >= 0]
    stree = STRtree(surf)
    n = 0
    tun = [l_.buffer((num(t_.get("lanes")) or 2) * 1.6 + 2, cap_style="flat") for _, t_, l_ in osm.lines
           if t_.get("tunnel") == "yes" and l_.length <= T["tunnel_len"]
           and (t_.get("highway") or "").replace("_link", "") in MAIN_ROADS]
    # a dual carriageway's two tunnels and the strip between them are one crossing
    tun = unary_union(tun).buffer(6).buffer(-6) if tun else None
    clear, (d0, d1), (k0, k1) = T["tunnel_clear"], T["tunnel_depth"], T["pass_deck"]
    # (a deck's level: the highest of the 3 x 3 medians round a cell, so that its edge, where the median straddles the
    # deck and the road under it, stands at the deck too and not a ledge a metre or two under it)
    deck_top = ndimage.maximum_filter(ctx.dsm_low(3, "median"), 3) if tun else None
    for foot in getattr(tun, "geoms", [tun] if tun else []):
        levels = []
        for k in stree.query(foot):
            sl = surf[k]
            x_ = sl.intersection(foot)
            if x_.is_empty or x_.length < 3:
                continue
            pr = [sl.project(Point(c_)) for g_ in getattr(x_, "geoms", [x_]) for c_ in g_.coords]
            for q in (sl.interpolate(max(min(pr) - clear, 0)), sl.interpolate(min(max(pr) + clear, sl.length))):
                if 0 <= q.y < D and 0 <= q.x < W and not foot.contains(q):
                    levels.append(int(g[int(q.y), int(q.x)]))
        if len(levels) < 2 or np.percentile(levels, 80) - np.percentile(levels, 20) > T["tunnel_spread"]:
            continue
        street = int(np.median(levels))
        # lifted where the surface model sees the street over it (its low end over 3 x 3 m within -1..+2 m of the
        # street): to the street, or where the laser saw no ground within 3 m (a deck) to the surface model, a metre
        # over the street's ground beside it on a railway's embankment, and from 1 m under it. Not the open approach
        # to a portal, whose road the surface model sees down at the tunnel's floor; nor up to a lawn's or
        # undergrowth's return over open ground (2 m pillars in the wood over the Pionierstrasse's tunnel, -2047,
        # 2529). And on from the footprint through such cells, tunnel_reach m at most: the terrain model's hump under
        # a railway's deck is wider than the road (its pavements), and the tracks beside the footprint had stepped
        # 2-5 m down off the lifted strip onto its slopes
        rr_, cc_ = ctx.cells_of(foot.buffer(T["tunnel_reach"]))
        if not len(rr_):
            continue
        r0, c0 = rr_.min(), cc_.min()
        win = np.zeros((rr_.max() - r0 + 1, cc_.max() - c0 + 1), bool)
        deck = ctx.dsm_low(3, "median")[rr_, cc_]
        # (the laser's pulses slant under a deck's edge to the ground: Auerbach's saw it 2 m in under its north edge)
        on_deck = np.zeros_like(win)
        if ctx.n_ground is not None:
            on_deck[rr_ - r0, cc_ - c0] = ctx.n_ground[rr_, cc_] == 0
        on_deck = ndimage.binary_dilation(on_deck, np.ones((3, 3), bool), iterations=3)[rr_ - r0, cc_ - c0]
        to = np.where(on_deck, np.maximum(street, np.round(deck_top[rr_, cc_])), street).astype(g.dtype)
        dep = to - g[rr_, cc_]
        cand = (deck - street >= k0) & (deck - street <= k1) & ((dep >= d0) | on_deck & (dep >= 1)) & (dep <= d1) \
            & ~ctx.corridor[rr_, cc_]
        win[rr_[cand] - r0, cc_[cand] - c0] = True
        seed = np.zeros_like(win)
        fr, fc = ctx.cells_of(foot)
        seed[fr - r0, fc - c0] = True
        low = ndimage.binary_propagation(seed & win, structure=np.ones((3, 3), bool), mask=win)[rr_ - r0, cc_ - c0]
        g[rr_[low], cc_[low]] = to[low]
        n += int(low.sum())
    ctx.note("ground over short road tunnels lifted to the street crossing them:", n)
    return g


def passage(ctx):
    """The street over a passage: a footway, cycleway or service road under a street carried over it on a short bridge,
    OSM mapping the passage (tunnel=yes) and the street on it as plain ground (the Donauradweg under the B 8 at the
    Haissengasse). The terrain model leaves the bridge out and spans its gap from portal to portal: a trench 2-4 m deep
    across the street, the width of the structure (~14 m), and underpass.py sank its corridor under the trench's floor.
    Each surface way crossing the passage within pass_band m of it (between its portals) is lifted, across the way's
    width, to the line between its ground pass_band + pass_reach m from the passage on either side, where the ground
    lies 1-6 m under that line and the surface model on it, over the terrain model (its lowest return within -1..+2 m
    of the street's surface and 0.4 m or more over the terrain: the deck it saw, or a car on it; not a wall's foot
    beside a way along the passage's band, open to the sky, nor a crown over a path across a wooded hill the passage
    is bored through, nor a hollow the terrain model sees too). A way whose ground does not climb over the passage --
    a path at the passage's own level -- lifts nothing"""
    import shapely
    osm, g, D, W, dtm = ctx.osm, ctx.g.copy(), ctx.D, ctx.W, ctx.dtm
    xing = [(t_, l_) for _, t_, l_ in osm.lines if (t_.get("highway") or t_.get("railway") in ("rail", "light_rail", "tram"))
            and t_.get("tunnel") in (None, "no") and t_.get("bridge") in (None, "no") and layer_of(t_) >= 0]
    xtree = STRtree([l_ for _, l_ in xing])
    dsm_lo = ctx.dsm_low()
    reach, (d0, d1), (k0, k1) = T["pass_reach"], T["pass_depth"], T["pass_deck"]
    n = 0
    for _, t_, l_ in osm.lines:
        hw_ = (t_.get("highway") or "").replace("_link", "")
        if t_.get("tunnel") != "yes" or not hw_ or l_.length > T["pass_len"] or hw_ in MAIN_ROADS:
            continue
        band = l_.buffer(T["pass_band"], cap_style="flat")
        for k in xtree.query(band):
            xt, sl = xing[k]
            x_ = sl.intersection(band)
            if x_.is_empty or x_.length < 3:
                continue
            pr = [sl.project(Point(c_)) for g_ in getattr(x_, "geoms", [x_]) for c_ in g_.coords]
            s0, s1 = min(pr) - reach, max(pr) + reach
            qa, qb = sl.interpolate(s0), sl.interpolate(s1)
            if s0 < 0 or s1 > sl.length or not all(0 <= q.y < D and 0 <= q.x < W for q in (qa, qb)):
                continue
            ga, gb = int(g[int(qa.y), int(qa.x)]), int(g[int(qb.y), int(qb.x)])
            corr = sl.buffer(max(way_width(xt), 2) / 2 + 1, cap_style="flat").intersection(band)
            rr_, cc_ = ctx.cells_of(corr, fallback=False)
            if not len(rr_):
                continue
            s_ = shapely.line_locate_point(sl, shapely.points(cc_ + 0.5, rr_ + 0.5))
            street = np.round(ga + (gb - ga) * np.clip((s_ - s0) / (s1 - s0), 0, 1)).astype(g.dtype)
            lo_ = dsm_lo[rr_, cc_] - (street - 0.5)
            low = (street - g[rr_, cc_] >= d0) & (street - g[rr_, cc_] <= d1) & (lo_ >= k0) & (lo_ <= k1) \
                & (dsm_lo[rr_, cc_] - (dtm[rr_, cc_] - ctx.BASE) >= T["pass_over_dtm"]) & ~ctx.corridor[rr_, cc_]
            g[rr_[low], cc_[low]] = street[low]
            n += int(low.sum())
    ctx.note("ground over passages lifted to the streets crossing them:", n)
    return g


def sag(ctx):
    """A carriageway on a structure no tag tells of: the terrain model leaves out what carries a road -- a culvert or a
    short bridge mapped as plain road (the B 85 by the Danube at project col 775, row 499: a trench 6 m deep and 40 m
    long), a junction on a deck over the ramp of a tunnel (-882, 667), an approach on its abutment's wedge before the
    mapped bridge (the B 8 at 914, 709), the street over a passage whose ways end on it (-1641, 599: the passage lift
    needs them to reach 12 m past it) -- and the road dipped with the terrain, 1-6 m, into a trench or a dent. Where the
    laser saw no ground under the road (no ground return in the cell: a deck, not a lawn or a forest floor under a
    crown) and the surface model's lowest return over 3 x 3 m is smooth and stands 1-7 m over the ground, the ground of
    a carriageway (not on a bridge or under one, not in a building, not by the river) is lifted to that return -- a
    stretch at a time (8-connected, 150 m across at most: region-local), where its rim meets carriageway the terrain
    model agrees with (the surface model within a metre of the ground) at the level it is lifted to (the median step
    there a metre at most: a canopy, a roof or a deck over the road stands metres over the road's ground at its rim).
    The surface it was lifted to is the caps' source there (ctx.src, data/surface.npz gsrc), not the terrain model
    under it. The pavements, the median and the verges beside such a stretch (6 m round it at most, through cells
    passing the same tests but for the carriageway) rise with it: no pit left along the road"""
    osm, g, D, W, note = ctx.osm, ctx.g, ctx.D, ctx.W, ctx.note
    if ctx.n_ground is None:
        note("no data/laser.npz: carriageways on untagged structures not lifted")
        return g
    (s0, s1), side = T["sag_depth"], T["sag_side"]
    _ng = ctx.n_ground
    _lo3 = ctx.dsm_low(3, "min")
    _smooth = ndimage.maximum_filter(_lo3, 3) - ndimage.minimum_filter(_lo3, 3) <= T["sag_smooth"]
    _cw = carriageway_mask(ctx)
    _over = np.zeros((D, W), np.uint8)
    # (under a bridge: its ways' width and a metre each side, not past their ends -- the approach up to a bridge's
    # first node is a carriageway like any other -- and its outline)
    ctx.burn(_over, [(l_.buffer(max(way_width(t_), 2) / 2 + 1, cap_style="flat"), 1) for _, t_, l_ in osm.lines
                     if t_.get("bridge") not in (None, "no") and (t_.get("highway") or t_.get("railway"))]
             + [(a_ if t_.get("man_made") == "bridge" else a_.buffer(1), 1) for _, _, t_, a_ in osm.areas
                if t_.get("man_made") == "bridge" or t_.get("building") or t_.get("building:part")])
    # nor a way going on from a tunnel's portal, within sag_portal m of it: it leaves the passage at the passage's
    # level, under the street's deck (the service road out of the passage 1205663780 under the St 2125 at -1642, 602
    # had been lifted 4 m onto the deck over its portal)
    portals = way_ends(osm, lambda t_: t_.get("tunnel") not in (None, "no") and t_.get("highway"))
    ctx.burn(_over, [(l_.buffer(max(way_width(t_), 2) / 2 + 1, cap_style="flat").intersection(Point(p_).buffer(T["sag_portal"])), 1)
                     for _, t_, l_ in osm.lines if t_.get("highway") and t_.get("tunnel") in (None, "no")
                     for p_ in (l_.coords[0], l_.coords[-1]) if _node(p_) in portals])
    _over[ctx.corridor] = 1  # (nor the corridor a way keeps under a bridge: under_bridge)
    _dep = _lo3 - g
    _riv = ctx.river_level(np.arange(D)[:, None], np.arange(W)[None, :]) - ctx.BASE
    _open = (_dep >= s0) & (_dep <= s1) & _smooth & (_ng == 0) & (_over == 0) & (g > _riv + 1)
    _cand = (_cw > 0) & _open
    _to = np.round(_lo3).astype(np.int32)
    _agree = (_cw > 0) & ~_cand & (np.abs(_dep) < 1)
    _nb = ndimage.grey_dilation(np.where(_agree, g, -10000), size=(3, 3))
    _lab, _n = ndimage.label(_cand, np.ones((3, 3), bool))
    n_c = 0
    _up = np.zeros((D, W), bool)
    for _i, _sl in enumerate(ndimage.find_objects(_lab)):
        _k = _lab[_sl] == _i + 1
        _e = _k & (_nb[_sl] > -5000)
        if _e.sum() < 2 or max(_sl[0].stop - _sl[0].start, _sl[1].stop - _sl[1].start) > T["sag_span"] \
                or np.median(np.abs(_to[_sl][_e] - _nb[_sl][_e])) > 1:
            continue
        _up[_sl] |= _k
        n_c += 1
    n_r = int(_up.sum())
    n_fill = 0
    if n_r:
        # round it (sag_side m) the surface model stands from half a metre over the ground: the stretch's rim, where
        # the ground rounds to the same metre but the terrain model lies 0.5-1 m under the road (the caps would dip
        # to it), and the pavements beside it
        _rim = (_dep >= T["sag_rim"]) & (_dep <= s1) & _smooth & (_ng == 0) & (_over == 0) & (g > _riv + 1)
        _up = ndimage.binary_dilation(_up, np.ones((3, 3), bool), iterations=side, mask=_rim | _up)
        # and the cells in it the surface model does not see (a crown over the road, a lorry): the level of the
        # nearest lifted cell (sag_side m at most), where the surface model stands at it or over it and the laser saw
        # no ground under it either -- no pit left in the road under a tree
        _d, (_ir, _ic) = ndimage.distance_transform_edt(~_up, return_indices=True)
        _f = np.where(_up, _to, _to[_ir, _ic])
        _hole = ~_up & (_d <= side) & (_f - g >= 1) & (_f - g <= s1) & (_lo3 >= _f - 0.5) & (_ng == 0) \
            & (_over == 0) & (g > _riv + 1)
        n_fill = int(_hole.sum())
        ctx.src[_hole] = _lo3[_ir, _ic][_hole]
        g = np.where(_hole, _f, g).astype(g.dtype)
    g = np.where(_up, np.maximum(g, _to), g).astype(g.dtype)
    ctx.src[_up] = _lo3[_up]
    note("carriageways on structures the terrain model left out: ground lifted to the surface model:", int(_up.sum()),
         "cells in", n_c, "stretches, of them on the carriageways", n_r, "; under crowns and lorries in them:", n_fill)
    return g


def open_cut(ctx):
    """A carriageway or a railway tagged a layer or a level down but with no tunnel is an open cut (a sunken expressway,
    a railway cutting, a ramp down to an underground car park): it had been left out as if underground, and the
    terrain model's trench along it stood unpaved, its contours stepping down in whatever the land round it was
    painted. Where the ground along it stands 2 m or more under the ground 6-24 m to its sides (a dual carriageway's
    cut is 30 m wide), it is drawn, graded and driven: its id in ctx.open_cut, and its layer and level set to 0 in the
    tags (every later test of voxelize.py, ways.underground included, sees a way on the ground). A minor road (a
    service road's ramp) also needs the laser to have seen the ground on most of its line: open to the sky, not a
    garage's aisle under a building. The ground is not changed"""
    g, (w0, w1), ng = ctx.g, T["cut_side"], ctx.n_ground
    for oid, t, line in ctx.osm.lines:
        hw = (t.get("highway") or "").replace("_link", "")
        if not (t.get("highway") in ROADS or t.get("railway") == "rail"):
            continue
        if (layer_of(t) >= 0 and level_of(t) >= 0) or t.get("tunnel") not in (None, "no") \
                or t.get("covered") not in (None, "no") or t.get("location") == "underground" \
                or t.get("indoor") == "yes" or line.length < T["cut_len"]:
            continue
        minor = hw not in MAIN_ROADS and t.get("railway") != "rail"
        rr_, cc_ = ctx.cells_of(line.buffer(1.5, cap_style="flat"))
        sr, sc = ctx.cells_of(line.buffer(w1, cap_style="flat").difference(line.buffer(w0, cap_style="flat")))
        # (a ramp's trench deepens along it: its deep end, not its middle)
        if not (len(rr_) and len(sr) and np.percentile(g[sr, sc], 85) - np.percentile(g[rr_, cc_], 15 if minor else 50)
                >= T["cut_depth"]):
            continue
        if minor and (ng is None or (ng[rr_, cc_] > 0).mean() < T["cut_open"]):
            continue
        ctx.open_cut.add(oid)
        t["layer"] = "0"
        if level_of(t) < 0:
            t["level"] = "0"
    ctx.note("open cuts (a layer or level below 0, no tunnel) drawn:", len(ctx.open_cut))
    return g


def bed(t):
    """("rail" | "road", the half width of its bed in m) of a railway or a carriageway on the ground, else None"""
    if t.get("railway") in RAILS:
        return "rail", 1.4 if t.get("railway") == "tram" else 1.9
    if t.get("highway") in ROADS and way_width(t):
        return "road", way_width(t) / 2
    return None


def crossings(osm):
    """(id, tags, line, crossing point's distance along the line) of every railway and carriageway on the ground that
    a bridge way (a road, path or track on a bridge) crosses over: the lines cross with no node there in common"""
    surf = [(oid, t_, l_) for oid, t_, l_ in osm.lines if bed(t_) and t_.get("bridge") in (None, "no")
            and t_.get("man_made") != "bridge" and not underground(t_)]
    br = [l_ for _, t_, l_ in osm.lines if t_.get("bridge") not in (None, "no") and (t_.get("highway") or t_.get("railway"))]
    tree = STRtree(br)
    out = []
    for oid, t_, l_ in surf:
        nodes = {_node(p_) for p_ in l_.coords}
        for k in sorted(tree.query(l_, predicate="intersects")):
            x_ = l_.intersection(br[k])
            for p_ in getattr(x_, "geoms", [x_]):
                if p_.geom_type == "Point" and _node(p_.coords[0]) not in nodes:
                    out.append((oid, t_, l_, l_.project(p_)))
    return sorted(out, key=lambda c_: (c_[0], round(c_[3], 3)))


def under_bridge(ctx):
    """What passes under a bridge stays open. The terrain model leaves the bridge out and spans its gap between the
    embankments: the ground under a deck stands too high, and its edges beside the drawn way (OSM draws a deck
    narrower than it is) looked like an embankment to the lifts -- the bridgehead lift raised a strip at the deck's
    level across the Rottalbahn under the B 12. Every railway and carriageway on the ground that
    a bridge way crosses over keeps a clear corridor at its own level: from ub_end m before the deck to ub_end m after
    it (the deck: the surface model at the deck's level at the crossing, and the laser seeing no ground under it, along
    the way), its bed's width and a metre each side, its level the line between its ground at the two ends. The cells
    in it up to ub_move m over the line, or up to the deck's level under it, are lowered to it (the terrain model
    interpolated too high under the deck, or kept the deck itself: the B 12 rose 9 m over 15 m onto the primary_link's
    deck it passes under, 3515, 4012 on the map, a road onto a railway bridge's at 6368, 4945); a
    dip under it stays (a road dropping under a bridge for its clearance: filled, it humped by 1-2 m under the A 3 at
    Schalding, -5160, -1735), and no later pass lifts in it (ctx.corridor: the tunnel, passage, sag and bridgehead lifts
    and the bridge ways' skip it -- the sag lift had raised a road under the rail bridge by the station, -1930, 960, to
    the deck, its stretch across the Ilztalbahn under it). Runs before the lifts, on the terrain model's ground. The
    deck's extent along the way is told by the laser, not by the terrain model's ground under it (that may be the deck);
    without the laser, by a gap of ub_gap m under it. A deck under ub_gap m over the way's ground past its ends (the
    way is at the deck's level: on the same embankment), or a way that ends under the deck, keeps its ground; so does
    a layer -1 way (open_cut runs later).
    ctx.corridors: (id, kind, line, s0, s1) of each, for the build's check (voxelize.py: under_bridge in the report);
    ctx.corridor_clear: the vehicle's clearance (m) over each corridor cell, 0 off them (deck_underside)"""
    import shapely
    from shapely.ops import substring
    g, D, W = ctx.g.copy(), ctx.D, ctx.W
    lo, lo3 = ctx.dsm_low(), ctx.dsm_low(3, "median")
    ng = ctx.n_ground
    ctx.corridor = np.zeros((D, W), bool)
    ctx.corridor_clear = np.zeros((D, W), np.int32)
    ctx.corridors = []
    n_cells = n_low = n_skip = 0

    def at(a, q):
        return a[min(max(int(q.y), 0), D - 1), min(max(int(q.x), 0), W - 1)]

    for oid, t_, l_, sx in crossings(ctx.osm):
        kind, half = bed(t_)
        px = l_.interpolate(sx)
        if not (0 <= px.y < D and 0 <= px.x < W):
            continue
        deck = float(at(lo3, px))
        if ng is None and deck - at(g, px) < T["ub_gap"]:
            n_skip += 1
            continue
        # the deck along the way: each metre from the crossing on, while the surface model stays at the deck's level
        # and the laser sees no ground under it (without the laser: the terrain model's span ub_gap m under it)
        ends = []
        for sgn in (-1, 1):
            s, last = sx, sx
            while abs(s - sx) < T["ub_reach"]:
                s += sgn
                if not 0 <= s <= l_.length:
                    last = None
                    break
                q = l_.interpolate(s)
                if not (0 <= q.y < D and 0 <= q.x < W):
                    last = None
                    break
                if abs(at(lo, q) - deck) > T["ub_deck"] or (at(ng, q) > 0 if ng is not None
                                                             else deck - at(g, q) < T["ub_gap"]):
                    break
                last = s
            ends.append(None if last is None else last + sgn * T["ub_end"])
        s0, s1 = ends
        if s0 is None or s1 is None or s0 < 0 or s1 > l_.length:
            n_skip += 1
            continue
        qa, qb = l_.interpolate(s0), l_.interpolate(s1)
        if not all(0 <= q.y < D and 0 <= q.x < W for q in (qa, qb)):
            continue
        ga, gb = int(at(g, qa)), int(at(g, qb))
        if deck - max(ga, gb) < T["ub_gap"]:  # (the way at the deck's level: beside it, or on it untagged)
            n_skip += 1
            continue
        rr_, cc_ = ctx.cells_of(substring(l_, s0, s1).buffer(half + 1, cap_style="flat"), fallback=False)
        if not len(rr_):
            continue
        f_ = np.clip((shapely.line_locate_point(l_, shapely.points(cc_ + 0.5, rr_ + 0.5)) - s0) / (s1 - s0), 0, 1)
        line = np.round(ga + (gb - ga) * f_).astype(g.dtype)
        mv = (g[rr_, cc_] > line) & ((g[rr_, cc_] - line <= T["ub_move"]) | (g[rr_, cc_] <= deck + T["ub_deck"]))
        n_cells += int(mv.sum())
        g[rr_[mv], cc_[mv]] = line[mv]
        ctx.corridor[rr_, cc_] = True
        ctx.corridor_clear[rr_, cc_] = np.maximum(ctx.corridor_clear[rr_, cc_], T["ub_clear"][kind])
        n_low += int(deck - max(ga, gb) < T["ub_clear"][kind])
        ctx.corridors.append((oid, kind, l_, s0, s1))
    ctx.note("ways under bridges kept open: corridors", len(ctx.corridors), "cells lowered to their line", n_cells,
             "; decks lower than the vehicle's clearance over the line", n_low, "; crossings left (no gap, or the way ends "
             "under the deck)", n_skip)
    return g


def deck_underside(zt, g, clear):
    """The lowest voxel of a deck's slab, two voxels under its top zt (the first free voxel over it), or one where two
    would leave a way under it (clear: its vehicle's clearance in m, 0 where none passes) less than that over its
    ground g. The surface model's deck stands as low as it saw it, the slab's lower voxel is ours: it had left 2.5 m
    over the road under the B 12's deck at 4073, 3226 on the map, and the cars' roof scraped it."""
    return np.where((clear > 0) & (zt - 2 - g < clear), zt - 1, zt - 2)


def deck_samples(h, ok, rise=0.15, tol=1.0, win=15):
    """Which of a bridge way's deck samples h (one per metre; ok: the usable ones) are the deck: those at most tol m
    over a cone rising rise m per metre each way from the low quarter of the usable samples within win m (a deck climbs
    no steeper than a ramp). What stands higher is something on or over it: tree crowns over a footbridge's end the
    vegetation mask missed lifted the Ilzsteg's deck 25 m into them (2691, -49), a through truss's top chords stood
    11 m over the Inn bridge's rails. A lone low sample (a gap in the railing) lowers nothing: the low quarter needs a
    quarter of the window to agree."""
    k = np.flatnonzero(ok)
    keep = np.zeros(len(h), bool)
    if len(k) < 2 or not np.isfinite(rise):
        keep[k] = True
        return keep
    hv = h[k]
    lo = np.array([np.percentile(hv[(k >= k[i] - win // 2) & (k <= k[i] + win // 2)], 25) for i in range(len(k))])
    env, d = lo.copy(), np.diff(k) * rise
    for i in range(1, len(k)):
        env[i] = min(env[i], env[i - 1] + d[i - 1])
    for i in range(len(k) - 2, -1, -1):
        env[i] = min(env[i], env[i + 1] + d[i])
    keep[k] = hv <= env + tol
    return keep


def truss_spans(raw, deck, high=4.0, run=20, gap=5):
    """The stretches of a railway bridge way where the surface model stands high m or more over its deck for run m or
    more (gaps up to gap m: the truss's portals and panels the laser saw through), as (first metre, last metre, the
    truss's height over the deck in whole metres): a through truss, whose top is all the surface model sees of it
    (raw: the way's samples per metre, NaN where unusable; deck: its deck's level per metre)"""
    with np.errstate(invalid="ignore"):
        up = np.nan_to_num(raw - deck, nan=-np.inf) >= high
    up = ndimage.binary_closing(np.pad(up, gap), np.ones(gap, bool))[gap:-gap] if up.any() else up
    out = []
    lab, n = ndimage.label(up)
    for k in range(1, n + 1):
        i = np.flatnonzero(lab == k)
        if i[-1] - i[0] + 1 >= run:
            d = (raw - deck)[i]
            with np.errstate(invalid="ignore"):
                out.append((float(i[0]), float(i[-1]), int(round(np.median(d[d >= high])))))
    return out


def bridge_mask(ctx):
    """the cells of the bridges as OSM draws them: the bridge ways' width and a metre each side, the bridges' outlines"""
    m = np.zeros((ctx.D, ctx.W), np.uint8)
    ctx.burn(m, [(l_.buffer(max(way_width(t_), 2) / 2 + 1, cap_style="flat"), 1) for _, t_, l_ in ctx.osm.lines
                 if t_.get("bridge") not in (None, "no") and (t_.get("highway") or t_.get("railway"))]
             + [(a_, 1) for _, _, t_, a_ in ctx.osm.areas if t_.get("man_made") == "bridge"])
    return m > 0


def under_deck(ctx):
    """The ground under a bridge is what the laser saw round it, not the terrain model's guess. The laser does not
    reach under a deck, and the terrain model fills the gap between whatever it has at the rim: at a wide deck's end
    it ran a ramp from the abutment's top (the street at the deck's level) down to the ground at the far rim -- a hill
    under the Schanzlbrücke's junction (1257, 627) where a car park lies flat, 9 m high at the abutment. Each cell of
    a mapped bridge with no ground return takes the level of the nearest ground the laser saw (ud_k cells within
    ud_reach m, weighted by 1 / d^2) that lies ub_gap m or more under the deck over the cell: the abutment's top and the
    street on it are not under the bridge. Lowered only (a river's bed, a road dipping under the bridge stay), where the
    terrain stands ud_seed m or more over that level and round it down to ud_min m; never in a corridor (under_bridge
    set its line), nor to the rivers' level or from it (a bank, a bed, a weir under its walkway: the water takes its
    level from that ground). A bridge is one with air under it in the terrain model as it is (ub_gap m under the deck, over
    ud_air of its cells): a dam's crest or a causeway mapped as a bridge keeps its body. ctx.lowered: the cells
    lowered, for the decks over them (voxelize.py)"""
    from scipy.spatial import cKDTree
    g, D, W, ng = ctx.g, ctx.D, ctx.W, ctx.n_ground
    ctx.lowered = np.zeros((D, W), bool)
    if ng is None:
        ctx.note("no data/laser.npz: the ground under the bridges left as the terrain model has it")
        return g
    under = bridge_mask(ctx) & (ng == 0)
    lo3 = ctx.dsm_low(3, "median")
    gap, R = T["ub_gap"], T["ud_reach"]
    lab, n = ndimage.label(under, np.ones((3, 3), bool))
    if n:
        air = ndimage.mean((lo3 - g >= gap).astype(np.float64), lab, np.arange(1, n + 1))
        under &= np.isin(lab, 1 + np.nonzero(air >= T["ud_air"])[0])
    seen = (ng > 0) & ~under & ndimage.binary_dilation(under, iterations=R)
    sr, sc = np.nonzero(seen)
    ur, uc = np.nonzero(under)
    fill = np.full((D, W), np.inf)
    if len(sr) and len(ur):
        sg = g[sr, sc]
        lv = np.floor(lo3[ur, uc] - gap).astype(np.int64)  # (the highest ground that is under the deck over the cell)
        for L in np.unique(lv):
            s_ = np.nonzero(sg <= L)[0]
            u_ = np.nonzero(lv == L)[0]
            if not len(s_):
                continue
            # (ties by the cells' order and distances to a micrometre, as voxelize._knn: cKDTree's own order among
            # equal distances and a distance's last bits follow the region)
            k = min(T["ud_k"] + 6, len(s_))
            d_, i_ = cKDTree(np.column_stack([sc[s_], sr[s_]])).query(np.column_stack([uc[u_], ur[u_]]), k=k,
                                                                     distance_upper_bound=R)
            d_, i_ = np.round(d_.reshape(len(u_), k), 6), i_.reshape(len(u_), k)
            o = np.lexsort((i_, d_), axis=-1)[:, :T["ud_k"]]
            d_, i_ = np.take_along_axis(d_, o, -1), np.minimum(np.take_along_axis(i_, o, -1), len(s_) - 1)
            w_ = np.where(np.isfinite(d_), 1 / np.maximum(d_, 0.5) ** 2, 0.0)
            ok = w_.sum(1) > 0
            fill[ur[u_[ok]], uc[u_[ok]]] = (sg[s_][i_[ok]] * w_[ok]).sum(1) / w_[ok].sum(1)
    riv = ctx.river_level(np.arange(D)[:, None], np.arange(W)[None, :]) - ctx.BASE
    to = np.where(np.isfinite(fill), np.maximum(np.round(fill), np.ceil(riv + 2)), g).astype(g.dtype)
    high = under & ~ctx.corridor & (g > riv + 1) & (g - to >= T["ud_min"])
    low = ndimage.binary_propagation(high & (g - to >= T["ud_seed"]), structure=np.ones((3, 3), bool), mask=high)
    # not a slit: the bridge's outline a cell into the abutment's face was a trench 1 m wide up the embankment (what the
    # opening shaves off a piece's rim comes back)
    wide = ndimage.binary_opening(low, np.ones((3, 3), bool))
    low &= ndimage.binary_dilation(wide, np.ones((3, 3), bool))
    ctx.lowered = low
    ctx.note("ground under bridges the laser did not see: cells of mapped bridges with no ground return", int(under.sum()),
             "; lowered to the ground seen round them", int(low.sum()),
             f"(by {int((g - to)[low].max()) if low.any() else 0} m at most)")
    return np.where(low, to, g).astype(g.dtype)


def grade(ctx):
    """A carriageway is one made surface: level across its width, smooth along its line, and the ground beside it
    shaped to it. Drawn at its width along OSM's line it took the terrain model cell by cell -- where the line runs a
    metre or two beside the road, or the road is narrower than drawn, its outer cells stood on the embankment's slope
    or in the bank (the B 85 at 627, 550: the outer lane 3 m down the slope in stairs along the road), and a scar or a
    dent of the model was a pit in the road. Each carriageway on the ground (carriageway_mask's ways) takes its line's
    profile: the ground under the line every metre (as the passes before left it, to the centimetre where the terrain
    model over 3 x 3 m rounds to it), a median over gr_med and a mean over gr_mean of them (the windows shrink towards
    a way's ends), but none within a metre of a bridge's outline: at a bridge's end the line's last node is over the
    terrain model under the deck, and as the end's own level it pulled the road's last metres down a metre and more
    (pits of 0.7 m before the Gaißabrücke, 1366, 430 on the map), nor within bh_seed m of a bridge's end where it lies
    gr_end_dip m or more under the surface model -- such samples take their level from the line's samples off it.

    Junctions: the ways are graded in the order of their class (a main road first, GR_RANK), and a way whose line runs
    over a carriageway graded before it, at that one's level within a metre, is bent to meet it there, faded out over
    gr_join m (each way smoothed on its own met the other at a seam a few decimetres high across the junction: a riser
    under one wheel and a tilt). A cell of its width keeps the level of the first way that took it.

    Left as it is: a cell more than gr_max m off the profile (something the line does not know: a wall the drawn width
    hangs over, a road beside it on another level), one two lines give levels a metre apart (carriageways crossing or
    side by side at two levels), one in a building, in a bridge's outline or a corridor under one, within sag_portal m
    of a tunnel's portal (the mouth of a passage under the street, in the street's drawn width) or at the rivers' level.

    Beside it (gr_side m past its edge: the sidewalk's or the shoulder's strip) the ground takes the nearest graded
    cell's level, and over gr_bank m past that it runs back to the terrain on a smooth bank; where the terrain stands
    more than gr_wall m off the street, a retaining wall a metre past the strip instead (the drop or the rise whole,
    not a steep slope of stairs). Not under a building, a bridge, a railway, a pool or another carriageway.

    A track on the ground (on_track) the same, after the streets (a level crossing is the street's), the longest
    first, over longer windows (gr_rail_med, gr_rail_mean): left on the terrain model rounded cell by cell, a yard on
    ground at x.5 m was a patchwork of two levels and its rails stepped a metre up and down (the Passau yard by
    -469, 1051). The gr_rail_side m beside its bed (the ballast between a yard's tracks) take its level; no bank.

    The made levels are the caps' source there (ctx.rsrc, data/surface.npz rsrc; the voxels: them rounded): what is
    drawn and driven is the made street, not the terrain model's cross-slope under it."""
    import shapely
    osm, g, D, W = ctx.osm, ctx.g, ctx.D, ctx.W
    # (a way's end takes its node's sample as it is: where the passes set the ground off the terrain model -- a wall's
    # foot snapped to its level -- the model's own height there moved a tunnel's portal a metre)
    h0 = np.where(np.isfinite(ctx.src), ctx.src, np.where(np.abs(g - (ctx.dtm_s - ctx.BASE)) <= 0.5, ctx.dtm_s - ctx.BASE, g))
    bm = bridge_mask(ctx)
    off_bridge = ~ndimage.binary_dilation(bm, np.ones((3, 3), bool))
    # (the terrain model drops with a bridge often metres before the way's end node, under the abutment or the last
    # metres of the embankment the surface model still sees: as samples they pulled a track's level 3 m down under
    # the deck's end before the Steinbachbruecke, -1988, 758, and the trains ran in under the deck). Only on the way
    # that ends there: one passing under the deck by its end has the deck in the surface model over it, and its samples
    # under it dropped, the street Voglau (7445, 3584) was graded 2 m under the ground its cells beside the deck keep
    bridge_ends = way_ends(osm, lambda t_: on_bridge(t_) and (t_.get("highway") or t_.get("railway")))
    dip = ctx.dsm_low(5, "median") - h0 >= T["gr_end_dip"]
    to, lo, hi = np.full((D, W), np.nan), np.full((D, W), np.inf), np.full((D, W), -np.inf)

    def smooth(h, size, fn):
        out = h.copy()
        for i in range(len(h)):
            k = min(size // 2, i, len(h) - 1 - i)
            out[i] = fn(h[i - k:i + k + 1])
        return out

    def rank(t_):
        hw_ = t_.get("highway", "")
        return GR_RANK.get(hw_.replace("_link", ""), 0) * 2 - hw_.endswith("_link")

    # (the tracks after the streets: a level crossing is the street's; the longest track first, a siding meets it)
    ways_ = sorted(((o_, t_, l_) for o_, t_, l_ in osm.lines if on_ground(t_) and l_.length >= 2),
                   key=lambda w_: (-rank(w_[1]), w_[0])) \
        + sorted(((o_, t_, l_) for o_, t_, l_ in osm.lines if on_track(t_) and l_.length >= 2),
                 key=lambda w_: (-w_[2].length, w_[0]))
    track = np.zeros((D, W), bool)  # the cells a track's bed gave their level
    n_bent = n_tracks = 0
    for _, t_, l_ in ways_:
        rail = on_track(t_)
        med, mean = (T["gr_rail_med"], T["gr_rail_mean"]) if rail else (T["gr_med"], T["gr_mean"])
        rr_, cc_ = ctx.cells_of(l_.buffer(bed(t_)[1] if rail else way_width(t_) / 2, cap_style="flat"),
                                fallback=False)
        if not len(rr_):
            continue
        n = int(np.ceil(l_.length)) + 1
        s = np.linspace(0, l_.length, n)
        q = shapely.get_coordinates(shapely.line_interpolate_point(l_, s))
        inside = (q[:, 0] >= 0) & (q[:, 0] < W) & (q[:, 1] >= 0) & (q[:, 1] < D)
        if inside.sum() < 2:
            continue
        # (a way running off the map and back: each stretch on it smoothed on its own)
        h = np.full(n, np.nan)
        cut = np.flatnonzero(np.diff(np.concatenate([[False], inside, [False]]).astype(np.int8)))
        for i0, i1 in zip(cut[::2], cut[1::2]):
            r_, c_ = q[i0:i1, 1].astype(int), q[i0:i1, 0].astype(int)
            hs, use = h0[r_, c_], off_bridge[r_, c_]
            for e_ in (l_.coords[0], l_.coords[-1]):
                if _node(e_) in bridge_ends:
                    use = use & ~(dip[r_, c_] & (np.hypot(*(q[i0:i1] - e_).T) <= T["bh_seed"]))
            if use.any() and not use.all():
                k_ = np.arange(len(hs))
                hs = np.where(use, hs, np.interp(k_, k_[use], hs[use]))
            h[i0:i1] = smooth(smooth(hs, med, np.median), mean, lambda a_: a_.sum() / len(a_))
        # where the line runs over a carriageway graded before (a junction), that one's level: the difference there,
        # faded out along this line over gr_join m (the nearest such sample's)
        ri_, ci_ = np.clip(q[:, 1].astype(int), 0, D - 1), np.clip(q[:, 0].astype(int), 0, W - 1)
        other = np.where(inside, to[ri_, ci_], np.nan)
        with np.errstate(invalid="ignore"):
            pin = np.isfinite(other) & np.isfinite(h) & (np.abs(other - h) <= 1)
        if pin.any():
            k_ = np.flatnonzero(pin)
            near_ = np.abs(np.arange(n)[:, None] - k_[None, :])
            j_ = near_.argmin(1)
            f_ = np.clip(1 - near_[np.arange(n), j_] / T["gr_join"], 0, 1)
            h = h + (other - h)[k_][j_] * f_ * f_ * (3 - 2 * f_)
            n_bent += 1
        p = shapely.points(cc_ + 0.5, rr_ + 0.5)
        good = np.isfinite(h) & inside
        if good.sum() < 2:
            continue
        v = np.interp(shapely.line_locate_point(l_, p), s[good], h[good])
        lo[rr_, cc_], hi[rr_, cc_] = np.minimum(lo[rr_, cc_], v), np.maximum(hi[rr_, cc_], v)
        free = ~np.isfinite(to[rr_, cc_])
        to[rr_[free], cc_[free]] = v[free]
        track[rr_[free], cc_[free]] = rail
        n_tracks += rail
    keep = np.zeros((D, W), np.uint8)
    ctx.burn(keep, [(a_, 1) for _, _, t_, a_ in osm.areas if t_.get("building") or t_.get("building:part")]
             + [(Point(p_).buffer(T["sag_portal"]), 1) for p_ in sorted(way_ends(
                 osm, lambda t_: t_.get("tunnel") not in (None, "no") and t_.get("highway")))])
    riv = ctx.river_level(np.arange(D)[:, None], np.arange(W)[None, :]) - ctx.BASE
    with np.errstate(invalid="ignore"):
        ok = np.isfinite(to) & (keep == 0) & ~bm & ~ctx.corridor & (g > riv + 1) & (hi - lo <= 1) \
            & (np.abs(np.round(to) - g) <= T["gr_max"])
    out = np.where(ok, np.round(np.where(ok, to, 0)), g).astype(g.dtype)
    rsrc = np.where(ok, to, np.nan)
    # the strip and the bank beside the carriageways: each cell by the nearest graded cell's level
    side, bank = T["gr_side"], T["gr_bank"]
    pool = np.zeros((D, W), np.uint8)
    ctx.burn(pool, [(a_, 1) for _, _, t_, a_ in osm.areas if t_.get("natural") == "water" or "water" in t_])
    apart = np.zeros((D, W), np.uint8)
    ctx.burn(apart, [(l_.buffer(3), 1) for _, t_, l_ in osm.lines if t_.get("railway") in RAILS])
    # (nor a pool's ground: a fountain's basin beside a ramp's trench had stepped down into it, its water in terraces)
    apart |= pool
    road = ok & ~track
    if road.any():
        dist, (ir, ic) = ndimage.distance_transform_edt(~road, return_indices=True)
        e = dist - 0.5  # (m past the carriageway's edge, near enough: from the nearest graded cell's middle)
        with np.errstate(invalid="ignore"):
            band = (dist > 0) & (e <= side + bank) & ~np.isfinite(to) & (keep == 0) & ~bm & ~ctx.corridor \
                & (apart == 0) & (g > riv + 1)
        pv = to[ir, ic]
        dz = h0 - pv
        f = np.clip((e - side) / bank, 0, 1)
        wall = np.abs(dz) > T["gr_wall"]
        tgt = np.where(wall, np.where(e <= side + 1, pv, h0), pv + dz * f * f * (3 - 2 * f))
        with np.errstate(invalid="ignore"):
            band &= np.isfinite(tgt) & ~(wall & (e > side + 1)) & (np.abs(tgt - h0) <= T["gr_max"])
        out = np.where(band, np.round(np.where(band, tgt, 0)), out).astype(g.dtype)
        rsrc = np.where(band, tgt, rsrc)
    else:
        band = wall = e = np.zeros((D, W), bool)
    # beside a track's bed (the ballast between a yard's tracks): its level, so the yard is one surface, not the
    # terrain model's metre steps between level beds
    strip = np.zeros((D, W), bool)
    if (ok & track).any():
        dist, (ir, ic) = ndimage.distance_transform_edt(~(ok & track), return_indices=True)
        tv = to[ir, ic]
        with np.errstate(invalid="ignore"):
            strip = (dist > 0) & (dist - 0.5 <= T["gr_rail_side"]) & ~np.isfinite(to) & ~band & (keep == 0) & ~bm \
                & ~ctx.corridor & (pool == 0) & (g > riv + 1) & (np.abs(tv - h0) <= T["gr_max"])
        out = np.where(strip, np.round(np.where(strip, tv, 0)), out).astype(g.dtype)
        rsrc = np.where(strip, tv, rsrc)
    ctx.rsrc = rsrc.astype(np.float32)
    ctx.note("carriageways graded to their lines' profiles:", int(ok.sum()), "cells, of them moved",
             int((out[ok] != g[ok]).sum()), "; left as they are:", int((np.isfinite(to) & ~ok).sum()),
             "; ways bent to meet a junction:", n_bent, "; beside them shaped:", int(band.sum()), "cells, moved",
             int((out[band] != g[band]).sum()), "; of them a wall's foot or top:", int((band & wall).sum()),
             "; tracks graded:", n_tracks, "ways,", int((ok & track).sum()), "cells, of them moved",
             int((out[ok & track] != g[ok & track]).sum()), "; beside them:", int(strip.sum()), "cells")
    return out


# ---------------------------------------------------------------- phase "decks"

def bridgehead(ctx):
    """The ground at a bridgehead lifted to the surface the terrain model dropped with the bridge. The DGM1 leaves out
    bridges, and with them often the last metres of the approach, an abutment, or the plaza over a road that dives under
    the bridgehead (the Schanzlbrücke's north end over the B 12's covered stretch): the ground there lay 7 m under the
    deck, and the junction beside it was a crater -- the carriageway falling into a pit between the deck and the
    approach. Such a cell is open ground (no building, water, deck or tree crown) next to the deck, whose terrain stands
    2 m or more under the surface model, and the surface model there is level and at the deck's height or on a ramp
    down from it (12 % at most, within bh_reach metres of the deck): it is lifted to the surface model's level
    (an embankment, its exposed sides masonry). A road or path that really passes under the bridge is open to the
    sky beside the deck: the surface model sees it down at the ground, and it stays. Grown out from the deck cell by
    cell through such cells only (a max-plus dilation: no ties, the same in every region)."""
    from ways import HW, underground
    osm, g, deck, zt_, D, W = ctx.osm, ctx.g, ctx.deck, ctx.zt, ctx.D, ctx.W
    dmin = ctx.dsm_low(5, "median")  # the surface model's low end per cell, over 5 m (no cars)
    flat = ndimage.maximum_filter(dmin, 3) - ndimage.minimum_filter(dmin, 3) <= T["bh_flat"]  # a road's surface, not a crown
    # a way at the ground that does not come off a bridge (no node shared with a bridge way's end) passes under the
    # bridge or the structure beside it -- the tracks under a building site's deck by the station -- and stays open
    ends = way_ends(osm, lambda t_: ctx.on_bridge(t_) and (t_.get("highway") or t_.get("railway")))
    ground = [(t_, l_) for _, t_, l_ in osm.lines if (t_.get("highway") or t_.get("railway") in (
        "rail", "tram", "light_rail", "subway", "narrow_gauge")) and not ctx.on_bridge(t_) and not underground(t_)]
    under = np.zeros((D, W), np.uint8)
    ctx.burn(under, [(l_.buffer((num(t_.get("width")) or HW.get((t_.get("highway") or "").replace("_link", ""), 0)
                                 or (3.8 if t_.get("railway") else 2)) / 2 + 1), 1) for t_, l_ in ground
                     if not ends & {_node(p_) for p_ in l_.coords}])
    # and the railway's land (its tracks and platforms under a footbridge)
    ctx.burn(under, [(g_, 1) for _, _, t_, g_ in osm.areas if t_.get("landuse") == "railway" or t_.get("railway") == "platform"])
    # grown from the deck at a bridge's end only: within bh_seed m of a bridge way's end that a way on the ground goes
    # on from (not along a footbridge's span over a station's tracks and the building site beside it)
    open_ends = ends & {_node(p_) for _, l_ in ground for p_ in l_.coords}
    seed = np.zeros((D, W), np.uint8)
    ctx.burn(seed, [(Point(p_).buffer(T["bh_seed"]), 1) for p_ in sorted(open_ends)])
    # nor the banks: over the water the surface model is a smooth sheet metres up (the Ilz under its bridges), and
    # ground within 2 m of the rivers' level is their bank or bed
    near_water = ndimage.binary_dilation(ctx.water, iterations=4) | (g <= ctx.river_lv - ctx.BASE + 2)
    # nor the corridor a way keeps under a bridge (under_bridge): the test above is the way's, not the crossing's -- a
    # way that comes off some other bridge far away (the Rottalbahn, off its bridge east of the B 12) had no protection
    under[ctx.corridor] = 1
    # nor the ground under a deck (under_deck): the surface model over it is the deck's
    under[ctx.lowered] = 1
    cand = ~deck & ~ctx.bmask & ~near_water & ~ctx.veg & flat & (dmin - g >= T["bh_depth"]) & (under == 0)
    # (and the ground lifted to the surface model already, ctx.src: still part of the piece it lies in -- else the
    # piece round it shrank under the opening and the size below and fell back to the trench, 3 m under the road)
    cand |= np.isfinite(ctx.src) & ~deck & ~ctx.bmask & ~near_water & (under == 0)
    NEG = np.float32(-1e4)
    src = deck & (seed > 0)
    cone = np.where(src, zt_, NEG).astype(np.float32)  # the highest a cell may stand: the deck less 12 % per metre
    top = cone.copy()  # the deck level it comes from
    st = -T["bh_grade"] * np.array([[2 ** 0.5, 1, 2 ** 0.5], [1, 0, 1], [2 ** 0.5, 1, 2 ** 0.5]], np.float32)
    acc = np.zeros((D, W), bool)
    for _ in range(T["bh_reach"]):
        c2 = ndimage.grey_dilation(cone, structure=st, mode="constant", cval=NEG)
        t2 = ndimage.grey_dilation(top, size=(3, 3), mode="constant", cval=NEG)
        ok = cand & (c2 > NEG / 2) & (dmin >= c2 - 1.5) & (dmin <= t2 + 1.0)
        new = ok & ~acc
        if not new.any():
            break
        acc |= ok
        cone = np.where(src, cone, np.where(ok, c2, NEG)).astype(np.float32)
        top = np.where(src, top, np.where(ok, t2, NEG)).astype(np.float32)
    # not a sliver along a deck's edge (the surface model's deck smeared a cell or two over the bank beside it, or
    # over the road under a viaduct): a soil curtain hung from the deck's edge to the ground; nor a wedge by an
    # abutment over the bank falling away beside it. A piece 3 m wide and of bh_cells cells or more: an approach, a
    # plaza (the cells the opening shaved off a piece's rim come back: no notches of pit at its edge)
    acc0, acc = acc, ndimage.binary_opening(acc, np.ones((3, 3), bool))
    lab, n = ndimage.label(acc, np.ones((3, 3), bool))
    if n:
        acc &= np.isin(lab, np.nonzero(ndimage.sum(acc, lab, np.arange(1, n + 1)) >= T["bh_cells"])[0] + 1)
    acc |= acc0 & ndimage.binary_dilation(acc, np.ones((3, 3), bool), iterations=2)
    return np.where(acc, np.maximum(g, np.round(np.minimum(dmin, top))), g).astype(np.int32)


def bridge_way(ctx):
    """A bridge way drawn on the ground under its level (up to 2 m: ctx.bw) stands on ground lifted to it: the terrain
    model drops with the bridge round an abutment (its pits 2-6 m deep along the edge of a short bridge's outline), and
    the way's cells had kept that ground -- holes of 1-2 m in the carriageway beside the deck, deeper than the sloped
    caps reach (caps.CLAMP): the primary_link bridge (OSM way 121880279) off the B 12 west of the Schanzlbrücke"""
    lift = ctx.bw & (ctx.zt > ctx.g) & ~ctx.corridor
    ctx.note("bridge ways on the ground: ground lifted to their level:", int(lift.sum()), "cells")
    return np.where(lift, ctx.zt, ctx.g).astype(np.int32)


# the order they run in: (name, phase, pass)
# a sport whose ground is shaped on purpose (a rock or a wall to climb, a BMX or motocross course, a slope): its pitch
# keeps the terrain
SHAPED_SPORTS = {"climbing", "bmx", "motocross", "skiing", "toboggan", "mtb"}


def levelled_pitch(t):
    """whether an OSM area is a sports ground built level (a pitch, a court, a running track) that pitches() levels:
    on the ground (not under it, under a roof, on a roof or a deck), no building, no shaped sport"""
    return t.get("leisure") in ("pitch", "track") and not underground(t) and layer_of(t) <= 0 \
        and not (t.get("building") or t.get("building:part")) and t.get("location") not in ("roof", "rooftop") \
        and not {s_.strip() for s_ in t.get("sport", "").split(";")} & SHAPED_SPORTS


def pitches(ctx):
    """A pitch is level: on the terrain model rounded cell by cell, a football pitch on ground at x.5 m was a patchwork
    of two levels with metre steps across it (OSM way 79515285 at -484, 308), and one on a gentle slope a terrace of
    them. Each pitch (levelled_pitch) takes one level, the median of the terrain model under it (cut and fill about
    even; the terrain model, not the ground the passes before left: the same in every region), and the ground round it
    runs back to the terrain on a bank (pitch_bank, out to pitch_reach m). Pitches that overlap (a running track round
    its field) or touch at about the same level (a row of courts) are one ground with one level. Left as it is: a
    carriageway, a track's bed, a building, a pool, a bridge or the corridor under one, the rivers' level; and the bank
    does not reach into what grade made (a street's strip and bank). The level is the caps' source on the pitch
    (ctx.rsrc); the levelled cells and their level are kept (ctx.pitch_lab, ctx.pitch_level) for the check on the
    finished ground (voxelize.py's pitches counter). After grade (a pitch's level wins over a street's verge, not over
    the street), before airfield."""
    import shapely
    from shapely.geometry import Polygon, box
    osm, g, D, W = ctx.osm, ctx.g, ctx.D, ctx.W
    win = box(0, 0, W, D)
    sel = sorted((o_, a_) for o_, _, t_, a_ in osm.areas if levelled_pitch(t_) and a_.intersects(win))
    ctx.pitch_lab, ctx.pitch_level = np.zeros((D, W), np.int32), np.zeros(1, np.int32)
    if not sel:
        return g
    h = ctx.dtm - ctx.BASE
    cells = [ctx.cells_of(a_) for _, a_ in sel]
    med = [float(np.median(h[rr_, cc_])) if len(rr_) else np.nan for rr_, cc_ in cells]
    filled = [shapely.union_all([Polygon(p_.exterior) for p_ in getattr(a_, "geoms", [a_])]) for _, a_ in sel]
    parent = list(range(len(sel)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    tree = STRtree(filled)
    for i, f_ in enumerate(filled):
        for j in sorted(int(j_) for j_ in tree.query(f_, predicate="dwithin", distance=T["pitch_join"])):
            if j > i and (f_.intersection(filled[j]).area > 1 or abs(med[i] - med[j]) < 1):
                parent[root(j)] = root(i)
    groups = sorted({root(i) for i in range(len(sel))})
    gid = {r_: k + 1 for k, r_ in enumerate(groups)}
    lab = np.zeros((D, W), np.int32)
    for i, (rr_, cc_) in enumerate(cells):
        lab[rr_, cc_] = gid[root(i)]
    have = np.unique(lab[lab > 0])
    level = np.zeros(len(groups) + 1, np.int32)
    level[have] = np.round(ndimage.median(h, lab, have)).astype(np.int32)
    keep = np.zeros((D, W), np.uint8)
    ctx.burn(keep, [(a_, 1) for _, _, t_, a_ in osm.areas if t_.get("building") or t_.get("building:part")
                    or t_.get("natural") == "water" or "water" in t_]
             + [(l_.buffer(bed(t_)[1], cap_style="flat"), 1) for _, t_, l_ in osm.lines if on_track(t_) and bed(t_)])
    riv = ctx.river_level(np.arange(D)[:, None], np.arange(W)[None, :]) - ctx.BASE
    hard = (keep > 0) | (carriageway_mask(ctx) > 0) | bridge_mask(ctx) | ctx.corridor | (g <= riv + 1)
    inside = (lab > 0) & ~hard
    lab[~inside] = 0
    out = g.copy()
    out[inside] = level[lab[inside]]
    # the bank: from the nearest levelled cell's level, a metre of height per pitch_bank m, back to the ground as it is
    d, (ir, ic) = ndimage.distance_transform_edt(~inside, return_indices=True)
    pv = level[lab[ir, ic]]
    reach = np.floor(d / T["pitch_bank"]).astype(np.int32)
    bank = ~inside & (d <= T["pitch_reach"]) & ~hard & ~np.isfinite(ctx.rsrc)
    out[bank] = (pv + np.clip(g - pv, -reach, reach))[bank]
    ctx.rsrc = np.where(inside, level[lab], ctx.rsrc).astype(np.float32)
    ctx.pitch_lab, ctx.pitch_level = lab, level
    ctx.note("pitches levelled:", len(sel), "in", len(have), "grounds,", int(inside.sum()), "cells, of them moved",
             int((out[inside] != g[inside]).sum()), "; the bank round them moved", int((out[bank] != g[bank]).sum()),
             "cells")
    return out.astype(g.dtype)


def airfield(ctx):
    """the airfields' strips and aprons levelled, the ground round them sloped back (scripts/airfields.py); last on the
    terrain: a road the bank meets keeps the level grade gave it only outside the bank"""
    import airfields
    return airfields.level(ctx)


GROUND_PASSES = [
    ("walls", "terrain", walls),
    ("pits", "terrain", pits),
    ("under_bridge", "terrain", under_bridge),
    ("under_deck", "terrain", under_deck),
    ("tunnel", "terrain", tunnel),
    ("passage", "terrain", passage),
    ("sag", "terrain", sag),
    ("open_cut", "terrain", open_cut),
    ("grade", "terrain", grade),
    ("pitches", "terrain", pitches),
    ("airfield", "terrain", airfield),
    ("bridgehead", "decks", bridgehead),
    ("bridge_way", "decks", bridge_way),
]


def run(ctx, phase):
    """the passes of phase in their order, on ctx.g; the cells each changed in ctx.changed (the first: the cells it
    set off the terrain model rounded), counted in ctx.counts and noted"""
    for name, ph, fn in GROUND_PASSES:
        if ph != phase:
            continue
        g0 = getattr(ctx, "g", None)
        if g0 is None:
            g0 = np.round(ctx.dtm - ctx.BASE).astype(np.int32)
        ctx.g = fn(ctx)
        ctx.changed[name] = ctx.g != g0
        ctx.counts[name] = int(ctx.changed[name].sum())
    ctx.note(f"ground passes ({phase}), cells changed:", ", ".join(f"{n} {ctx.counts[n]}" for n, ph, _ in GROUND_PASSES
                                                                if ph == phase))
    return ctx.g


def changed_bits(ctx):
    """which pass changed each cell: bit k for GROUND_PASSES[k] (uint16), for data/debug/ground_passes.npz -- "who
    lifted this cell" is a lookup there (its `names` in bit order)"""
    bits = np.zeros((ctx.D, ctx.W), np.uint16)
    for k, (name, _, _) in enumerate(GROUND_PASSES):
        if name in ctx.changed:
            bits |= ctx.changed[name].astype(np.uint16) << k
    return bits


def _test():
    """under_deck and grade on synthetic ground (BASE 0): a wide deck whose abutment's top the terrain model ran down
    under it as a ramp; a dam's crest mapped as a bridge; a viaduct along a hillside; a bridge over a river's bed; a
    road drawn over an embankment's edge, with a pit in it and a house on its edge; a road down a slope that falls
    across it too, in two ways."""
    import types

    import rasterio.features
    from affine import Affine
    from shapely.geometry import LineString, box

    from ways import cells

    def ctx_of(dtm, top, ng, lines=(), areas=()):
        D, W = dtm.shape

        def burn(target, shapes):
            shapes = [(s_, int(v_)) for s_, v_ in shapes if not s_.is_empty]
            if shapes:
                m = rasterio.features.rasterize(shapes, out_shape=(D, W), transform=Affine.identity(), fill=0, dtype=np.uint16)
                target[m > 0] = m[m > 0]
        c = Ctx(D=D, W=W, BASE=0, dtm=dtm, dtm_s=dtm, d4=np.repeat(np.repeat(top, 2, 0), 2, 1).reshape(D, 2, W, 2), n_ground=ng,
                osm=types.SimpleNamespace(lines=list(lines), areas=list(areas)), note=lambda *a: None, burn=burn,
                cells_of=lambda geom, all_touched=False, fallback=True: cells(geom, D, W, all_touched, fallback),
                river_level=lambda r, c_: np.full((D, W), -100.0), src=np.full((D, W), np.nan, np.float32),
                corridor=np.zeros((D, W), bool), open_cut=set())
        c.g = np.round(dtm).astype(np.int32)
        return c

    ok = True

    def check(name, cond, detail=""):
        nonlocal ok
        ok &= bool(cond)
        print(f"{'PASS' if cond else 'FAIL'} {name}{': ' + str(detail) if not cond else ''}")

    bridge = lambda x0, y0, x1, y1: (1, "way", {"man_made": "bridge"}, box(x0, y0, x1, y1))  # noqa: E731
    rows = np.arange(200, dtype=np.float64)[:, None] * np.ones((1, 200))

    # the deck 17 m up from row 40 to its abutment at row 100 (60 m wide, the abutment's top 40 m of it), over ground
    # at 8 m; the terrain model: a ramp under the deck from the abutment's top down to the ground 40 m on
    dtm = np.full((200, 200), 8.0)
    dtm[100:140, 60:100] = 17
    dtm[60:100, 60:100] = np.clip(8 + 9 * (rows[60:100, 60:100] - 60) / 40, 8, 17)
    deck = np.zeros((200, 200), bool)
    deck[40:100, 50:110] = True
    c = ctx_of(dtm, np.where(deck, 17.0, dtm), np.where(deck, 0, 5), areas=[bridge(50, 40, 110, 100)])
    g = under_deck(c)
    check("the ramp the terrain model ran under a deck from its abutment's top is gone: the ground the laser saw round it",
          g[deck].max() <= 9 and c.lowered[90, 80], (int(g[deck].max()), int(g[90, 80])))
    check("the abutment and the street on it stand", (g[100:140, 60:100] == 17).all() and not c.lowered[~deck].any())

    # a dam: its crest mapped as a bridge, no ground return on it, no air under it
    dtm = np.full((200, 200), 8.0)
    dtm[90:100, 20:180] = 15
    deck = np.zeros((200, 200), bool)
    deck[90:100, 20:180] = True
    c = ctx_of(dtm, dtm, np.where(deck, 0, 5), areas=[bridge(20, 90, 180, 100)])
    check("a dam's crest mapped as a bridge keeps its body", (under_deck(c) == c.g).all())

    # a viaduct 10 m wide up a hillside of 15 %, its deck from 11 m over the ground to 2 m
    dtm = 8 + 0.15 * np.clip(rows - 60, 0, 60)
    deck = np.zeros((200, 200), bool)
    deck[60:120, 95:105] = True
    c = ctx_of(dtm, np.where(deck, 19.0, dtm), np.where(deck, 0, 5), areas=[bridge(95, 60, 105, 120)])
    check("a hillside under a viaduct stays the hillside", (under_deck(c) == c.g).all(),
          int((c.g - under_deck(c)).max()))

    # a bridge over a river: the bed at 2 m between banks at 8 m, no ground return on the water either
    dtm = np.full((200, 200), 8.0)
    dtm[70:130] = 2
    deck = np.zeros((200, 200), bool)
    deck[60:140, 95:105] = True
    c = ctx_of(dtm, np.where(deck, 14.0, dtm), np.where(deck | (dtm < 5), 0, 5), areas=[bridge(95, 60, 105, 140)])
    check("a river's bed under its bridge stays", (under_deck(c) == c.g).all())

    # a road along an embankment's edge: level at 12 m to row 60, then down 1 m per metre to 4 m; drawn 6.2 m wide
    # along y = 59.5, its outer cells on the slope; a pit in it; a house on its edge
    dtm = np.clip(12 - (rows - 59), 4, 12)
    dtm[58, 100] = 10
    road = {"highway": "primary", "lanes": "2"}
    c = ctx_of(dtm, dtm, np.full((200, 200), 5), lines=[(1, road, LineString([(10, 59.5), (190, 59.5)]))],
               areas=[(2, "way", {"building": "yes"}, box(150, 60, 160, 66))])
    g0, g = c.g.copy(), grade(c)
    check("a carriageway drawn over an embankment's edge is level across its width, a pit in it gone",
          (g[57:63, 12:148] == 12).all(), np.unique(g[57:63, 12:148]).tolist())
    check("the embankment's slope beside it (falling further than gr_max) and the house on its edge stay as they were",
          (g[63:] == g0[63:]).all() and (g[60:66, 150:160] == g0[60:66, 150:160]).all())
    check("... the made level the caps' source on the carriageway, not the terrain model",
          np.allclose(c.rsrc[57:63, 20:140], 12, atol=0.01) and np.isnan(c.rsrc[63:, 20:140]).all())

    # the same with a drop of 2.8 m beside the road: a strip at its level, then a retaining wall (no bank)
    dtm = np.where(rows < 64.5, 12.0, 9.2)
    c = ctx_of(dtm, dtm, np.full((200, 200), 5), lines=[(1, road, LineString([(10, 59.5), (190, 59.5)]))])
    g0, g = c.g.copy(), grade(c)
    check("a drop of 2.8 m beside a road: a strip at its level, a retaining wall a metre past it, the ground below kept",
          (g[63:66, 20:180] == 12).all() and (g[67:, 20:180] == 9).all(), np.unique(g[63:70, 20:180]).tolist())

    # a road on a hillside falling 1.5 m across 8 m beside it: a bank, not a wall; no stair in the strip
    dtm = 10 + 0.18 * np.clip(rows - 59, -50, 50)
    c = ctx_of(dtm, dtm, np.full((200, 200), 5), lines=[(1, road, LineString([(10, 59.5), (190, 59.5)]))])
    g0, g = c.g.copy(), grade(c)
    st = c.rsrc[56:69, 100]
    check("a road across a hillside: level, a strip at its level, then a bank back to the hillside that never steps "
          "back up", np.isfinite(st).all() and (np.diff(st[6:]) >= -1e-6).all() and np.ptp(st[1:9]) < 0.01
          and abs(st[-1] - dtm[68, 100]) < 0.15, np.round(st, 2).tolist())

    # a side street meeting a main road at a T, on ground falling across the main road
    dtm = 20 - 0.12 * (np.arange(200, dtype=np.float64)[None, :] * np.ones((200, 1)) - 100)
    c = ctx_of(dtm, dtm, np.full((200, 200), 5), lines=[
        (1, {"highway": "secondary"}, LineString([(100.5, 10), (100.5, 190)])),
        (2, {"highway": "residential"}, LineString([(100.5, 100.5), (170, 100.5)]))])
    g = grade(c)
    row = c.rsrc[100, 96:115]
    check("a side street meets the main road at the main road's level, the main road level across (no seam, no tilt "
          "across the junction: steps no larger than the side street's own grade)", np.abs(np.diff(row)).max() < 0.2 and np.ptp(c.rsrc[90:110, 97:104]) < 0.01,
          np.round(row, 2).tolist())

    # a road down a slope of 10 % that falls 20 % across it too, in two ways meeting at row 100
    cols = np.arange(200, dtype=np.float64)[None, :] * np.ones((200, 1))
    dtm = 40 - 0.1 * rows + 0.2 * (cols - 100)
    c = ctx_of(dtm, dtm, np.full((200, 200), 5), lines=[(1, road, LineString([(100.5, 10), (100.5, 100)])),
                                                         (2, road, LineString([(100.5, 100), (100.5, 190)]))])
    g = grade(c)
    way = g[12:188, 98:104]
    check("a carriageway on a slope falling across it is level across",
          (way == way[:, :1]).all(), int((way.max(1) - way.min(1)).max()))
    check("... and keeps its grade along its line, through the node its two ways meet at",
          np.abs(way[:, 0] - dtm[12:188, 100]).max() <= 0.6, float(np.abs(way[:, 0] - dtm[12:188, 100]).max()))

    # two carriageways side by side on two levels, a wall between them under both drawn widths; and a tunnel's portal in
    # a street's width
    dtm = np.where(cols < 101, 16.0, 14.0)
    dtm[:, 110:] = 13
    c = ctx_of(dtm, dtm, np.full((200, 200), 5), lines=[
        (1, road, LineString([(98, 10), (98, 190)])), (2, road, LineString([(102, 10), (102, 190)])),
        (3, road, LineString([(108.5, 10), (108.5, 190)])),
        (4, {"highway": "service", "tunnel": "yes"}, LineString([(112, 100), (140, 100)]))])
    g = grade(c)
    check("carriageways side by side on two levels keep the wall between them", (g[12:188, :106] == c.g[12:188, :106]).all())
    check("a carriageway hanging over a drop a metre deep takes it up, but not at a tunnel's portal in its width",
          (g[12:80, 110] == 14).all() and (g[95:105, 110] == 13).all(), (int(g[50, 110]), int(g[100, 110])))

    # a road at 12 m ending at a bridge's end (x 100), the terrain model under the deck at 4 m
    dtm = np.where(cols < 100, 12.0, 4.0)
    c = ctx_of(dtm, np.where(cols < 100, 12.0, 13.0), np.where(cols < 100, 5, 0), lines=[
        (1, road, LineString([(10, 100.5), (100, 100.5)])),
        (2, {"highway": "primary", "bridge": "yes", "layer": "1"}, LineString([(100, 100.5), (190, 100.5)]))])
    g = grade(c)
    check("a carriageway graded up to a bridge's end keeps its level there, not the terrain model's under the deck",
          (g[97:104, 12:100] == 12).all(), np.unique(g[97:104, 12:100]).tolist())

    # a footbridge's deck 50 m long climbing from 10 to 11 m, tree crowns at 30 m over its last 13 m, one sample 3 m low
    # (a gap in its railing) mid-span; a railway bridge 200 m long at 16 m whose surface model sees a truss's top at
    # 27 m from 80 to 178 m, the laser through its panels every 12 m; a ramp climbing 8 % keeps every sample
    x = np.arange(50.0)
    h = 10 + x / 50
    h[37:], h[20] = 30.0, h[20] - 3
    keep = deck_samples(h, np.ones(50, bool))
    check("crowns over a footbridge's end are no deck; its own samples and a lone low one stay",
          not keep[37:].any() and keep[:37].all(), np.flatnonzero(~keep).tolist())
    x = np.arange(201.0)
    h = np.where((x >= 80) & (x <= 178) & (x % 12 != 0), 27.0, 16.0)
    keep = deck_samples(h, np.ones(201, bool))
    tr = truss_spans(np.where(np.isfinite(h), h, np.nan), np.full(201, 16.0))
    check("a through truss's top over a railway bridge is no deck, and is its truss: 80 to 178 m, 11 m high",
          not keep[(x >= 80) & (x <= 178) & (x % 12 != 0)].any() and keep[(x < 80) | (x > 178)].all()
          and tr == [(80.0, 178.0, 11)], tr)
    check("a ramp climbing 8 % keeps all its samples", deck_samples(5 + 0.08 * x, np.ones(201, bool)).all())
    check("a railway bridge with no truss has none", truss_spans(16 + np.sin(x / 9), np.full(201, 16.0)) == [])

    # a track on an embankment at 12 m up to a bridge's end (x 100), the terrain model falling to 4 m over its last
    # 12 m (the abutment it dropped with the bridge; the surface model sees the embankment), the deck 13 m beyond
    dtm = np.where(cols < 88, 12.0, np.clip(12 - 8 * (cols - 88) / 12, 4, 12))
    c = ctx_of(dtm, np.where(cols < 100, 12.0, 13.0), np.where(cols < 88, 5, 0), lines=[
        (1, {"railway": "rail"}, LineString([(10, 100.5), (100, 100.5)])),
        (2, {"railway": "rail", "bridge": "yes", "layer": "1"}, LineString([(100, 100.5), (190, 100.5)]))])
    grade(c)
    lv = c.rsrc[100, 12:100]
    fin = np.isfinite(lv)
    check("a track graded up to a bridge's end where the terrain model dropped before it keeps the embankment's level "
          "to the end, not pulled down under the deck (the cells it leaves are the bridgehead's to lift)",
          fin[:80].all() and (np.round(lv[fin]) == 12).all() and np.nanmax(np.abs(lv - 12)) < 0.3
          and (dtm[100, 12:100][~fin] < 9).all(), np.round(lv[60:], 2).tolist())

    # a street at 12 m passing 3 m off a railway bridge's end (the deck at 18 m reaching over it), its ground rising to
    # 13.6 m under the deck for 16 m (synthetic): the street keeps its own ground there, as the cells beside it do
    dtm = np.where((cols >= 92) & (cols < 108) & (rows >= 96) & (rows < 106), 13.6, 12.0)
    c = ctx_of(dtm, np.where((cols >= 90) & (cols < 110) & (rows < 102), 18.0, dtm), np.full((200, 200), 5), lines=[
        (1, {"highway": "residential"}, LineString([(10, 100.5), (190, 100.5)])),
        (2, {"railway": "rail", "bridge": "yes", "layer": "1"}, LineString([(100, 0), (100, 97.5)]))])
    g = grade(c)
    check("a street passing by a bridge's end keeps its own ground's level there, not one from beyond the deck",
          (g[100, 96:104] == 14).all(), g[100, 88:112].tolist())

    # a road on the ground at 8 m under a bridge 12 m wide whose deck (17 m) the terrain model kept as ground
    dtm = np.full((200, 200), 8.0)
    dtm[60:140, 95:107] = 17
    c = ctx_of(dtm, dtm, np.where(dtm > 8, 0, 5), lines=[
        (1, road, LineString([(10, 100.5), (190, 100.5)])),
        (2, {"highway": "primary", "bridge": "yes", "layer": "1"}, LineString([(101, 50), (101, 150)]))])
    g = under_bridge(c)
    check("a road under a bridge the terrain model kept as ground passes under it at its own level",
          (g[98:104, 90:112] == 8).all() and (g[70, 95:107] == 17).all(), np.unique(g[98:104, 90:112]).tolist())

    # the same road under a deck whose top is 5 m over it: its slab leaves the road's clearance where it can
    dtm[60:140, 95:107] = 13
    c = ctx_of(dtm, dtm, np.where(dtm > 8, 0, 5), lines=c.osm.lines)
    g = under_bridge(c)
    lo = deck_underside(np.full((200, 200), 13), g, c.corridor_clear)
    check("a deck over a road under it leaves the road's clearance under its slab, the full slab elsewhere",
          (lo[98:104, 95:107] - g[98:104, 95:107] >= T["ub_clear"]["road"]).all() and (lo[70, 95:107] == 11).all(),
          np.unique(lo[98:104, 95:107] - g[98:104, 95:107]).tolist())

    # a ramp down to an underground car park, mapped level -1 (no tunnel): from a square at 20 m down 3 m along 30 m in
    # a trench 5 m wide, its end at the garage's portal; a fountain's basin along its side; and the garage's aisle,
    # level -1 too, under the square (the laser sees the square's ground over it)
    dtm = np.full((200, 200), 20.0)
    dtm[97:103, 60:90] = 20 - 3 * (cols[97:103, 60:90] - 60) / 30
    ramp = {"highway": "service", "level": "-1", "incline": "down"}
    aisle = {"highway": "service", "service": "parking_aisle", "level": "-1"}
    basin = (5, "way", {"natural": "water", "water": "basin"}, box(60, 103, 90, 106))
    c = ctx_of(dtm, dtm, np.full((200, 200), 5), lines=[(1, ramp, LineString([(55, 100), (90, 100)])),
                                                         (2, aisle, LineString([(90, 100), (140, 100)]))],
               areas=[basin])
    open_cut(c)
    g0 = c.g.copy()
    g = grade(c)
    check("a ramp down to a car park, mapped a level down but open to the sky, is drawn and graded (an open cut); the "
          "garage's aisle under the square stays underground", c.open_cut == {1} and not underground(ramp)
          and underground(aisle) and np.isfinite(c.rsrc[99:102, 62:88]).all()
          and np.isnan(c.rsrc[99:102, 100:140]).all(),
          (sorted(c.open_cut), ramp))
    check("... a pool beside it keeps its ground (no bank stepping down into the trench)",
          (g[103:106, 60:90] == g0[103:106, 60:90]).all(), int(np.abs(g[103:106, 60:90] - g0[103:106, 60:90]).max()))
    # the same ramp under a building's roof: the laser saw no ground on it; not an open cut, not graded
    c = ctx_of(dtm, dtm, np.where(np.abs(rows - 100) < 4, 0, 5),
               lines=[(1, {"highway": "service", "level": "-1"}, LineString([(55, 100), (90, 100)]))])
    open_cut(c)
    g0 = c.g.copy()
    check("a minor road a level down that the laser saw no ground on stays underground, and its trench as it was",
          not c.open_cut and (grade(c) == g0).all() and np.isnan(c.rsrc).all())

    # a yard of three tracks 4.5 m apart rising 0.3 % over a terrain model at x.5 m with a few decimetres of noise
    # (synthetic): rounded cell by cell it was a patchwork of two levels, the rails stepping up and down a metre
    cols = np.arange(200, dtype=np.float64)[None, :] * np.ones((200, 1))
    dtm = 14.5 + 0.003 * (cols - 100) + np.random.default_rng(7).uniform(-0.25, 0.25, (200, 200))
    yard = [(k, {"railway": "rail"}, LineString([(10, y), (190, y)])) for k, y in ((1, 90.5), (2, 95.0), (3, 99.5))]
    c = ctx_of(dtm, dtm, np.full((200, 200), 5), lines=yard,
               areas=[(9, "way", {"landuse": "railway"}, box(5, 86, 195, 104))])
    g = grade(c)
    steps = [int((np.diff(g[r, 20:180]) != 0).sum()) for r in (90, 95, 99)]
    rise = np.abs(np.diff(c.rsrc[[90, 95, 99], 20:180], axis=1))
    check("a yard's tracks are graded along their lines: each steps a metre at most once over 160 m, its made level "
          "smooth, the ballast between them at their level", max(steps) <= 1 and np.nanmax(rise) <= 0.02
          and (g[88:102, 20:180].max(0) - g[88:102, 20:180].min(0) <= 1).all(), (steps, float(np.nanmax(rise))))

    # pitches on a slope of 4 % across, the terrain model at x.5 m with a few decimetres of noise (synthetic): a football
    # pitch turned 20 degrees inside a running track (a ring round it), two courts side by side, a street past the
    # courts, a climbing rock mapped as a pitch
    from shapely import affinity
    dtm = 14.5 + 0.04 * (rows - 100) + np.random.default_rng(3).uniform(-0.3, 0.3, (200, 200))
    field = affinity.rotate(box(40, 70, 110, 115), 20)
    ring = field.buffer(6).difference(field)
    courts = [box(130, 60, 148, 96), box(148, 60, 166, 96)]
    rock = box(130, 150, 140, 160)
    dtm[150:160, 130:140] += 4 * (cols[150:160, 130:140] - 130) / 10
    c = ctx_of(dtm, dtm, np.full((200, 200), 5),
               lines=[(1, {"highway": "residential"}, LineString([(120, 100.5), (190, 100.5)]))],
               areas=[(11, "way", {"leisure": "pitch", "sport": "soccer"}, field),
                      (12, "way", {"leisure": "track", "sport": "running"}, ring),
                      (13, "way", {"leisure": "pitch", "sport": "tennis"}, courts[0]),
                      (14, "way", {"leisure": "pitch", "sport": "tennis"}, courts[1]),
                      (15, "way", {"leisure": "pitch", "sport": "climbing"}, rock)])
    c.g = grade(c)
    g0, road = c.g.copy(), carriageway_mask(c) > 0
    g = pitches(c)

    def ground_of(*geoms):
        rr_, cc_ = np.concatenate([np.array(cells(x_, 200, 200, False, True)) for x_ in geoms], axis=1)
        keep_ = ~road[rr_, cc_]
        return g[rr_[keep_], cc_[keep_]]
    one = ground_of(field, ring)
    check("a football pitch and the running track round it on a slope are one level ground (the median of the terrain "
          "under them)", np.ptp(one) == 0 and abs(int(one[0]) - np.median(dtm[cells(field.buffer(6), 200, 200)])) <= 1,
          np.unique(np.round(dtm[cells(field, 200, 200)])).tolist())
    check("two courts side by side are one level ground", np.ptp(ground_of(*courts)) == 0,
          np.unique(ground_of(*courts)).tolist())
    near = ndimage.binary_dilation(c.pitch_lab > 0, iterations=T["pitch_reach"] + 2)
    steps = max(int(np.abs(np.diff(np.where(near, g, 0), axis=a_))[(near[1:] & near[:-1]) if a_ == 0
                                                                     else (near[:, 1:] & near[:, :-1])].max())
                for a_ in (0, 1))
    check("the ground round the pitches runs back to the terrain with no step over a metre", steps <= 1, steps)
    check("a street past the courts keeps its level; a climbing rock keeps its terrain",
          (g[road] == g0[road]).all() and (g[151:159, 131:139] == g0[151:159, 131:139]).all())
    return ok


if __name__ == "__main__":
    import sys
    if "--test" in sys.argv:
        sys.exit(0 if _test() else 1)
    print(__doc__)
