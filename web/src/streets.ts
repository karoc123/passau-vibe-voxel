import * as THREE from 'three';
import type { WorldModel } from './world/model';
import type { TileStreamer } from './stream';
import { makeVoxelMaterial, type VoxelUniforms } from './voxelMaterial';
import { MAT, paletteId, roadFace, pavedGround, type PaletteEntry } from './core/materials';
import { decodeLines, type LineKind } from './core/lines-data';

// The drawn street network (scripts/streets.py: streets.json): each carriageway at its class's width, with a kerb and
// a sidewalk where the street has them, drawn as a smooth surface a few centimetres over the ground the pipeline made
// for it (the caps, core/surface.ts), with straight edges where the 1 m cells step along every slanted edge. Drawn
// only: the car, the walkers and the shots meet the voxels and caps under it, as before (the kerb's top KERB_H over
// them; a wheel on the sidewalk sinks that far).
// Laid on the ground as it is now: a node's strip is laid again whenever its columns change (loaded, edited), and a
// vertex whose ground moved from where it lay when the node was first seen unedited (a crater, a wall knocked onto the
// street), or that stands off the street's level (a house, a wall, a deck), takes its quads away: the voxels show there.
// Only where the 1 m tiles are loaded (the near view); further out the distance levels' voxels as before.
// The tracks and the pitches' white lines (scripts/lines.py: lines.json) are laid into the same nodes' meshes (no draw
// call of their own), on the ground as the streets are: a track's two rails as low bars on its sleepers (a track on a
// bridge on the deck, not on the ground under it), a pitch's line as a flat strip. A line's piece whose ground steps
// (a wall, a platform's edge) or moved (an edit) is left out, as a street's quad.

const LIFT = 0.03; // m over the ground: the carriageway
const KERB_W = 0.2, KERB_H = 0.1; // m: the kerb's top and how high it stands over the carriageway's edge
const WALK = 1.75; // m: the sidewalk past the kerb (scripts/ways.py SIDEWALK)
const OFF = 0.6; // m: a vertex this far off its station's middle is off the street
const MOVED = 0.25; // m: a vertex's ground moved this far since the node was seen unedited: a crater
const REACH = 420; // m from the camera: the nodes the strips are laid in
const BUDGET = 4; // ms of a frame for laying nodes (at least one an update)
// the palette entries drawn where the voxel under a band is not of its kind (scripts/voxelize.py C: asphalt, paving, kerb);
// a rail's (C rail, metal), a sleeper's (C trambed: concrete) and a pitch's line (C pline's colour, plain: it takes the
// snow as the ground beside it, not a road's slush)
const HEX = { road: '#5f636b', walk: '#c6c2b8', kerb: '#cfc7b8', rail: '#55575d', sleeper: '#a9a59c', pline: '#eeede6',
  // the barriers': a fence's steel (C crane_d's girder grey), a guard rail's and a handrail's (bridgeworks.py's railing,
  // C fence), a low wall's concrete (C concrete)
  fence: '#6f777c', guard: '#8a8f93', handrail: '#dfe3e6', wall: '#a7a49d' };
