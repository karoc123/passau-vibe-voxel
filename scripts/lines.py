"""The thin lines the viewer draws as strips on the ground, not painted into the voxels: every open-air track (its
centreline: the viewer lays its two rails and its sleepers along it; one on a bridge on the deck, not on the ground
under it) and every pitch's white line (its outline, 0.5 m inside the mapped edge; a pitch mapped as one tennis court:
the court's lines from a template instead), and every fence, guard rail, handrail and low wall OSM maps (the viewer stands
it upright on its ground: nothing in the volume builds them; one on a bridge is left to the deck's own railing).
voxelize.py takes TRACKS and pitch_key from here.

Writes web/public/data/lines.json: {"lines": [[kind, x0 * 100, y0 * 100, dx1 * 100, dy1 * 100, ...], ...]} in map
cells (x: column, y: row), centimetres (a court's lines meet within a centimetre); kind: KIND below. Every line lies
within the map.
usage: uv run python scripts/lines.py [OUT]"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, box

import aoi
from osm import OSM
from ways import cells, on_bridge, parse_len, underground

OUT = Path("web/public/data/lines.json")
KIND = {"track": 0, "pitch": 1, "deck": 2, "fence": 3, "guard_rail": 4, "handrail": 5, "wall": 6}  # deck: a track on a bridge
# OSM's barrier=* drawn as each kind (a hedge is the crowns' and the volume's; a retaining or city wall the volume's)
BARRIER = {"fence": "fence", "guard_rail": "guard_rail", "handrail": "handrail", "metal_rail": "handrail", "wall": "wall"}
# m: a wall mapped this high or lower is drawn; a higher one or one of no height (a house's, a noise barrier, the
# Veste's curtain walls, which voxelize.py builds) is not
WALL_LOW = 1.5
# the railways drawn (voxelize.py lays their beds by the same list)
TRACKS = ("rail", "tram", "light_rail")
PITCH_MIN = 150  # m2
INSET = 0.5  # m: a pitch's line inside its mapped edge (OSM maps a pitch to its outer edge, the line lies within it)
# a tennis court (ITF): length, doubles width, singles width, the service line from the net; a mapped pitch whose
# rectangle holds one court and not two side by side (two take some 33 m across) is one court
COURT = (23.77, 10.97, 8.23, 6.40)
ONE_COURT = (45.0, 24.0)  # m: at most this long and wide
SQUARE = 0.8  # the pitch's share of its rectangle: under it, no template


def pitch_key(cellcol, geom, D, W):
    """a pitch's or a running track's colour as the ortho sees it, by which voxelize.py colours its ground: red tartan,
    a blue court, green turf, white (an air hall's roof) or a grey or black hard court; None: too small to tell"""
    rr, cc = cells(geom, D, W, fallback=True)
    if len(rr) < 10:
        return None
    r, g, b = np.median(cellcol[rr, cc].astype(np.float32), axis=0)
    return "tartan" if r > g + 18 and r > b + 25 else "court" if b > r + 25 else \
        "grass" if (2 * g - r - b) / (r + g + b + 1) > 0.03 else "paving" if r + g + b > 560 else "asphalt_l"


def marked(cellcol, t, geom, D, W):
    """whether this area is a pitch with a white line (an air hall's roof has none)"""
    if t.get("leisure") != "pitch" or underground(t) or "building" in t or "building:part" in t or geom.area < PITCH_MIN:
        return False
    inner = geom.buffer(-1) if geom.area > 60 else geom
    return pitch_key(cellcol, geom if inner.is_empty else inner, D, W) not in (None, "paving")


def court(geom):
    """a single tennis court's lines in the pitch's rectangle ([LineString]), or None if it holds none or more than one"""
    rect = geom.minimum_rotated_rectangle
    if rect.geom_type != "Polygon" or geom.area < SQUARE * rect.area:
        return None
    c = list(rect.exterior.coords)[:4]
    e = [(c[i + 1][0] - c[i][0], c[i + 1][1] - c[i][1]) for i in range(2)]
    ln = [math.hypot(*v) for v in e]
    a, b = (0, 1) if ln[0] >= ln[1] else (1, 0)
    L, Wd, Ws, sv = COURT
    if not (L <= ln[a] <= ONE_COURT[0] and Wd <= ln[b] <= ONE_COURT[1]):
        return None
    cx, cy = rect.centroid.x, rect.centroid.y
    ua, ub = (e[a][0] / ln[a], e[a][1] / ln[a]), (e[b][0] / ln[b], e[b][1] / ln[b])

    def P(s, w):
        return cx + ua[0] * s + ub[0] * w, cy + ua[1] * s + ub[1] * w

    h, d, s = L / 2, Wd / 2, Ws / 2
    return [LineString([P(-h, -d), P(h, -d), P(h, d), P(-h, d), P(-h, -d)])] + [
        LineString([P(*p), P(*q)]) for p, q in (
            ((-h, -s), (h, -s)), ((-h, s), (h, s)),  # the singles sidelines
            ((-sv, -s), (-sv, s)), ((sv, -s), (sv, s)),  # the service lines
            ((-sv, 0), (sv, 0)),  # the centre service line
            ((0, -d), (0, d)),  # the net
            ((-h, 0), (-h + 0.1, 0)), ((h, 0), (h - 0.1, 0)))]  # the centre marks


def tennis(t):
    return "tennis" in (t.get("sport") or "").split(";")


def barrier(t):
    """the line kind a barrier way is drawn as, None: not drawn"""
    kind = BARRIER.get(t.get("barrier"))
    if not kind or underground(t) or on_bridge(t):
        return None
    if kind == "wall" and (t.get("wall") == "noise_barrier" or not (parse_len(t.get("height")) or 99) <= WALL_LOW):
        return None
    return kind


def encode(kind, line):
    """one line's record: [kind, x0, y0, dx1, dy1, ...] in centimetres"""
    p = np.round(np.asarray(line.coords)[:, :2] * 100).astype(np.int64)
    p = p[np.r_[True, (np.diff(p, axis=0) != 0).any(axis=1)]]  # (a point rounded onto the one before: no zero step)
    return [kind, int(p[0, 0]), int(p[0, 1])] + np.diff(p, axis=0).ravel().tolist() if len(p) >= 2 else None


def main():
    out_path = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
    D, W = aoi.D, aoi.W
    osm = OSM()
    cellcol = np.load("data/prep.npz")["cellcol"]
    if cellcol.shape[:2] != (D, W):
        raise SystemExit(f"data/prep.npz cellcol is {cellcol.shape[:2]}, the map {(D, W)}: rerun scripts/prep.py")
    inside = box(0, 0, W, D)
    out, n = [], {"track": 0, "pitch": 0, "court": 0}
    metres = {k: 0.0 for k in KIND}

    def add(kind, geom):
        geom = geom.intersection(inside)
        for g in getattr(geom, "geoms", [geom]):
            if g.geom_type == "LineString" and g.length > 0.5 and (rec := encode(KIND[kind], g)):
                out.append(rec)
                metres[kind] += g.length

    for _, t, line in sorted(osm.lines_with("railway"), key=lambda e: e[0]):
        if t["railway"] in TRACKS and not underground(t) and line.intersects(inside):
            add("deck" if on_bridge(t) else "track", line)
            n["track"] += 1
    for _, _, t, geom in sorted(osm.areas, key=lambda e: (e[1], e[0])):
        if not geom.intersects(inside) or not marked(cellcol, t, geom, D, W):
            continue
        n["pitch"] += 1
        lines = court(geom) if tennis(t) else None
        if lines:
            n["court"] += 1
        else:
            ring = geom.buffer(-INSET)
            lines = [p.exterior for p in getattr(ring, "geoms", [ring]) if not p.is_empty]
        for l_ in lines:
            add("pitch", l_)
    for _, t, line in sorted(osm.lines_with("barrier"), key=lambda e: e[0]):
        if (kind := barrier(t)) and line.intersects(inside):
            add(kind, line)
    for _, _, t, geom in sorted(osm.areas_with("barrier"), key=lambda e: e[0]):
        if (kind := barrier(t)) and geom.intersects(inside):
            for p in getattr(geom, "geoms", [geom]):
                add(kind, p.exterior)
    out_path.write_text(json.dumps({"lines": out}, separators=(",", ":")))
    print(f"lines: {n['track']} tracks ({metres['track'] / 1000:.1f} km on the ground, {metres['deck'] / 1000:.1f} km on "
          f"bridges), {n['pitch']} pitches ({n['court']} as one tennis court; {metres['pitch'] / 1000:.1f} km of line), "
          + ", ".join(f"{k} {metres[k] / 1000:.1f} km" for k in dict.fromkeys(BARRIER.values()))
          + f"; {len(out)} lines, {out_path.stat().st_size // 1024} kB")


if __name__ == "__main__":
    main()
