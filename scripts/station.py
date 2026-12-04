"""Passau Hauptbahnhof, the ZOB and the Schanzl built by hand over the open data (passau.place), as the castles
(veste.py) and the dams (dams.py) are: the outlines OSM's (the ZOB's roof LoD2's, OSM has none), the heights LoD2's at
build time, and what the data cannot give drawn after photographs. A place is a row of PLACES.

The station (1860, classicist, ~130 m): OSM draws it as seven parts, three pavilions and the tall middle block under
low hipped roofs, the one-storey links between them under gabled ones (their shape and storeys OSM's tags). Each part
stands on its outline from the ground to LoD2's eaves (the lower quarter of its roof over the part's inner cells:
the canopy along the track side caps its edge cells), its roof up to LoD2's ridge; ochre render, white corner
pilasters and a white cornice, round-arched windows (glass under a white arch stone) set a metre in, a row a storey.
The platforms' canopies (OSM's `building=roof`) are flat slabs at LoD2's height on a row of steel posts down their
middle, never under 4 m over the platform (the coaches' room: the gate road-headroom's trains).

The ZOB (2009): one flat roof, a triangle with a long slot and a diamond over the Infopoint cut out, its top planted
(sedum, round skylights), a white rim, a pale underside, on pairs of slanted steel posts set off the drives and paths.
The Infopoint under it: green and pale glass panels under a white band.

The Schanzl: the Schanzlturm, ten storeys of grey-beige render under a steep copper roof, sculpted corbels jutting at
its four top corners; on its south face a recessed bay of window bands over dark-brown cladding under a balcony band,
the east and west faces nearly blank (three small windows on balconettes), office windows north. The Parkhaus
Schanzl: open decks between white parapet bands, concrete floors on a grid of pillars, the top deck open to the sky.

Sources (open): OSM's outlines, parts and tags, LoD2's heights, DOP20 (the ZOB's skylights and openings). Photographs
on Wikimedia Commons:
  "Passau, Hauptbahnhof v NW, 4.jpeg" and "Passau, Hauptbahnhof v SO, 9.jpeg" (Renardo la vulpo, CC BY-SA 4.0): the
    town and the track fronts -- ochre render, white pilasters and cornices, round-arched windows, the grey hipped
    roofs, the long canopy along the house platform
  "Der Hauptbahnhof Passau.jpg" (High Contrast, CC BY 3.0 de), "Passau Hauptbahnhof 2017 02.jpg" (Simon Legner,
    CC BY-SA 4.0): the island platforms' flat canopies on one row of posts
  "Hauptbahnhof Passau.jpg" (Aconcagua, CC BY-SA 3.0): the pavilions and the links from the west
  "ZOB Passau von oben.JPG", "Busse am ZOB in Passau.JPG", "Kapfinger-Turm und ZOB.jpg" (High Contrast, CC BY 3.0 de):
    the ZOB's planted triangle with its slot and diamond and white rim, the silver underside, the slanted post pairs,
    the Infopoint's green glass
  "Schanzl-Turm in Passau.jpg" (High Contrast, CC BY 3.0 de), "GER Passau, Am Schanzl 001.jpg" (-wuppertaler,
    CC BY 4.0): the Schanzlturm's render, copper roof, corbels, window bands and balconettes
  "Schanzlbruecke Passau.jpg" (Aconcagua, CC BY-SA 3.0): the car park's white bands on the Donaulaende, from above
"""
import math

import numpy as np
from scipy import ndimage

from constants import M_CONCRETE, M_GRASS, M_LAMP, M_LEAF, M_ROOF, M_SOLID, M_WOOD
from veste import (COPPER, GLASS, SHEET, WHITE, _face_toward, _faces, _pal, _smooth, _wall_cell,
                   smooth)

