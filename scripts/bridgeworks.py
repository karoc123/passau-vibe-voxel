"""The bridges' structure round their decks (voxelize.py builds the decks, then this): the piers under them, a through
truss, the railings along their edges, the girder under a long span or the arch under an arch's, a suspension
bridge's towers, cables and hangers.

What a bridge is comes from its ways' tags and its outline's (man_made=bridge): bridge:structure, material (or
bridge:material), its length and its piers' spacing; a street override's `bridge` (scripts/overrides.py) says what
they do not, and only for bridges whose sources were looked at. Every bridge gets railings; a beam's girder deepens
with its span (a short span keeps the deck's slab of two voxels); none hangs lower than a boat's or a vehicle's room
over the water and the ways under it.

The surface models see a deck's top, not its sides or its underside, nor thin things over it (a cable, a hanger, a
railing): those are built from the parameters. Region-local, as the decks: a way's stations come from its whole OSM
line, the voxels from the cells of the region's deck."""
import math

import numpy as np
from scipy import ndimage
from shapely.geometry import MultiLineString
from shapely.ops import linemerge

import overrides
from aoi import D, W
from constants import M_CONCRETE, M_METAL, M_SOLID, M_WOOD
from ways import layer_of, underground, way_width

PIER_INSET, PIER_WATER, PIER_CLEAR, PIER_MIN, PIER_REACH = 0.75, 25.0, 1.0, 2, 30.0
PIER_NARROW = 3.0  # m: a pier under a deck narrower than this is this wide (and thick): a column, not a blade
RAIL_KINDS = ("rail", "tram", "light_rail", "narrow_gauge", "subway")
NO_PIERS = ("suspension", "cable-stayed", "cable_stayed", "arch", "simple-suspension", "floating")
# a beam's depth (m from the deck's top to the girder's underside) over a span of L metres: L / GIRDER_MID at
# mid-span, L / GIRDER_SUPPORT over its supports (a continuous beam's haunches), at most GIRDER_MAX; the edge's
# CANTILEVER metres keep the slab (the girder's face in its shadow)
GIRDER_MID, GIRDER_SUPPORT, GIRDER_MAX, CANTILEVER = 40.0, 22.0, 7.0, 2
# m: a girder's or an arch's underside no lower than this over the water's top (the river's boats and the cruise
# ships' wheelhouses), over a way under it (its vehicles' room where ground.py set it, else ROOM_WAY), over the ground
ROOM_WATER, ROOM_WAY, ROOM_GROUND = 7, 5, 2
CABLE_LOW, HANGER_EVERY = 2, 8  # voxels over the deck's top at a cable's lowest; metres between hangers
ANCHOR_RUN = 2.5  # a back stay runs down from its tower top over ANCHOR_RUN times the tower's height (or to the way's end)

# material: the railing (colour, palette material, voxels high), the girder's and arch's colour
MATERIALS = {
    "steel": dict(railing=("#8a8f93", M_SOLID), girder=("#6f777c", M_SOLID)),
    "concrete": dict(railing=("#8a8f93", M_SOLID), girder=("#a7a49d", M_CONCRETE)),
    "stone": dict(railing=("#a39d90", M_SOLID), girder=("#9b9488", M_SOLID)),
    "wood": dict(railing=("#7a5c3e", M_WOOD), girder=("#6e5338", M_WOOD)),
}
MATERIAL_OF = {"steel": "steel", "metal": "steel", "iron": "steel", "concrete": "concrete", "reinforced_concrete":
               "concrete", "stone": "stone", "masonry": "stone", "brick": "stone", "granite": "stone",
               "wood": "wood", "timber": "wood"}
STEEL = ("#7d8488", M_SOLID)  # a tower's and a cable's default (painted: the shader's metal reads black at a voxel's size)


def pier_span(t, struct):
    """metres between the piers of a bridge way (tags t, its bridge:structure), or None: no piers"""
    if struct in NO_PIERS:
        return None  # (an arch, too: it stands on its springings at the banks)
    if struct == "truss":
        return 60.0
    if t.get("railway"):
        return 30.0
    base = (t.get("highway") or "").replace("_link", "")
    if base in ("motorway", "trunk"):
        return 45.0
    if base in ("footway", "path", "cycleway", "steps", "pedestrian", "bridleway", "track"):
        return 20.0
    return 35.0


def spec_of(oid, t, line, outlines):
    """what the bridge way oid (tags t) is: its structure and material (its own tags, else those of the bridge outline
    it lies in, else a beam of concrete -- of steel under a railway), and its street override's `bridge`"""
    mid = line.interpolate(0.5, normalized=True)
    out = next((ot for o_, ot in outlines if o_.contains(mid)), {})
    o = (overrides.streets().get(("way", oid)) or {}).get("data", {}).get("bridge", {})
    struct = o.get("structure") or t.get("bridge:structure") or out.get("bridge:structure")
    mat = next((MATERIAL_OF[v] for v in (t.get("bridge:material"), t.get("material"), out.get("bridge:material"),
                                         out.get("material")) if v in MATERIAL_OF), None)
    mat = mat or ("stone" if struct == "arch" else "steel" if t.get("railway") or struct == "truss" else "concrete")
    return dict(oid=oid, structure=struct or "beam", material=mat, own=o, outline=id(out) if out else None)


