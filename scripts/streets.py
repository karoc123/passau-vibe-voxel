"""The drawn street network for the viewer (web/src/streets.ts): every carriageway drawn at its class's fixed width
(ways.class_width: on the ground, not a bridge's or a tunnel's), its line, that width and its sidewalks
(ways.sidewalk_sides), as voxelize.py paints them. The viewer draws them as a smooth surface laid on the drawn ground
(the caps), with straight edges, kerbs and sidewalks, where the 1 m cells step along every slanted edge.

Writes web/public/data/streets.json: {"ways": [[width * 4, flags, x0 * 10, y0 * 10, dx1 * 10, dy1 * 10, ...], ...]}
in map cells (x: column, y: row), flags bit 0: a sidewalk on the left, bit 1: on the right (in the line's direction,
y growing south)."""
import json
from pathlib import Path

import numpy as np

import aoi
from osm import OSM
from ways import ROADS, class_width, sidewalk_sides

OUT = Path("web/public/data/streets.json")


def main():
    osm = OSM()
    W, D = aoi.W, aoi.D
    out = []
    for _, t, line in sorted(osm.lines, key=lambda e: e[0]):
        if t.get("highway") not in ROADS or t.get("covered") not in (None, "no") or t.get("layer", "0").startswith("-"):
            continue
        w = class_width(t)
        if w is None:
            continue
        p = np.round(np.asarray(line.coords) * 10).astype(np.int64)
        if not ((p[:, 0] >= 0) & (p[:, 0] < W * 10) & (p[:, 1] >= 0) & (p[:, 1] < D * 10)).any():
            continue
        left, right = sidewalk_sides(t)
        d = np.diff(p, axis=0)
        out.append([int(round(w * 4)), int(left) | int(right) << 1, int(p[0, 0]), int(p[0, 1])] + d.ravel().tolist())
    OUT.write_text(json.dumps({"ways": out}, separators=(",", ":")))
    print(f"streets: {len(out)} ways drawn, {OUT.stat().st_size // 1024} kB")


if __name__ == "__main__":
    main()