const HEX_MAT: Partial<Record<keyof typeof HEX, number>> = { rail: MAT.METAL, fence: MAT.METAL, handrail: MAT.METAL, wall: MAT.CONCRETE };
// A barrier (lines.json fence, guard_rail, handrail, wall) stands upright on its ground, drawn only (nothing meets it):
// its bands, [bottom, top] over the ground, each a strip standing along the line; a post every `post` m, `postW` wide,
// from the ground to h; a wall a box `thick` wide with its top at h. None on a deck (the bridge's railing is the
// volume's: bridgeworks.py) nor where a voxel stands at the rails' height (a house, a hedge)
export const BARRIER = {
  fence: { h: 1.5, bands: [[1.44, 1.5], [0.74, 0.79], [0.06, 0.11]], post: 2.5, postW: 0.08, thick: 0, hex: 'fence' },
  guard_rail: { h: 0.75, bands: [[0.45, 0.75]], post: 2, postW: 0.12, thick: 0, hex: 'guard' },
  handrail: { h: 1.0, bands: [[0.95, 1.0], [0.48, 0.52]], post: 1.5, postW: 0.05, thick: 0, hex: 'handrail' },
  wall: { h: 0.6, bands: [], post: 0, postW: 0, thick: 0.25, hex: 'wall' },
} as const satisfies Record<string, { h: number; bands: readonly (readonly [number, number])[]; post: number; postW: number; thick: number; hex: keyof typeof HEX }>;
export type BarrierKind = keyof typeof BARRIER;
const isBarrier = (k: LineKind): k is BarrierKind => k in BARRIER;
// m: a wall's sides reach at least this far under its line's ground, and at most WALL_DROP
export const WALL_SINK = 0.1, WALL_DROP = 1;
const BAR_MIN = 0.05; // m: a barrier's piece shorter than this (over a cell's corner) is left out
const BLOCK_Z = 1.1; // m over the ground: a voxel there (the ground's own top voxel reaches under it) keeps a barrier off
const GAUGE = 0.75; // m: a rail off the track's centreline
const RAIL_W = 0.12; // m: a rail's width
export const RAIL_H = 0.1; // m: a rail's top over the ground (owner: about a kerb's)
const SLEEPER = 1.2, SLEEPER_L = 2.4, SLEEPER_W = 0.24, SLEEPER_LIFT = 0.04; // m: spacing, length, width, top over the ground
const PITCH_W = 0.14; // m: a pitch's line's width
export const PITCH_LIFT = 0.02; // m: and its lift over the ground
// A line is laid in pieces of one cell each, on the cell's ground (its cap, or its voxel's top), joined into one
// where they continue each other on a straight
const FLAT = 0.02; // m: pieces within this of one straight are one
const JOIN = 0.01; // m: a piece starting this near the last one's end goes on from it
const STEP = 0.4; // m: a sleeper's ends further apart than this (a wall, a platform's edge under one) is not laid
const ABUT = 30, LEVEL = 3; // m: see onDeck (a road over the track stands higher: a coach passes under it)
const OFF_TRACK = 0.6; // m: a rail's piece this far off the ground at the track's middle (a platform's edge) is not laid

interface Way { w: number; left: boolean; right: boolean; x: Float64Array; y: Float64Array; nx: Float64Array; ny: Float64Array }
interface Chunk { mesh: THREE.Mesh | null; deps: unknown[]; base: Float32Array | null }
// a line of lines.json: its points, the mitred normal at each (a rail's or a strip's edge offset along it meets the next
// segment's), the length along it at each
interface Strip { kind: LineKind; x: Float64Array; y: Float64Array; mx: Float64Array; my: Float64Array; at: Float64Array }
type Band = 'walk' | 'kerb' | 'face' | 'road';

// a way's line resampled every metre (and at its ends), with the unit normal at each station (its left: y grows south)
function stations(q: number[]): Omit<Way, 'w' | 'left' | 'right'> {
  const px: number[] = [q[2] / 10], py: number[] = [q[3] / 10];
  for (let i = 4; i < q.length; i += 2) { px.push(px[px.length - 1] + q[i] / 10); py.push(py[py.length - 1] + q[i + 1] / 10); }
  const x: number[] = [], y: number[] = [];
  for (let i = 0; i < px.length - 1; i++) {
    const L = Math.hypot(px[i + 1] - px[i], py[i + 1] - py[i]), n = Math.max(1, Math.round(L));
    for (let k = 0; k < n; k++) { x.push(px[i] + (px[i + 1] - px[i]) * k / n); y.push(py[i] + (py[i + 1] - py[i]) * k / n); }
  }
  x.push(px[px.length - 1]); y.push(py[py.length - 1]);
  const n = x.length, nx = new Float64Array(n), ny = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    // (the heading over two metres each side: a kink's corner mitred over its neighbours, no fold at a polyline's node)
    const a = Math.max(0, k - 2), b = Math.min(n - 1, k + 2), dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy) || 1;
    nx[k] = dy / l; ny[k] = -dx / l;
  }
  return { x: Float64Array.from(x), y: Float64Array.from(y), nx, ny };
}