class Site:
    """the region's deck and what the builders share: a section across a way, voxels drawn between two points"""

    def __init__(self, vol, g, deck, deck_h, deck_lay, bmask, water, pal, C, note):
        self.vol, self.g, self.deck, self.deck_lay, self.bmask, self.water = vol, g, deck, deck_lay, bmask, water
        self.pal, self.C, self.note = pal, C, note
        self.top = np.where(deck, np.round(g + deck_h), 0).astype(np.int32)  # the first free voxel over the deck
        self._wtop = None

    def at(self, x, y):
        c, r = int(math.floor(x)), int(math.floor(y))
        return (r, c) if 0 <= r < D and 0 <= c < W else None

    def wtop(self):
        """per cell the top water voxel (-1: none)"""
        if self._wtop is None:
            w = np.full((D, W), -1, np.int32)
            for z in range(self.vol.shape[0]):
                w[self.vol[z] == self.C["water"]] = z
            self._wtop = w
        return self._wtop

    def section(self, line, dist, layer):
        """the deck across line at dist: (the point, the way's direction t, its normal n, the first free voxel over
        the deck there, [metres of deck towards -n, towards +n]), or None where the way has no deck of its layer"""
        p, q = line.interpolate(max(dist - 1, 0)), line.interpolate(min(dist + 1, line.length))
        P = line.interpolate(dist)
        tx, ty = q.x - p.x, q.y - p.y
        tl = math.hypot(tx, ty)
        if tl < 1e-6:
            return None
        tx, ty = tx / tl, ty / tl
        nx, ny = -ty, tx
        ref = None
        for a in (0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2):
            rc = self.at(P.x + nx * a, P.y + ny * a)
            if rc and self.deck[rc] and self.deck_lay[rc] == layer + 1:
                ref = int(self.top[rc]); break
        if ref is None:
            return None
        # as far as deck of this level goes, over gaps of up to 6 m (between twin carriageways)
        ext = [0.0, 0.0]
        for k, sgn in enumerate((-1, 1)):
            gap = 0.0
            for a in np.arange(0.5, PIER_REACH, 0.5):
                rc = self.at(P.x + nx * a * sgn, P.y + ny * a * sgn)
                if rc and self.deck[rc] and abs(int(self.top[rc]) - ref) <= 2:
                    ext[k], gap = a, 0.0
                else:
                    gap += 0.5
                    if gap > 6:
                        break
        return P, (tx, ty), (nx, ny), ref, ext

    def frame(self, line, s):
        """the way's point at s metres from its first node, its direction and normal; past its ends straight on"""
        s_ = min(max(s, 0.0), line.length)
        p, q = line.interpolate(max(s_ - 1, 0)), line.interpolate(min(s_ + 1, line.length))
        tx, ty = q.x - p.x, q.y - p.y
        tl = max(math.hypot(tx, ty), 1e-6)
        tx, ty = tx / tl, ty / tl
        P = line.interpolate(s_)
        return (P.x + tx * (s - s_), P.y + ty * (s - s_)), (tx, ty), (-ty, tx)

    def member(self, line, pts, colour, over=()):
        """voxels along the polyline pts, each (metres along line, across it towards +n, voxel z), joined face to
        face (one touching the next by an edge or a corner only fell apart into pieces that float,
        debris.support_floating); into air, leaves and the palette ids in over only. The number drawn"""
        leaf = self.leaf_ids()
        n_vox, last = 0, None
        for p, q in zip(pts[:-1], pts[1:]):
            n = int(math.ceil(max(abs(q[0] - p[0]), abs(q[1] - p[1]), abs(q[2] - p[2])) * 4)) + 1
            for f in np.linspace(0, 1, n):
                s, a, h = (p[i] + (q[i] - p[i]) * f for i in range(3))
                (x, y), _, (nx, ny) = self.frame(line, s)
                rc = self.at(x + nx * a, y + ny * a)
                if rc is None:
                    last = None
                    continue
                cur = (int(round(h)),) + rc
                path = [cur]
                if last is not None:  # (one axis at a time from the last voxel)
                    path, v = [], list(last)
                    for ax in range(3):
                        while v[ax] != cur[ax]:
                            v[ax] += 1 if cur[ax] > v[ax] else -1
                            path.append(tuple(v))
                for z, r, c in path:
                    if 0 <= z < self.vol.shape[0] and (self.vol[z, r, c] == 0 or int(self.vol[z, r, c]) in leaf
                                                       or int(self.vol[z, r, c]) in over):
                        self.vol[z, r, c] = colour
                        n_vox += 1
                last = cur
        return n_vox

    def leaf_ids(self):
        from constants import M_LEAF
        return {i for i, e in enumerate(self.pal.entries) if e[3] == M_LEAF}