CREDITS = dict(
    hbf=("Wikimedia Commons: 'Passau, Hauptbahnhof v NW, 4.jpeg' and 'Passau, Hauptbahnhof v SO, 9.jpeg' (Renardo la "
         "vulpo, CC BY-SA 4.0), 'Der Hauptbahnhof Passau.jpg' (High Contrast, CC BY 3.0 de), 'Passau Hauptbahnhof "
         "2017 02.jpg' (Simon Legner, CC BY-SA 4.0), 'Hauptbahnhof Passau.jpg' (Aconcagua, CC BY-SA 3.0)"),
    zob=("Wikimedia Commons: 'ZOB Passau von oben.JPG', 'Busse am ZOB in Passau.JPG' and 'Kapfinger-Turm und ZOB.jpg' "
         "(High Contrast, CC BY 3.0 de)"),
    schanzl=("Wikimedia Commons: 'Schanzl-Turm in Passau.jpg' (High Contrast, CC BY 3.0 de), 'GER Passau, Am Schanzl "
             "001.jpg' (-wuppertaler, CC BY 4.0), 'Schanzlbruecke Passau.jpg' (Aconcagua, CC BY-SA 3.0)"),
)

OCHRE = ((226, 156, 92), M_SOLID)  # the station's render (plain: its windows are drawn, not the shader's storeys)
CANOPY = ((150, 152, 150), M_ROOF)  # the canopies' sheet
FASCIA = ((214, 214, 208), M_SOLID)  # their edge
POST = ((84, 88, 92), M_SOLID)  # the canopies' steel posts (dark grey; M_METAL reads black at a voxel)
SEDUM = ((132, 146, 76), M_GRASS)  # the ZOB's planted roof
SILVER = ((204, 208, 210), M_SOLID)  # its underside and posts
PANEL = ((72, 150, 104), M_SOLID)  # the Infopoint's green glass panels (plain: M_WINDOW reads black from afar)
PALE = ((176, 204, 196), M_SOLID)  # and its pale ones
GRAVEL = ((196, 190, 176), M_SOLID)  # its roof
RENDER = ((176, 168, 152), M_SOLID)  # the Schanzlturm's grey-beige rough render
CORBEL = ((196, 188, 172), M_SOLID)  # its corbels and balcony bands, lighter
CLAD = ((92, 72, 58), M_SOLID)  # the dark-brown cladding between its window bands
DECKC = ((150, 150, 146), M_CONCRETE)  # the car park's floors and pillars
TARMAC = ((96, 98, 102), M_SOLID)  # its top deck

PLACES = dict(
    hbf=dict(
        name="Passau Hauptbahnhof",
        # what it is built in and reads: rows r0..r1, columns c0..c1 of the project grid (passau.SET_PIECES)
        box=(790, 905, 780, 975),
        # the station building (cleared over) and its parts, west to east; storeys and roof shape OSM's tags
        outline=27355995,
        parts=(159245416, 159245413, 159245418, 159245411, 159245419, 159245409, 159245417),
        bay=3.6,  # the windows' rhythm along a face (the photographs: ~5 bays to the middle block's front)
        # the canopies: along the house platform, over the two island platforms, the shelter on the far one
        canopies=(446242058, 367435339, 367435340, 367435316, 480215996),
        # the station's other roofs OSM maps over it (cleared with it: the entrance's, at its roof's height)
        roofs=(367435342,),
        post=10,  # m between a canopy's posts
    ),
    zob=dict(
        name="ZOB",
        box=(925, 1000, 1260, 1332),
        area=8092902,  # OSM's bus station: the roof is LoD2's building of most cells in it over `over` m
        over=5.0,
        kiosk=244558862,  # the Infopoint under the diamond
        posts=8,  # pairs of posts, at least `spacing` m apart
        spacing=12,
    ),
    schanzl=dict(
        name="Schanzl",
        box=(630, 705, 1266, 1336),
        # the tower; its faces by the photographs: the south one window bands in a recessed bay, east and west three
        # small windows on balconettes, the north one office windows (no photograph: as the bands' storeys)
        tower=101516588,
        carpark=101516572,
    ),
)


