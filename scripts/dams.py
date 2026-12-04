"""The Inn dam at Ingling (Kraftwerk Passau-Ingling) and the Danube dam at the Kachlet built by hand over the open
data (passau.dam), as the castles are (veste.py): their outlines OSM's, their heights LoD2's, and what the data cannot
give -- the weir's open bays, its piers and gates, the powerhouse's hall and draft-tube piers, the gantry crane, the
hoist bridge -- drawn after photographs. The surface model's dam (one lumpy mass: OSM draws weir and powerhouse as one
building across the river) goes first. A dam is a row of DAMS, its sources (and the photographs' credits) in its row.

A dam is laid out along its crest (`axis`, a line read off the orthophoto): u metres along it, v metres across it,
downstream positive. Its parts by u: the powerhouse (west of the separating pier), the separating pier, the weir
(bays between `piers`, the gate-house centres read off DOP20), the abutment beyond the last pier. Across it (v, the
section): the pier's round nose upstream, the gate, the hoist houses over it (Ingling) or the hoist bridge, one brick
box over all the bays (Kachlet), the crest road's deck, the footbridge slung on the downstream face, the pier's tail
sloping down to the tailwater (or, where the row gives the piers a `low` top, a round tail at the footbridge). The
water stands as the river's does: a bed and a skin of water on it, the headwater up to the gates (its level the pool's
beside the dam), below them the water running down the apron to the tailwater. The locks beside a dam are not the
kit's: a lock chamber's level (a state, full or empty), its gates and its walls are its water override's, as any
basin's whose water is its own.

What drives and walks there is kept: the decks voxelize.py laid along OSM's bridges (the crest road over the weir,
the footbridge) stay as they are, from the deck up, and nothing is built over them; the powerhouse's roof, which the
road over it runs on, is at LoD2's height as before.

Sources (open), Ingling: OSM's outline (way 273300967) and bridges, LoD2's heights (the hall, the switch house, the
intake deck, the weir's piers), DOP20 for the piers', hatches' and crane's places, DOM20 for the heights LoD2 does not
give (the hoist houses, the crane, the separating pier's wall, the ledge). Photographs on Wikimedia Commons:
  "Kraftwerk Passau-Ingling.jpg" (Aconcagua, CC BY-SA 3.0): the whole dam from downstream -- five bays, a hoist
    house on each pier, the separating pier, the hall's row of windows over the draft-tube bays
  "20230213 Kraftwerk Passau-Ingling 01.jpg" and "... 02.jpg" (Flocci Nivis, CC BY 4.0): the gantry crane's two
    portals over the seam, the hall's windows over a ledge, the draft-tube piers' sloping tails
  "Kraftwerk Passau-Ingling, Wehranlage, Österreichische Seite, Unterwasser.jpg", "Kraftwerk Passau-Ingling,
    Wehranlage, Trennpfeiler und Maschinenhaus, Unterwasser 1.jpg", "Kraftwerk Passau-Ingling, Maschinenhaus,
    Unterwasser 2.jpg", "Kraftwerk Passau-Ingling, Österreichische Seite, Beschreibung.jpg" (Agentjoerg, CC0): the
    piers' tails, the green gates, the glazed hoist houses, the steel bridge; the board's sections of the weir and the
    turbine (gate upstream of the bridge, the crane spanning both)
Kachlet: OSM's outline (way 157572363) and bridges, LoD2's heights (the hall's hipped roof, the hoist bridge's top,
the footbridge), DOP20 and DOM20 for the piers' places and the section (the hoist bridge's band, the hall's faces, the
intake deck the OSM outline misses), the German Wikipedia's figures (six bays of 25 m, plate gates, a hall of 144 m).
Photographs on Wikimedia Commons:
  "Kraftwerk Kachlet in Passau.jpg" and "Stauwehr des Kraftwerks Kachlet.jpg" (High Contrast, CC BY 3.0 de): from
    upstream -- the hoist bridge, a brick box with slit windows on a concrete band over six open bays, the hall's
    tall windows, the piers' round noses
  "20230214 Kraftwerk Kachlet.jpg" (Flocci Nivis, CC BY 4.0): from downstream -- the hall's brick over the arches of
    the draft tubes, the footbridge in front, the hoist bridge on its concrete portals
  "Kachlet Kraftwerk.jpg" (Aconcagua, CC BY-SA 3.0): the steel footbridge on the weir's face, the piers' round
    masonry tails
"""
import math