def piers(S, osm, bridge_ways, specs, burn, on_bridge, pier_colours, truss_at):
    """A pier is a wall across the deck (as wide as the deck less PIER_INSET at each edge, thick metres along the way;
    under a deck narrower than PIER_NARROW a column that wide and thick) from the deck's underside down to the ground,
    or through the river to its bed. Where OSM maps them (bridge:support=pier nodes: the Marienbrücke), or a street
    override lists the way's spans (overrides.py `piers`, as such nodes: the A 3's Donaubrücke Schalding), they stand
    there (in the river too), and the ways near them get no others; so do a through truss's ends (truss_at: OSM id: its
    trusses' stretches, what stands over the deck) and the approach spans each side of it, evenly by pier_span.
    Elsewhere every span metres along each bridge way (by its structure and kind, pier_span; a way shorter than 1.5
    spans none: one span), evenly over its length. A pier
    is left out where it would stand in the river more than PIER_WATER metres from the bank (the fairway: the cruise
    ships, the boats, boats.py, keep further out than that), where a pier already stands within a third of a span (twin
    decks, the sidewalks beside a carriageway: one pier under all of them), and cell by cell on a building, on a road,
    path or track under the bridge (with PIER_CLEAR metres beside it: the traffic, the trains and the car pass), under
    a lower bridge's way, and where the deck stands less than PIER_MIN metres over the ground or the water. (The
    surface models do not show piers under the decks: the laser and the DOM see the deck.) The pier mask and the ways
    on the ground (their margins) for the builders after"""
    g, vol, water, bmask, deck, top = S.g, S.vol, S.water, S.bmask, S.deck, S.top
    wd = ndimage.distance_transform_edt(water)  # metres from the bank (0 on land)
    clr = np.zeros((D, W), np.uint8)  # ways on the ground (and their margins)
    burn(clr, [(l_.buffer(max(way_width(t_) if t_.get("highway") else 3.8, 2.0) / 2 + PIER_CLEAR), 1)
               for _, t_, l_ in osm.lines if (t_.get("highway") or t_.get("railway") in RAIL_KINDS)
               and not on_bridge(t_) and not underground(t_)])
    burn(clr, [(g_, 1) for _, _, t_, g_ in osm.areas if t_.get("railway") == "platform"])
    blay = np.zeros((D, W), np.uint16)  # the lowest layer of a bridge way over the cell (+1)
    for oid_, t_, l_, hw_ in sorted(bridge_ways, key=lambda x: -int(layer_of(x[1]) or 1)):
        burn(blay, [(l_.buffer(hw_ + PIER_CLEAR), int(layer_of(t_) or 1) + 1)])
    pier = np.zeros((D, W), bool)
    colour = np.zeros((D, W), np.uint16)

    def place(line, dist, layer, span, thick, col, mapped=False):
        """a pier across the deck at dist along line (mapped: OSM's, wherever it stands); False where none stands"""
        sec = S.section(line, dist, layer)
        if sec is None:
            return False
        P, (tx, ty), (nx, ny), ref, ext = sec
        rc = S.at(P.x, P.y)
        if rc is None or (water[rc] and wd[rc] > PIER_WATER and not mapped):
            return False
        a0, a1 = -ext[0] + PIER_INSET, ext[1] - PIER_INSET
        narrow = ext[0] + ext[1] < PIER_NARROW
        if narrow:  # (a footbridge's: as wide as thick, beyond the deck's edges)
            a0, a1 = (a0 + a1) / 2 - PIER_NARROW / 2 + 0.25, (a0 + a1) / 2 + PIER_NARROW / 2 - 0.25
            thick = max(thick, PIER_NARROW)
        elif a1 - a0 < 1:
            a0, a1 = (a0 + a1) / 2 - 0.5, (a0 + a1) / 2 + 0.5
        # a pier within a third of a span already (another way on the same deck)
        for b in np.arange(-span / 3, span / 3 + 0.01, 1.0):
            for a in np.arange(a0, a1 + 0.01, 1.0):
                rc = S.at(P.x + nx * a + tx * b, P.y + ny * a + ty * b)
                if rc and pier[rc]:
                    return False
        cells = set()
        for a in np.arange(a0, a1 + 0.01, 0.5):
            for b in np.arange(-thick / 2 + 0.25, thick / 2, 0.5):
                rc = S.at(P.x + nx * a + tx * b, P.y + ny * a + ty * b)
                if rc and ((deck[rc] and abs(int(top[rc]) - ref) <= 2) or (narrow and not deck[rc])):
                    cells.add(rc)
        cells = [rc for rc in sorted(cells) if not bmask[rc] and not clr[rc] and not (0 < blay[rc] < layer + 1)
                 and (top[rc] if deck[rc] else ref) - 2 - g[rc] >= PIER_MIN]
        if not cells:
            return False
        for rc in cells:
            pier[rc] = True
            colour[rc] = col
            if not deck[rc]:
                top[rc] = ref  # (the column's top beside the deck: at the slab's underside, as under it)
        return True

    n_osm = n_der = 0
    supports = [p_ for _, t_, p_ in osm.nodes if t_.get("bridge:support") == "pier"]
    for oid_, t_, l_, hw_ in bridge_ways:
        if oid_ not in truss_at:
            continue
        span = pier_span(t_, None) or 30.0
        ends = sorted(s_ for s0, s1, _ in truss_at[oid_] for s_ in (s0, s1))
        st = []
        for a, b in zip([0.0] + ends[1::2], ends[::2] + [l_.length]):  # (the approaches between and beside them)
            n = int(round((b - a) / span)) if b - a >= 1.5 * span else 1
            st += [a + (b - a) * k / n for k in range(1, n)]
        supports += [l_.interpolate(s_) for s_ in sorted(st + ends)]
    mapped = set()
    for p_ in supports:
        near = [(l_.distance(p_), i, oid_, t_, l_, hw_) for i, (oid_, t_, l_, hw_) in enumerate(bridge_ways)
                if l_.distance(p_) <= hw_ + 10]
        for _, i, *_ in near:
            mapped.add(i)
        if near:
            _, i, oid_, t_, l_, hw_ = min(near, key=lambda x: (x[0], x[2]))
            n_osm += place(l_, l_.project(p_), int(layer_of(t_) or 1), 20.0, 2.0, pier_colours[i], True)
    order = sorted(range(len(bridge_ways)), key=lambda i: (-bridge_ways[i][2].length, bridge_ways[i][0]))
    for i in order:
        if i in mapped:
            continue
        oid_, t_, l_, hw_ = bridge_ways[i]
        span = pier_span(t_, specs[i]["structure"])
        if span is None or l_.length < 1.5 * span:
            continue
        n = int(round(l_.length / span))
        thick = 2.0 if span >= 30 else 1.0
        for k in range(1, n):
            n_der += place(l_, l_.length * k / n, int(layer_of(t_) or 1), span, thick, pier_colours[i])
    # down from the deck's underside through the air and the river to the ground or the bed
    rr, cc = np.nonzero(pier)
    z = top[rr, cc] - 3
    act = z >= 0
    n_vox = 0
    while act.any():
        v = vol[np.maximum(z, 0), rr, cc]
        ok = act & ((v == 0) & (z >= g[rr, cc]) | (v == S.C["water"]))
        vol[z[ok], rr[ok], cc[ok]] = colour[rr[ok], cc[ok]]
        n_vox += int(ok.sum())
        act = ok & (z > 0)
        z = z - 1
    top[~deck] = 0
    S.note(f"bridge piers: {n_osm} from OSM, {n_der} derived; {len(rr)} cells, {n_vox} voxels")
    return pier, clr


