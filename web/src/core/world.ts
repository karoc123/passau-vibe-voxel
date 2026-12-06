import { capField, surfaceAt, type CapField } from './surface';
import type { ColumnData, Meta } from './meta';
import { paletteMask, RULES, semanticTable } from './semantics';
import { Built } from './built';

export interface ColumnSource {
  N: number;
  levels: number[];
  version: number;
  columns(key: string): ColumnData | undefined;
}

type Point = { x: number; y: number; z: number };

// Voxel queries over whatever is loaded, each cell answered by the finest loaded tile covering it.
// Arguments are data coordinates: x east, r (row) south, z up, in metres; three.js has them as (x, z, r).
export class World {
  readonly W: number;
  readonly D: number;
  // what of the map is built (core/built.ts): a block not built is as off the map
  readonly built: Built;
  hitAxis = 0;
  private cache: ColumnData | null = null;
  private cacheVersion = -1;
  // per palette id: 1 where topSolid does not stand on it (leaves; ids past the palette: 0)
  private readonly leaf: Uint8Array;
  // per palette id: 1 for water (waterColumn)
  private readonly wet: Uint8Array;
  // per 1 m tile: its caps (core/surface.ts), as the mesher draws them; null: none
  private readonly capFields = new WeakMap<ColumnData, CapField | null>();

  constructor(private readonly src: ColumnSource, meta: Meta) {
    this.W = meta.W;
    this.D = meta.D;
    this.built = new Built(meta);
    const t = semanticTable(meta.palette);
    this.leaf = paletteMask(t, (f) => !RULES.standOnForWalker(f), 1, 4096);
    this.wet = paletteMask(t, RULES.water);
  }

  // node n's caps (core/surface.ts: its caps section, live in its columns), null: none (its voxels' tops) or not level 1
  private caps(n: ColumnData): CapField | null {
    if (n.s !== 1) return null;
    let f = this.capFields.get(n);
    if (f === undefined) {
      f = capField(this.src.N, n, n.off);
      if (f && !f.any) f = null;
      this.capFields.set(n, f);
    }
    return f;
  }

  // the surface of column i of node n's run ending at t (cells) at (x, r): its cap's height, else t * s
  private capAt(n: ColumnData, i: number, t: number, x: number, r: number) {
    const f = this.caps(n);
    return f ? surfaceAt(f, i, t, x - Math.floor(x), r - Math.floor(r)) * n.s : t * n.s;
  }

  // the height of column i's cap in slot sl at (x, r), null: none
  private slotAt(n: ColumnData, i: number, sl: number, x: number, r: number) {
    const f = this.caps(n), z = f ? f.z[2 * i + sl] : 0;
    return z ? surfaceAt(f, i, z, x - Math.floor(x), r - Math.floor(r)) : null;
  }

  // where something on the ground at level z (a path's point, scripts/traffic.py: whole metres) stands at (x, r): on a
  // cap near that level (within 1.5 m; of a deck and the road under it, the nearer), its height there; else z
  surface(x: number, r: number, z: number) {
    const c = this.column(x, r);
    if (!c) return z;
    let best = z, d = 1.5;
    for (let sl = 1; sl >= 0; sl--) {
      const h = this.slotAt(c[0], c[1], sl, x, r);
      if (h !== null && Math.abs(h - z) <= d) { best = h; d = Math.abs(h - z); }
    }
    return best;
  }

  // on the map and built (core/built.ts)
  inside(x: number, r: number) { return this.built.at(x, r); }

  private node(x: number, r: number): ColumnData | null {
    const { src } = this, c = this.cache;
    if (c && this.cacheVersion === src.version && x >= c.x0 && r >= c.y0 && x < c.x0 + src.N * c.s && r < c.y0 + src.N * c.s) return c;
    for (let i = src.levels.length - 1; i >= 0; i--) {
      const s = src.levels[i], L = src.N * s, d = src.columns(`${s}/${Math.floor(x / L)}_${Math.floor(r / L)}`);
      if (d) { this.cache = d; this.cacheVersion = src.version; return d; }
    }
    return null;
  }

  private column(x: number, r: number): [ColumnData, number] | null {
    if (!this.inside(x, r)) return null;
    const n = this.node(x, r);
    return n && [n, Math.floor((x - n.x0) / n.s) + 1 + n.S * (Math.floor((r - n.y0) / n.s) + 1)];
  }

