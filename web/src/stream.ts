import * as THREE from 'three';
import type { ColumnData, Meta, TileLevel } from './core/meta';
import type { MeshOut, MeshReply, SectionMeshes, ToMesher } from './mesher.worker';
import { roomOffsets, type Columns, type Fields } from './core/tile-data';
import { Built } from './core/built';
import { World, type ColumnSource } from './core/world';
import { frameOf, type Frame } from './core/layers';
import { paletteFlags, tileRequest, type TileContext } from './tile-request';
import type { WorldModel } from './world/model';
import { perSide } from './sections';
import { coarseOver } from './world/coarse';

export interface TileNode {
  key: string;
  s: number;
  tx: number;
  ty: number;
  foliage: boolean;
  state: 'queued' | 'loading' | 'ready';
  keep: boolean;
  used: number;
  pinned: number;
  mesh?: THREE.Mesh;
  // a foliage tile: its base tile's mesh without what the grass covers, put in when this one shows (coverBase)
  cover?: THREE.BufferGeometry;
  // a foliage tile whose cover is in its base tile's mesh
  covers?: boolean;
  // meshed again after a lost WebGL context (remeshLost): hidden until the new geometry is in (city.ts shows it again)
  remesh?: boolean;
  // the log position its mesh and data are of (a level-1 tile's: its node's, world/model.ts nodeSeq; a base whose
  // foliage's cover is its mesh: the cover's; a coarse node's: coarseSeq, the edits under it patched in)
  seq?: number;
  // meshed again in place at its node's position (sync): the mesh shown stays until the new one is in
  redo?: Job;
  // the position a redo failed at: not asked again until the node changes
  failed?: number;
  // Meshed in sections (sections.ts; a 1 m node meshed again, its foliage tile): sec, each section's mesh (a child of
  // mesh, whose own geometry then draws nothing: applySections), null where it has none: those of the job at seq (the
  // worker's memo of the node, mesher.worker.ts meshSections); secCovered: a base's sections are its foliage's cover;
  // worker: the worker its level-1 jobs go to (it keeps the node and the memo)
  sec?: (THREE.Mesh | null)[];
  secCovered?: boolean;
  worker?: Pooled;
  data?: ColumnData;
  // what the shader reads of it while it shows (fields.ts; not a foliage tile's)
  fields?: Fields | null;
  empty?: boolean;
  dataJob?: Job;
  ready: Promise<void>;
  job: Job;
}

interface Job {
  node: TileNode;
  // its reply's key: a redo's its own (a reply to one the node no longer waits for is dropped)
  key: string;
  dataOnly: boolean;
  // meshed again in place (TileNode.redo); cover: a foliage tile's, its base's cover put in the base's place
  redo: boolean;
  cover: boolean;
  state: 'queued' | 'loading';
  prio: number;
  // its place in the queue's heap, -1 when not in it
  at: number;
  done: Promise<void>;
  resolve: () => void;
}

// host, seq: the log the worker's model has taken, and how far (the page forwards the rest before each job)
interface Pooled { worker: Worker; busy: number; idle: number; host: number | null; seq: number }

const releaseArray = function (this: THREE.BufferAttribute) { (this as { array: unknown }).array = null; };