def trusses(S, bridge_ways, truss_at):
    """A through truss (truss_at: a railway bridge way's OSM id: its stretches where the surface model stands metres
    over its deck, and the height over the rails) stands on both edges of the deck of its way's level, so a twin-track
    bridge's trusses take both tracks between them (the twin way's truss is the same one). The surface model sees only
    a truss's top, so the rest is the common riveted rail truss: parallel chords, a vertical at each panel point (panels
    about as long as the truss is high), the diagonals falling towards mid-span, a cross beam and a cross of bracing
    over the tracks in each panel, a deeper portal over each end. The sides follow the deck's median edges over the
    span: its edge cells are ragged by a cell"""
    TRUSS = S.pal("#788084", M_METAL)
    n_tr = n_vox = 0
    built = []  # (a truss's middle, its width): a twin way's truss within that of one is that one
    for oid_, t_, l_, s0, s1, H in [(o_, t_, l_, *tr_) for o_, t_, l_, _ in sorted(bridge_ways, key=lambda w_: w_[0])
                                    for tr_ in truss_at.get(o_, ())]:
        mid = l_.interpolate((s0 + s1) / 2)
        if any(mid.distance(m_) <= w_ for m_, w_ in built):
            continue
        secs = [S.section(l_, s, int(layer_of(t_) or 1)) for s in np.arange(s0, s1 + 0.01, 0.5)]
        if not any(secs):
            continue
        # (half a metre in: a side on the edge's last sample stood a cell off the deck along a slanted way)
        lo = -float(np.median([x[4][0] for x in secs if x])) + 0.5
        hi = float(np.median([x[4][1] for x in secs if x])) - 0.5
        ref = int(np.median([x[3] for x in secs if x]))  # (straight chords over a deck a voxel off here and there)
        built.append((mid, hi - lo))

        def member(p, q):
            nonlocal n_vox
            n_vox += S.member(l_, [(p[0], p[1], ref + p[2]), (q[0], q[1], ref + q[2])], TRUSS)

        n_p = max(1, int(round((s1 - s0) / H)))
        sp = [s0 + (s1 - s0) * i / n_p for i in range(n_p + 1)]
        top = H - 1
        for a in (lo, hi):
            member((s0, a, 0), (s1, a, 0))
            member((s0, a, top - 1), (s1, a, top - 1))
            member((s0, a, top), (s1, a, top))
            for s in sp:
                member((s, a, 0), (s, a, top))
            for i in range(n_p):  # (the middle panel of an odd count gets both diagonals)
                if 2 * i + 1 <= n_p:
                    member((sp[i], a, top), (sp[i + 1], a, 0))
                if 2 * i + 1 >= n_p:
                    member((sp[i], a, 0), (sp[i + 1], a, top))
        for s in sp:
            member((s, lo, top), (s, hi, top))
        for s in (s0, s1):
            for h in (top - 2, top - 1):
                member((s, lo, h), (s, hi, h))
        for i in range(n_p):
            member((sp[i], lo, top), (sp[i + 1], hi, top))
            member((sp[i], hi, top), (sp[i + 1], lo, top))
        n_tr += 1
    S.note(f"bridge trusses: {n_tr}, {n_vox} voxels")