import numpy as np
from scipy import ndimage

from constants import DECK, M_CONCRETE, M_GLASS, M_LAMP, M_LEAF, M_METAL, M_ROOF, M_SOLID, M_WATER, M_WOOD
from veste import GLASS, SHEET, TILE, _pal

CREDITS = ("Wikimedia Commons: 'Kraftwerk Passau-Ingling.jpg' (Aconcagua, CC BY-SA 3.0), "
           "'20230213 Kraftwerk Passau-Ingling 01.jpg' and '... 02.jpg' (Flocci Nivis, CC BY 4.0), "
           "'Kraftwerk Passau-Ingling, Wehranlage, Österreichische Seite, Unterwasser.jpg', "
           "'Kraftwerk Passau-Ingling, Wehranlage, Trennpfeiler und Maschinenhaus, Unterwasser 1.jpg', "
           "'Kraftwerk Passau-Ingling, Maschinenhaus, Unterwasser 2.jpg', "
           "'Kraftwerk Passau-Ingling, Österreichische Seite, Beschreibung.jpg' (Agentjoerg, CC0)")

CONC = ((172, 168, 158), M_CONCRETE)  # weathered concrete
WET = ((124, 122, 112), M_CONCRETE)  # the piers and walls the river wets, darker
TOPS = ((188, 184, 174), M_CONCRETE)  # the crest's and roofs' concrete, sun-bleached
GATE = ((76, 108, 92), M_METAL)  # the hook gates' green
HOUSE = ((198, 202, 200), M_SOLID)  # the hoist houses' pale panels
STEEL = ((150, 156, 160), M_METAL)  # the crane, the bridge's girders
RAIL = ((84, 88, 92), M_METAL)
HATCH = ((204, 206, 202), M_ROOF)  # the turbine hatches' covers
BRICK = ((148, 78, 60), M_SOLID)  # the Kachlet's red brick (plain: its windows are drawn, not the shader's storeys)