def build(vol, g, pal, osm, lod2, note, k):
    """vol, g: passau.Project views; lod2: (Z m a.s.l., building id, dtm) over the place's box, as passau._lod2_abs
    gives them; k: a key of PLACES. Returns the columns of the box it changed (bool, the box's shape)"""
    from aoi import C0, R0
    import passau
    place = PLACES[k]
    r0, r1, c0, c1 = place["box"]
    V = vol[:, r0:r1, c0:c1]
    V0 = V.copy()
    G = g[r0:r1, c0:c1].astype(int)
    D, W = G.shape
    Z, B, dtm = (np.asarray(a) for a in lod2)
    off = float(np.median(G - dtm))
    ways = np.zeros((D, W), bool)  # the mapped streets and paths on the ground: nothing stands on them
    if passau._WAYS[0] is not None:
        ways = np.asarray(passau._WAYS[0][r0:r1, c0:c1])
    ids = {k: _pal(pal, v) for k, v in dict(
        ochre=OCHRE, white=WHITE, sheet=SHEET, glass=GLASS, canopy=CANOPY, fascia=FASCIA, post=POST, sedum=SEDUM,
        silver=SILVER, panel=PANEL, pale=PALE, gravel=GRAVEL, render=RENDER, corbel=CORBEL, clad=CLAD,
        copper=COPPER, deck=DECKC, tarmac=TARMAC).items()}
    mats = np.array([e[3] for e in pal.entries] + [0] * 256)
    keep = np.isin(mats, (M_LEAF, M_WOOD, M_LAMP))
    ctx = dict(V=V, G=G, Z=Z, B=B, off=off, ids=ids, keep=keep, mats=mats, ways=ways, D=D, W=W,
               shape=lambda oid: _outline(osm, oid, C0 - c0, R0 - r0, D, W),
               buildings=lambda skip: _buildings(osm, skip, C0 - c0, R0 - r0, D, W), lines=osm.lines,
               dx=C0 - c0, dy=R0 - r0)
    what = dict(hbf=_hbf, zob=_zob, schanzl=_schanzl)[k](ctx, place)
    note(f"{place['name']}: {what}; after {CREDITS[k]}")
    return (V != V0).any(axis=0)


def _outline(osm, oid, dx, dy, D, W):
    """(tags, geometry in the box's cells, mask) of an OSM way's outline, or None"""
    from shapely.affinity import translate
    from ways import cells
    for i, typ, t, geom in osm.areas:
        if typ == "way" and i == oid:
            gg = translate(geom, dx, dy)
            rr, cc = cells(gg, D, W)
            m = np.zeros((D, W), bool)
            m[rr, cc] = True
            return t, gg, m
    return None


def _buildings(osm, skip, dx, dy, D, W):
    """the cells of OSM's buildings and parts in the box, but the ways `skip`"""
    from shapely.affinity import translate
    from ways import cells
    m = np.zeros((D, W), bool)
    for i, typ, t, geom in osm.areas:
        if not (t.get("building") or t.get("building:part")) or (typ == "way" and i in skip):
            continue
        x0, y0, x1, y1 = geom.bounds
        if x1 + dx >= 0 and x0 + dx <= W and y1 + dy >= 0 and y0 + dy <= D:
            rr, cc = cells(translate(geom, dx, dy), D, W)
            m[rr, cc] = True
    return m


def _edt(m):
    return ndimage.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]


def _clear(ctx, m, lo=0):
    """every voxel from `lo` m over the ground up in the cells of m, but trees and lamps"""
    V, G, keep = ctx["V"], ctx["G"], ctx["keep"]
    n = 0
    for r, c in zip(*np.nonzero(m)):
        seg = V[G[r, c] + lo:, r, c]
        drop = (seg != 0) & ~keep[seg]
        if drop.any():
            seg[drop] = 0
            n += 1
    return n