def floor_of(S, clr, corridor_clear):
    """per cell the lowest voxel a girder or an arch may reach down to (the ROOM_ rules)"""
    g = S.g
    fl = g + ROOM_GROUND
    way = (clr > 0) | (corridor_clear > 0)
    fl = np.where(way, g + np.maximum(corridor_clear, ROOM_WAY), fl)
    wt = S.wtop()
    return np.where(wt >= 0, np.maximum(fl, wt + 1 + ROOM_WATER), fl)


def chains(bridge_ways):
    """the bridge ways of each layer joined end to end where they meet (one bridge drawn as several ways): per chain
    its line, its layer and the indices of its ways"""
    out = []
    for L in sorted({int(layer_of(t) or 1) for _, t, _, _ in bridge_ways}):
        idx = [i for i, (_, t, _, _) in enumerate(bridge_ways) if int(layer_of(t) or 1) == L]
        merged = linemerge(MultiLineString([bridge_ways[i][2] for i in idx]))
        for ln in getattr(merged, "geoms", [merged]):
            mine = [i for i in idx if ln.buffer(0.5).contains(bridge_ways[i][2].interpolate(0.5, normalized=True))]
            out.append((ln, L, mine))
    return out


def girders(S, bridge_ways, specs, pier, floor, colours):
    """Under a beam's span (between its supports along its chain of ways: a pier, the chain's end, the deck down at
    the ground) the girder as deep as the span asks (GIRDER_*), inset CANTILEVER m from the deck's edges; under an
    arch's span the arch: a quarter ellipse from its springing (the ground or the water at the support) up to the
    slab at mid-span, across the whole deck. None of it under the ROOM_ floor but an arch's springing over the water"""
    g, vol, top = S.g, S.vol, S.top
    pts, dep, kind, lay, col = [], [], [], [], []
    for ln, L, mine in chains(bridge_ways):
        if not mine:
            continue
        sp = [specs[i] for i in mine]
        struct = next((s["structure"] for s in sp if s["structure"] != "beam"), "beam")
        if struct not in ("beam", "arch"):
            continue
        n = int(ln.length) + 1
        ss = np.linspace(0, ln.length, n)
        sup = np.zeros(n, bool)
        sup[0] = sup[-1] = True
        zt = np.zeros(n, np.int32)
        for k, s in enumerate(ss):
            sec = S.section(ln, s, L)
            P = ln.interpolate(s)
            rc = S.at(P.x, P.y)
            if sec is None:
                sup[k] = rc is not None  # (no deck: off the bridge; past the region's edge: unknown, carried on)
                continue
            _, (tx, ty), (nx, ny), ref, ext = sec
            zt[k] = ref
            for b in (-1, 0, 1):
                for a in np.arange(-ext[0], ext[1] + 0.01, 1.0):
                    q = S.at(P.x + nx * a + tx * b, P.y + ny * a + ty * b)
                    sup[k] |= bool(q and pier[q])
            sup[k] |= bool(rc and ref - 3 - g[rc] < ROOM_GROUND)
        ks = np.nonzero(sup)[0]
        c_ = next((colours[i] for i in mine if "girder" in specs[i]["own"]), colours[mine[0]])
        for a_, b_ in zip(ks[:-1], ks[1:]):
            span = ss[b_] - ss[a_]
            for k in range(a_ + 1, b_):
                if zt[k] == 0:
                    continue
                u = min(ss[k] - ss[a_], ss[b_] - ss[k]) / (span / 2)  # 0 at a support, 1 at mid-span
                d = min(span / GIRDER_MID + (span / GIRDER_SUPPORT - span / GIRDER_MID) * (1 - u) ** 2, GIRDER_MAX)
                if struct == "beam" and d < 2.5:
                    continue
                P = ln.interpolate(ss[k])
                pts.append((P.x, P.y))
                dep.append(d if struct == "beam" else u)
                kind.append(struct == "arch")
                lay.append(L + 1)
                col.append(c_)
    n_g = n_a = 0
    if pts:
        from scipy.spatial import cKDTree
        pts = np.array(pts)
        dep, kind, lay, col = (np.array(v) for v in (dep, kind, lay, col))
        inner = ndimage.distance_transform_edt(S.deck) > CANTILEVER
        rr, cc = np.nonzero(S.deck)
        tree = cKDTree(pts)
        d_, k_ = tree.query(np.column_stack([cc + 0.5, rr + 0.5]), k=min(8, len(pts)), distance_upper_bound=12)
        d_, k_ = d_.reshape(len(rr), -1), k_.reshape(len(rr), -1)
        for j in range(len(rr)):
            r, c = rr[j], cc[j]
            ok = [k for dd, k in zip(d_[j], k_[j]) if np.isfinite(dd) and lay[k] == S.deck_lay[r, c]]
            if not ok or S.bmask[r, c]:
                continue
            zt_ = int(top[r, c])
            if kind[ok[0]]:  # an arch: its intrados from the springing (a quarter ellipse)
                u = max(dep[k] for k in ok)
                wt = int(S.wtop()[r, c])
                spr = wt + 1 if wt >= 0 else int(floor[r, c])
                zb = int(round(spr + (zt_ - 3 - spr) * math.sqrt(max(0.0, 1 - (1 - u) ** 2))))
                n_a += 1
            else:
                if not inner[r, c]:
                    continue
                zb = max(zt_ - int(round(max(dep[k] for k in ok))), int(floor[r, c]))
                n_g += 1
            for z in range(max(zb, 0), zt_ - 2):
                if vol[z, r, c] == 0:
                    vol[z, r, c] = col[ok[0]]
    S.note(f"bridge girders: {n_g} cells deeper than the slab, arches: {n_a} cells")