DAMS = dict(
    ingling=dict(
        name="Kraftwerk Passau-Ingling", outline=273300967,
        # what the dam is built in and reads: rows r0..r1, columns c0..c1 of the project grid (passau.SET_PIECES)
        box=(3080, 3240, -215, 195),
        # the crest from the German bank to the Austrian (project column, row), downstream on its left (north)
        axis=((-200.0, 3189.5), (130.0, 3138.5)),
        # the weir's piers: the hoist houses' centres (DOP20), west to east; the first stands on the separating pier
        piers=[(-29, 3168), (0, 3165), (28.5, 3159), (57, 3154), (86, 3148), (114, 3148)],
        # the separating pier's west face (DOP20), its training wall's top downstream (DOM20, m a.s.l.)
        sep=dict(west=(-48, 3166), wall=300.0),
        # the section across the weir, v in m from the crest's line: the piers' upstream face and nose radius, the
        # gate, the hoist houses, the bridge's deck band, the tails' foot (the board's weir section, DOP20, DOM20)
        section=dict(half=3.0, face=-17.0, gate=-5.0, house=(-13.5, -3.5), deck=(-3.5, 5.5), tail=13.0),
        house_top=312.0,  # (DOM20)
        # the hall's windows: one every `bay` m along its downstream face, under the eaves
        win=dict(bay=3.5, high=3),
        # the turbines' hatches on the roof: centres (DOP20), half their side, their covers' top (DOM20)
        hatches=dict(at=[(-141.4, 3188.6), (-113.4, 3184.0), (-90.4, 3180.6), (-67.0, 3177.0)], half=6.5, top=310.0),
        # the switch house at the west end under its sheet roof (DOP20: columns, rows)
        sheet=(-187, -168, 3150, 3181),
        # the gantry crane's two portals over the seam (DOP20, DOM20): centre, legs' v, beams' v, top
        crane=dict(at=(-41.0, 3171.0), legs=(-23.0, 9.0), beam=(-26.0, 13.0), top=321.0),
        credits=CREDITS,
    ),
    kachlet=dict(
        name="Kraftwerk Kachlet", outline=157572363,
        box=(252, 692, -2534, -2048),
        # the crest from the lock side (north-east) to the south bank: the hoist bridge's middle line (DOM20)
        axis=((-2284.4, 370.2), (-2491.4, 646.2)),
        # the piers 30 m apart (DOP20's tails, OSM's notches): the separating pier, five between the six bays, the last
        # the south abutment's face
        piers=[(-2373.5, 489.0), (-2391.5, 513.0), (-2409.5, 537.0), (-2427.5, 561.0), (-2445.5, 585.0),
               (-2463.5, 609.0), (-2481.5, 633.0)],
        sep=dict(west=(-2368.4, 482.2), wall=300.5),
        # the plate gates under the hoist bridge; the piers low but for the band under the hoist bridge (DOM20): their
        # noses 1.5 m over the headwater, their round tails at the footbridge's deck (`low`, upstream and downstream);
        # the bays' floor below the gates falls to the tailwater by `apron` (DOP20's white water)
        section=dict(half=2.5, face=-9.0, gate=0.0, deck=(-5.5, 6.5), tail=15.0, low=(301.5, 299.5), apron=12.0),
        crest=320.8,  # the hoist bridge's flat top (LoD2)
        # the hoist bridge over the deck band: brick down to `brick`, a concrete band down to `band`, open under it
        # (the photographs, scaled by the bridge's 21 m over the headwater); its slit windows every `bay` m
        hoist=dict(band=306.5, brick=310.5, bay=4.6, high=5),
        # OSM's outline stands 3-4 m downstream of the hall and misses the intake deck upstream of it (DOM20): the
        # powerhouse is the outline and this band across it; the hall where LoD2's roof is over `min` m a.s.l. (not
        # the intake deck's 301 m), in brick under a tiled roof
        reach=(-26.0, 13.0),
        hall=dict(min=305.0, wall=BRICK, roof=TILE),
        win=dict(bay=4.5, high=8, up=True),
        credits=("Wikimedia Commons: 'Kraftwerk Kachlet in Passau.jpg' and 'Stauwehr des Kraftwerks Kachlet.jpg' "
                 "(High Contrast, CC BY 3.0 de), '20230214 Kraftwerk Kachlet.jpg' (Flocci Nivis, CC BY 4.0), "
                 "'Kachlet Kraftwerk.jpg' (Aconcagua, CC BY-SA 3.0)"),
    ),
)


def _pt(c, r):
    from shapely.geometry import Point
    return Point(c + 0.5, r + 0.5)