def _vz(ctx, metres):
    """the voxel z of a height in m a.s.l. (the ground's levels: g over the DTM)"""
    return int(round(metres + ctx["off"]))


def _levels(t, default=1):
    try:
        return max(1, int(float(t.get("building:levels", default))))
    except ValueError:
        return default


# ---------------------------------------------------------------- the station


def _hbf(ctx, p):
    V, G, Z, ids = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"]
    st = ctx["shape"](p["outline"])
    parts = [(oid, ctx["shape"](oid)) for oid in p["parts"]]
    gone = [oid for oid, s in parts if s is None]  # (a part OSM redrew under a new id, or removed: not built)
    parts = [(oid, s) for oid, s in parts if s is not None]
    _smooth({oid: (gg, m) for oid, (_, gg, m) in parts})  # (OSM's outlines' one-cell bumps and notches: smooth())
    union = np.zeros((ctx["D"], ctx["W"]), bool)
    for _, (_, _, m) in parts:
        union |= m
    if st is not None:
        union |= st[2]
    # what stood there goes, a ring of 2 m round it too (the surface model's station stood off OSM's outline), but
    # other buildings
    mine = {p["outline"], *p["parts"], *p["canopies"], *p["roofs"]}
    n_clear = _clear(ctx, ndimage.binary_dilation(union, iterations=2) & ~ctx["buildings"](mine))
    # the canopies first: the windows look for open air in front of them
    n_can, n_posts = 0, 0
    for oid in p["canopies"]:
        s = ctx["shape"](oid)
        if s is None:
            continue
        a, b = _canopy(ctx, s[2] & ~union, p["post"])
        n_can += a
        n_posts += b
    e_all = _edt(union)
    n_win = 0
    eaves = {}
    for oid, (t, gg, m) in parts:
        gz = int(np.median(G[m]))
        e = _edt(m)
        inner = m & (e >= 2.5) & np.isfinite(Z)
        zs = Z[inner] if inner.sum() >= 10 else Z[m & np.isfinite(Z)]
        eave = _vz(ctx, np.percentile(zs, 25))
        gabled = t.get("roof:shape") == "gabled"
        # a gabled link runs into the pavilions either side: its slope by the distance to the station's outer walls
        er = e_all if gabled else e
        em = float(er[m].max())
        # (a low roof, ~25 degrees: LoD2's highest cells over a link can be the taller block's beside it)
        ridge = min(max(_vz(ctx, np.percentile(zs, 95)), eave + 1), eave + int(round(0.5 * em)))
        edge = m & (e < 1.5)
        for r, c in zip(*np.nonzero(m)):
            col = V[:, r, c]
            g0 = G[r, c]
            if eave <= g0 + 1:
                continue
            col[g0:eave] = ids["ochre"]
            if edge[r, c]:
                col[eave - 1] = ids["white"]  # the cornice
            top = eave + int(round((ridge - eave) * (er[r, c] - 1) / max(em - 1, 1)))
            col[eave:top + 1] = ids["sheet"]
        n_win += _arched(ctx, gg, m, gz, eave, _levels(t), p["bay"])
        _pilasters(ctx, gg, m, eave)
        eaves[oid] = eave
    for oid, (t, gg, m) in parts:
        smooth(f"{p['name']}: part {oid}", V, G, gg, m, union, eaves[oid], p["box"][::2])
    return (f"{len(parts)} parts of the station on their outlines ({n_clear} columns cleared first), {n_win} "
            f"windows; {n_can} cells of platform canopy on {n_posts} posts"
            + (f"; WARNING no OSM outline for parts {gone}" if gone else ""))


