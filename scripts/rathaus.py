"""Look at what you build: `node tools/preview.mjs rathaus` (in web/, ~30 s) rebuilds only this piece and puts it from
every side and at eye height beside the photographs below (data/cache/preview/rathaus/sheet.png).

The Altes Rathaus' tower on the Rathausplatz by the Danube (1889-1892), built by hand over the open data
(passau.rathaus) with St. Paul's builders (stpaul.py): OSM's outline and LoD2's heights read at build time, the hand
work in the silhouette, the stages, the clocks, the gallery, the spire and the colours.

The data builds it as an orange-brown shaft under a lumpy brown spire, no clock. The photographs show a cream tower
with grey-green quoins up its corners: a pointed door and a small pointed window low down; over the hall's eaves a
string course and a tall pointed belfry window in a stone frame; over it on each face a big clock: a white dial with
dark numerals and a red middle, dark hands, in a square painted panel with red medallions in its corners and a frieze
under it; over the panel a grey corbelled cornice carrying a gallery with a stone balustrade, a metre out, pinnacles
and statues on its corners; behind the balustrade a narrower cream stage with paired pointed windows and a band of
painted coats of arms under its eaves; then a steep pyramid of bright red tiles, its eaves out over that stage, a
green finial on its tip.

OSM maps the tower (way 229711936, 7 by 9 m, its outline part of the Rathaus' 1274605031); LoD2 has it 9 m square, the
shaft to the gallery (32 m) and the spire's tip (48 m). The tower here is LoD2's square on the grid (OSM's is 9 deg
off it: on the grid the clocks' dials and the stages' bands are drawn cell for cell, not stepped), the gallery
LoD2's ring, the tip LoD2's top; the stages in the photographs' proportions between them.

Sources (open): OSM's outline, LoD2's heights. Photographs on Wikimedia Commons:
  "Passau Rathausturm.JPG" (Radler59, CC BY-SA 4.0): the tower's north face whole from the square -- the quoins, the
    belfry window, the clock in its panel, the corbels, the gallery, the upper stage, the spire
  "Passau Rathaus Turm.jpg" (Andreas Praefcke, CC BY 3.0): the top from below -- two faces' clocks, the coats of
    arms, the statues, the spire's flared eaves
  "Passau - 2026-06-11 - Altes Rathaus (DSC 7779).jpg" (Tsungam, CC BY-SA 4.0): from the south-west down a lane
  "Passau, Rathausturm von Mariahilf aus 1.jpeg" (Aisano, CC BY-SA 4.0): from Mariahilf across the Inn, little
    foreshortened -- the proportions of the stages and the spire
  "Passau-Rathaus.jpg" (Lothar Mueller, CC BY-SA 4.0): the hall's north front beside the tower
"""
import numpy as np
from scipy import ndimage

from constants import M_ROOF, M_SOLID
from station import _buildings, _clear, _outline, _vz
from stpaul import _ctx, _dial, _walked
from veste import CLOCK, COPPER, GLASS, HANDS

CREDITS = ("Wikimedia Commons: 'Passau Rathausturm.JPG' (Radler59, CC BY-SA 4.0), 'Passau Rathaus Turm.jpg' (Andreas "
           "Praefcke, CC BY 3.0), 'Passau - 2026-06-11 - Altes Rathaus (DSC 7779).jpg' (Tsungam, CC BY-SA 4.0), "
           "'Passau, Rathausturm von Mariahilf aus 1.jpeg' (Aisano, CC BY-SA 4.0), 'Passau-Rathaus.jpg' (Lothar "
           "Mueller, CC BY-SA 4.0)")

CREAM = ((234, 220, 184), M_SOLID)  # the render
QUOIN = ((150, 152, 136), M_SOLID)  # the grey-green sandstone of the corners, frames and string courses
LEDGE = ((172, 168, 156), M_SOLID)  # the cornice, the corbels, the balustrade: lighter stone, they stand out
PANEL = ((238, 232, 216), M_SOLID)  # the clock's painted panel round the dial
ORNAMENT = ((120, 104, 92), M_SOLID)  # the panel's grey-brown ornament and the dial's numerals
MEDAL = ((200, 98, 64), M_SOLID)  # the panel's corner medallions (a dial 8 m across and more: its middle too)
SPIRE = ((184, 82, 52), M_ROOF)  # the spire's bright red tiles (the photographs; TILE is the old roofs' weathered brown)
ARMS = ((212, 175, 55), M_SOLID)  # the coats of arms' gold, between the cream and the red
DOOR = ((96, 66, 46), M_SOLID)

BOX = (600, 680, 2175, 2275)
TOWER = 229711936
HALL = 1274605031  # the Rathaus, the tower's outline part of it
SIDE = 9  # m: LoD2's square (odd: a middle column for the dials)
DIAL = 3.5  # m: the clocks' radius (the photographs' is 2 m: larger, it reads from across the river)
SPIRE_H = 8  # m of the spire from its eaves to its apex (the photographs from Mariahilf: as tall as the shaft is wide)
FINIAL = 2  # m of the finial over the apex: the tip LoD2's