// a line as a strip: a pitch's open line reaches half its width past its ends (it meets the line it ends on)
function strip(kind: LineKind, x0: Float64Array, y0: Float64Array): Strip {
  const x = Float64Array.from(x0), y = Float64Array.from(y0), n = x.length;
  const closed = n > 2 && Math.hypot(x[0] - x[n - 1], y[0] - y[n - 1]) < 0.02;
  if (kind === 'pitch' && !closed) {
    for (const [a, b] of [[0, 1], [n - 1, n - 2]]) {
      const l = Math.hypot(x[a] - x[b], y[a] - y[b]) || 1;
      x[a] += (x[a] - x[b]) / l * PITCH_W / 2; y[a] += (y[a] - y[b]) / l * PITCH_W / 2;
    }
  }
  // each segment's normal (its left: y grows south), then each point's mitred from its two segments'
  const sx = new Float64Array(n - 1), sy = new Float64Array(n - 1), at = new Float64Array(n);
  for (let k = 0; k < n - 1; k++) {
    const dx = x[k + 1] - x[k], dy = y[k + 1] - y[k], l = Math.hypot(dx, dy) || 1;
    sx[k] = dy / l; sy[k] = -dx / l; at[k + 1] = at[k] + l;
  }
  const mx = new Float64Array(n), my = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const a = k > 0 ? k - 1 : closed ? n - 2 : 0, b = k < n - 1 ? k : closed ? 0 : n - 2;
    const d = Math.max(0.25, 1 + sx[a] * sx[b] + sy[a] * sy[b]);
    mx[k] = (sx[a] + sx[b]) / d; my[k] = (sy[a] + sy[b]) / d;
  }
  return { kind, x, y, mx, my, at };
}

// the part [ta, tb] of the segment from (x0, y0) by (dx, dy) in the box [bx0, bx1) x [by0, by1), null: none
function clip(x0: number, y0: number, dx: number, dy: number, bx0: number, by0: number, bx1: number, by1: number): [number, number] | null {
  let ta = 0, tb = 1;
  for (const [p, q] of [[-dx, x0 - bx0], [dx, bx1 - x0], [-dy, y0 - by0], [dy, by1 - y0]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) ta = Math.max(ta, t); else tb = Math.min(tb, t);
  }
  return tb - ta > 1e-9 ? [ta, tb] : null;
}

// the parameters (0 to 1) where the straight from (ax, ay) by (dx, dy) crosses a cell's border, its ends' with them
function cellCuts(ax: number, ay: number, dx: number, dy: number) {
  const ts = [0, 1];
  for (const [a, d] of [[ax, dx], [ay, dy]]) {
    if (d === 0) continue;
    for (let g = Math.floor(Math.min(a, a + d)) + 1; g < Math.max(a, a + d); g++) ts.push((g - a) / d);
  }
  return ts.sort((p, q) => p - q);
}

// pieces [t0, t1, h0, h1] (in order; null: not laid) as runs: those that go on from the one before (within JOIN) and lie
// on one straight (within FLAT) are one
type Piece = [number, number, number, number];
function merge(ps: (Piece | null)[]) {
  const out: Piece[] = [];
  let run: Piece[] = [];
  const fits = (list: Piece[]) => {
    const [T0, , H0] = list[0], [, T1, , H1] = list[list.length - 1], f = (t: number) => H0 + (H1 - H0) * (t - T0) / (T1 - T0);
    return list.every((p) => Math.abs(f(p[0]) - p[2]) <= FLAT && Math.abs(f(p[1]) - p[3]) <= FLAT);
  };
  const end = () => { if (run.length) out.push([run[0][0], run[run.length - 1][1], run[0][2], run[run.length - 1][3]]); };
  for (const p of ps) {
    if (p && run.length && Math.abs(run[run.length - 1][3] - p[2]) <= JOIN && fits([...run, p])) { run.push(p); continue; }
    end();
    run = p ? [p] : [];
  }
  end();
  return out;
}

// a side face's vattr.x for its normal (nx, ny) in plan: the axis nearest it and its direction in 15 degree steps
function sideFace(nx: number, ny: number) {
  const ax = Math.abs(nx) >= Math.abs(ny) ? (nx < 0 ? 0 : 1) : ny < 0 ? 2 : 3;
  return ax + 8 * (1 + ((Math.round(Math.atan2(ny, nx) / (Math.PI / 12)) % 24) + 24) % 24);
}

export class Streets {
  readonly group = new THREE.Group();
  private readonly ways: Way[];
  // per 128 m node ('tx_ty'): [way, first station, last station] of the stations in it
  private readonly inNode = new Map<string, [number, number, number][]>();
  // per 16 m cell: the segments (way, station) within reach, for "is this point on a carriageway"
  private readonly seg = new Map<number, number[]>();
  private readonly strips: Strip[];
  // per node: (line, segment) of lines.json's segments that pass through it
  private readonly linesIn = new Map<string, number[]>();
  private readonly chunks = new Map<string, Chunk>();
  // the tiles' own shading (its palette entries, the ground's detail, wet, snow, night), but its own instance: the depth
  // pre-pass (prepass.ts) draws the tiles it registers with an equal depth test, which the strips, not in it, would fail
  private readonly mat: THREE.Material;
  private readonly pal: Record<keyof typeof HEX, number>;
  private readonly palette: readonly PaletteEntry[];