def _arched(ctx, gg, m, gz, eave, storeys, bay):
    """a round-arched window a bay along each straight face, one a storey: glass 1 m wide set a metre in, a white
    arch stone over it; none where the face is against another part (no open air in front)"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    h = (eave - gz) / storeys
    win = 3 if h >= 5 else 2
    n = 0
    for (x0, y0), (ux, uy), (nx, ny), L in _faces(gg, 4.0):
        nb = int((L - 2.5) // bay) + 1
        span = (nb - 1) * bay
        for i in range(nb):
            tt = L / 2 - span / 2 + i * bay
            hit = _wall_cell(m, x0 + ux * tt, y0 + uy * tt, nx, ny)
            if hit is None:
                continue
            r, c, inner, front = hit
            for k in range(storeys):
                z0 = int(round(G[r, c] + k * h + max(1.0, (h - win - 1) / 2)))
                if z0 + win >= eave - 1:
                    continue
                if front is not None and V[z0, front[0], front[1]] != 0:  # (under a canopy's edge: still a window)
                    continue
                if inner is not None:
                    V[z0:z0 + win, r, c] = 0
                    V[z0:z0 + win, inner[0], inner[1]] = ids["glass"]
                else:
                    V[z0:z0 + win, r, c] = ids["glass"]
                V[z0 + win, r, c] = ids["white"]
                n += 1
    return n


def _pilasters(ctx, gg, m, eave):
    """white pilasters up the outer corners, the cells either side of each corner of the outline"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    e = _edt(m)
    D, W = m.shape
    poly = gg if gg.geom_type == "Polygon" else max(gg.geoms, key=lambda q: q.area)
    for x, y in list(poly.simplify(1.2).exterior.coords)[:-1]:
        for dr in (-2, -1, 0, 1):
            for dc in (-2, -1, 0, 1):
                r, c = int(math.floor(y)) + dr, int(math.floor(x)) + dc
                if 0 <= r < D and 0 <= c < W and m[r, c] and e[r, c] < 1.5 and math.hypot(r + .5 - y, c + .5 - x) < 1.8:
                    V[G[r, c]:eave, r, c] = np.where(V[G[r, c]:eave, r, c] == ids["ochre"], ids["white"],
                                                     V[G[r, c]:eave, r, c])


def _canopy(ctx, m, every):
    """a flat canopy over the cells of m: a slab at LoD2's height (at least 4 m over the platform), a pale edge, steel
    posts down its middle every `every` m. Returns (cells, posts)"""
    V, G, Z, ids = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"]
    if m.sum() < 4:
        return 0, 0
    zs = Z[m & np.isfinite(Z)]
    gz = int(G[m].max())
    slab = max(_vz(ctx, np.median(zs)) - 1 if len(zs) else gz + 4, gz + 4)
    _clear(ctx, m)
    e = _edt(m)
    for r, c in zip(*np.nonzero(m)):
        V[slab, r, c] = ids["fascia"] if e[r, c] < 1.5 else ids["canopy"]
    rail = _tracks(ctx["lines"], ctx)
    # the posts on the canopy's spine: its cells farthest from the edge, along its long axis
    rr, cc = np.nonzero(m)
    pts = np.c_[cc + 0.5, rr + 0.5]
    mu = pts.mean(0)
    w, v = np.linalg.eigh(np.cov((pts - mu).T))
    s = (pts - mu) @ v[:, 1]
    n = 0
    for u in np.arange(s.min() + every / 2, s.max() - 1, every):
        near = np.abs(s - u) < 1.0
        if not near.any():
            continue
        k = np.flatnonzero(near)[np.argmax(e[rr[near], cc[near]])]
        r, c = rr[k], cc[k]
        if V[G[r, c] - 1, r, c] == 0 or rail[max(r - 2, 0):r + 3, max(c - 2, 0):c + 3].any():
            continue  # (no post on a track or beside it: the coaches' room)
        V[G[r, c]:slab, r, c] = ids["post"]
        n += 1
    return int(m.sum()), n


# ---------------------------------------------------------------- the ZOB


