"""Look at what you build: `node tools/preview.mjs niedernburg` (in web/, ~35 s) rebuilds only this piece and puts it
from every side and at eye height beside the photographs below (data/cache/preview/niedernburg/sheet.png).

Kloster Niedernburg, the Benedictine nunnery at the Inn end of the old town, and its church of the Holy Cross (the
Romanesque basilica, its two west towers of the 12th century), built by hand over the open data (passau.niedernburg):
OSM's outlines and LoD2's heights read at build time, the hand work in the towers, the west front, the openings and
the colours.

The photographs show two slim white towers either side of a low west front facing Jesuitengasse. Each tower: a plain
shaft, a ledge with a frieze of small arches under it at about half its height, above it on each face a belfry window
of two round-headed lights (dark louvres, a column between) in a round-headed recess, then a gable on each face (an
arched frieze along its slopes, a small square hole) and between the four gables a Rhenish helm of pale green copper,
its rhomb faces rising from the gables' tips to a ball and cross. The front between them reaches to the towers' ledge,
flat-topped behind a grey-green sheet edge, a big round-headed window over a portal in a stone frame. The nave behind
is white under pale green copper. The convent round its cloister is white with green window frames and green bands
up its corners.

LoD2 has each tower as a 7 m square, its eaves 23-27 m and its tip 34-35 m over the ground: the shafts here stand on
LoD2's squares and the helms' cross ends at its tip. The nave and the convent keep LoD2's roofs (their columns are not
claimed, so the build keeps LoD2's roof planes on them); only their colours and windows are hand work. The brief asked
for red tiles on the convent: DOP20 and the photograph from the Oberhaus show its roofs dark grey slate, so they keep
the orthophoto's colour; the wing along Jesuitengasse west of the church (ochre in the photographs) is left as built.

Sources (open): OSM's outlines (the church, way 115857223; the convent, relation 1608586), LoD2's heights, DOP20 for
the roofs' colour. Photographs on Wikimedia Commons:
  "Passau, die Klosterkirche zum Heiligen Kreuz.jpg" (Dguendel, CC BY 3.0): the towers and the front from the west
  "Kloster Niedernburg Passau 01.jpg" (H.Helmlechner, CC BY-SA 4.0): the towers over Jesuitengasse -- the belfry
    windows, the gables and their friezes, the helms, the ledge; the white walls and green frames beside
  "20230214 Kloster Niedernburg Passau.jpg" (Flocci Nivis, CC BY 4.0): from the Oberhaus -- the convent's slate roofs
    round the cloister, the church's copper roof and its towers
"""
import numpy as np
from scipy import ndimage

from constants import M_CLASSIC, M_ROOF, M_SOLID, M_TENEMENT
from station import _clear, _outline
from stpaul import DOOR, LOUVRE, PLINTH, WHITE, _ctx, _walked
from veste import GLASS, GOLD, SHEET

CREDITS = ("Wikimedia Commons: 'Passau, die Klosterkirche zum Heiligen Kreuz.jpg' (Dguendel, CC BY 3.0), 'Kloster "
           "Niedernburg Passau 01.jpg' (H.Helmlechner, CC BY-SA 4.0), '20230214 Kloster Niedernburg Passau.jpg' "
           "(Flocci Nivis, CC BY 4.0)")

NAVE_WALL = ((236, 236, 228), M_CLASSIC)  # white; CLASSIC keeps the shader's tall round-headed windows
COPPER = ((144, 168, 156), M_ROOF)  # the pale weathered copper of the photographs (veste's reads too dark here)
FRAME = ((72, 124, 88), M_SOLID)  # the convent's green window frames

BOX = (685, 785, 2390, 2515)  # (north to take in the white houses across Jesuitengasse whole)
CHURCH = 115857223
CONVENT = 1608586
NOT_CONVENT = (115857220, 115857218, 115857221)  # inside the relation's outline: the school's newer blocks
WHITE_HOUSES = (165298140, 165298145)  # across Jesuitengasse: OSM tags them white, the photographs show green frames
SIDE = 7  # m: the towers' squares (LoD2's)
GH = 4  # m: the gables' height over the towers' cornice
HELM = 5  # m: the helm's apex over the gables' tips (the photographs: a little over the gables' height)
CROSS = 3  # m: the ball and cross over the apex
WEST_ARM = 12  # m: the convent's cells this far west of the church's front are the ochre wing, left as built


