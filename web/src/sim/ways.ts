// The ways as the world's voxels leave them: every metre of every lane, footway and
// track carried, over a gap, or blocked. The paths' heights are baked (scripts/traffic.py) and the base files carry them
// (tools/road-headroom.mjs checks every lane metre by wayAt at build time), so a metre is asked again only inside the
// boxes the edits changed: there the walk's own rule decides, from the edited columns. Kept up from the world model's
// changes (a view: tools/world-oracle.mjs builds it anew and compares); the traffic reads it (sim/traffic.ts), and a
// train's track breaks where it is not carried (sim/train-traffic.ts).
import { opRegion } from '../world/node-edit';
import { digestOf, type Change, type WorldModel } from '../world/model';
import type { Frame } from '../core/layers';
import { at, pt } from './path';
import { laneOffset } from './road-net';
import type { PedEdge, Road } from './types';
import type { Path } from './path';

export const CARRIED = 0, GAP = 1, BLOCKED = 2;
export type Verdict = typeof CARRIED | typeof GAP | typeof BLOCKED;
// a path's point stands on what is solid within DROP m under it (a step up of up to REACH m is still its surface: a
// cap, rubble's top), with HEAD m free over that (a car's height and a little; tools/road-headroom.mjs's room)
export const DROP = 1, REACH = 1.2, HEAD = 2.5;
// the footways' lines: a person walks up to 1.35 m off the way's line (sim/road-net.ts personPoint), so a footway is
// looked at on its line and a metre either side, a person on the one nearest
export const PED_OFFS = [-1, 0, 1] as const;

export interface WayWorld {
  support(x: number, z: number, top: number): number;
  blocked(x: number, z: number, z0: number, z1: number): boolean;
}

/** the walk's rule at a path's point (x, z) at height y */
export function wayAt(w: WayWorld, x: number, z: number, y: number): Verdict {
  const s = w.support(x, z, y + REACH);
  if (s < y - DROP) return GAP;
  // (from the voxel over the surface: a cap's height lies inside the voxel it tops)
  return w.blocked(x, z, Math.ceil(s - 1e-6), s + HEAD) ? BLOCKED : CARRIED;
}

// (a lane may run a little off the map: its node -1)
const nodeKey = (tx: number, ty: number) => (ty + 1) * 65536 + tx + 1;

// the metres, each line's from start[line] (x, z as the path gives them: rounded to floats a point on a column's
// edge would be asked of the next column): at s = 0, 1, ... floor(L) along it
interface Samples { x: Float64Array; z: Float64Array; y: Float32Array; line: Int32Array; byNode: Map<number, Int32Array> }

export class Ways {
  /** the first line of road i (its lanes in order), of footway i (PED_OFFS in order); track i's line */
  readonly roadLine: Int32Array;
  readonly pedLine: Int32Array;
  readonly trackLine: Int32Array;
  private readonly start: Int32Array;
  private samples: Samples | null = null;
  private verdict: Uint8Array | null = null;
  private readonly brokenIn: Int32Array;
  // per edited node (nodeKey): the metres of it its ops changed (N * N), and how many of its ops are in
  private readonly cover = new Map<number, { m: Uint8Array; ops: number }>();
  private broken = 0;
  // the parts of edited nodes (map metres) whose metres are to be asked again, by node: asked when next read, of the
  // world as it is then (a volley of craters writes the same node over and over in a tick, and each write's columns
  // are a node's caps made anew to be asked)
  private readonly pending = new Map<number, { tx: number; ty: number; r: (readonly number[])[] }>();

  constructor(private readonly roads: readonly Road[], private readonly peds: readonly PedEdge[], private readonly tracks: readonly Path[],
    private readonly frame: Frame, private readonly world: () => WayWorld | null) {
    this.roadLine = new Int32Array(roads.length);
    this.pedLine = new Int32Array(peds.length);
    this.trackLine = new Int32Array(tracks.length);
    const starts: number[] = [];
    let n = 0;
    const line = (L: number) => { starts.push(n); n += Math.floor(L) + 1; };
    roads.forEach((e, i) => { this.roadLine[i] = starts.length; for (let k = 0; k < e.lanes; k++) line(e.L); });
    peds.forEach((e, i) => { this.pedLine[i] = starts.length; for (const _ of PED_OFFS) line(e.L); });
    tracks.forEach((e, i) => { this.trackLine[i] = starts.length; line(e.L); });
    starts.push(n);
    this.start = Int32Array.from(starts);
    this.brokenIn = new Int32Array(starts.length - 1);
  }