// Facing culling. A tile's quads come grouped by the way they face (mesher.worker.ts byFacing: the six axes, and
// what faces off them in seventeen groups by its normal; geometry.userData.faces where each starts, .normals the bounds of
// each one's normals); each draw of it, in view or in the sun's shadow map, takes only the groups that can face that
// camera: what faces away is culled by the GPU anyway, but only after its vertices are shaded -- on an Iris Xe through
// D3D11 most of the scene pass's time, and nearly all of the shadow map's.
// In view: a group can face the camera if, for some normal n in its bounds and point p in the tile's box,
// (eye - p) . n > 0 (per axis the largest of the products at the bounds' ends: exact for an axis's group).
// In the shadow map (an orthographic sun, the back faces drawn): if some n in its bounds faces away from the light.
// The x and z axes' groups come in the order of their faces' planes (cuts): where the camera is between the tile's
// sides on that axis, of such a group only the faces on its side of the camera are drawn.
// What is drawn comes out as a few runs of the buffer: the first is the geometry's draw range, as three draws it; the
// others are drawn straight after it, from onAfterRender / onAfterShadow, with the program and buffers three just
// bound (drawRest: one multi-draw where there is WEBGL_multi_draw).
const _c = new THREE.Vector3(), _l = new THREE.Vector3();
type MultiDraw = { multiDrawElementsWEBGL(m: number, c: Int32Array, co: number, t: number, o: Int32Array, oo: number, n: number): void };
let _rest: number[] = [], _restOf: THREE.Mesh | null = null, _md: MultiDraw | null | undefined;
const _starts = new Int32Array(32), _counts = new Int32Array(32);
// (eye - p) . n at its largest over p in [min, max], n in [lo, hi], along one axis
const most = (e: number, min: number, max: number, lo: number, hi: number) => Math.max((e - min) * lo, (e - min) * hi, (e - max) * lo, (e - max) * hi);
// cuts' groups by the order of the groups in the buffer: 0 -x, 1 +x, 2 -z, 3 +z, else -1
function cutGroups(cuts: Uint32Array, groups: number) {
  const c = new Int8Array(groups).fill(-1);
  for (let g = 0; g < 4; g++) c[cuts[4 + g]] = g;
  return c;
}
function runs(mesh: THREE.Mesh, geo: THREE.BufferGeometry, show: (n: Float32Array, k: number) => boolean, eye: THREE.Vector3 | null = null) {
  const f = geo.userData.faces as Uint32Array | undefined, nb = geo.userData.normals as Float32Array | undefined;
  _restOf = null;
  if (!f || !nb) return;
  const cuts = geo.userData.cuts as Uint32Array, cg: Int8Array = geo.userData.cutGroups ??= cutGroups(cuts, f.length - 1);
  const out: number[] = [];
  let open = -1, end = 0;
  for (let k = 0; k < f.length - 1; k++) {
    if (f[k + 1] === f[k]) continue; // (an empty group joins the runs either side of it)
    let a = f[k], b = f[k + 1];
    if (eye && cg[k] >= 0 && cuts.length > 8) {
      // only the planes on the camera's side: +x below its x, -x above it (a hundredth of a metre's slack, as above)
      const g = cg[k], N = cuts[3], o = 8 + g * (N + 2), i = ((g < 2 ? eye.x : eye.z) - cuts[g < 2 ? 0 : 1]) / cuts[2];
      if (g & 1) b = a + cuts[o + Math.max(0, Math.min(N + 1, Math.ceil(i + 0.01)))];
      else a += cuts[o + Math.max(0, Math.min(N + 1, Math.floor(i - 0.01) + 1))];
    }
    if (a < b && show(nb, k * 6)) {
      if (open >= 0 && a !== end) { out.push(open, end); open = -1; }
      if (open < 0) open = a;
      end = b;
    } else if (open >= 0) { out.push(open, end); open = -1; }
  }
  if (open >= 0) out.push(open, end);
  if (!out.length) { geo.setDrawRange(0, 0); return; }
  geo.setDrawRange(out[0] * 6, (out[1] - out[0]) * 6);
  if (out.length > 2) { _rest = out; _restOf = mesh; }
}
function drawRest(this: THREE.Mesh, r: THREE.WebGLRenderer, geo: THREE.BufferGeometry) {
  if (_restOf !== this) return;
  _restOf = null;
  const gl = r.getContext() as WebGL2RenderingContext, idx = geo.index;
  if (!idx) return;
  const type = idx.array instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, bytes = type === gl.UNSIGNED_INT ? 4 : 2;
  const md = _md === undefined ? (_md = r.extensions.has('WEBGL_multi_draw') ? r.extensions.get('WEBGL_multi_draw') as MultiDraw : null) : _md;
  let n = 0;
  for (let i = 2; i < _rest.length && n < 32; i += 2, n++) {
    _starts[n] = _rest[i] * 6 * bytes; _counts[n] = (_rest[i + 1] - _rest[i]) * 6;
    r.info.update(_counts[n], gl.TRIANGLES, 1);
  }
  if (md) md.multiDrawElementsWEBGL(gl.TRIANGLES, _counts, 0, type, _starts, 0, n);
  else for (let i = 0; i < n; i++) gl.drawElements(gl.TRIANGLES, _counts[i], type, _starts[i]);
}
// the index buffer is shared by every tile: disposing a geometry with it would drop it from the GPU for all of them
const disposeGeometry = (geo: THREE.BufferGeometry) => { geo.setIndex(null); geo.dispose(); };
const drawAll = (geo: THREE.BufferGeometry) => { _restOf = null; const f = geo.userData.faces as Uint32Array | undefined; if (f) geo.setDrawRange(0, f[f.length - 1] * 6); };
function facingInView(this: THREE.Mesh, _r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera, geo: THREE.BufferGeometry, material: THREE.Material) {
  const bb = geo.boundingBox;
  if (!bb || material.side !== THREE.FrontSide || !(camera as THREE.PerspectiveCamera).isPerspectiveCamera) { drawAll(geo); return; }
  _c.setFromMatrixPosition(camera.matrixWorld);
  // (the box's top a metre up: the shader lifts a sloped roof's vertices by up to that, makeVoxelMaterial)
  runs(this, geo, (n, k) => most(_c.x, bb.min.x, bb.max.x, n[k], n[k + 3]) + most(_c.y, bb.min.y, bb.max.y + 1, n[k + 1], n[k + 4])
    + most(_c.z, bb.min.z, bb.max.z, n[k + 2], n[k + 5]) > -0.01, _c);
}
function facingInShadow(this: THREE.Mesh, _r: THREE.WebGLRenderer, _o: THREE.Object3D, _c0: THREE.Camera, shadowCamera: THREE.Camera, geo: THREE.BufferGeometry, depth: THREE.Material) {
  if (depth.side === THREE.DoubleSide || !(shadowCamera as THREE.OrthographicCamera).isOrthographicCamera) { drawAll(geo); return; }
  _l.setFromMatrixColumn(shadowCamera.matrixWorld, 2).normalize(); // towards the light
  const back = depth.side === THREE.BackSide ? -1 : 1, lx = back * _l.x, ly = back * _l.y, lz = back * _l.z;
  runs(this, geo, (n, k) => Math.max(lx * n[k], lx * n[k + 3]) + Math.max(ly * n[k + 1], ly * n[k + 4]) + Math.max(lz * n[k + 2], lz * n[k + 5]) > -1e-4);
}
function drawRestInView(this: THREE.Mesh, r: THREE.WebGLRenderer, _s: THREE.Scene, _c1: THREE.Camera, geo: THREE.BufferGeometry) { drawRest.call(this, r, geo); }
function drawRestInShadow(this: THREE.Mesh, r: THREE.WebGLRenderer, _o: THREE.Object3D, _c1: THREE.Camera, _sc: THREE.Camera, geo: THREE.BufferGeometry) { drawRest.call(this, r, geo); }

