import * as THREE from 'three';
import type { LiveEdits } from './core/live-edits';
import type { TileStreamer } from './stream';
import { makeVoxelMaterial, type VoxelUniforms } from './voxelMaterial';
import { paletteId, roadFace, pavedGround, type PaletteEntry } from './core/materials';

// The drawn street network (scripts/streets.py: streets.json): each carriageway at its class's width, with a kerb and
// a sidewalk where the street has them, drawn as a smooth surface a few centimetres over the ground the pipeline made
// for it (the caps, core/surface.ts), with straight edges where the 1 m cells step along every slanted edge. Drawn
// only: the car, the walkers and the shots meet the voxels and caps under it, as before (the kerb's top KERB_H over
// them; a wheel on the sidewalk sinks that far).
// Laid on the ground as it is now: a node's strip is laid again whenever its columns change (loaded, edited), and a
// vertex whose ground moved from where it lay when the node was first seen unedited (a crater, a wall knocked onto the
// street), or that stands off the street's level (a house, a wall, a deck), takes its quads away: the voxels show there.
// Only where the 1 m tiles are loaded (the near view); further out the distance levels' voxels as before.

const LIFT = 0.03; // m over the ground: the carriageway
const KERB_W = 0.2, KERB_H = 0.1; // m: the kerb's top and how high it stands over the carriageway's edge
const WALK = 1.75; // m: the sidewalk past the kerb (scripts/ways.py SIDEWALK)
const OFF = 0.6; // m: a vertex this far off its station's middle is off the street
const MOVED = 0.25; // m: a vertex's ground moved this far since the node was seen unedited: a crater
const REACH = 420; // m from the camera: the nodes the strips are laid in
const BUDGET = 4; // ms of a frame for laying nodes (at least one an update)
// the palette entries drawn where the voxel under a band is not of its kind (scripts/voxelize.py C: asphalt, paving, kerb)
const HEX = { road: '#5f636b', walk: '#c6c2b8', kerb: '#cfc7b8' };

interface Way { w: number; left: boolean; right: boolean; x: Float64Array; y: Float64Array; nx: Float64Array; ny: Float64Array }
interface Chunk { mesh: THREE.Mesh | null; deps: unknown[]; base: Float32Array | null }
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

export class Streets {
  readonly group = new THREE.Group();
  private readonly ways: Way[];
  // per 128 m node ('tx_ty'): [way, first station, last station] of the stations in it
  private readonly inNode = new Map<string, [number, number, number][]>();
  // per 16 m cell: the segments (way, station) within reach, for "is this point on a carriageway"
  private readonly seg = new Map<number, number[]>();
  private readonly chunks = new Map<string, Chunk>();
  // the tiles' own shading (its palette entries, the ground's detail, wet, snow, night), but its own instance: the depth
  // pre-pass (prepass.ts) draws the tiles it registers with an equal depth test, which the strips, not in it, would fail
  private readonly mat: THREE.Material;
  private readonly pal: Record<'road' | 'walk' | 'kerb', number>;
  private readonly palette: readonly PaletteEntry[];

  constructor(scene: THREE.Scene, data: { ways: number[][] }, private readonly streamer: TileStreamer, private readonly edits: LiveEdits,
    uniforms: VoxelUniforms) {
    this.palette = streamer.meta.palette as PaletteEntry[];
    this.pal = { road: Math.max(0, paletteId(this.palette, HEX.road)), walk: Math.max(0, paletteId(this.palette, HEX.walk)),
      kerb: Math.max(0, paletteId(this.palette, HEX.kerb)) };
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
      if (!this.inNode.has(k) || Math.hypot((n.tx + 0.5) * N - cx, (n.ty + 0.5) * N - cz) > REACH) continue;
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
    const base = old?.base ?? null, edited = !!this.edits.get(tx, ty);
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
    for (const [i, k0, k1] of this.inNode.get(key)!) {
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
          let z = loaded(x, y) ? world.groundAt(x, y) : NaN;
          const idx = v++;
          if (base && edited && Number.isFinite(base[idx]) && Math.abs(z - base[idx]) > MOVED) z = NaN;
          hs.push(z);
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