  // the top of the water at (x, r) as sim/river.ts WaterColumns asks it (the river traffic floats on it): the top of a
  // water run reaching the ground's top (as VoxelCollision.waterColumn), -1 none; null: not loaded (or off the map).
  // The same at every level: a distance level's water block stands up to s - 1 m over the river (scripts/tiles.py),
  // so there the top is the column's ground, the river's surface at 1 m (as the mesher draws it: mesher.worker.ts
  // sink), where that lies within the block's top metres; a ship's height does not jump when its node is replaced
  waterColumn(x: number, r: number): { water: number } | null {
    const c = this.column(x, r);
    return c ? { water: this.topWater(c[0], c[1]) } : null;
  }

  /** Water surface height at (x, r), or null if dry or not loaded. */
  waterLevel(x: number, r: number): number | null {
    const c = this.column(x, r);
    if (!c) return null;
    const w = this.topWater(c[0], c[1]);
    return w >= 0 ? w : null;
  }

  private topWater(n: ColumnData, i: number): number {
    const R = n.runs, g = n.ground[i], s = n.s;
    // Runs are ordered by height. Water below the ground cannot reach the surface.
    for (let k = n.off[i + 1] - 1, start = n.off[i]; k >= start; k--) {
      const hi = (R[k * 3] + R[k * 3 + 1]) * s;
      if (hi < g) break;
      if (this.wet[R[k * 3 + 2]]) return s > 1 && g > hi - s ? g : hi;
    }
    return -1;
  }

  /** Whether the tile column at (x, r) is loaded. */
  hasColumn(x: number, r: number): boolean {
    return this.column(x, r) !== null;
  }

  // the palette id of the voxel the ground's top is, 0 none (or not loaded)
  groundPal(x: number, r: number) {
    const c = this.column(x, r);
    if (!c) return 0;
    const [n, i] = c, R = n.runs, g = n.ground[i];
    for (let k = n.off[i + 1] - 1; k >= n.off[i]; k--) if ((R[k * 3] + R[k * 3 + 1]) * n.s <= g) return R[k * 3 + 2];
    return 0;
  }

  groundAt(x: number, r: number) {
    const c = this.column(x, r);
    return c ? this.slotAt(c[0], c[1], 0, x, r) ?? c[0].ground[c[1]] : 0;
  }

  // any voxel (core/semantics.ts RULES.solidForRay), or under the floor
  solid(x: number, r: number, z: number) {
    const c = this.column(x, r);
    if (!c) return z < 0;
    const [n, i] = c, zc = Math.floor(z / n.s), R = n.runs;
    if (zc < 0) return true;
    for (let k = n.off[i], e = n.off[i + 1]; k < e; k++) {
      const z0 = R[k * 3];
      if (zc < z0) return false;
      if (zc < z0 + R[k * 3 + 1]) return true;
    }
    return false;
  }

  // whether the voxel at (x, r, z) is in a room (scripts/interiors.py: a void carved out of a building on purpose), by
  // the 1 m tile there (a coarser level has no rooms: they are solid in it)
  inRoom(x: number, r: number, z: number) {
    const c = this.column(x, r);
    if (!c || !c[0].roomOff) return false;
    const [n, i] = c, M = n.rooms!, off = n.roomOff!, zc = Math.floor(z / n.s);
    for (let k = off[i]; k < off[i + 1]; k++) if (zc >= M[k * 4 + 1] && zc < M[k * 4 + 1] + M[k * 4 + 2]) return true;
    return false;
  }

  top(x: number, r: number) {
    const c = this.column(x, r);
    if (!c) return 0;
    const [n, i] = c, k = n.off[i + 1] - 1;
    return k < n.off[i] ? n.ground[i] : this.capAt(n, i, n.runs[k * 3] + n.runs[k * 3 + 1], x, r);
  }

  topSolid(x: number, r: number) {
    const c = this.column(x, r);
    if (!c) return 0;
    const [n, i] = c, R = n.runs;
    for (let k = n.off[i + 1] - 1; k >= n.off[i]; k--) if (!this.leaf[R[k * 3 + 2]]) return this.capAt(n, i, R[k * 3] + R[k * 3 + 1], x, r);
    return n.ground[i];
  }

  // the highest surface at or below `top` to stand on
  support(x: number, r: number, top: number) {
    const c = this.column(x, r);
    if (!c) return 0;
    // (each run's top, its cap's height where it has one -- or the voxel's top, if the cap rises over `top`)
    const [n, i] = c, R = n.runs, g0 = this.slotAt(n, i, 0, x, r);
    let s = g0 !== null && g0 <= top ? g0 : n.ground[i];
    for (let k = n.off[i], e = n.off[i + 1]; k < e; k++) {
      const z = R[k * 3] + R[k * 3 + 1], h = this.capAt(n, i, z, x, r), t = h <= top ? h : z * n.s;
      if (t <= top && t > s) s = t;
    }
    return s;
  }