function makeJob(node: TileNode, dataOnly: boolean, prio: number, key = node.key, cover = false): Job {
  let resolve = () => {};
  const done = new Promise<void>((r) => { resolve = r; });
  return { node, key, dataOnly, redo: key !== node.key, cover, state: 'queued', prio, at: -1, done, resolve };
}

// Loads voxel tiles (scripts/tiles.py: N x N cells of s metres) and meshes them in a pool of workers. What to load and
// show is up to city.ts, which sets update().
export class TileStreamer implements ColumnSource {
  readonly N: number;
  readonly levels: number[];
  readonly dims: Record<number, TileLevel>;
  readonly nodes = new Map<string, TileNode>();
  readonly group = new THREE.Group();
  readonly world: World;
  // the same at level 1 alone: what the player on foot stands on is what the 1 m tiles show (their data come with
  // their meshes, at their node's log position)
  readonly walk: World;
  // what of the map is built (core/built.ts)
  readonly built: Built;
  version = 0;
  private redoSeq = 0;
  update: (camera: THREE.Camera) => void = () => {};
  // the jobs waiting, a binary max-heap by prio (pump takes the first; a new priority moves a job in it, or, for many at
  // once, marks it for one heapify before the next take: stale)
  private queue: Job[] = [];
  private stale = false;
  private inflight = 0;
  private readonly maxWorkers = Math.min(Math.max(2, (navigator.hardwareConcurrency || 4) - 2), 10);
  private readonly pool: Pooled[] = [];
  private quadIdx: THREE.BufferAttribute | null = null;
  // what the tiles are meshed with (tile-request.ts)
  private readonly ctx: TileContext;
  private readonly frame: Frame;