def build(vol, g, pal, osm, lod2, ways, note):
    """as stpaul.build"""
    from aoi import C0, R0
    ctx = _ctx(vol, g, pal, lod2, BOX, dict(
        white=WHITE, nave=NAVE_WALL, copper=COPPER, frame=FRAME, glass=GLASS, louvre=LOUVRE, door=DOOR,
        plinth=PLINTH, gold=GOLD, sheet=SHEET))
    mats = np.array([e[3] for e in pal.entries] + [0] * 256)
    planes = np.full((3, ctx["D"], ctx["W"]), np.nan, np.float32)
    built, what = _church(ctx, osm, C0 - BOX[2], R0 - BOX[0], np.asarray(ways), mats, planes)
    note(f"Kloster Niedernburg: {what}; after {CREDITS}")
    return built, planes


def _church(ctx, osm, dx, dy, ways, mats, planes):
    V, G, Z, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["D"], ctx["W"]
    built = np.zeros((D, W), bool)
    ch = _outline(osm, CHURCH, dx, dy, D, W)
    if ch is None:
        return built, "WARNING no OSM outline of the church: not built"
    _, gg, m_ch = ch
    # Jesuitengasse passes the north tower's corner closer than its default 6 m width: the towers stand where LoD2 has
    # them, off the ways' lines (walk) but over a corner of that width (as the shipped LoD2 tower did)
    walk = _walked(osm, dx, dy, D, W)
    fin = np.isfinite(Z)
    Zv = np.where(fin, Z + ctx["off"], 0.0)
    H = Zv - G
    lab, n = ndimage.label((H >= 20) & ndimage.binary_dilation(m_ch, iterations=2))
    if n < 2:
        return built, f"WARNING {n} LoD2 masses over 20 m at the church, not two towers: not built"
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    towers = []
    on_way = 0
    h = SIDE // 2
    for k in np.argsort(sizes)[::-1][:2]:
        mass = lab == k + 1
        rr, cc = np.nonzero(mass)
        r0, c0 = int(round(rr.mean())), int(round(cc.mean()))
        sq = np.zeros((D, W), bool)
        sq[r0 - h:r0 + h + 1, c0 - h:c0 + h + 1] = True
        assert not (sq & walk).any(), "Kloster Niedernburg: a tower stands on a mapped way"
        on_way += int((sq & ways).sum())
        towers.append((r0, c0, sq, int(round(Zv[mass].max()))))
    towers.sort()
    (rn, cn, sq_n, tip_n), (rs, cs, sq_s, tip_s) = towers
    tsq = sq_n | sq_s
    # the front between the towers, two metres deep from their west faces
    c_w = min(cn, cs) - h
    front = np.zeros((D, W), bool)
    front[rn + h + 1:rs - h, c_w:c_w + 2] = True
    assert not (front & (walk | ways)).any(), "Kloster Niedernburg: the front stands on a mapped way"
    tip = min(tip_n, tip_s)  # one height for both: the photographs show them alike
    cornice = tip - GH - HELM - CROSS
    ledge = cornice - 6  # the photographs: the shaft over the ledge a little under its width
    n_clear = _clear(ctx, tsq | front)
    for r0, c0, sq, _ in towers:
        _tower(ctx, r0, c0, cornice, ledge, walk | ways | front, planes)
    _front(ctx, front, c_w, ledge)
    built |= tsq | front
    # the nave: LoD2's mass and roof, repainted (not claimed: the build keeps LoD2's roof planes there)
    nave = m_ch & ~tsq & ~front
    n_nave = _repaint(V, G, nave, mats, {M_CLASSIC: ctx["ids"]["nave"], M_ROOF: ctx["ids"]["copper"]})
    n_conv, n_win = _convent(ctx, osm, dx, dy, m_ch | tsq | front, gg.bounds[0], mats)
    return built, (f"two towers {SIDE} m square at rows {rn + BOX[0]}, {rs + BOX[0]}, column {cn + BOX[2]}, their "
                   f"cornice {cornice - int(G[rn, cn])} m and the cross {tip - int(G[rn, cn])} m over the ground; "
                   f"{on_way} of their cells within Jesuitengasse's width; the front {int(front.sum())} columns "
                   f"({n_clear} columns cleared first); {n_nave} of the nave's columns and {n_conv} of the convent's"
                   f" and its white neighbours' repainted, {n_win} windows")