def railings(S, ways_at, rail_style, edge_colours, room):
    """A railing along every deck's edge: on the cells beside the deck (its own slab's edge under it), wherever the
    ground or the water lies 3 m or more under the deck's top there -- not at its ends, where the deck meets the
    ground, nor where it meets another deck or a building. Its look by the bridge's material (MATERIALS) or its
    override's: one voxel high, or two (a lattice girder's: posts every other metre under a rail)"""
    g, vol, deck, top = S.g, S.vol, S.deck, S.top
    cross = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], bool)
    nb = ndimage.grey_dilation(top, footprint=cross)  # (the highest deck beside the cell)
    # a way's room under a deck reaches past the deck's edges along it (the under_bridge counter looks 5 m on)
    room = ndimage.grey_dilation(room, size=(11, 11))
    cand = ~deck & ~S.bmask & (nb > 0) & (g <= nb - 3)
    rr, cc = np.nonzero(cand)
    which = ways_at(rr, cc)  # the bridge way nearest each cell
    n = 0
    for r, c, i in zip(rr, cc, which):
        z = int(nb[r, c])
        h, colour = rail_style[i]
        z0 = z - 2 if z - 2 - g[r, c] >= room[r, c] else z - 1  # (the slab one voxel thick over a way's room)
        if room[r, c] > 0 and z0 < g[r, c] + room[r, c]:
            # a low deck over a railway or road: its edge keeps out of the vehicles' room (the deck's own cells are
            # the deck's), the railing stands at the deck's level without it or not at all
            z0 = z
            if z < g[r, c] + room[r, c]:
                continue
        if z + h > vol.shape[0] or (vol[z0:z + h, r, c] != 0).any():
            continue
        vol[z0:z, r, c] = edge_colours[i]
        if h == 1:
            vol[z, r, c] = colour
        else:
            if (r + c) % 2 == 0:
                vol[z:z + h - 1, r, c] = colour
            vol[z + h - 1, r, c] = colour
        n += 1
    S.note(f"bridge railings: {n} cells")