  constructor(readonly meta: Meta, private readonly material: THREE.Material, scene: THREE.Scene, private readonly model: WorldModel) {
    this.N = meta.tiles.N;
    this.levels = meta.tiles.levels.map((l) => l.s).sort((a, b) => b - a);
    this.dims = Object.fromEntries(meta.tiles.levels.map((l) => [l.s, l]));
    this.ctx = { N: this.N, W: meta.W, D: meta.D, ...paletteFlags(meta.palette) };
    this.built = new Built(meta);
    scene.add(this.group);
    this.frame = frameOf(meta);
    this.spawn();
    this.world = new World(this, meta);
    const src = this;
    this.walk = new World({ N: this.N, levels: [1], get version() { return src.version; }, columns: (k) => this.columns(k) }, meta);
    // (the world's edits as the page's client sees them: SimClient.model, handed by the app). A node that changed is
    // meshed again where it is here (sync), and so is every coarse node over it; the view's digest is each tile's
    // position, its scratch the model's of its node
    model.attach({ name: 'meshes',
      update: (c) => {
        for (const [tx, ty] of [...c.nodes, ...(c.logged ?? [])]) {
          this.sync(tx, ty);
          for (const s of this.levels) {
            if (s === 1) continue;
            const [x0, y0, x1, y1] = coarseOver(this.N, s, tx, ty);
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const n = this.nodes.get(this.key(s, x, y)); if (n) this.syncCoarse(n); }
          }
        }
      },
      digest: () => this.positions((n) => n.seq ?? 0),
      scratch: () => this.positions((n) => this.want(n)) });
  }

  // the tiles in, each with a position (digest, scratch)
  private positions(at: (n: TileNode) => number) {
    const out: string[] = [];
    for (const n of this.nodes.values()) if (n.state === 'ready' && !n.empty) out.push(`${n.key}@${at(n)}`);
    return out.sort().join(' ');
  }

  // the log position node n is to show
  private want(n: TileNode) { return n.s === 1 ? this.model.nodeSeq(n.tx, n.ty) : this.model.coarseSeq(n.s, n.tx, n.ty); }

  columns(key: string) { return this.nodes.get(key)?.data; }

  // what the tile meshes hold on the GPU (window.__streamer.stats() in the console): quads and vertex bytes, of all and of the shown ones
  // nothing being meshed or waiting to be
  get idle() { return this.inflight === 0 && this.queue.length === 0; }

  stats() {
    const r = { meshes: 0, quads: 0, bytes: 0, shownMeshes: 0, shownQuads: 0 };
    for (const n of this.nodes.values()) for (const m of n.sec ?? [n.mesh]) {
      const g = m?.geometry;
      if (!g) continue;
      const f = g.userData.faces as Uint32Array, q = f[f.length - 1];
      let b = 0;
      for (const [k, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) b += a.count * a.itemSize * (k === 'vattr' ? 1 : 2);
      r.meshes++; r.quads += q; r.bytes += b;
      if (n.mesh!.visible) { r.shownMeshes++; r.shownQuads += q; }
    }
    return r;
  }

  key(s: number, tx: number, ty: number) { return `${s}/${tx}_${ty}`; }

  bounds(s: number, tx: number, ty: number) {
    const L = this.N * s;
    return [tx * L, ty * L, Math.min((tx + 1) * L, this.meta.W), Math.min((ty + 1) * L, this.meta.D)];
  }

  // keep: its column data stays here too, for collisions and ray casts
  request(s: number, tx: number, ty: number, prio: number, keep = false): Promise<void> {
    const key = this.key(s, tx, ty);
    let n = this.nodes.get(key);
    if (n && keep && n.state === 'ready' && !n.data && !n.empty) {
      n.keep = true;
      if (!n.dataJob) { n.dataJob = makeJob(n, true, prio); this.enqueue(n.dataJob); }
      this.setPrio(n.dataJob, prio);
      return n.dataJob.done;
    }
    n ??= this.addNode(key, s, tx, ty, false, keep);
    this.setPrio(n.job, prio);
    if (prio >= 1e8) n.pinned = performance.now() + 15000;
    return n.ready;
  }

  // trees and grass of a 1 m tile (tiles/1f), meshed over its base tile
  requestFoliage(tx: number, ty: number, prio: number): Promise<void> {
    const key = `f/${tx}_${ty}`;
    const n = this.nodes.get(key) ?? this.addNode(key, 1, tx, ty, true, false);
    this.setPrio(n.job, prio);
    return n.ready;
  }

  private addNode(key: string, s: number, tx: number, ty: number, foliage: boolean, keep: boolean) {
    const n = { key, s, tx, ty, foliage, keep, state: 'queued', used: performance.now(), pinned: 0 } as TileNode;
    n.job = makeJob(n, false, 0);
    n.ready = n.job.done;
    this.nodes.set(key, n);
    if (!this.built.node(this.N * s, tx, ty)) { // (a block not built has no node files: empty, nothing to fetch)
      n.state = 'ready'; n.empty = true;
      n.job.resolve();
      return n;
    }
    this.enqueue(n.job);
    return n;
  }

  // (the queue: the jobs waiting, the first the dearest)
  private enqueue(j: Job) {
    j.at = this.queue.length;
    this.queue.push(j);
    if (!this.stale) this.up(j.at);
  }

  private setPrio(j: Job, prio: number) {
    if (j.prio === prio) return;
    const was = j.prio;
    j.prio = prio;
    if (j.at < 0 || this.stale) return;
    if (prio > was) this.up(j.at); else this.down(j.at);
  }

  private place(j: Job, i: number) { this.queue[i] = j; j.at = i; }

  private up(i: number) {
    const q = this.queue, j = q[i];
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (q[p].prio >= j.prio) break;
      this.place(q[p], i);
      i = p;
    }
    this.place(j, i);
  }

  private down(i: number) {
    const q = this.queue, j = q[i], n = q.length;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && q[c + 1].prio > q[c].prio) c++;
      if (q[c].prio <= j.prio) break;
      this.place(q[c], i);
      i = c;
    }
    this.place(j, i);
  }

  private heapify() {
    for (let i = 0; i < this.queue.length; i++) this.queue[i].at = i;
    for (let i = (this.queue.length >> 1) - 1; i >= 0; i--) this.down(i);
    this.stale = false;
  }

  private take() {
    if (this.stale) this.heapify();
    const q = this.queue, j = q[0], last = q.pop()!;
    j.at = -1;
    if (q.length) { this.place(last, 0); this.down(0); }
    return j;
  }

  // new priorities for the queued tiles (not the data-only jobs): ordered again once, at the next pump
  reprioritize(prio: (n: TileNode) => number) {
    for (const j of this.queue) if (!j.dataOnly && !j.redo) j.prio = prio(j.node);
    this.stale = true;
  }

  dropQueued(keep: (n: TileNode) => boolean) {
    this.queue = this.queue.filter((j) => {
      if (j.state !== 'queued' || keep(j.node) || j.node.remesh || j.redo) return true;
      j.at = -1;
      if (j.dataOnly) { j.node.dataJob = undefined; j.resolve(); } else this.nodes.delete(j.node.key);
      return false;
    });
    this.stale = true;
  }

  private spawn() {
    const worker = new Worker(new URL('./mesher.worker.ts', import.meta.url), { type: 'module' });
    const p: Pooled = { worker, busy: 0, idle: performance.now(), host: null, seq: 0 };
    worker.onmessage = (e: MessageEvent<MeshReply>) => this.onReply(e.data, p);
    const init: ToMesher = { type: 'init', frame: this.frame, base: new URL('.', location.href).href, inner: this.ctx.innerPal };
    worker.postMessage(init);
    this.pool.push(p);
  }

  // workers past the first one leave after 4 s idle (each holds ~35 MB) -- only while the page is hidden (city.ts, on
  // visibilitychange): in view, the next turn of the camera wants them again, and a new one costs its modules fetched
  // and compiled anew
  retire() {
    if (!document.hidden) return;
    const now = performance.now();
    for (const p of [...this.pool]) {
      if (this.pool.length > 1 && p.busy === 0 && now - p.idle > 4000) {
        p.worker.terminate();
        this.pool.splice(this.pool.indexOf(p), 1);
      }
    }
  }

  pump() {
    while (this.queue.length > this.pool.length * 2 && this.pool.length < this.maxWorkers) this.spawn();
    while (this.queue.length && this.inflight < this.pool.length * 2) {
      const job = this.take();
      if (job.state !== 'queued') continue;
      const n = job.node, p = this.workerFor(n, job.redo);
      n.worker = p;
      p.busy++; this.inflight++;
      job.state = 'loading';
      this.forward(p);
      p.worker.postMessage(this.requestFor(job));
    }
  }

  // A level-1 node's jobs go to one worker, which keeps its files, its columns and the memo of its sections: a redo
  // always (the memo), a node coming in where it is not much busier than the least busy (its files fetched and decoded
  // once for the base and the foliage tile)
  private workerFor(n: TileNode, redo: boolean) {
    const least = this.pool.reduce((a, b) => (a.busy <= b.busy ? a : b));
    // (a coarse node's redo where the patches of the edits under it are kept)
    if (n.s !== 1) return redo && n.worker && this.pool.includes(n.worker) ? n.worker : least;
    const sib = this.nodes.get(n.foliage ? this.key(1, n.tx, n.ty) : `f/${n.tx}_${n.ty}`);
    const w = n.worker ?? sib?.worker;
    return w && this.pool.includes(w) && (redo || w.busy <= least.busy + 1) ? w : least;
  }

  // the log the worker has not taken yet (all of it, from another host's), before a job
  private forward(p: Pooled) {
    const { model } = this, host = model.logHost;
    if (host === null || (p.host === host && p.seq === model.seq)) return;
    const bytes = model.logAfter(p.host === host ? p.seq : 0);
    p.host = host; p.seq = model.seq;
    if (bytes) p.worker.postMessage({ type: 'log', bytes } satisfies ToMesher);
  }

  private requestFor(j: Job): ToMesher {
    const n = j.node, req = tileRequest(this.ctx, n.s, n.tx, n.ty, n.foliage, (k) => k, n.keep, j.dataOnly);
    // (the worker's model reads the files)
    req.url = req.under = undefined;
    req.key = j.key;
    // A redo in sections (sections.ts): a base alone, or a foliage tile with its base's cover; each from the job the
    // tile shows the sections of (the worker's memo: what changed since; none, every section)
    const b = n.foliage ? this.nodes.get(this.key(1, n.tx, n.ty)) : n;
    const sections = j.redo && n.s === 1 && (n.foliage ? j.cover : !this.nodes.has(`f/${n.tx}_${n.ty}`));
    const from = sections && n.sec && !(n.secCovered ?? false) ? n.seq ?? null : null;
    const coverFrom = sections && j.cover && b?.sec && b.secCovered ? b.seq ?? null : null;
    return { type: 'job', req, tx: n.tx, ty: n.ty, foliage: n.foliage, sections, from, coverFrom,
      fields: !j.redo && !j.dataOnly && !n.foliage, cover: j.cover };
  }

  private onReply(m: MeshReply, p: Pooled) {
    p.busy--; this.inflight--; p.idle = performance.now();
    const at = m.key.indexOf('!'), n = this.nodes.get(at < 0 ? m.key : m.key.slice(0, at));
    if (at >= 0) {
      if (n?.redo?.key === m.key) this.onRedone(n, m);
    } else if (n && m.dataOnly) {
      const job = n.dataJob;
      n.dataJob = undefined;
      if (m.type === 'error') console.warn(m.error);
      else if (m.data && !n.data) {
        this.setData(n, m.data);
        // (data of another position than its mesh: both again, at the node's now)
        if (m.seq !== n.seq) { n.seq = -1; this.resync(n); }
      }
      job?.resolve();
    } else if (n && m.type === 'error') {
      console.warn(m.error);
      if (n.remesh && n.mesh) { this.group.remove(n.mesh); n.mesh = undefined; }
      n.remesh = undefined;
      n.state = 'ready'; n.empty = true;
      n.job.resolve();
    } else if (n && m.type === 'node') {
      const re = n.remesh;
      n.remesh = undefined;
      if (re) this.unsection(n, false);
      if (re && n.mesh && m.quads) {
        // (the old geometry is not disposed: what it had on the GPU went with the lost context, and three would only
        // complain that its buffers belong to no context)
        n.mesh.geometry = this.makeGeometry(m);
        n.mesh.visible = false; // (city.ts shows it again)
      } else if (m.quads) n.mesh = this.makeMesh(m);
      if (n.cover) disposeGeometry(n.cover);
      n.cover = m.base?.quads ? this.makeGeometry(m.base) : undefined;
      if (m.data) this.setData(n, m.data);
      if (m.fields) n.fields = m.fields;
      n.seq = m.seq;
      n.state = 'ready';
      if (re) this.recover(n);
      // (the node changed while it was on its way: again, in place)
      this.resync(n);
      n.job.resolve();
    }
    this.pump();
  }

  // Node (tx, ty)'s 1 m tile and foliage tile, where they are here, meshed again at its log position now if they show
  // another. Where the foliage's cover is the base's mesh, the foliage's job meshes both (the base's plain mesh would
  // be replaced by the cover at once: a whole node's meshing saved per edit, ADR 0003). One redo of a tile at a time;
  // its reply asks again
  private resync(n: TileNode) { if (n.s === 1) this.sync(n.tx, n.ty); else this.syncCoarse(n); }

  // a coarse node meshed again whole at its position now if it shows another (one redo at a time)
  private syncCoarse(n: TileNode) {
    if (n.state !== 'ready' || n.empty || n.remesh || n.redo) return;
    const want = this.want(n);
    if (n.failed !== want && n.seq !== want) this.redo(n, false);
  }

  private sync(tx: number, ty: number) {
    const b = this.nodes.get(this.key(1, tx, ty)), f = this.nodes.get(`f/${tx}_${ty}`), want = this.model.nodeSeq(tx, ty);
    const due = (n: TileNode | undefined): n is TileNode => !!n && n.state === 'ready' && !n.empty && !n.remesh && n.failed !== want;
    if (due(f) && f.covers && due(b) && b.mesh) {
      if (f.redo || b.redo) return;
      this.placeCover(f);
      if (b.seq !== want || f.seq !== want || !b.mesh.geometry.userData.covered) this.redo(f, true);
      return;
    }
    for (const n of [b, f]) if (due(n) && !n.redo && n.seq !== want) this.redo(n, false);
  }

  private redo(n: TileNode, cover: boolean) {
    n.redo = makeJob(n, false, 2e9, `${n.key}!${++this.redoSeq}`, cover);
    this.enqueue(n.redo);
    this.pump();
  }

  private onRedone(n: TileNode, m: MeshReply) {
    const job = n.redo!;
    n.redo = undefined;
    const b = n.foliage ? this.nodes.get(this.key(1, n.tx, n.ty)) : undefined;
    if (m.type === 'error') {
      console.warn(m.error);
      n.failed = this.want(n);
      if (job.cover && b) b.failed = n.failed;
    } else {
      if (m.sec) this.applySections(n, m.sec, false);
      else {
        this.unsection(n);
        if (m.quads && n.mesh) { disposeGeometry(n.mesh.geometry); n.mesh.geometry = this.makeGeometry(m); }
        else if (m.quads) n.mesh = this.makeMesh(m);
        else if (n.mesh) { disposeGeometry(n.mesh.geometry); this.group.remove(n.mesh); n.mesh = undefined; }
        if (n.foliage) {
          if (n.cover) disposeGeometry(n.cover);
          n.cover = m.base?.quads ? this.makeGeometry(m.base) : undefined;
        }
      }
      n.seq = m.seq;
      if (!n.foliage && m.data) this.setData(n, m.data);
      if (job.cover && b?.state === 'ready') {
        // the cover in the base's place, and the base's data of the same position
        if (m.baseSec) this.applySections(b, m.baseSec, true);
        else {
          const geo = n.cover;
          n.cover = undefined;
          this.unsection(b);
          if (b.mesh) disposeGeometry(b.mesh.geometry);
          if (geo && b.mesh) b.mesh.geometry = geo;
          else if (geo) b.mesh = this.makeMesh(geo);
          else if (b.mesh) { this.group.remove(b.mesh); b.mesh = undefined; }
          if (geo) geo.userData.covered = true;
        }
        b.seq = m.seq;
        if (m.data && (b.keep || b.data)) this.setData(b, m.data);
      }
    }
    this.resync(n);
    job.resolve();
  }

  // a foliage tile's cover (its base meshed without what the grass covers) into its base's place, if they are of one
  // position and the base's mesh is not a cover already
  private placeCover(f: TileNode) {
    const b = this.nodes.get(this.key(1, f.tx, f.ty)), geo = f.cover;
    if (!geo || !b?.mesh || b.redo || b.mesh.geometry.userData.covered || f.seq !== b.seq) return;
    f.cover = undefined;
    this.unsection(b);
    disposeGeometry(b.mesh.geometry);
    b.mesh.geometry = geo;
    geo.userData.covered = true;
  }

  private makeGeometry({ pos, attr, pal, bld, quads, faces, normals, cuts, box }: MeshOut) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('vattr', new THREE.BufferAttribute(attr, 4));
    geo.setAttribute('vpal', new THREE.BufferAttribute(pal, 1));
    if (bld) geo.setAttribute('vbld', new THREE.BufferAttribute(bld, 1));
    geo.setIndex(this.quadIndex(quads));
    geo.setDrawRange(0, quads * 6);
    // (the box from the worker; the sphere around it: a little looser than three's own, for the frustum only)
    geo.boundingBox = new THREE.Box3().setFromArray(box);
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    for (const a of Object.values(geo.attributes)) (a as THREE.BufferAttribute).onUpload(releaseArray); // culling only needs the bounding sphere
    geo.userData.faces = faces;
    geo.userData.normals = normals;
    geo.userData.cuts = cuts;
    return geo;
  }

  private makeMesh(out: MeshOut | THREE.BufferGeometry, parent: THREE.Mesh | null = null) {
    const mesh = new THREE.Mesh(out instanceof THREE.BufferGeometry ? out : this.makeGeometry(out), this.material);
    mesh.onBeforeRender = facingInView;
    mesh.onBeforeShadow = facingInShadow;
    mesh.onAfterRender = drawRestInView;
    mesh.onAfterShadow = drawRestInShadow;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    if (parent) {
      // a section's: drawn as its node's mesh is (city.ts sets that one's material, depth material, visibility and
      // occlusion layer)
      for (const k of ['material', 'customDepthMaterial', 'layers'] as const) Object.defineProperty(mesh, k, { get: () => parent[k], set: () => {}, configurable: true });
      parent.add(mesh);
    } else {
      mesh.visible = false;
      this.group.add(mesh);
    }
    return mesh;
  }

  // Sections' meshes (sm, mesher.worker.ts meshSections) into node n's mesh, in place of the sections' before (all of
  // them the first time: then in place of its mesh's geometry). Its mesh's own geometry then draws nothing (its sphere
  // lies out of every view and the sun's), and carries the sections' box (city.ts, main.ts: a new one for each change)
  // and whether they are its foliage's cover (covered: coverBase)
  private applySections(n: TileNode, sm: SectionMeshes, covered: boolean) {
    if (!n.sec) {
      if (sm.ids.length < perSide(this.N) ** 2) { console.warn(`${n.key}: sections without the node's other sections`); return; }
      n.sec = sm.ids.map(() => null);
      if (n.mesh) disposeGeometry(n.mesh.geometry);
      else n.mesh = this.makeMesh(new THREE.BufferGeometry());
    }
    const parent = n.mesh!;
    sm.ids.forEach((k, i) => {
      const old = n.sec![k];
      if (old) { disposeGeometry(old.geometry); parent.remove(old); }
      n.sec![k] = sm.meshes[i].quads ? this.makeMesh(sm.meshes[i], parent) : null;
    });
    const g = new THREE.BufferGeometry(), box = new THREE.Box3();
    for (const m of n.sec) if (m) box.union(m.geometry.boundingBox!);
    if (box.isEmpty()) { const [x0, y0, x1, y1] = this.bounds(n.s, n.tx, n.ty); box.set(new THREE.Vector3(x0, 0, y0), new THREE.Vector3(x1, 1, y1)); }
    g.boundingBox = box;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -1e9, 0), 0);
    g.setDrawRange(0, 0);
    g.userData.covered = covered;
    parent.geometry.dispose();
    parent.geometry = g;
    n.secCovered = covered;
  }

  // n's sections gone (its mesh's geometry is set again by the caller); dispose: their geometries too (not after a lost
  // context)
  private unsection(n: TileNode, dispose = true) {
    if (!n.sec) return;
    for (const m of n.sec) if (m) { if (dispose) disposeGeometry(m.geometry); n.mesh?.remove(m); }
    n.sec = n.secCovered = undefined;
  }

  // one index buffer for every tile: 0 1 2, 0 2 3 quad after quad (the mesher orders each quad's corners to fit it)
  private quadIndex(quads: number) {
    if (this.quadIdx && this.quadIdx.count >= quads * 6) return this.quadIdx;
    const n = Math.max(quads, 2 * (this.quadIdx ? this.quadIdx.count / 6 : 65536)), a = new Uint32Array(n * 6);
    for (let q = 0, b = 0; q < n; q++, b += 4) a.set([b, b + 1, b + 2, b, b + 2, b + 3], q * 6);
    const old = this.quadIdx;
    this.quadIdx = new THREE.BufferAttribute(a, 1);
    if (old) for (const v of this.nodes.values()) for (const g of [v.mesh?.geometry, v.cover, ...(v.sec ?? []).map((m) => m?.geometry)]) if (g?.index === old) g.setIndex(this.quadIdx);
    return this.quadIdx;
  }

  private setData(n: TileNode, { counts, ground, runs, planes, bld, rooms, caps, roofCaps }: Columns) {
    const S = this.N + 2, off = new Uint32Array(S * S + 1);
    for (let i = 0; i < S * S; i++) off[i + 1] = off[i] + counts[i];
    const [x0, y0] = this.bounds(n.s, n.tx, n.ty);
    n.data = { s: n.s, x0, y0, S, counts, ground, runs, off, planes: planes ?? null, bld: bld ?? null,
      rooms: rooms ?? null, roomOff: rooms ? roomOffsets(rooms, S * S) : null, caps: caps ?? null, roofCaps: roofCaps ?? null };
    this.version++;
  }

  // a foliage tile shows: its base tile's mesh loses the faces under its grass (only ever both, or the base alone)
  coverBase(f: TileNode) {
    f.covers = true;
    this.sync(f.tx, f.ty);
  }

  // A lost WebGL context takes every buffer on the GPU with it, and the tiles' vertex arrays went once they were
  // uploaded (releaseArray): three could not upload them again ("byteLength of null" every frame, nothing drawn). Each
  // such tile is meshed again instead, in place -- its mesh keeps its material and is hidden until the new geometry
  // is in -- nearest first as city.ts prioritizes them; keeping the arrays would hold ~200-300 MB more in memory.
  remeshLost() {
    let n = 0;
    for (const t of this.nodes.values()) {
      const g = t.sec ? t.sec.find((m) => m)?.geometry : t.mesh?.geometry;
      const pos = g?.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos || pos.array || t.remesh) continue;
      t.remesh = true;
      t.mesh!.visible = false;
      if (t.state === 'ready') {
        t.state = 'queued';
        t.job = makeJob(t, false, t.job.prio);
        this.enqueue(t.job);
      }
      n++;
    }
    this.pump();
    return n;
  }

  // a re-meshed tile: a foliage tile's cover goes back into its base tile once that has its own new geometry
  private recover(n: TileNode) {
    if (n.foliage) {
      const b = this.nodes.get(this.key(1, n.tx, n.ty));
      if (n.covers && b && !b.remesh) { n.covers = false; this.coverBase(n); }
    } else if (n.s === 1) {
      const f = this.nodes.get(`f/${n.tx}_${n.ty}`);
      if (f?.covers && f.cover && !f.remesh) { f.covers = false; this.coverBase(f); }
    }
  }

  free(n: TileNode) {
    if (n.cover) disposeGeometry(n.cover);
    // (a redo waiting is not meshed; one in a worker is not taken back: onReply finds no job for it)
    if (n.redo) { n.redo.state = 'loading'; n.redo.resolve(); n.redo = undefined; }
    n.dataJob?.resolve();
    n.dataJob = undefined;
    this.unsection(n);
    if (n.mesh) { disposeGeometry(n.mesh.geometry); this.group.remove(n.mesh); }
    this.nodes.delete(n.key);
    if (n.data) this.version++;
    // (a foliage tile freed before its base: the base, waiting for its cover, meshed again alone)
    if (n.foliage) this.sync(n.tx, n.ty);
  }

  // full detail around (x, z) with its column data, e.g. before landing there
  ensure(x: number, z: number, r = 120) {
    const fine = this.levels[this.levels.length - 1], L = this.N * fine, d = this.dims[fine], ps = [];
    for (let ty = Math.max(0, Math.floor((z - r) / L)); ty <= Math.min(d.ny - 1, Math.floor((z + r) / L)); ty++)
      for (let tx = Math.max(0, Math.floor((x - r) / L)); tx <= Math.min(d.nx - 1, Math.floor((x + r) / L)); tx++)
        ps.push(this.request(fine, tx, ty, 1e8, true));
    this.pump();
    return Promise.all(ps);
  }
}