def build(vol, g, pal, osm, lod2, note, dam):
    """vol, g: passau.Project views; lod2: (Z m a.s.l., building id, dtm) over the dam's box, as passau._lod2_abs gives
    them; dam: a row of DAMS. Returns the columns of the box it changed (bool, the box's shape)"""
    from shapely.affinity import translate
    from aoi import BASE, C0, R0
    from ways import cells, way_width
    r0, r1, c0, c1 = dam["box"]
    V = vol[:, r0:r1, c0:c1]
    V0 = V.copy()
    Gp = g[r0:r1, c0:c1]  # (written where the headwater now stands in a bay)
    G = Gp.astype(int)
    D, W = G.shape
    Z, B, _ = (np.asarray(a) for a in lod2)
    ids = {k: _pal(pal, v) for k, v in dict(conc=CONC, wet=WET, tops=TOPS, gate=GATE, house=HOUSE, steel=STEEL,
                                            rail=RAIL, hatch=HATCH, glass=GLASS, sheet=SHEET).items()}
    hl = dam.get("hall", {})  # (a colour met is an entry of the region's palette: the Kachlet's only where used)
    ids["hall"] = _pal(pal, hl["wall"]) if "wall" in hl else ids["conc"]
    ids["roof"] = _pal(pal, hl["roof"]) if "roof" in hl else ids["tops"]
    deck_id = pal(DECK, M_CONCRETE)
    mats = np.array([e[3] for e in pal.entries] + [0] * 256)

    out = None
    for oid, typ, t, geom in osm.areas:
        if typ == "way" and oid == dam["outline"]:
            out = translate(geom, C0 - c0, R0 - r0)
    if out is None:
        note(f"{dam['name']}: WARNING no OSM outline {dam['outline']}: not built")
        return np.zeros((D, W), bool)
    rr, cc = cells(out, D, W)
    M = np.zeros((D, W), bool)
    M[rr, cc] = True

    # the frame: u along the crest, v across it (downstream positive), at the cells' centres
    (xa, ya), (xb, yb) = dam["axis"]
    L = math.hypot(xb - xa, yb - ya)
    ax, ay = (xb - xa) / L, (yb - ya) / L
    nx, ny = ay, -ax
    X = c0 + np.arange(W)[None, :] + 0.5
    Y = r0 + np.arange(D)[:, None] + 0.5
    U = (X - xa) * ax + (Y - ya) * ay
    Vv = (X - xa) * nx + (Y - ya) * ny
    uv = lambda x, y: ((x - xa) * ax + (y - ya) * ay, (x - xa) * nx + (y - ya) * ny)  # noqa: E731
    zt = lambda m: int(math.floor(m - BASE))  # noqa: E731  (the top voxel of a surface at m a.s.l.)

    sec = dam["section"]
    pu = sorted(uv(x, y)[0] for x, y in dam["piers"])
    u_sep0 = uv(*dam["sep"]["west"])[0]
    u_sep1, u_east = pu[0] + sec["half"], pu[-1] + sec["half"]
    if "reach" in dam:  # the powerhouse and the separating pier: the outline and the band across it the row gives
        M |= (U >= U[M].min()) & (U < u_sep1) & (Vv >= dam["reach"][0]) & (Vv <= dam["reach"][1])

    # the river beside it: its water and bed as the volume has them, the pools' levels (the water's top voxel)
    top_id = V[np.clip(G - 1, 0, None), np.arange(D)[:, None], np.arange(W)[None, :]]
    wet = (mats[top_id] == M_WATER) & ~ndimage.binary_dilation(M, iterations=3)
    water = int(np.bincount(top_id[wet]).argmax())
    bed = int(np.bincount(V[np.clip(G - 2, 0, None), np.arange(D)[:, None], np.arange(W)[None, :]][wet]).argmax())
    head = int(np.median(G[wet & (Vv < dam["section"]["face"] - 5)])) - 1
    tail = int(np.median(G[wet & (Vv > dam["section"]["tail"] + 5)])) - 1

    # the decks voxelize.py laid along OSM's bridges here: kept from the deck up, built under only; where the surface
    # model's dam stood over a deck (the footbridge along the powerhouse and the weir's face) the deck is laid on
    # between the levels voxelize.py gave it either side, a railing along its open edges
    deck = np.full((D, W), 10 ** 6)  # the deck's lowest voxel kept (else none)
    bridges = []
    for _, t, line in osm.lines:
        if t.get("bridge") in (None, "no") or "highway" not in t:
            continue
        line = translate(line, C0 - c0, R0 - r0)
        r_, c_ = cells(line.buffer(way_width(t) / 2 + 1.0), D, W)
        if not M[r_, c_].any():
            continue
        on = np.zeros((D, W), bool)
        on[r_, c_] = True
        for r, c in zip(r_, c_):
            k = np.flatnonzero(V[:, r, c] == deck_id)
            if len(k):
                deck[r, c] = int(k.max())
        bridges.append((line, way_width(t) / 2, on))
    # what stood there goes: every voxel above the ground in and round the outline but trees and lamps, a deck's
    keep = np.isin(mats, (M_LEAF, M_WOOD, M_LAMP))
    zone = ndimage.binary_dilation(M, iterations=2)
    n_clear = 0
    for r, c in zip(*np.nonzero(zone)):
        top = min(deck[r, c], V.shape[0])
        seg = V[G[r, c]:top, r, c]
        drop = (seg != 0) & ~keep[seg]
        if drop.any():
            seg[drop] = 0
            n_clear += 1

    def fill(r, c, z0, z1, v):
        """voxels z0..z1-1 of a column, never into a kept deck"""
        z1 = min(z1, deck[r, c])
        if z1 > z0:
            V[z0:z1, r, c] = v

    # the crest: the row's (a hoist bridge's top, LoD2's), else LoD2's weir piers'
    crest = zt(dam["crest"]) if "crest" in dam else zt(np.median(Z[M & (B > 0) & (U > u_sep1) & (U < u_east)]))
    lo = tail + 3  # the wet band's top
    v_d0, v_d1 = sec["deck"]
    z_low = tuple(zt(m) for m in sec["low"]) if "low" in sec else None

    def wall(r, c, z1, face="conc"):
        g0 = G[r, c]
        fill(r, c, g0, min(z1, lo), ids["wet"])
        fill(r, c, max(g0, lo), z1, ids[face])

    def low(r, c):
        """a cell of a pier, the separating pier or the abutment outside the deck band, where the row gives them a low
        top (Kachlet: the noses and tails at the footbridge's level): built up to it. False where not"""
        if z_low is None or v_d0 <= Vv[r, c] <= v_d1:
            return False
        z = z_low[0] if Vv[r, c] < v_d0 else z_low[1]
        wall(r, c, z)
        fill(r, c, z, z + 1, ids["tops"])
        return True

    # -- the powerhouse: LoD2's roofs over its hall and switch house, the ledge and intake deck where LoD2 has none
    # over the water, the draft tubes' piers (OSM's narrow outline north of the ledge) sloping to the tailwater
    P = M & (U < u_sep0)
    over = Z > hl["min"] if "min" in hl else Z - BASE > head + 1.5  # (a roof, not the intake's deck)
    roof = np.where(P & (B > 0) & over, np.floor(Z - BASE), -1).astype(int)
    hall = roof >= 0
    on_deck = P & (deck < 10 ** 6)  # (the footbridge, along the ledge)
    ledge = int(np.median(deck[on_deck])) if on_deck.any() else head + 1
    body = ndimage.binary_opening(P, structure=np.ones((5, 5)))
    tails = P & ~body & (Vv > 0)
    d_tail = ndimage.distance_transform_edt(~body)
    sc0, sc1, sr0, sr1 = dam.get("sheet", (0, 0, 0, 0))
    for r, c in zip(*np.nonzero(P)):
        if hall[r, c]:
            wall(r, c, roof[r, c], "hall")
            sheet = sr0 <= r0 + r < sr1 and sc0 <= c0 + c < sc1
            fill(r, c, roof[r, c], roof[r, c] + 1, ids["sheet"] if sheet else ids["roof"])
        elif tails[r, c]:
            t = int(round(ledge - 1.5 * d_tail[r, c]))
            if t > tail:
                wall(r, c, t + 1, "wet")
        else:  # the ledge downstream, the intake's deck upstream
            t = ledge if Vv[r, c] > 0 else head + 1
            wall(r, c, t)
            fill(r, c, t, t + 1, ids["tops"])
    # the hall's windows: along its downstream face (a roof cell with the ledge in front of it), from the ledge up; with
    # the row's `up`, along its upstream face too (over the intake's deck)
    win = dam["win"]
    n_win = 0
    for side, sill in ((1.0, ledge), (-1.0, head + 1))[:2 if win.get("up") else 1]:
        for r, c in zip(*np.nonzero(hall)):
            f = (int(math.floor(r + 0.5 + side * ny)), int(math.floor(c + 0.5 + side * nx)))
            if not (0 <= f[0] < D and 0 <= f[1] < W) or hall[f] or (U[r, c] % win["bay"]) >= 1.0:
                continue
            z1 = roof[r, c] - 1
            z0 = max(z1 - win["high"], sill + 2)
            if z1 > z0:
                V[z0:z1, r, c] = ids["glass"]
                n_win += 1
    # the turbines' hatches: their covers a voxel or two over the roof
    hatches = dam.get("hatches", dict(at=[], top=0.0, half=0.0))
    hz = zt(hatches["top"])
    h = hatches["half"]
    for x, y in hatches["at"]:
        hu, hv = uv(x, y)
        for r, c in zip(*np.nonzero(hall & (abs(U - hu) <= h) & (abs(Vv - hv) <= h))):
            fill(r, c, roof[r, c], max(roof[r, c], hz) + 1, ids["hatch"])  # (LoD2's roof rises over some)

    # -- the separating pier: the crest's height across the dam, its training wall downstream to DOM20's top
    S = M & (U >= u_sep0) & (U < u_sep1)
    for r, c in zip(*np.nonzero(S)):
        if Vv[r, c] < v_d0 and low(r, c):
            continue
        if Vv[r, c] <= v_d1:
            wall(r, c, crest)
            fill(r, c, crest, crest + 1, ids["tops"])
        else:
            wall(r, c, zt(dam["sep"]["wall"]) + 1)

    # -- the weir: piers with round noses and sloping tails, a gate in each bay holding the headwater, the water
    # running down the apron below it, the bridge's deck band and girders, a hoist house on each pier
    Wr = M & (U >= u_sep1) & (U < u_east)
    near_pier = np.full((D, W), np.inf)
    for p in pu:
        near_pier = np.minimum(near_pier, abs(U - p))
    hw = sec["half"]
    v_face, v_gate, v_tail = sec["face"], sec["gate"], sec["tail"]
    pier = (near_pier <= hw) & (Vv >= v_face) & (Vv <= v_tail)
    for p in pu:  # the noses: half discs upstream of the face (low tails: round too)
        pier |= (np.hypot(U - p, Vv - v_face) <= hw) & (Vv < v_face)
        if z_low is not None:
            pier |= (np.hypot(U - p, Vv - v_tail) <= hw) & (Vv > v_tail)
    pier &= Wr | ~M  # (its nose and tail out over the river; the separating pier's own the outline's)
    n_gate = 0
    for r, c in zip(*np.nonzero(Wr | pier)):
        v = Vv[r, c]
        g0 = G[r, c]
        if pier[r, c]:
            if low(r, c):
                pass
            elif v <= v_d1:
                wall(r, c, crest)
                fill(r, c, crest, crest + 1, ids["tops"])
            else:  # the tail: down from the crest to the tailwater over its length
                t = int(round(crest - (crest - tail - 1) * (v - v_d1) / (v_tail - v_d1)))
                wall(r, c, t + 1)
            continue
        if v < v_gate - 1.0:  # the headwater, up to the gate: bed and water as the pool beside
            if g0 < head + 1:
                V[g0:head, r, c] = bed
                V[head, r, c] = water
                Gp[r, c] = head + 1
        elif v < v_gate + 1.0:  # the gate, its top over the headwater
            V[g0:head + 2, r, c] = ids["gate"]
            n_gate += 1
        elif "apron" in sec:  # the floor under the running water falling from the gate's sill to the tailwater
            t = head - int(round((head - tail) * min(1.0, (v - v_gate - 1.0) / (sec["apron"] - v_gate - 1.0))))
            if g0 - 1 > t:
                V[t + 1:min(g0, deck[r, c]), r, c] = 0
                V[t, r, c] = water
                Gp[r, c] = t + 1
        elif g0 - 1 > tail:  # the apron under the running water
            V[g0 - 1, r, c] = water
        if v_d0 <= v <= v_d1 and "hoist" not in dam:  # the bridge's deck band at the crest, its girders under the edges
            fill(r, c, crest - 1, crest + 1, ids["tops"])
            if abs(v - v_d0) < 1.0 or abs(v - v_d1) < 1.0:
                fill(r, c, crest - 3, crest - 1, ids["steel"])
    # the hoist houses: glazed, on the piers over the gates
    h0, h1 = sec.get("house", (0.0, -1.0))
    ztop = zt(dam.get("house_top", 0.0))
    for p in pu:
        for r, c in zip(*np.nonzero((abs(U - p) <= hw + 1.0) & (Vv >= h0) & (Vv <= h1))):
            edge = abs(abs(U[r, c] - p) - (hw + 1.0)) < 1.0 or abs(Vv[r, c] - h0) < 1.0 or abs(Vv[r, c] - h1) < 1.0
            fill(r, c, crest + 1, ztop, ids["house"])
            if edge and ztop - 1 > crest + 2:
                fill(r, c, crest + 2, ztop - 1, ids["glass"])
            fill(r, c, ztop, ztop + 1, ids["sheet"])

    # -- the abutment beyond the last pier: the crest's height
    for r, c in zip(*np.nonzero(M & (U >= u_east))):
        if low(r, c):
            continue
        wall(r, c, crest)
        fill(r, c, crest, crest + 1, ids["tops"])

    # -- the hoist bridge (Kachlet): one brick box along the deck band from the separating pier over the bays and the
    # piers to the abutment, on a concrete band, open under it; slit windows along both faces
    hb = dam.get("hoist")
    if hb:
        zb, zr = zt(hb["band"]), zt(hb["brick"])
        for r, c in zip(*np.nonzero((M | pier) & (U >= u_sep0) & (Vv >= v_d0) & (Vv <= v_d1))):
            fill(r, c, zb, zr, ids["conc"])
            fill(r, c, zr, crest, ids["hall"])
            fill(r, c, crest, crest + 1, ids["tops"])
            if (abs(Vv[r, c] - v_d0) < 1.0 or abs(Vv[r, c] - v_d1) < 1.0) and U[r, c] % hb["bay"] < 1.0:
                fill(r, c, crest - 1 - hb["high"], crest - 1, ids["glass"])

    # -- the decks laid on where the surface model's dam had buried them, their railings
    n_laid = 0
    for line, half, on in bridges:
        zs = [(line.project(_pt(c, r)), deck[r, c]) for r, c in zip(*np.nonzero(on & (deck < 10 ** 6)))]
        if not zs:
            continue
        zs.sort()
        s_, z_ = np.array(zs, float).T
        for r, c in zip(*np.nonzero(on)):
            d = line.distance(_pt(c, r))
            z = int(round(np.interp(line.project(_pt(c, r)), s_, z_)))
            if d <= half and deck[r, c] >= 10 ** 6:
                V[z:z + 4, r, c] = 0  # (its headroom)
                V[z, r, c] = deck_id
                if d > half - 0.7:  # (its edge: the railing, as voxelize.py sets it on a deck's edge)
                    V[z + 1, r, c] = ids["rail"]
                deck[r, c] = z
                n_laid += 1

    # -- the gantry crane's two portals: legs from whatever they stand on, box beams across the dam at the top
    cr = dam.get("crane")
    cu, ctop = (uv(*cr["at"])[0], zt(cr["top"])) if cr else (0.0, 0)
    for off in ((-4.0, 4.0) if cr else ()):
        u_ = cu + off
        legs = (abs(U - u_) <= 1.0) & np.logical_or.reduce([abs(Vv - lv) <= 1.0 for lv in cr["legs"]])
        beam = (abs(U - u_) <= 1.0) & (Vv >= cr["beam"][0]) & (Vv <= cr["beam"][1])
        for r, c in zip(*np.nonzero(legs | beam)):
            nz = np.flatnonzero(V[:ctop, r, c])
            base = int(nz[-1]) + 1 if len(nz) else G[r, c]
            if legs[r, c]:
                V[base:ctop - 2, r, c] = ids["steel"]
            V[ctop - 2:ctop + 1, r, c] = ids["steel"]
    if cr:
        for r, c in zip(*np.nonzero((abs(U - cu) <= 3.0) & (abs(Vv - (cr["legs"][0] + cr["legs"][1]) / 2) <= 2.5))):
            V[ctop - 1:ctop + 2, r, c] = ids["house"]  # the trolley's cabin between the beams

    parts = (f"and {len(hatches['at'])} hatches, the crane's two portals" if cr else
             "under a hoist bridge" if hb else "")
    note(f"{dam['name']}: weir of {len(pu) - 1} bays ({n_gate} gate cells, headwater at {head + BASE + 1} m, "
         f"tailwater at {tail + BASE + 1} m), powerhouse with {n_win} windows {parts}, {n_laid} cells of deck "
         f"laid on ({n_clear} columns of the surface model's mass cleared first); after {dam['credits']}")
    return (V != V0).any(axis=0)