def build(vol, g, pal, osm, lod2, ways, note):
    """as stpaul.build"""
    from aoi import C0, R0
    ctx = _ctx(vol, g, pal, lod2, BOX, dict(
        cream=CREAM, quoin=QUOIN, ledge=LEDGE, panel=PANEL, ornament=ORNAMENT, medal=MEDAL, spire=SPIRE, arms=ARMS,
        door=DOOR, glass=GLASS, clock=CLOCK, hands=HANDS, copper=COPPER))
    V0 = ctx["V"].copy()
    planes = np.full((3, ctx["D"], ctx["W"]), np.nan, np.float32)
    what = _tower(ctx, osm, C0 - BOX[2], R0 - BOX[0], np.asarray(ways), planes)
    note(f"Rathaus: {what}; after {CREDITS}")
    return (ctx["V"] != V0).any(axis=0), planes


def _tower(ctx, osm, dx, dy, ways, planes):
    V, G, Z, ids, D, W = ctx["V"], ctx["G"], ctx["Z"], ctx["ids"], ctx["D"], ctx["W"]
    tw = _outline(osm, TOWER, dx, dy, D, W)
    if tw is None:
        return "WARNING no OSM outline of the tower: not built"
    fin = np.isfinite(Z)
    Zv = np.where(fin, Z + ctx["off"], 0.0)
    H = Zv - G
    lab, n = ndimage.label((H >= 25) & ndimage.binary_dilation(tw[2], iterations=3))
    if n == 0:
        return "WARNING no LoD2 mass over 25 m at the tower: not built"
    mass = lab == 1 + int(np.argmax(ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))))
    walk = _walked(osm, dx, dy, D, W)
    # LoD2's square on the grid, its middle the mass', moved by a metre if that keeps it off the ways
    rr, cc = np.nonzero(mass)
    h = SIDE // 2
    best = None
    for sr in (0, -1, 1):
        for sc in (0, -1, 1):
            r0, c0 = int(round(rr.mean())) + sr, int(round(cc.mean())) + sc
            sq = np.zeros((D, W), bool)
            sq[r0 - h:r0 + h + 1, c0 - h:c0 + h + 1] = True
            hit = int((sq & (walk | ways)).sum())
            if best is None or hit < best[0]:
                best = (hit, r0, c0, sq)
    on_way, r0, c0, sq = best
    assert on_way == 0, "Rathaus: the tower stands on a mapped way"
    hall = _outline(osm, HALL, dx, dy, D, W)
    hall_m = hall[2] & ~sq if hall is not None else np.zeros((D, W), bool)
    others = _buildings(osm, {TOWER, HALL}, dx, dy, D, W)
    # what the data built of the tower: its square and two metres round it, but the hall's and the neighbours' roofs
    # under it (over the hall's own LoD2 roof the old shaft's voxels go there too)
    ring = ndimage.binary_dilation(sq, iterations=2) & ~sq
    n_clear = _clear(ctx, sq | (ring & ~hall_m & ~others))
    for r, c in zip(*np.nonzero(ring & hall_m)):
        top = int(round(Zv[r, c])) + 1 if fin[r, c] else G[r, c]
        V[top:, r, c] = 0

    g0 = int(np.median(G[sq]))
    gal = _vz(ctx, np.percentile(Z[mass & fin], 35))  # the gallery's floor: LoD2's ring round the spire
    tip = max(_vz(ctx, Z[mass & fin].max()), gal + SPIRE_H + FINIAL + 6)
    apex = tip - FINIAL
    eave_s = apex - SPIRE_H  # the spire's eaves
    hall_e = int(np.percentile(Zv[hall_m & fin], 20)) if (hall_m & fin).any() else g0 + 14
    panel_t = gal - 3  # the panel's top row, under the corbels
    panel_b = panel_t - 2 * int(DIAL) - 1  # its bottom row: the dial and the frieze under it
    belfry_t = panel_b - 2  # the belfry window's crown, under the string course
    belfry_b = max(hall_e - 1, belfry_t - 9)
    stage = (r0 - h + 1, r0 + h, c0 - h + 1, c0 + h)  # the upper stage, a metre in

    def faces(r, c, k):
        """the faces cell (r, c) is on at half width k from the middle: [(along, sign)] (along the face from its
        middle, left to right seen from outside)"""
        u, v = c - c0, r - r0
        out = []
        if v == -k:
            out.append(-u)  # the north face, seen from the north: west is right
        if v == k:
            out.append(u)
        if u == -k:
            out.append(v)
        if u == k:
            out.append(-v)
        return out

    n_clock = 0
    for r, c in zip(*np.nonzero(sq)):
        col = V[:, r, c]
        g = G[r, c]
        u, v = c - c0, r - r0
        col[g:gal] = ids["cream"]
        fs = faces(r, c, h)
        if not fs:
            continue
        corner = len(fs) == 2
        a = fs[0]
        north = v == -h and not corner
        col[g:g + 2] = ids["quoin"]
        # the quoins: the corners' cells all the way up (their long and short blocks, a metre wide, read as a checker)
        if corner:
            col[g:gal] = ids["quoin"]
        for z in (hall_e, panel_b - 1):  # the string courses
            col[z] = ids["quoin"]
        if corner:
            continue
        # the door, pointed, on the square's side, and a small pointed window over it
        if north and abs(a) <= 1:
            col[g:g + 4] = ids["door"]
            col[g + 4] = ids["door"] if a == 0 else ids["quoin"]
            col[g + 5] = ids["quoin"] if a == 0 else col[g + 5]
        if north and a == 0:
            zw = (g + 6 + hall_e) // 2
            col[zw:zw + 3] = ids["glass"]
            col[zw - 1] = col[zw + 3] = ids["quoin"]
        # the belfry window: pointed, 3 m wide, in a stone frame
        if abs(a) <= 1:
            crown = belfry_t if a == 0 else belfry_t - 1
            col[belfry_b:crown + 1] = ids["glass"]
            col[belfry_b - 1] = ids["quoin"]
            col[crown + 1] = ids["quoin"]
            col[(belfry_b + belfry_t) // 2] = ids["quoin"]  # (its transom)
        elif abs(a) == 2:
            col[belfry_b - 1:belfry_t] = ids["quoin"]
        # the clock in its panel: the dial over a frieze, red medallions in the corners round the disc
        if abs(a) <= h - 1:  # (between the corners' quoins)
            for z in range(panel_b, panel_t + 1):
                dz = z - (panel_t - int(DIAL))
                what = _dial(a, dz, DIAL) if dz >= -int(DIAL) else None
                if what is not None:
                    col[z] = ids[{"rim": "ornament", "face": "clock", "centre": "medal", "hands": "hands"}[what]]
                elif dz >= -int(DIAL):
                    col[z] = ids["medal"] if abs(a) == h - 1 and abs(dz) == int(DIAL) else ids["panel"]
                else:  # (the frieze)
                    col[z] = ids["ornament"]
            n_clock += a == 0
    # the corbelled cornice a metre out, the gallery's floor and balustrade on it, pinnacles on its corners
    out = ndimage.binary_dilation(sq, structure=np.ones((3, 3), bool)) & ~sq
    for r, c in zip(*np.nonzero(out)):
        col = V[:, r, c]
        u, v = c - c0, r - r0
        corner = abs(u) == h + 1 and abs(v) == h + 1
        if (u + v) % 2 == 0 or corner:
            col[gal - 2] = ids["ledge"]  # (the corbels)
        col[gal - 1:gal + 1] = ids["ledge"]
        col[gal + 1] = ids["ledge"] if (u + v) % 2 == 0 or corner else 0  # (the balustrade's tracery)
        col[gal + 2] = ids["ledge"]
        if corner:
            col[gal + 3:gal + 5] = ids["ledge"]
    for r, c in zip(*np.nonzero(sq)):
        V[gal - 2:gal + 1, r, c] = ids["ledge"]
    # the upper stage, a metre in: cream, stone corners, paired pointed windows, the coats of arms under its eaves
    s0r, s1r, s0c, s1c = stage
    k = h - 1
    for r in range(s0r, s1r + 1):
        for c in range(s0c, s1c + 1):
            col = V[:, r, c]
            col[gal + 1:eave_s] = ids["cream"]
            fs = faces(r, c, k)
            if not fs:
                continue
            if len(fs) == 2:
                col[gal + 1:eave_s] = ids["quoin"]
                continue
            a = fs[0]
            zw = gal + 3
            if abs(a) == 1:
                col[zw:zw + 2] = ids["glass"]
                col[zw + 2] = ids["quoin"]
            col[eave_s - 2] = ids["arms"] if a % 2 == 0 else ids["medal"]
            col[eave_s - 1] = ids["quoin"]
    # the spire: a pyramid of red tiles from eaves over the shaft's square (a metre out over the stage) to its apex,
    # its slopes as planes (the caps draw them, the voxels step under them); the finial over it
    k_s = SPIRE_H / (h + 0.5)
    for r, c in zip(*np.nonzero(sq)):
        du, dv = c - c0, r - r0
        d = max(abs(du), abs(dv))
        surf = eave_s + k_s * (h + 0.5 - d)
        grad = (-k_s * np.sign(du), 0.0) if abs(du) > abs(dv) else (0.0, -k_s * np.sign(dv))
        col = V[:, r, c]
        col[eave_s:max(int(round(surf)) - 1, eave_s) + 1] = ids["spire"]
        if d:
            planes[:, r, c] = (surf, grad[0], grad[1])
    V[apex:tip + 1, r0, c0] = ids["copper"]
    return (f"the tower {SIDE} m square on the grid at row {r0 + BOX[0]}, column {c0 + BOX[2]} ({n_clear} columns "
            f"cleared first); its foot at {g0}, the hall's eaves {hall_e}, the belfry {belfry_b}..{belfry_t}, the "
            f"clocks' panels {panel_b}..{panel_t} ({n_clock} faces), the gallery at {gal}, the spire's eaves at "
            f"{eave_s}, its apex {apex}, the finial's tip {tip} m over the volume's floor")