FOOT = ("footway", "path", "pedestrian", "platform", "steps", "cycleway", "bridleway", "corridor")


def _drives(lines, ctx):
    """the cells of the mapped drives (roads, the bus lanes) in the box, a metre wider either side than mapped"""
    from shapely.affinity import translate
    from ways import cells, way_width
    dx, dy = ctx["dx"], ctx["dy"]
    m = np.zeros((ctx["D"], ctx["W"]), bool)
    for _, t, line in lines:
        hw = t.get("highway")
        if not hw or hw in FOOT or t.get("bridge") not in (None, "no") or way_width(t) <= 0:
            continue
        x0, y0, x1, y1 = line.bounds
        if x1 + dx >= -10 and x0 + dx <= ctx["W"] + 10 and y1 + dy >= -10 and y0 + dy <= ctx["D"] + 10:
            band = translate(line, dx, dy).buffer(way_width(t) / 2 + 1.0, cap_style="flat")
            m[cells(band, ctx["D"], ctx["W"])] = True
    return m


def _tracks(lines, ctx):
    """the cells of the open-air tracks' rails in the box (the viewer draws them, lines.py: they are not in the ground)"""
    from shapely.affinity import translate
    from lines import TRACKS
    from ways import cells, underground
    dx, dy = ctx["dx"], ctx["dy"]
    m = np.zeros((ctx["D"], ctx["W"]), bool)
    for _, t, line in lines:
        if t.get("railway") not in TRACKS or underground(t):
            continue
        x0, y0, x1, y1 = line.bounds
        if x1 + dx >= -10 and x0 + dx <= ctx["W"] + 10 and y1 + dy >= -10 and y0 + dy <= ctx["D"] + 10:
            m[cells(translate(line, dx, dy).buffer(0.8, cap_style="flat"), ctx["D"], ctx["W"], True)] = True
    return m