def suspension(S, bridge_ways, specs, pier, tower_colours, cable_colours, rail_style):
    """A suspension bridge (structure suspension): two towers on the deck's edges, a portal over the deck between
    them where they stand 7 m or more over it, a cable on each edge from tower top to tower top hanging to CABLE_LOW
    voxels over the deck at its lowest (the parabola through the two tops), back stays from the outer towers down to
    their anchors (ANCHOR_RUN; on the ground, the deck or something built where the stay first meets it, on the
    abutment where the ground past the deck rises over its end), a hanger every HANGER_EVERY m from the railing up to
    the cable. One per bridge outline (on the way its override gives towers, else on its longest: the deck's whole
    width), else per way. The towers: the override's `towers` (metres from the way's first node) and `tower_height` (m over the deck), else on its outermost piers, else at the river's banks,
    span / 9 m high"""
    g, vol = S.g, S.vol
    seen = set()
    order = sorted(range(len(bridge_ways)), key=lambda i: ("towers" not in specs[i]["own"], -bridge_ways[i][2].length,
                                                          bridge_ways[i][0]))
    n_b = n_vox = 0
    leaf = S.leaf_ids()
    anchors = []  # (m along the way, voxels over the deck's end) per back stay
    for i in order:
        sp = specs[i]
        if sp["structure"] not in ("suspension", "simple-suspension"):
            continue
        key = sp["outline"] or ("way", sp["oid"])
        if key in seen:
            continue
        seen.add(key)
        oid, t, ln, hw = bridge_ways[i]
        L = int(layer_of(t) or 1)
        n = int(ln.length) + 1
        ss = np.linspace(0, ln.length, n)
        secs = [S.section(ln, s, L) for s in ss]
        if not any(secs):
            continue
        towers = list(sp["own"].get("towers", []))
        if not towers:
            ps = [s for s, x in zip(ss, secs) if x and any(pier[q] for q in [S.at(x[0].x, x[0].y)] if q)]
            wet = [s for s in ss if (lambda q: q and S.water[q])(S.at(*S.frame(ln, s)[0]))]
            towers = [ps[0], ps[-1]] if len(ps) >= 2 else [wet[0] - 1, wet[-1] + 1] if wet else [0.0, ln.length]
        hs = list(sp["own"].get("tower_height", []))
        span = max(towers) - min(towers)
        hs = hs if len(hs) == len(towers) else [float(min(max(span / 9, 5), 30))] * len(towers)
        lo = -float(np.median([x[4][0] for x in secs if x])) - 1
        hi = float(np.median([x[4][1] for x in secs if x])) + 1
        refs = [x[3] for x in secs if x]

        def ref_at(s):
            k = int(min(max(round(s), 0), n - 1))
            near = [x[3] for x in secs[max(k - 3, 0):k + 4] if x]
            return int(np.median(near)) if near else int(np.median(refs))

        tc, cc_ = tower_colours[i], cable_colours[i]
        rail_h = rail_style[i][0]

        def solid(z, rc):
            v = int(vol[z][rc])
            return v != 0 and v != S.C["water"] and v not in leaf and v != tc and v != cc_

        def rests(s, z, a):
            """the voxel z at (s, a) on the ground or on something built, under it or a cell in (the railing, the
            deck's edge: a stay runs a metre past it): its z, else None"""
            for da in (0.0, -math.copysign(1.0, a)):
                (x, y), _, (nx, ny) = S.frame(ln, s)
                rc = S.at(x + nx * (a + da), y + ny * (a + da))
                if rc is not None and (z <= g[rc] or 0 < z <= vol.shape[0] and solid(z - 1, rc)):
                    return max(z, int(g[rc]))
            return None

        def landing(s_t, z_t, s_a, z_a, a):
            """where the stay from the tower top (s_t, z_t) towards (s_a, z_a) first rests on something: (s, z)"""
            m = int(math.ceil(abs(s_a - s_t) * 2)) + 1
            for f in np.linspace(0, 1, m)[1:]:
                s = s_t + (s_a - s_t) * f
                z = rests(s, int(round(z_t + (z_a - z_t) * f)), a)
                if z is not None:
                    return s, z
            return s_a, z_a
        tops = [ref_at(s) + int(round(h)) for s, h in zip(towers, hs)]
        for s, h, zt in zip(towers, hs, tops):  # the towers: legs down to the ground or the bed, a portal
            ref = ref_at(s)
            for a in (lo, hi):
                (x, y), _, (nx, ny) = S.frame(ln, s)
                rc = S.at(x + nx * a, y + ny * a)
                if rc is None:
                    continue
                z0 = ref - 3
                while z0 > 0 and z0 - 1 >= g[rc] and not solid(z0 - 1, rc):
                    z0 -= 1
                for z in range(z0, zt + 1):  # (through a crown too: a leg stands on the ground, not on leaves)
                    if not solid(z, rc) or z >= ref - 2:
                        vol[z][rc] = tc
                        n_vox += 1
            if h >= 7:
                for dz in ((0, 1) if h >= 12 else (0, 3)):
                    n_vox += S.member(ln, [(s, lo, zt - dz), (s, hi, zt - dz)], tc)
        # the cables: tower top to tower top, and from the outer ones down to their anchors
        tw = sorted(zip(towers, tops))
        for a in (lo, hi):
            for (s0, z0), (s1, z1) in zip(tw[:-1], tw[1:]):
                m = max(ref_at(s) for s in np.arange(s0, s1 + 0.01, 1.0)) + rail_h - 1 + CABLE_LOW
                if min(z0, z1) <= m:
                    curve = [(s0, a, z0), (s1, a, z1)]
                else:
                    f = math.sqrt((z0 - m) / (z1 - m))
                    v = s0 + (s1 - s0) * f / (1 + f)
                    k = (z0 - m) / max((v - s0) ** 2, 1e-6)
                    curve = [(s, a, m + k * (s - v) ** 2) for s in np.append(np.arange(s0, s1, 1.0), s1)]
                n_vox += S.member(ln, curve, cc_, over=(tc,))
                for s in np.arange(s0 + HANGER_EVERY / 2, s1 - 1, HANGER_EVERY):
                    zc = next(int(round(z)) for ss_, _, z in curve if ss_ >= s) if len(curve) > 2 else \
                        int(round(z0 + (z1 - z0) * (s - s0) / (s1 - s0)))
                    zr = ref_at(s) + rail_h
                    if zc - 1 > zr:
                        n_vox += S.member(ln, [(s, a, zr), (s, a, zc - 1)], cc_, over=(rail_style[i][1],))
            for (s_t, z_t), sgn in ((tw[0], -1), (tw[-1], 1)):
                h_t = z_t - ref_at(s_t)
                end = 0.0 if sgn < 0 else ln.length
                s_a = min(end, s_t - ANCHOR_RUN * h_t) if sgn < 0 else max(end, s_t + ANCHOR_RUN * h_t)
                (x, y), _, (nx, ny) = S.frame(ln, s_a)
                rc = S.at(x + nx * a, y + ny * a)
                on_deck = 0 <= s_a <= ln.length and secs[int(min(max(round(s_a), 0), n - 1))] is not None
                z_end = ref_at(end)  # (the first free voxel over the deck: the stay rests on the railing or the slab)
                if on_deck:
                    z_a = ref_at(s_a)
                elif rc is None or g[rc] > z_end:
                    # ground past the deck higher than its end (a hillside: the Luitpoldbrücke's under the Veste
                    # Oberhaus): the stay ends on the abutment, not up the slope where it would hang from the hill
                    s_a, z_a, on_deck = end, z_end, True
                else:
                    z_a = int(g[rc])
                s_a, z_a = landing(s_t, z_t, s_a, z_a, a)
                # every back stay rests on the ground, the deck or something built: none ends in the air. Not
                # asked where its end lies off this region's window (a bridge at its halo's far edge, whose core is
                # hundreds of metres away: the region whose core holds the bridge sees it whole and answers)
                (xe, ye), _, (nx, ny) = S.frame(ln, s_a)
                assert S.at(xe + nx * a, ye + ny * a) is None or rests(s_a, z_a, a) is not None, (oid, s_a, a, z_a)
                n_vox += S.member(ln, [(s_t, a, z_t), (s_a, a, z_a)], cc_, over=(tc,))
                anchors.append((round(s_a, 1), z_a - ref_at(end)))
                for hanger in np.arange(s_t + sgn * HANGER_EVERY, s_a, sgn * HANGER_EVERY) if on_deck else []:
                    zc = int(round(z_t + (z_a - z_t) * (hanger - s_t) / (s_a - s_t)))
                    zr = ref_at(hanger) + rail_h
                    if zc - 1 > zr:
                        n_vox += S.member(ln, [(hanger, a, zr), (hanger, a, zc - 1)], cc_, over=(rail_style[i][1],))
        n_b += 1
    S.note(f"suspension bridges: {n_b}, {n_vox} voxels, back stays anchored at {anchors}")


