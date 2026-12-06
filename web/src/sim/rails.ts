// What a skateboard grinds: the kerbs of the drawn streets and the barriers stood along the drawn lines (a handrail,
// a guard rail, a low wall), as the page draws them. Neither is a voxel, so the host and the page read them from the
// same two data files and find a rail's top on the ground under it as the drawing does. No three.js, no DOM.
import type { Meta } from '../core/meta';

// m over the ground: a kerb's top (the drawn kerb's lift and height), a barrier's (the drawn one's). A fence (1.5 m)
// is over an ollie's height and is no rail.
const KERB_TOP = 0.13;
const BARRIER_TOP: Record<number, number> = { 4: 0.75, 5: 1.0, 6: 0.6 }; // lines.json kinds: guard_rail, handrail, wall
// a kerb's line: the carriageway's edge and half the drawn kerb's width out
const KERB_OUT = 0.1;
// a crossing: no kerb within the widest street's half, its kerb and sidewalk and this, of a node streets share (the
// drawn kerbs end there, and a grind would go on over the other street's carriageway)
const CROSSING = 0.5, SIDE = 0.2 + 1.75;
const CELL = 8; // m: the index's cells
// a rail goes on into the next where it turns less than this (cos): a corner sharper ends the grind
const BEND = Math.cos(0.6);

export class Rails {
  /** per segment: x0, z0, x1, z1, top over the ground */
  readonly seg: number[] = [];
  /** per segment: the one it goes on into from its start and from its end, -1: none */
  readonly link: number[] = [];
  private readonly cells = new Map<number, number[]>();
  private stamp: Uint32Array = new Uint32Array(0);
  private visit = 0;

  get count() { return this.seg.length / 5; }

  /** a polyline at one top, its segments linked where it bends gently */
  add(xs: readonly number[], zs: readonly number[], top: number) {
    let prev = -1;
    for (let k = 0; k + 1 < xs.length; k++) {
      const x0 = xs[k], z0 = zs[k], x1 = xs[k + 1], z1 = zs[k + 1], l = Math.hypot(x1 - x0, z1 - z0);
      if (l < 0.05) continue;
      const i = this.count;
      this.seg.push(x0, z0, x1, z1, top);
      this.link.push(-1, -1);
      if (prev >= 0) {
        const p = 5 * prev, pl = Math.hypot(this.seg[p + 2] - this.seg[p], this.seg[p + 3] - this.seg[p + 1]);
        const cos = ((this.seg[p + 2] - this.seg[p]) * (x1 - x0) + (this.seg[p + 3] - this.seg[p + 1]) * (z1 - z0)) / (pl * l);
        if (cos > BEND) { this.link[2 * prev + 1] = i; this.link[2 * i] = prev; }
      }
      prev = i;
      for (let cz = Math.floor(Math.min(z0, z1) / CELL); cz <= Math.floor(Math.max(z0, z1) / CELL); cz++) {
        for (let cx = Math.floor(Math.min(x0, x1) / CELL); cx <= Math.floor(Math.max(x0, x1) / CELL); cx++) {
          const key = cz * 4096 + cx;
          let c = this.cells.get(key);
          if (!c) this.cells.set(key, c = []);
          c.push(i);
        }
      }
    }
  }

  /** the segments within r of x, z (each once) */
  near(x: number, z: number, r: number): number[] {
    if (this.stamp.length < this.count) this.stamp = new Uint32Array(this.count);
    const out: number[] = [], v = ++this.visit;
    for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
        for (const i of this.cells.get(cz * 4096 + cx) ?? []) if (this.stamp[i] !== v) { this.stamp[i] = v; out.push(i); }
      }
    }
    return out;
  }
}