def _zob(ctx, p):
    V, G, Z, B, ids = ctx["V"], ctx["G"], ctx["Z"], ctx["B"], ctx["ids"]
    area = ctx["shape"](p["area"])
    if area is None:
        return "WARNING no OSM outline of the bus station: not built"
    a = area[2] & (B > 0) & (Z + ctx["off"] - G >= p["over"])
    bids, cnt = np.unique(B[a], return_counts=True)
    if not len(bids):
        return "WARNING no LoD2 roof over the bus station: not built"
    roof = B == bids[np.argmax(cnt)]
    roof = ndimage.binary_opening(roof, iterations=1)  # (LoD2's ragged single cells along the slot)
    top = _vz(ctx, np.percentile(Z[roof], 75)) - 1
    kiosk = ctx["shape"](p["kiosk"])
    n_clear = _clear(ctx, roof, lo=5)
    e = _edt(roof)
    for r, c in zip(*np.nonzero(roof)):
        edge = e[r, c] < 1.5
        V[top - 1, r, c] = ids["white"] if edge else ids["silver"]
        sky = (r + 3) % 7 == 0 and (c + 2) % 7 == 0 and e[r, c] >= 3
        V[top, r, c] = ids["white"] if edge or sky else ids["sedum"]
    # the posts: pairs leaning together, their feet a metre either side of a cell off the drives (on the islands
    # between the bus lanes, as the photographs have them)
    free = roof & ~_drives(ctx["lines"], ctx) & (e >= 2)
    if kiosk is not None:
        free &= ~ndimage.binary_dilation(kiosk[2], iterations=2)
    cand = sorted(zip(*np.nonzero(free)), key=lambda rc: -e[rc])
    feet = []
    for r, c in cand:
        if len(feet) >= p["posts"]:
            break
        if all(math.hypot(r - a_, c - b_) >= p["spacing"] for a_, b_ in feet) and free[r, c - 1] and free[r, c + 1]:
            feet.append((r, c))
    for r, c in feet:
        z0 = G[r, c]
        for side in (-1, 1):
            last = c + side
            for k in range(z0, top - 1):
                f = (k - z0) / max(top - 2 - z0, 1)  # (0 at the foot, 1 under the roof)
                cc = c + side * int(round(1.4 * (1 - f)))
                # (a step inwards keeps the voxel below it too: face to face, so the roof stands on its posts)
                V[k, r, min(cc, last):max(cc, last) + 1] = ids["silver"]
                last = cc
    n_k = 0
    if kiosk is not None:
        _, kg, km = kiosk
        zk = Z[km & np.isfinite(Z)]
        kt = _vz(ctx, np.median(zk)) - 1 if len(zk) else int(np.median(G[km])) + 5
        _clear(ctx, km)
        ek = _edt(km)
        for r, c in zip(*np.nonzero(km)):
            g0 = G[r, c]
            if ek[r, c] < 1.5:
                pane = ids["panel"] if ((r + c) // 2) % 3 == 0 else ids["pale"]
                V[g0:kt - 1, r, c] = pane
                V[kt - 1:kt + 1, r, c] = ids["white"]
            else:
                V[g0:kt, r, c] = ids["white"]
                V[kt, r, c] = ids["gravel"]
            n_k += 1
    return (f"the roof, {int(roof.sum())} cells at {top + 1} m over the volume's floor ({n_clear} columns of the "
            f"surface model's cleared first), {len(feet)} pairs of posts, the Infopoint ({n_k} cells)")


# ---------------------------------------------------------------- the Schanzl


def _schanzl(ctx, p):
    out = []
    t = ctx["shape"](p["tower"])
    if t is not None:
        out.append(_tower(ctx, *t))
    cp = ctx["shape"](p["carpark"])
    if cp is not None:
        out.append(_carpark(ctx, *cp))
    return "; ".join(out)


def _tower(ctx, t, gg, m):
    V, G, Z, ids = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"]
    e = _edt(m)
    edge = m & (e < 1.5)
    eave = _vz(ctx, np.percentile(Z[edge & np.isfinite(Z)], 50))
    ridge = max(_vz(ctx, np.percentile(Z[m & np.isfinite(Z)], 95)), eave + 2)
    gz = int(np.median(G[m]))
    storey = (eave - gz) / _levels(t, 10)
    n_clear = _clear(ctx, ndimage.binary_dilation(m, iterations=1) & ~ctx["ways"])
    for r, c in zip(*np.nonzero(m)):
        g0 = G[r, c]
        V[g0:eave, r, c] = ids["render"]
        # the steep roof: a mansard's lower slope rising 1.5 m a metre in, flat over the ridge
        V[eave:min(ridge, eave + int(round(1.5 * e[r, c]))) + 1, r, c] = ids["copper"]
    D, W = m.shape
    # the corbels: jutting out round each top corner, the cells outside its two faces and the one diagonally between
    # them (face to face with the wall: nothing of them hangs in the air)
    poly = gg if gg.geom_type == "Polygon" else max(gg.geoms, key=lambda q: q.area)
    cx, cy = poly.centroid.x, poly.centroid.y
    n_corb = 0
    for x, y in list(poly.simplify(1.2).exterior.coords)[:-1]:
        dx, dy = int(np.sign(x - cx)), int(np.sign(y - cy))
        r0_, c0_ = int(math.floor(y - dy * 0.5)), int(math.floor(x - dx * 0.5))  # (the corner's own cell)
        for dr, dc in ((dy, 0), (0, dx), (dy, dx)):
            r, c = r0_ + dr, c0_ + dc
            if 0 <= r < D and 0 <= c < W and not m[r, c]:
                V[eave - 4:eave + 1, r, c] = ids["corbel"]
                n_corb += 1
    # the faces
    n_win = 0
    for want, kind in (((0, 1), "bands"), ((0, -1), "office"), ((1, 0), "blank"), ((-1, 0), "blank")):
        f = _face_toward(gg, want)
        if f is None:
            continue
        (x0, y0), (ux, uy), (nx, ny), L = f
        for tt in np.arange(0.5, L, 1.0):
            hit = _wall_cell(m, x0 + ux * tt, y0 + uy * tt, nx, ny)
            if hit is None:
                continue
            r, c, inner, front = hit
            g0 = G[r, c]
            frac = tt / L
            if kind == "bands" and 0.12 < frac < 0.72 and inner is not None:
                # the recessed bay: window bands over cladding up to the balcony band, two storeys of windows over it
                zb = eave - int(round(2 * storey)) - 1
                V[g0 + 1:zb, r, c] = 0
                for z in range(g0 + 1, zb):
                    k = (z - g0) % max(int(round(storey)), 2)
                    V[z, inner[0], inner[1]] = ids["clad"] if k == 0 else ids["glass"]
                if front is not None:
                    V[zb:zb + 2, front[0], front[1]] = ids["corbel"]
                    V[zb, r, c] = ids["corbel"]
                for z in range(zb + 2, eave - 1, max(int(round(storey)), 2)):
                    V[z:z + 2, r, c] = ids["glass"]
                    n_win += 1
                n_win += 1
            elif kind == "office" and 0.15 < frac < 0.85 and int(tt) % 2 == 0:
                for z in np.arange(g0 + 1, eave - 2, storey):
                    V[int(z):int(z) + 2, r, c] = ids["glass"]
                    n_win += 1
            elif kind == "blank" and abs(frac - 0.55) < 0.04:
                for z in np.linspace(g0 + storey * 2, eave - storey * 2, 3):
                    z = int(round(z))
                    V[z:z + 2, r, c] = ids["glass"]
                    if front is not None:
                        V[z - 1, front[0], front[1]] = ids["corbel"]  # the balconette
                    n_win += 1
    return (f"the Schanzlturm ({n_clear} columns cleared, eaves at {eave} m over the volume's floor, {n_corb} cells "
            f"of corbel, {n_win} windows)")


def _carpark(ctx, t, gg, m):
    V, G, Z, ids = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"]
    zs = Z[m & np.isfinite(Z)]
    top = _vz(ctx, np.percentile(zs, 50)) - 1  # the top deck
    gz = int(np.percentile(G[m], 10))
    n = _levels(t, 5)
    decks = [int(round(gz - 1 + k * (top - gz + 1) / (n - 1))) for k in range(n)]
    core = m & np.isfinite(Z) & (Z + ctx["off"] - 1 > top + 1.5)  # (the stair towers LoD2 has over the top deck)
    stair = _vz(ctx, np.max(zs)) - 1 if core.any() else top
    n_clear = _clear(ctx, m)
    e = _edt(m)
    D, W = m.shape
    for r, c in zip(*np.nonzero(m)):
        g0 = G[r, c]
        col = V[:, r, c]
        if core[r, c]:
            col[g0:stair + 1] = ids["white"]
            continue
        pillar = (e[r, c] >= 1.5 and r % 8 == 4 and c % 8 == 4) or e[r, c] < 1.5 and (r + c) % 8 == 0
        if pillar:
            col[g0:top + 1] = ids["deck"] if e[r, c] >= 1.5 else ids["white"]
        for k, z in enumerate(decks):
            if z < g0 - 1:
                continue
            if k == len(decks) - 1:
                col[z] = ids["tarmac"] if e[r, c] >= 1.5 else ids["white"]
                if e[r, c] < 1.5:
                    col[z + 1] = ids["white"]
            elif z >= g0:
                col[z] = ids["deck"] if e[r, c] >= 1.5 else ids["white"]
                if e[r, c] < 1.5:
                    col[z + 1] = ids["white"]  # the parapet band
    return f"the Parkhaus Schanzl ({n_clear} columns cleared, {n} decks up to {top} m over the volume's floor)"