  // a bridge deck or footbridge: low, wide, with headroom beneath (roofs rise from the ground, so they don't count)
  deckAt(x: number, r: number) {
    const d = this.floatingSurface(x, r);
    if (d == null || d - this.groundAt(x, r) > 35) return null;
    for (const [dx, dr] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
      const e = this.floatingSurface(x + dx, r + dr);
      if (e == null || Math.abs(e - d) > 1.5) return null;
    }
    return d;
  }

  // the top of the lowest run over the ground with room under the next (a bridge's deck: a track on it is laid there,
  // streets.ts), at its cap; null: none
  deckTop(x: number, r: number) {
    const d = this.floatingSurface(x, r), c = this.column(x, r);
    return d === null || !c ? null : this.capAt(c[0], c[1], d / c[0].s, x, r);
  }

  private floatingSurface(x: number, r: number) {
    const c = this.column(x, r);
    if (!c) return null;
    const [n, i] = c, R = n.runs, gz = n.ground[i] / n.s, e = n.off[i + 1];
    for (let k = n.off[i]; k < e; k++) {
      const z0 = R[k * 3];
      if (z0 <= gz + 2 / n.s) continue;
      // (the slab's top: a run is one palette entry, so a deck's surface voxel on its slab -- a rail deck's ballast, a
      // carriageway's asphalt on the bare deck -- is a run of its own, directly on it; the rails had lain a metre down,
      // inside it)
      let top = z0 + R[k * 3 + 1];
      while (k + 1 < e && R[(k + 1) * 3] === top && R[(k + 1) * 3 + 1] === 1) top += R[++k * 3 + 1];
      let ceil = 1e9;
      for (let j = k + 1; j < e; j++) if (R[j * 3 + 1] > 1) { ceil = R[j * 3]; break; } // 1-voxel runs (cables, lamp heads) are no ceiling
      if (ceil - top >= 2.5 / n.s) return top * n.s;
    }
    return null;
  }

  blocked(x: number, r: number, z0: number, z1: number) {
    const za = Math.floor(z0);
    if (za >= z1) return false;
    const c = this.column(x, r);
    if (!c) return za < 0;
    if (za < 0) return true;
    const [n, i] = c, R = n.runs, zb = Math.ceil(z1) - 1;
    const ca = Math.floor(za / n.s), cb = Math.floor(zb / n.s);
    for (let k = n.off[i], e = n.off[i + 1]; k < e; k++) {
      const r0 = R[k * 3];
      if (cb < r0) return false;
      if (ca < r0 + R[k * 3 + 1]) return true;
    }
    return false;
  }

  clearAround(x: number, r: number, g: number, high: number) {
    return !this.blocked(x, r, g, g + high) && !this.blocked(x + 1, r, g, g + 3) && !this.blocked(x - 1, r, g, g + 3)
      && !this.blocked(x, r + 1, g, g + 3) && !this.blocked(x, r - 1, g, g + 3);
  }

  // distance along d (unit, three.js axes) to the first solid voxel; sets hitAxis
  raycast(o: Point, d: Point, maxDist = 4000) {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const tdx = sx ? Math.abs(1 / d.x) : Infinity, tdy = sy ? Math.abs(1 / d.y) : Infinity, tdz = sz ? Math.abs(1 / d.z) : Infinity;
    let tx = sx ? (sx > 0 ? x + 1 - o.x : o.x - x) * tdx : Infinity;
    let ty = sy ? (sy > 0 ? y + 1 - o.y : o.y - y) * tdy : Infinity;
    let tz = sz ? (sz > 0 ? z + 1 - o.z : o.z - z) * tdz : Infinity;
    let t = 0;
    for (let i = 0; i < 20000 && t < maxDist; i++) {
      if (y < 0) { this.hitAxis = 1; return t; }
      if (y < 420 && this.solid(x, z, y)) return t;
      if (y > 420 && sy >= 0) return Infinity;
      if (tx < ty && tx < tz) { t = tx; x += sx; tx += tdx; this.hitAxis = 0; }
      else if (ty < tz) { t = ty; y += sy; ty += tdy; this.hitAxis = 1; }
      else { t = tz; z += sz; tz += tdz; this.hitAxis = 2; }
    }
    return Infinity;
  }
}