def build(vol, g, deck, deck_h, deck_lay, bmask, water, osm, bridge_ways, truss_at, pal, C, burn, on_bridge,
          corridor_clear, note):
    """the piers, trusses, girders and arches, railings and suspension (in that order: a railing sits on the slab's
    edge, a tower's leg and a hanger on the railing's line)"""
    S = Site(vol, g, deck, deck_h, deck_lay, bmask, water, pal, C, note)
    outlines = [(g_, t_) for _, _, t_, g_ in osm.areas_with("man_made", ("bridge",))]
    specs = [spec_of(oid, t, l_, outlines) for oid, t, l_, _ in bridge_ways]
    # a bridge's look, given on one of its ways, is every way's of its outline (the Schanzlbrücke's three: one girder)
    for s in specs:
        for o in specs:
            if s["outline"] is not None and o["outline"] == s["outline"]:
                s["own"] = {**{k: o["own"][k] for k in ("girder", "pier", "tower", "cable", "railing")
                               if k in o["own"]}, **s["own"]}

    def colour(i, key, default):
        hexc, mat = default
        o = specs[i]["own"]
        if key == "railing" and "colour" in o.get("railing", {}):
            hexc = o["railing"]["colour"]
        elif key != "railing" and key in o:
            hexc = o[key]
        return pal(hexc, mat)

    mats = [MATERIALS[s["material"]] for s in specs]
    pier_c = [colour(i, "pier", ("#99958d", M_CONCRETE)) for i in range(len(specs))]
    girder_c = [colour(i, "girder", mats[i]["girder"]) for i in range(len(specs))]
    rail_c = [colour(i, "railing", mats[i]["railing"]) for i in range(len(specs))]
    rail_h = [int(s["own"].get("railing", {}).get("height", 1)) for s in specs]
    rail_style = list(zip(rail_h, rail_c))
    tower_c = [colour(i, "tower", STEEL) for i in range(len(specs))]
    cable_c = [colour(i, "cable", STEEL) for i in range(len(specs))]
    # the edge of a deck under its railing: its girder's colour where it has one of its own, else the deck's
    edge_c = [girder_c[i] if "girder" in specs[i]["own"] else C["deck"] for i in range(len(specs))]
    pier, clr = piers(S, osm, bridge_ways, specs, burn, on_bridge, pier_c, truss_at)
    trusses(S, bridge_ways, truss_at)
    girders(S, bridge_ways, specs, pier, floor_of(S, clr, corridor_clear), girder_c)

    # the bridge way nearest a cell (its points every metre; ties by the ways' order)
    from scipy.spatial import cKDTree
    wp, wi = [], []
    for i, (_, _, l_, _) in enumerate(bridge_ways):
        for s in np.linspace(0, l_.length, max(2, int(l_.length) + 1)):
            p = l_.interpolate(s)
            wp.append((p.x, p.y))
            wi.append(i)
    tree = cKDTree(np.array(wp)) if wp else None

    def ways_at(rr, cc):
        if tree is None:
            return np.zeros(len(rr), int)
        _, k = tree.query(np.column_stack([cc + 0.5, rr + 0.5]))
        return np.array(wi)[k]

    railings(S, ways_at, rail_style, edge_c, corridor_clear)
    suspension(S, bridge_ways, specs, pier, tower_c, cable_c, rail_style)
