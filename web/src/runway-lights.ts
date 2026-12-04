import type { Airfield } from './core/meta';
import type { Head } from './lamps';
import { visibility, type Weather } from './weather';

// The airfields' runway lights, drawn as the street lamps' heads (lamps.ts), laid out from each strip in meta.json
// airfields alone, so every strip the pipeline lays out is lit: white edge lights along both sides, every other one on
// a lamp head of the voxels (scripts/airfields.py _lights: EDGE_EVERY m apart, 1 m out from the edge), a green
// threshold bar across each end, and an arrow of lights set flush in the strip at each end pointing in along the
// landing way, led by two in the levelled overrun past the end. On by night and whenever the weather is not clear
// (cloudy, rain, snow: anything that cuts the visibility, weather.ts), as an airfield's are in poor visibility.
const EDGE_EVERY = 25; // m: half the voxel heads' 50 m
const EDGE: [number, number, number] = [255, 226, 168];
const GREEN: [number, number, number] = [96, 255, 120];
const WHITE: [number, number, number] = [228, 238, 255];

export function runwayHeads(fields: readonly Airfield[]): Head[] {
  const out: Head[] = [];
  for (const f of fields) {
    const [sx, sz] = f.start, [ex, ez] = f.end, len = Math.hypot(ex - sx, ez - sz), L = len / 2, w2 = f.width / 2;
    const ux = (ex - sx) / len, uz = (ez - sz) / len, mx = (sx + ex) / 2, mz = (sz + ez) / 2;
    // a light `along` m from the strip's middle (towards its far end), `right` m to the right, `up` m over its ground;
    // snapped to the voxel's middle as the pipeline's heads are
    const at = (along: number, right: number, up: number, rgb: Head['rgb'], snap = false) => {
      const x = mx + ux * along - uz * right, z = mz + uz * along + ux * right;
      out.push(snap ? { x: Math.floor(x) + 0.5, y: f.y + up, z: Math.floor(z) + 0.5, rgb } : { x, y: f.y + up, z, rgb });
    };
    const n = 2 * Math.round(len / (2 * EDGE_EVERY));
    for (let k = 0; k <= n; k++) for (const side of [-1, 1]) {
      // (on the voxel head: over it; between: flush)
      const head = k % 2 === 0;
      at(-L + len * k / n, side * (w2 + 1), head ? 1.5 : 0.3, EDGE, head);
    }
    for (const end of [-1, 1]) {
      const m = Math.max(2, Math.round(f.width / 3));
      for (let k = 0; k <= m; k++) at(end * L, -w2 + f.width * k / m, 0.3, GREEN);
      // the arrow's shaft on the centre line from the overrun in, its head 30 m in
      for (const d of [-8, -4, 4, 8, 12, 16, 20, 24, 30]) at(end * (L - d), 0, 0.3, WHITE);
      for (const k of [1, 2, 3]) for (const side of [-1, 1]) at(end * (L - 30 + 2.5 * k), side * 2 * k, 0.3, WHITE);
    }
  }
  return out;
}

// (by day, in poor weather, brighter than by night: as bright, a point of 2-3 pixels was lost against the lit ground)
const DAY_GAIN = 4;
/** how far the runway lights are on (lamps.ts LampHeads on): in any weather but clear on, the brighter the lighter the
 * day; in clear weather by the night's share alone */
export const runwayOn = (night: number, w: Weather) => (visibility(w) < 1 ? DAY_GAIN + (1 - DAY_GAIN) * night : night);