/** the rails of streets.json (each street's kerbs where it has sidewalks) and lines.json (its barriers but fences) */
export function railsFrom(streets: { ways: number[][] }, lines: { lines: number[][] }): Rails {
  const rails = new Rails();
  const ways = streets.ways.map((q) => {
    const n = (q.length - 2) / 2, x: number[] = [], z: number[] = [];
    let px = 0, pz = 0;
    for (let i = 0; i < n; i++) { px += q[2 + 2 * i]; pz += q[3 + 2 * i]; x.push(px / 10); z.push(pz / 10); }
    return { w: q[0] / 4, left: (q[1] & 1) !== 0, right: (q[1] & 2) !== 0, x, z };
  });
  // the nodes two streets (or one twice) share, and how far round each the kerbs stop
  const seen = new Map<string, number>(), reach = new Map<string, number>();
  for (const w of ways) {
    for (let i = 0; i < w.x.length; i++) {
      const key = `${w.x[i]},${w.z[i]}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
      reach.set(key, Math.max(reach.get(key) ?? 0, w.w / 2 + SIDE + CROSSING));
    }
  }
  const crossings: number[] = [], grid = new Map<number, number[]>(), BIG = 32;
  for (const [key, n] of seen) {
    if (n < 2) continue;
    const [x, z] = key.split(',').map(Number), j = crossings.length;
    crossings.push(x, z, reach.get(key)!);
    const k = Math.floor(z / BIG) * 4096 + Math.floor(x / BIG);
    let c = grid.get(k);
    if (!c) grid.set(k, c = []);
    c.push(j);
  }
  // the part [ta, tb] of the segment from a to b out of every crossing's circle: kept intervals of t
  const outside = (ax: number, az: number, bx: number, bz: number): [number, number][] => {
    let keep: [number, number][] = [[0, 1]];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const cs = new Set<number>();
    for (let cz = Math.floor((Math.min(az, bz) - BIG) / BIG); cz <= Math.floor((Math.max(az, bz) + BIG) / BIG); cz++) {
      for (let cx = Math.floor((Math.min(ax, bx) - BIG) / BIG); cx <= Math.floor((Math.max(ax, bx) + BIG) / BIG); cx++) {
        for (const j of grid.get(cz * 4096 + cx) ?? []) cs.add(j);
      }
    }
    for (const j of cs) {
      const cx = crossings[j], cz = crossings[j + 1], r = crossings[j + 2];
      const t = ((cx - ax) * dx + (cz - az) * dz) / l2, ex = ax + dx * t - cx, ez = az + dz * t - cz, d2 = r * r - ex * ex - ez * ez;
      if (d2 <= 0) continue;
      const h = Math.sqrt(d2 / l2), lo = t - h, hi = t + h;
      keep = keep.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, lo)], [Math.max(a, hi), b]].filter(([u, v]) => v - u > 1e-6) as [number, number][]);
    }
    return keep;
  };
  for (const w of ways) {
    const n = w.x.length;
    if (n < 2) continue;
    // each point's normal, mitred from its two segments' (left: z grows south), as the street is drawn
    const sx: number[] = [], sz: number[] = [];
    for (let k = 0; k + 1 < n; k++) {
      const dx = w.x[k + 1] - w.x[k], dz = w.z[k + 1] - w.z[k], l = Math.hypot(dx, dz) || 1;
      sx.push(dz / l); sz.push(-dx / l);
    }
    const mx: number[] = [], mz: number[] = [];
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - 1), b = Math.min(n - 2, k), d = Math.max(0.25, 1 + sx[a] * sx[b] + sz[a] * sz[b]);
      mx.push((sx[a] + sx[b]) / d); mz.push((sz[a] + sz[b]) / d);
    }
    for (const [has, sign] of [[w.left, -1], [w.right, 1]] as const) {
      if (!has) continue;
      const off = sign * (w.w / 2 + KERB_OUT);
      let xs: number[] = [], zs: number[] = [];
      const flush = () => { if (xs.length > 1) rails.add(xs, zs, KERB_TOP); xs = []; zs = []; };
      for (let k = 0; k + 1 < n; k++) {
        const ax = w.x[k] + mx[k] * off, az = w.z[k] + mz[k] * off, bx = w.x[k + 1] + mx[k + 1] * off, bz = w.z[k + 1] + mz[k + 1] * off;
        for (const [ta, tb] of outside(ax, az, bx, bz)) {
          if (ta > 1e-6 || !xs.length) { flush(); xs.push(ax + (bx - ax) * ta); zs.push(az + (bz - az) * ta); }
          xs.push(ax + (bx - ax) * tb); zs.push(az + (bz - az) * tb);
          if (tb < 1 - 1e-6) flush();
        }
      }
      flush();
    }
  }
  for (const q of lines.lines) {
    const top = BARRIER_TOP[q[0]];
    if (top === undefined) continue;
    const xs: number[] = [], zs: number[] = [];
    let px = 0, pz = 0;
    for (let i = 1; i + 1 < q.length; i += 2) { px += q[i]; pz += q[i + 1]; xs.push(px / 100); zs.push(pz / 100); }
    rails.add(xs, zs, top);
  }
  return rails;
}

// one map's rails, wherever its collision is read (the host's world, the page's predicted craft)
const RAILS = new WeakMap<Meta, Rails>();
export const setRails = (meta: Meta, rails: Rails) => { RAILS.set(meta, rails); };
export const railsOf = (meta: Meta): Rails | null => RAILS.get(meta) ?? null;