  /** whether any metre is not carried (nothing edited: none, and nothing is looked at) */
  get any() { this.flush(); return this.broken > 0; }

  /** the line a car in lane `lane` of road e drives, a person at offset `off` right of footway e's line walks */
  laneLine(e: number, lane: number) { return this.roadLine[e] + lane; }
  pedLineAt(e: number, off: number) { return this.pedLine[e] + (off < -0.5 ? 0 : off > 0.5 ? 2 : 1); }

  /** the verdict at s on line l (its nearest metre) */
  at(l: number, s: number): Verdict {
    this.flush();
    const v = this.verdict;
    if (!v || !this.brokenIn[l]) return CARRIED;
    const n = this.start[l + 1] - this.start[l];
    return v[this.start[l] + Math.min(n - 1, Math.max(0, Math.round(s)))] as Verdict;
  }

  /** the first metre from s0 on to s1 on line l (either way) with verdict `kind`, or NaN */
  ahead(l: number, s0: number, s1: number, kind: Verdict): number {
    this.flush();
    const v = this.verdict;
    if (!v || !this.brokenIn[l]) return NaN;
    const o = this.start[l], n = this.start[l + 1] - o, d = s1 >= s0 ? 1 : -1;
    const a = Math.min(n - 1, Math.max(0, Math.round(s0))), b = Math.min(n - 1, Math.max(0, Math.round(s1)));
    for (let k = a; d > 0 ? k <= b : k >= b; k += d) if (v[o + k] === kind) return k;
    return NaN;
  }

  /** the runs of metres not carried on line l, [first, last] each, in order */
  runs(l: number): [number, number][] {
    this.flush();
    const v = this.verdict, out: [number, number][] = [];
    if (!v || !this.brokenIn[l]) return out;
    const o = this.start[l], n = this.start[l + 1] - o;
    for (let k = 0; k < n; k++) {
      if (!v[o + k]) continue;
      const a = k;
      while (k + 1 < n && v[o + k + 1]) k++;
      out.push([a, k]);
    }
    return out;
  }

  /** whether any metre of road e (any lane), footway e (any line) is not carried: nothing comes into being there */
  roadBroken(e: number) { return this.anyOn(this.roadLine[e], this.roads[e].lanes); }
  pedBroken(e: number) { return this.anyOn(this.pedLine[e], PED_OFFS.length); }
  private anyOn(l: number, n: number) {
    this.flush();
    if (!this.broken) return false;
    for (let k = 0; k < n; k++) if (this.brokenIn[l + k]) return true;
    return false;
  }

  /** the model's change: each node edited, the metres in what its new ops changed asked again; a node its files again,
   * carried */
  update(c: Change) {
    const N = this.frame.N;
    for (const [tx, ty, node] of c.nodes) {
      const k = nodeKey(tx, ty), cv = this.cover.get(k);
      if (!node) { this.pending.delete(k); if (cv) { this.cover.delete(k); this.clearNode(tx, ty); } continue; }
      const ops = node.ops ?? [];
      let cov = cv;
      if (!cov || ops.length < cov.ops) { if (cov) { this.pending.delete(k); this.clearNode(tx, ty); } cov = { m: new Uint8Array(N * N), ops: 0 }; this.cover.set(k, cov); }
      if (!this.world()) continue;
      this.build();
      for (let i = cov.ops; i < ops.length; i++) {
        const r = this.mark(cov.m, tx, ty, opRegion(this.frame, ops[i]));
        if (r) (this.pending.get(k) ?? this.pending.set(k, { tx, ty, r: [] }).get(k)!).r.push(r);
      }
      cov.ops = ops.length;
    }
  }

  // the parts edited since the last read asked of the world now
  private flush() {
    if (!this.pending.size) return;
    const w = this.world();
    if (!w) return;
    const S = this.build();
    for (const { tx, ty, r } of this.pending.values()) for (const b of r) this.ask(S, w, tx, ty, b, this.verdict!, this.brokenIn, 1);
    this.pending.clear();
  }

  /** the metres not carried, as kept up */
  digest() { this.flush(); return this.digestOf(this.verdict); }