def _tower(ctx, r0, c0, cornice, ledge, keep_off, planes):
    """a white shaft on the square round (r0, c0): slit windows below, the ledge a metre out with a frieze under it, a
    belfry window of two lights in each face, a gable on each face and the Rhenish helm between them (its rhomb faces
    from the gables' tips to the apex), the ball and cross over it; the helm's planes into `planes`"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    D, W = G.shape
    h = SIDE // 2
    hs = SIDE / 2
    g0 = int(G[r0 - h:r0 + h + 1, c0 - h:c0 + h + 1].min())
    P = cornice + GH
    A = P + HELM
    k = HELM / hs  # the helm's rise per metre towards the middle, across and along alike
    for r in range(r0 - h - 1, r0 + h + 2):
        for c in range(c0 - h - 1, c0 + h + 2):
            if not (0 <= r < D and 0 <= c < W):
                continue
            u, v = c - c0, r - r0
            d = max(abs(u), abs(v))
            col = V[:, r, c]
            if d > h:  # the ledge a metre out, where it keeps off the street and the front
                if not keep_off[r, c] and col[ledge] == 0 and min(abs(u), abs(v)) <= h:
                    col[ledge] = ids["white"]
                continue
            ring = d == h
            a = v if abs(u) == h else u  # along the face (a corner takes its column's face)
            inner = (r - int(np.sign(v)) * (abs(v) == h), c - int(np.sign(u)) * (abs(u) == h))
            col[G[r, c]:cornice] = ids["white"]
            if ring:
                col[G[r, c]] = ids["plinth"]
                if (a + h) % 2 == 0 and abs(u) != abs(v):  # the frieze of little arches under the ledge
                    col[ledge - 1] = ids["plinth"]
                col[ledge] = ids["white"]
                if a == 0:  # slits in the lower stage
                    for z in (g0 + 5, g0 + 6, ledge - 4, ledge - 3):
                        col[z] = 0
                        V[z, inner[0], inner[1]] = ids["louvre"]
                if abs(a) == 1 and abs(u) != abs(v):  # the belfry's two lights, set in a metre
                    for z in range(cornice - 5, cornice - 1):
                        col[z] = 0
                        V[z, inner[0], inner[1]] = ids["louvre"]
                if abs(a) <= 1 and abs(u) != abs(v):
                    col[cornice - 6] = ids["plinth"]  # the sill
            # the gables and the helm: copper over the plane through the gables' tips and the apex
            surf = A - k * (abs(u) + abs(v))
            top = max(int(round(surf)) - 1, cornice)
            if ring:
                col[cornice:top] = ids["white"]
                if a == 0 and abs(u) != abs(v):
                    col[P - 2] = 0  # the gable's little square hole
                    V[P - 2, inner[0], inner[1]] = ids["louvre"]
            else:
                col[cornice:top] = ids["copper"]
            col[top] = ids["copper"]
            if (u, v) != (0, 0) and surf > cornice + 1:
                planes[:, r, c] = (surf, -k * np.sign(u), -k * np.sign(v))
    V[A, r0, c0] = ids["gold"]
    V[A + 1:A + CROSS, r0, c0] = ids["louvre"]  # the cross: thin and dark against the sky (a metre's arms were a sign)


def _front(ctx, front, c_w, top):
    """the west front between the towers: white to the towers' ledge under a grey-green sheet edge, a round-headed
    window over the portal in its stone frame, both set in a metre"""
    V, G, ids = ctx["V"], ctx["G"], ctx["ids"]
    rr = np.unique(np.nonzero(front)[0])
    r_mid = (rr[0] + rr[-1]) / 2
    g0 = int(G[front].min())
    for r in rr:
        for c in (c_w, c_w + 1):
            V[G[r, c]:top, r, c] = ids["white"]
            V[top, r, c] = ids["sheet"]
        V[G[r, c_w], r, c_w] = ids["plinth"]
        a = abs(r - r_mid)  # 0.5 for the middle two rows, 1.5, 2.5 out
        win = range(g0 + 6, g0 + 10) if a < 2 else ()
        for z in win:
            V[z, r, c_w], V[z, r, c_w + 1] = 0, ids["glass"]
        if a < 1:
            V[g0 + 10, r, c_w], V[g0 + 10, r, c_w + 1] = 0, ids["glass"]  # the window's round head
            for z in range(G[r, c_w], g0 + 3):
                V[z, r, c_w], V[z, r, c_w + 1] = 0, ids["door"]
            V[g0 + 3, r, c_w] = ids["plinth"]
        elif a < 2:
            V[G[r, c_w]:g0 + 4, r, c_w] = ids["plinth"]  # the portal's jambs and lintel
        V[top - 1, r, c_w] = ids["plinth"] if int(r) % 2 == 0 else ids["white"]  # its frieze of little arches


def _repaint(V, G, m, mats, by_mat):
    """the voxels of m's columns whose material is a key of by_mat, in that key's colour: the count of columns"""
    n = 0
    for r, c in zip(*np.nonzero(m)):
        seg = V[G[r, c]:, r, c]
        hit = False
        for mat, pid in by_mat.items():
            sel = (seg != 0) & (mats[seg] == mat)
            if sel.any():
                seg[sel] = pid
                hit = True
        n += hit
    return n


def _convent(ctx, osm, dx, dy, church, x_front, mats):
    """the convent round its cloister and the white houses across the street white (the town's facade shader would
    draw its own windows on it), their windows in green frames on each straight face, a storey to every three metres,
    green bands up their corners:
    (columns repainted, windows)"""
    from shapely.affinity import translate
    from ways import cells
    V, G, ids, D, W = ctx["V"], ctx["G"], ctx["ids"], ctx["D"], ctx["W"]
    m = np.zeros((D, W), bool)
    for i, typ, _, geom in osm.areas:
        if typ == "relation" and i == CONVENT:
            m[cells(translate(geom, dx, dy), D, W)] = True
    if not m.any():
        return 0, 0
    for oid in NOT_CONVENT:
        o = _outline(osm, oid, dx, dy, D, W)
        if o is not None:
            m &= ~o[2]
    m &= ~church
    m[:, :max(int(x_front) - WEST_ARM, 0)] = False
    for oid in WHITE_HOUSES:
        o = _outline(osm, oid, dx, dy, D, W)
        if o is not None:
            m |= o[2]
    n = _repaint(V, G, m, mats, {M_TENEMENT: ids["white"]})
    nwin = 0
    for r, c in zip(*np.nonzero(m)):
        faces = [(dr, dc) for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1))
                 if 0 <= r + dr < D and 0 <= c + dc < W and not m[r + dr, c + dc]]
        if len(faces) == 2:  # an outer corner: its green band
            col = V[G[r, c] + 1:, r, c]
            col[col == ids["white"]] = ids["frame"]
        if len(faces) != 1:
            continue
        dr, dc = faces[0]
        along = c if dr else r
        col, out = V[:, r, c], V[:, r + dr, c + dc]
        g0 = int(G[r, c])
        if col[g0] == ids["white"] and out[g0] == 0:
            col[g0] = ids["plinth"]
        for z in range(g0 + 2, V.shape[0] - 1):
            if col[z] != ids["white"] or col[z + 1] != ids["white"] or out[z] != 0:
                continue
            if (z - g0) % 3 != 2:
                continue
            if along % 4 == 2:
                col[z] = ids["glass"]
                nwin += 1
            elif along % 4 in (1, 3):
                col[z] = ids["frame"]
    return n, nwin