  constructor(scene: THREE.Scene, data: { ways: number[][] }, private readonly streamer: TileStreamer, private readonly model: WorldModel,
    uniforms: VoxelUniforms, lines: { lines: number[][] } = { lines: [] }) {
    this.palette = streamer.meta.palette as PaletteEntry[];
    this.pal = Object.fromEntries(Object.entries(HEX).map(([k, hex]) =>
      [k, Math.max(0, paletteId(this.palette, hex, HEX_MAT[k as keyof typeof HEX] ?? MAT.SOLID))])) as Record<keyof typeof HEX, number>;
    const mat = makeVoxelMaterial(uniforms);
    Object.assign(mat, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    this.mat = mat;
    const N = streamer.N;
    this.ways = data.ways.map((q) => ({ w: q[0] / 4, left: !!(q[1] & 1), right: !!(q[1] & 2), ...stations(q) }));
    this.ways.forEach((wy, i) => {
      let key = '', from = 0;
      const n = wy.x.length;
      for (let k = 0; k <= n; k++) {
        const kk = k < n ? `${Math.floor(wy.x[k] / N)}_${Math.floor(wy.y[k] / N)}` : '';
        if (kk !== key) {
          if (key) (this.inNode.get(key) ?? this.inNode.set(key, []).get(key)!).push([i, from, Math.min(n - 1, k)]);
          key = kk; from = Math.max(0, k - 1);
        }
        if (k < n - 1) {
          const r = wy.w / 2 + 2;
          for (let cy = Math.floor((Math.min(wy.y[k], wy.y[k + 1]) - r) / 16); cy <= Math.floor((Math.max(wy.y[k], wy.y[k + 1]) + r) / 16); cy++)
            for (let cx = Math.floor((Math.min(wy.x[k], wy.x[k + 1]) - r) / 16); cx <= Math.floor((Math.max(wy.x[k], wy.x[k + 1]) + r) / 16); cx++) {
              const c = cy * 65536 + cx;
              (this.seg.get(c) ?? this.seg.set(c, []).get(c)!).push(i, k);
            }
        }
      }
    });
    this.strips = decodeLines(lines).filter((l) => l.x.length >= 2).map((l) => strip(l.kind, l.x, l.y));
    this.strips.forEach((l, i) => {
      for (let k = 0; k + 1 < l.x.length; k++) {
        for (let ty = Math.floor(Math.min(l.y[k], l.y[k + 1]) / N); ty <= Math.floor(Math.max(l.y[k], l.y[k + 1]) / N); ty++)
          for (let tx = Math.floor(Math.min(l.x[k], l.x[k + 1]) / N); tx <= Math.floor(Math.max(l.x[k], l.x[k + 1]) / N); tx++) {
            const key = `${tx}_${ty}`;
            (this.linesIn.get(key) ?? this.linesIn.set(key, []).get(key)!).push(i, k);
          }
      }
    });
    this.group.name = 'streets';
    scene.add(this.group);
  }

  set visible(v: boolean) { this.group.visible = v; }

  // the carriageway of a way that takes (x, y) before way `me` (wider, or as wide and earlier), -1 for any way at all
  private onCarriageway(x: number, y: number, me: number) {
    const list = this.seg.get(Math.floor(y / 16) * 65536 + Math.floor(x / 16));
    if (!list) return false;
    for (let j = 0; j < list.length; j += 2) {
      const i = list[j], k = list[j + 1], o = this.ways[i];
      if (me >= 0 && (i === me || o.w < this.ways[me].w || (o.w === this.ways[me].w && i > me))) continue;
      const ax = o.x[k], ay = o.y[k], dx = o.x[k + 1] - ax, dy = o.y[k + 1] - ay, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < o.w / 2 - 0.05) return true;
    }
    return false;
  }

  update(camera: THREE.Camera) {
    if (!this.group.visible) return;
    const N = this.streamer.N, cx = camera.position.x, cz = camera.position.z;
    const want = new Set<string>();
    for (const n of this.streamer.nodes.values()) {
      if (n.s !== 1 || n.foliage || !n.data) continue;
      const k = `${n.tx}_${n.ty}`;
      if ((!this.inNode.has(k) && !this.linesIn.has(k)) || Math.hypot((n.tx + 0.5) * N - cx, (n.ty + 0.5) * N - cz) > REACH) continue;
      want.add(k);
    }
    for (const [k, c] of this.chunks) if (!want.has(k)) { this.drop(c); this.chunks.delete(k); }
    const t0 = performance.now();
    for (const k of want) {
      const [tx, ty] = k.split('_').map(Number), deps = this.deps(tx, ty), c = this.chunks.get(k);
      if (c && c.deps.every((d, i) => d === deps[i])) continue;
      if (performance.now() - t0 > BUDGET) break;
      this.lay(k, tx, ty, deps, c ?? null);
    }
  }