  /** the same built anew from the model: every edited node's ops' boxes asked of w (the model's columns) */
  scratch(model: WorldModel, w: WayWorld) {
    const N = this.frame.N, S = this.build(), v = new Uint8Array(S.x.length), seen = new Set<number>();
    for (const e of model.log) for (const [tx, ty] of e.nodes) {
      const k = nodeKey(tx, ty);
      if (seen.has(k)) continue;
      seen.add(k);
      const m = new Uint8Array(N * N);
      for (const op of model.ops(tx, ty) ?? []) {
        const r = this.mark(m, tx, ty, opRegion(this.frame, op));
        if (r) this.ask(S, w, tx, ty, r, v, null, 0);
      }
    }
    return this.digestOf(v);
  }

  private digestOf(v: Uint8Array | null) {
    if (!v) return digestOf([0]);
    const out: number[] = [];
    for (let i = 0; i < v.length; i++) if (v[i]) out.push(i, v[i]);
    return digestOf([out.length, Int32Array.from(out)]);
  }

  // the part of r in node (tx, ty) marked in its cover; that part (map metres), or null
  private mark(m: Uint8Array, tx: number, ty: number, r: [number, number, number, number]) {
    const N = this.frame.N, x0 = Math.max(r[0], tx * N), y0 = Math.max(r[1], ty * N), x1 = Math.min(r[2], tx * N + N), y1 = Math.min(r[3], ty * N + N);
    if (x0 >= x1 || y0 >= y1) return null;
    for (let y = y0; y < y1; y++) m.fill(1, (y - ty * N) * N + x0 - tx * N, (y - ty * N) * N + x1 - tx * N);
    return [x0, y0, x1, y1] as const;
  }

  // the node's metres in r asked of w (into v; counted in brokenIn, if given)
  private ask(S: Samples, w: WayWorld, tx: number, ty: number, r: readonly number[], v: Uint8Array, brokenIn: Int32Array | null, live: number) {
    const list = S.byNode.get(nodeKey(tx, ty));
    if (!list) return;
    for (let j = 0; j < list.length; j++) {
      const i = list[j], x = S.x[i], z = S.z[i];
      if (x < r[0] || x >= r[2] || z < r[1] || z >= r[3]) continue;
      const was = v[i], now = wayAt(w, x, z, S.y[i]);
      if (was === now) continue;
      v[i] = now;
      if (brokenIn) { const d = (now ? 1 : 0) - (was ? 1 : 0); brokenIn[S.line[i]] += d; this.broken += d * live; }
    }
  }

  // a node its files again: its metres carried
  private clearNode(tx: number, ty: number) {
    const S = this.samples, v = this.verdict, list = S?.byNode.get(nodeKey(tx, ty));
    if (!S || !v || !list) return;
    for (let j = 0; j < list.length; j++) {
      const i = list[j];
      if (v[i]) { this.brokenIn[S.line[i]]--; this.broken--; v[i] = 0; }
    }
  }

  // the metres' points, on the first edit (a host never edited never lays them out: the base is the answer)
  private build(): Samples {
    if (this.samples) return this.samples;
    const total = this.start[this.start.length - 1], N = this.frame.N, P = pt();
    const x = new Float64Array(total), z = new Float64Array(total), y = new Float32Array(total), line = new Int32Array(total);
    const lay = (e: Path, l: number, off: number) => {
      for (let s = 0, i = this.start[l], n = this.start[l + 1] - i; s < n; s++, i++) {
        at(e, s, off, P);
        x[i] = P.x; z[i] = P.y; y[i] = P.z; line[i] = l;
      }
    };
    this.roads.forEach((e, i) => { for (let k = 0; k < e.lanes; k++) lay(e, this.roadLine[i] + k, laneOffset(e, k)); });
    this.peds.forEach((e, i) => PED_OFFS.forEach((o, k) => lay(e, this.pedLine[i] + k, o)));
    this.tracks.forEach((e, i) => lay(e, this.trackLine[i], 0));
    const counts = new Map<number, number[]>();
    for (let i = 0; i < total; i++) {
      const k = nodeKey(Math.floor(x[i] / N), Math.floor(z[i] / N));
      (counts.get(k) ?? counts.set(k, []).get(k)!).push(i);
    }
    const byNode = new Map<number, Int32Array>();
    for (const [k, l] of counts) byNode.set(k, Int32Array.from(l));
    this.verdict = new Uint8Array(total);
    return (this.samples = { x, z, y, line, byNode });
  }
}
