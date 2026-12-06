// The rising air a glider climbs in: what the ground under it is decides it, nothing else (no season, no hour, no
// weather), so a pilot learns where it is. No three.js, no DOM (tools/core-deps.mjs).
//
// The map is cut into square cells; each holds at most one thermal, a column of rising air over a core placed in it by
// a hash of the cell (the same on every machine and every visit). Its strength is the sun its ground takes in (sunOf,
// read round the core): a ploughed field or a village strong, a meadow less, a wood or the water none. Inside its
// radius the air rises most at the core and least at the edge; outside every thermal it sinks gently, so a glider
// that does not find one comes down within a few minutes. Over the core's ground plus TOP it fades out.
import { frozen } from '../core/frozen';
import { MAT, type PaletteEntry } from '../core/materials';

export const THERMALS = frozen({
  CELL: 400, // m, a cell's side
  RISE: 3.6, // m/s at the core over ground that takes in all the sun
  SINK: 0.35, // m/s, the air everywhere else (and at a thermal's edge)
  R_MIN: 80, // m, a thermal's radius (by its hash)
  R_MAX: 115,
  // the cells that hold none (by their hash), and the least sun a thermal needs (under it: a wood's, the water's)
  EMPTY: 0.2,
  SUN_MIN: 0.4,
  SPREAD: 30, // m: its ground is read over a square this far round the core
  TOP: 700, // m over the core's ground it reaches, fading out over TOP_FADE
  TOP_FADE: 200,
});

/** what the thermals read: the voxels' top (VoxelCollision) */
export interface SunColumns {
  readonly palette: readonly PaletteEntry[];
  /** the palette id of the highest voxel, -1 none; null: not loaded */
  topPal(x: number, z: number): number | null;
  surface(x: number, z: number): { ground: number; top: number } | null;
}

// the sun a surface takes in, by its material: the crowns' shade and the water none to speak of, a meadow's grass
// some, bare earth all of it (a ploughed field, a harvest's stubble, a lawn's earth under its grass file), the rest
// (paving, roofs, a village's streets) most
const SUN: Partial<Record<number, number>> = { [MAT.WATER]: 0, [MAT.LEAF]: 0.15, [MAT.WOOD]: 0.15, [MAT.GRASS]: 0.75, [MAT.SOIL]: 1 };
const OTHER = 0.9;
const suns = new WeakMap<readonly PaletteEntry[], Float32Array>();
function sunOf(palette: readonly PaletteEntry[]) {
  let s = suns.get(palette);
  if (!s) suns.set(palette, s = Float32Array.from(palette, (p) => SUN[p[3]] ?? OTHER));
  return s;
}

// a cell's hash, 0..1, k picking one of its numbers
function hash(i: number, j: number, k: number) {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(k + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** a cell's thermal: its core, radius and strength at the core (m/s, 0: none), its ground's height */
export interface Thermal { x: number; z: number; r: number; w: number; ground: number }

export class Thermals {
  // the cells' thermals once their ground was all read
  private readonly cells = new Map<number, Thermal>();
  private readonly sun: Float32Array;

  constructor(private readonly col: SunColumns, readonly cfg = THERMALS) {
    this.sun = sunOf(col.palette);
  }

  /** the air's vertical speed at (x, y, z), m/s, + up */
  rise(x: number, y: number, z: number) {
    const c = this.cfg, t = this.at(x, z);
    if (!t) return -c.SINK;
    const r2 = ((x - t.x) ** 2 + (z - t.z) ** 2) / (t.r * t.r);
    if (r2 >= 1 || !t.w) return -c.SINK;
    const fade = Math.min(1, Math.max(0, (t.ground + c.TOP - y) / c.TOP_FADE));
    return ((t.w + c.SINK) * (1 - r2) - c.SINK) * fade - c.SINK * (1 - fade);
  }

  /** the thermal of the cell (x, z) is in (its strength 0: none); null: its core's ground not loaded yet */
  at(x: number, z: number): Thermal | null {
    const c = this.cfg, i = Math.floor(x / c.CELL), j = Math.floor(z / c.CELL), key = i * 65536 + j;
    const kept = this.cells.get(key);
    if (kept) return kept;
    // (the core far enough inside its cell that its disc is all in it: only the cell a glider is in matters)
    const r = c.R_MIN + (c.R_MAX - c.R_MIN) * hash(i, j, 2), room = c.CELL - 2 * r;
    const t: Thermal = { x: (i * c.CELL + r + room * hash(i, j, 0)), z: (j * c.CELL + r + room * hash(i, j, 1)), r, w: 0, ground: 0 };
    const s = this.col.surface(t.x, t.z);
    if (!s) return null;
    t.ground = s.ground;
    if (hash(i, j, 3) < c.EMPTY) { this.cells.set(key, t); return t; }
    let sum = 0, n = 0, all = true;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const id = this.col.topPal(t.x + a * c.SPREAD / 2, t.z + b * c.SPREAD / 2);
      if (id === null) { all = false; continue; }
      sum += id < 0 ? OTHER : this.sun[id] ?? OTHER;
      n++;
    }
    const sun = n ? sum / n : 0;
    t.w = sun >= c.SUN_MIN ? c.RISE * sun : 0;
    // (a share of its ground not loaded yet: read again next time)
    if (all) this.cells.set(key, t);
    return t;
  }
}