  // what a node's strips depend on: its columns and its neighbours' (a strip's vertices reach over its border)
  private deps(tx: number, ty: number) {
    const out: unknown[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push(this.streamer.columns(`1/${tx + dx}_${ty + dy}`) ?? null);
    return out;
  }

  private drop(c: Chunk) {
    if (c.mesh) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
  }

  private lay(key: string, tx: number, ty: number, deps: unknown[], old: Chunk | null) {
    const { streamer } = this, N = streamer.N, world = streamer.world;
    const loaded = (x: number, y: number) => !!streamer.columns(`1/${Math.floor(x / N)}_${Math.floor(y / N)}`);
    const pos: number[] = [], attr: number[] = [], pals: number[] = [], hs: number[] = [];
    const base = old?.base ?? null, edited = !!this.model.edited(tx, ty);
    let v = 0;
    // a quad facing up (vattr: face +y, full AO, the ground's top voxel level for the shader's cell, no roof), its palette entry
    const quad = (a: number[], b: number[], c: number[], d: number[], pal: number) => {
      const gz = Math.round((a[2] + b[2] + c[2] + d[2]) / 4 - LIFT);
      for (const p of [a, b, c, a, c, d]) { pos.push(p[0], p[2], p[1]); attr.push(5, 3, gz, 0); pals.push(pal); }
    };
    // a band's entry: the voxel's under it where that is of the band's kind (a carriageway's setts, a square's slabs), else the band's own
    const palAt = (kind: Band, x: number, y: number) => {
      if (kind === 'kerb' || kind === 'face') return this.pal.kerb;
      const id = world.groundPal(x, y), p = this.palette[id];
      if (p && (kind === 'road' ? roadFace(p) : pavedGround(p) && !roadFace(p))) return id;
      return this.pal[kind];
    };
    // the ground at a vertex as laid now, in the order of the node's vertices: NaN where it moved since the node was
    // first seen unedited
    const laid = (z: number) => {
      const idx = v++;
      if (base && edited && Number.isFinite(base[idx]) && Math.abs(z - base[idx]) > MOVED) z = NaN;
      hs.push(z);
      return z;
    };
    for (const [i, k0, k1] of this.inNode.get(key) ?? []) {
      const wy = this.ways[i], h = wy.w / 2, top = LIFT + KERB_H;
      // the cross-section, left to right: each vertex's offset from the line and lift over the ground, each band's kind
      // (a kerb's face: two vertices at one offset, the carriageway's edge and the kerb's top)
      const offs: number[] = [], lifts: number[] = [], kinds: Band[] = [];
      const m = Math.max(2, Math.ceil(wy.w));
      if (wy.left) { offs.push(-h - KERB_W - WALK, -h - KERB_W, -h); lifts.push(top, top, top); kinds.push('walk', 'kerb', 'face'); }
      for (let j = 0; j <= m; j++) { offs.push(-h + wy.w * j / m); lifts.push(LIFT); if (j < m) kinds.push('road'); }
      if (wy.right) { offs.push(h, h + KERB_W, h + KERB_W + WALK); lifts.push(top, top, top); kinds.push('face', 'kerb', 'walk'); }
      const rows: (number[] | null)[][] = [];
      for (let k = k0; k <= k1; k++) {
        const x0 = wy.x[k], y0 = wy.y[k], hc = loaded(x0, y0) ? world.groundAt(x0, y0) : NaN, row: (number[] | null)[] = [];
        for (let j = 0; j < offs.length; j++) {
          const x = x0 + wy.nx[k] * offs[j], y = y0 + wy.ny[k] * offs[j];
          const z = laid(loaded(x, y) ? world.groundAt(x, y) : NaN);
          row.push(Number.isFinite(z) && Math.abs(z - hc) <= OFF ? [x, y, z + lifts[j]] : null);
        }
        rows.push(row);
      }
      for (let r = 0; r + 1 < rows.length; r++) {
        for (let j = 0; j < kinds.length; j++) {
          const a = rows[r][j], b = rows[r][j + 1], c = rows[r + 1][j + 1], d = rows[r + 1][j];
          if (!a || !b || !c || !d) continue;
          const kind = kinds[j], mx = (a[0] + b[0] + c[0] + d[0]) / 4, my = (a[1] + b[1] + c[1] + d[1]) / 4;
          // (a carriageway's band where a wider street's carriageway lies already; a kerb or sidewalk on any)
          if (this.onCarriageway(mx, my, kind === 'road' ? i : -1)) continue;
          quad(a, d, c, b, palAt(kind, mx, my));
        }
      }
    }
    // a face of four corners [x, y, z] (map metres, z up), its vattr.x and the ground's voxel level under it
    const face = (q: number[][], ax: number, gz: number, pal: number) => {
      for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(q[j][0], q[j][2], q[j][1]); attr.push(ax, 3, gz, 0); pals.push(pal); }
    };
    // a rail from a to b ([x, y, ground]): a bar RAIL_W wide, its top RAIL_H over the ground, its sides and ends
    const bar = (a: number[], b: number[]) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, nx = uy * RAIL_W / 2, ny = -ux * RAIL_W / 2;
      const P = (p: number[], s: number, dz: number) => [p[0] + s * nx, p[1] + s * ny, p[2] + dz];
      const gz = Math.round((a[2] + b[2]) / 2), lo = -0.02, pal = this.pal.rail;
      face([P(a, 1, RAIL_H), P(b, 1, RAIL_H), P(b, -1, RAIL_H), P(a, -1, RAIL_H)], 5, gz, pal);
      face([P(a, 1, lo), P(b, 1, lo), P(b, 1, RAIL_H), P(a, 1, RAIL_H)], sideFace(uy, -ux), gz, pal);
      face([P(a, -1, lo), P(b, -1, lo), P(b, -1, RAIL_H), P(a, -1, RAIL_H)], sideFace(-uy, ux), gz, pal);
      face([P(a, 1, lo), P(a, -1, lo), P(a, -1, RAIL_H), P(a, 1, RAIL_H)], sideFace(-ux, -uy), gz, pal);
      face([P(b, 1, lo), P(b, -1, lo), P(b, -1, RAIL_H), P(b, 1, RAIL_H)], sideFace(ux, uy), gz, pal);
    };
    const x0 = tx * N, y0 = ty * N, L = this.linesIn.get(key) ?? [];
    for (let j = 0; j < L.length; j += 2) {
      const l = this.strips[L[j]], k = L[j + 1], ax = l.x[k], ay = l.y[k], dx = l.x[k + 1] - ax, dy = l.y[k + 1] - ay;
      const part = clip(ax, ay, dx, dy, x0, y0, x0 + N, y0 + N);
      if (!part) continue;
      const len = l.at[k + 1] - l.at[k], deck = l.kind === 'deck';
      // a track on a bridge on its deck. A track OSM does not put on a bridge where a deck stands over its ground (a
      // railway bridge's deck runs on past its way, over the abutments; the roof of a passage under the tracks) lies on
      // it where the deck is at the track's level: within LEVEL m of the ground the track stands on before or after it
      // along the line (within ABUT m); under a road's deck over the track it stays on the ground
      const ux = dx / (len || 1), uy = dy / (len || 1);
      const level = (p: number[], d: number) => {
        for (const sg of [1, -1]) for (let s = 1; s <= ABUT; s++) {
          const x = p[0] + ux * s * sg, y = p[1] + uy * s * sg;
          if (!loaded(x, y)) break;
          if (world.deckTop(x, y) === null) { if (Math.abs(world.groundAt(x, y) - d) <= LEVEL) return true; break; }
        }
        return false;
      };
      const onDeck = (p: number[]) => {
        if (l.kind !== 'track' && !deck) return null;
        const d = world.deckTop(p[0], p[1]);
        return d !== null && (deck || level(p, d)) ? d : null;
      };
      const H = (p: number[]) => laid(!loaded(p[0], p[1]) ? NaN : onDeck(p) ?? world.groundAt(p[0], p[1]));
      // a point along the segment, s m along its mitred normal (the normal's length grows at a kink: a parallel line)
      const at = (t: number, s: number) => [ax + dx * t + s * (l.mx[k] + (l.mx[k + 1] - l.mx[k]) * t), ay + dy * t + s * (l.my[k] + (l.my[k + 1] - l.my[k]) * t)];
      // the line s m off the middle in pieces of a cell each: [t0, t1, ground at t0, at t1] (each end's just inside the
      // piece: its cell's), null where not laid; mid: the ground at the line's middle there, a rail's piece left out
      // that far off it
      const fenced = isBarrier(l.kind);
      const blocked = (p: number[], g: number) => world.deckTop(p[0], p[1]) !== null || world.solid(p[0], p[1], g + BLOCK_Z);
      const pieces = (s: number, mid: boolean) => {
        const [pa, pb] = [at(part[0], s), at(part[1], s)], cuts = cellCuts(pa[0], pa[1], pb[0] - pa[0], pb[1] - pa[1]), out: (Piece | null)[] = [];
        for (let m = 0; m + 1 < cuts.length; m++) {
          const t0 = part[0] + (part[1] - part[0]) * cuts[m], t1 = part[0] + (part[1] - part[0]) * cuts[m + 1], e = (t1 - t0) * 1e-3;
          if (t1 - t0 < 1e-6) continue;
          const tm = (t0 + t1) / 2, h0 = H(at(t0 + e, s)), h1 = H(at(t1 - e, s)), hm = H(at(tm, s)), hc = mid ? H(at(tm, 0)) : hm;
          if (!Number.isFinite(h0 + h1 + hm) || Math.abs(hm - hc) > OFF_TRACK || (fenced && blocked(at(tm, s), hm))) { out.push(null); continue; }
          // (a cap's ground bends within its cell: there pieces by its middle, and theirs)
          const split = (a: number, b: number, ha: number, hb: number, hab: number, n: number) => {
            if (n === 0 || Math.abs(hab - (ha + hb) / 2) <= FLAT) { out.push([a, b, ha, hb]); return; }
            const c = (a + b) / 2;
            split(a, c, ha, hab, H(at((a + c) / 2, s)), n - 1);
            split(c, b, hab, hb, H(at((c + b) / 2, s)), n - 1);
          };
          split(t0, t1, h0, h1, hm, 2);
        }
        return merge(out);
      };
      if (isBarrier(l.kind)) {
        const b = BARRIER[l.kind], pal = this.pal[b.hex], l_ = len || 1, fx = dy / l_, fy = -dx / l_;
        const runs_ = pieces(0, false).filter(([t0, t1]) => (t1 - t0) * len >= BAR_MIN);
        const left = sideFace(fx, fy), right = sideFace(-fx, -fy);
        // (a band's a single face, the material's two sides: lit as its left side from both)
        runs_.forEach(([t0, t1, h0, h1], m) => {
          const p0 = at(t0, 0), p1 = at(t1, 0), gz = Math.round((h0 + h1) / 2);
          for (const [lo, hi] of b.bands) face([[...p0, h0 + lo], [...p1, h1 + lo], [...p1, h1 + hi], [...p0, h0 + hi]], left, gz, pal);
          if (!b.thick) return;
          const w = b.thick / 2, q0 = at(t0, w), q1 = at(t1, w), r0 = at(t0, -w), r1 = at(t1, -w);
          // (a side down to the ground beside it where that lies lower, at its ends or its middle, by WALL_DROP at
          // most: a quay's edge, the volume's wall under it)
          const foot = (s: number) => {
            let d = -WALL_SINK;
            for (const [t, h] of [[t0, h0], [t1, h1], [(t0 + t1) / 2, (h0 + h1) / 2]]) { const g = H(at(t, s)); if (Number.isFinite(g)) d = Math.min(d, g - h); }
            return Math.max(-WALL_DROP, d);
          };
          const fl = foot(w), fr = foot(-w);
          face([[...q0, h0 + fl], [...q1, h1 + fl], [...q1, h1 + b.h], [...q0, h0 + b.h]], left, gz, pal);
          face([[...r1, h1 + fr], [...r0, h0 + fr], [...r0, h0 + b.h], [...r1, h1 + b.h]], right, gz, pal);
          face([[...q0, h0 + b.h], [...q1, h1 + b.h], [...r1, h1 + b.h], [...r0, h0 + b.h]], 5, gz, pal);
          // (its ends where it does not go on: a gap, a step)
          const prev = runs_[m - 1], next = runs_[m + 1];
          if (!prev || prev[1] !== t0 || Math.abs(prev[3] - h0) > JOIN) face([[...r0, h0], [...q0, h0], [...q0, h0 + b.h], [...r0, h0 + b.h]], sideFace(-dx / l_, -dy / l_), gz, pal);
          if (!next || next[0] !== t1 || Math.abs(next[2] - h1) > JOIN) face([[...q1, h1], [...r1, h1], [...r1, h1 + b.h], [...q1, h1 + b.h]], sideFace(dx / l_, dy / l_), gz, pal);
        });
        // the posts: every b.post m along the whole line (across the nodes' borders), each two faces crossed
        if (b.post) {
          const ux = dx / l_, uy = dy / l_, w = b.postW / 2;
          for (let d = Math.ceil((l.at[k] + len * part[0]) / b.post) * b.post; d < l.at[k] + len * part[1]; d += b.post) {
            const p = [ax + ux * (d - l.at[k]), ay + uy * (d - l.at[k])], g = H(p);
            if (!Number.isFinite(g) || blocked(p, g)) continue;
            const gz = Math.round(g);
            face([[p[0] - ux * w, p[1] - uy * w, g], [p[0] + ux * w, p[1] + uy * w, g], [p[0] + ux * w, p[1] + uy * w, g + b.h], [p[0] - ux * w, p[1] - uy * w, g + b.h]], left, gz, pal);
            face([[p[0] - fx * w, p[1] - fy * w, g], [p[0] + fx * w, p[1] + fy * w, g], [p[0] + fx * w, p[1] + fy * w, g + b.h], [p[0] - fx * w, p[1] - fy * w, g + b.h]], sideFace(ux, uy), gz, pal);
          }
        }
        continue;
      }
      if (l.kind === 'pitch') {
        const w = PITCH_W / 2, runs_ = pieces(0, false), lift = PITCH_LIFT, pal = this.pal.pline;
        runs_.forEach(([t0, t1, h0, h1], m) => {
          face([[...at(t0, w), h0 + lift], [...at(t1, w), h1 + lift], [...at(t1, -w), h1 + lift], [...at(t0, -w), h0 + lift]], 5, Math.round((h0 + h1) / 2), pal);
          // (a step between two pieces: its riser, facing the lower)
          const nx = runs_[m + 1];
          if (nx && nx[0] === t1 && Math.abs(nx[2] - h1) > JOIN) {
            const lo = Math.min(h1, nx[2]) + lift, hi = Math.max(h1, nx[2]) + lift, sg = nx[2] > h1 ? -1 : 1, l_ = len || 1;
            face([[...at(t1, w), lo], [...at(t1, -w), lo], [...at(t1, -w), hi], [...at(t1, w), hi]], sideFace(sg * dx / l_, sg * dy / l_), Math.round(lo), pal);
          }
        });
        continue;
      }
      for (const s of [-GAUGE, GAUGE]) for (const [t0, t1, h0, h1] of pieces(s, true)) bar([...at(t0, s), h0], [...at(t1, s), h1]);
      // the sleepers: every SLEEPER m along the whole line (across the nodes' borders), across it
      const sx = uy * SLEEPER_L / 2, sy = -ux * SLEEPER_L / 2, wx = ux * SLEEPER_W / 2, wy = uy * SLEEPER_W / 2;
      for (let d = (Math.ceil((l.at[k] + len * part[0]) / SLEEPER - 0.5) + 0.5) * SLEEPER; d < l.at[k] + len * part[1]; d += SLEEPER) {
        const cx = ax + ux * (d - l.at[k]), cy = ay + uy * (d - l.at[k]), ha = H([cx + sx, cy + sy]), hb = H([cx - sx, cy - sy]);
        // (none on a carriageway drawn over it: a level crossing, a tram's street)
        if (!Number.isFinite(ha) || !Number.isFinite(hb) || Math.abs(ha - hb) >= STEP || this.onCarriageway(cx, cy, -1)) continue;
        face([[cx + sx - wx, cy + sy - wy, ha + SLEEPER_LIFT], [cx + sx + wx, cy + sy + wy, ha + SLEEPER_LIFT],
          [cx - sx + wx, cy - sy + wy, hb + SLEEPER_LIFT], [cx - sx - wx, cy - sy - wy, hb + SLEEPER_LIFT]], 5, Math.round((ha + hb) / 2), this.pal.sleeper);
      }
    }
    const c: Chunk = old ?? { mesh: null, deps, base: null };
    this.drop(c);
    c.deps = deps;
    if (!edited) c.base = Float32Array.from(hs);
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('vattr', new THREE.Float32BufferAttribute(attr, 4));
      g.setAttribute('vpal', new THREE.Float32BufferAttribute(pals, 1));
      g.setAttribute('vbld', new THREE.Float32BufferAttribute(new Float32Array(pals.length), 1));
      c.mesh = new THREE.Mesh(g, this.mat);
      c.mesh.receiveShadow = true;
      c.mesh.matrixAutoUpdate = false;
      this.group.add(c.mesh);
    }
    this.chunks.set(key, c);
  }
}
