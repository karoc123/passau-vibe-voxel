import * as THREE from 'three';
import type { ColumnData, Meta, TileLevel } from './core/meta';
import type { MeshOut, MeshRequest, MeshReply, SectionMeshes } from './mesher.worker';
import { roomOffsets, type Columns, type Fields } from './core/tile-data';
import { Built } from './core/built';
import { World, type ColumnSource } from './core/world';
import { paletteFlags, tileRequest, type TileContext } from './tile-request';
import type { LiveNode, Region, WorldModel } from './world/model';
import { dataUrl, HOST_FILES } from './core/data-contract';
import { hotBox, perSide, union, type Box } from './sections';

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
  // its columns (data) are no longer its file's (replaceColumns): every mesh job of it sends them in its place
  edited?: boolean;
  // a level-1 tile's: the world's edit of the node (world/model.ts) its columns are (null: its files again,
  // undefined: never edited here)
  shows?: LiveNode | null;
  // meshed again in place after an edit (replaceColumns): the mesh shown stays until the new one is in; editKey: the
  // job's key, its reply's (each job's own); again: changed once more while a worker had it
  editJob?: Job;
  editKey?: string;
  again?: boolean;
  // a 1 m tile edited while its foliage's cover is its mesh: not meshed again plain (replaceColumns), its mesh shown
  // stays until the foliage tile's new cover takes its place (onEdited)
  stale?: boolean;
  // Meshed in sections (sections.ts; an edited 1 m node, its foliage tile): sec, each section's mesh (a child of mesh,
  // whose own geometry then draws nothing: sectionParent), null where it has none; secId: the job they are of (the
  // worker's memo of the node, mesher.worker.ts meshSections); secHot: what the next job is to mesh again
  // (null: every section; undefined: no sectioned job); secCovered: a base's sections are its foliage's cover;
  // worker: the worker its sectioned jobs go to (it keeps the memo)
  sec?: (THREE.Mesh | null)[];
  secId?: string;
  secHot?: Box | null;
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
  dataOnly: boolean;
  // an edited node meshed again in place (TileNode.editJob)
  edit: boolean;
  state: 'queued' | 'loading';
  prio: number;
  // its place in the queue's heap, -1 when not in it
  at: number;
  done: Promise<void>;
  resolve: () => void;
}

interface Pooled { worker: Worker; busy: number; idle: number }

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

function makeJob(node: TileNode, dataOnly: boolean, prio: number, edit = false): Job {
  let resolve = () => {};
  const done = new Promise<void>((r) => { resolve = r; });
  return { node, dataOnly, edit, state: 'queued', prio, at: -1, done, resolve };
}

// a copy of a node's columns to send to a worker, and their buffers
function sendColumns(b: Columns) {
  // (caps: shared, read only; core/surface.ts capField reads them against these columns)
  const c: Columns = { counts: b.counts.slice(), runs: b.runs.slice(), ground: b.ground.slice(), planes: b.planes?.slice() ?? null, bld: b.bld?.slice() ?? null, caps: b.caps ?? null, roofCaps: b.roofCaps ?? null };
  return { c, transfer: [c.counts.buffer, c.runs.buffer, c.ground.buffer, ...(c.planes ? [c.planes.buffer] : []), ...(c.bld ? [c.bld.buffer] : [])] as Transferable[] };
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
  // what of the map is built (core/built.ts)
  readonly built: Built;
  version = 0;
  private editSeq = 0;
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
  // the level-1 nodes held in the model for the tiles here (need), by "tx_ty"
  private readonly needs = new Map<string, { held: boolean }>();

  constructor(readonly meta: Meta, private readonly material: THREE.Material, scene: THREE.Scene, private readonly model: WorldModel) {
    this.N = meta.tiles.N;
    this.levels = meta.tiles.levels.map((l) => l.s).sort((a, b) => b - a);
    this.dims = Object.fromEntries(meta.tiles.levels.map((l) => [l.s, l]));
    this.ctx = { N: this.N, W: meta.W, D: meta.D, ...paletteFlags(meta.palette) };
    this.built = new Built(meta);
    scene.add(this.group);
    this.spawn();
    this.world = new World(this, meta);
    // (the world's edits as the page's client sees them: SimClient.model, handed by the app)
    model.attach({ name: 'mesh-1m', update: (c) => {
      for (const [tx, ty, live] of c.nodes) { this.onLive(tx, ty, live, c.box); if (live) this.need(tx, ty); else this.unneed(tx, ty); }
      for (const [tx, ty] of c.logged ?? []) this.need(tx, ty);
    } });
  }

  // A 1 m tile here whose node has edits holds the node in the model, which makes it (from its files and the log)
  // only while someone does; it shows once made (onLive). The token: an acquire that lands after its tile went and
  // came again is not taken for the new one's
  private need(tx: number, ty: number) {
    const k = `${tx}_${ty}`, n = this.nodes.get(this.key(1, tx, ty)), { model } = this;
    if (this.needs.has(k) || !n || n.foliage || !model.logged(tx, ty)) return;
    const t = { held: false };
    this.needs.set(k, t);
    model.acquire(tx, ty).then(() => {
      if (this.needs.get(k) !== t) { model.release(tx, ty); return; }
      t.held = true;
      const live = model.edited(tx, ty);
      if (live && this.nodes.get(this.key(1, tx, ty))?.shows !== live) this.onLive(tx, ty, live, null);
    }, (e) => { if (this.needs.get(k) === t) this.needs.delete(k); console.warn(`${k}: its files for its edits`, e); });
  }

  private unneed(tx: number, ty: number) {
    const k = `${tx}_${ty}`, t = this.needs.get(k);
    if (!t) return;
    this.needs.delete(k);
    if (t.held) this.model.release(tx, ty);
  }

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
    if (s === 1 && !foliage) this.need(tx, ty);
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
    for (const j of this.queue) if (!j.dataOnly && !j.edit) j.prio = prio(j.node);
    this.stale = true;
  }

  dropQueued(keep: (n: TileNode) => boolean) {
    this.queue = this.queue.filter((j) => {
      if (j.state !== 'queued' || keep(j.node) || j.node.remesh || j.edit) return true;
      j.at = -1;
      if (j.dataOnly) { j.node.dataJob = undefined; j.resolve(); } else { this.nodes.delete(j.node.key); if (j.node.s === 1 && !j.node.foliage) this.unneed(j.node.tx, j.node.ty); }
      return false;
    });
    this.stale = true;
  }

  private spawn() {
    const worker = new Worker(new URL('./mesher.worker.ts', import.meta.url), { type: 'module' });
    const p: Pooled = { worker, busy: 0, idle: performance.now() };
    worker.onmessage = (e: MessageEvent<MeshReply>) => this.onReply(e.data, p);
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
      // (a node's edits to one worker: it keeps the node's memo for its sectioned jobs)
      const pin = job.edit && job.node.worker && this.pool.includes(job.node.worker) ? job.node.worker : null;
      const p = pin ?? this.pool.reduce((a, b) => (a.busy <= b.busy ? a : b));
      if (job.edit) job.node.worker = p;
      p.busy++; this.inflight++;
      job.state = 'loading';
      const { msg, transfer } = this.requestFor(job);
      p.worker.postMessage(msg, transfer);
    }
  }

  private requestFor({ node: n, dataOnly, edit }: Job): { msg: MeshRequest; transfer: Transferable[] } {
    const file = (k: string) => new URL(dataUrl(`${HOST_FILES.tiles}${k}.bin`), location.href).href;
    const msg = tileRequest(this.ctx, n.s, n.tx, n.ty, n.foliage, file, n.keep, dataOnly);
    const transfer: Transferable[] = [];
    // (a level-1 tile the world has an edit of: its columns, not its file's; a new one's fields from its file still)
    const fresh = n.s === 1 && !edit && n.state !== 'ready' && this.syncLive(n);
    if (edit) msg.key = n.editKey!;
    // (in sections: those the edits since its last job can have changed)
    if (edit && n.secHot !== undefined) {
      msg.sections = { hot: n.secHot, id: n.editKey, from: n.secId ?? null };
      n.secHot = undefined;
    }
    if (n.edited && n.data) {
      // (its columns, not its file; the data stays as it is here)
      const { c, transfer: t } = sendColumns(n.data);
      msg.cols = c; msg.keep = false;
      if (!fresh || n.foliage) msg.url = undefined;
      transfer.push(...t);
    }
    // (the base's columns sent are an edit's: what it uncovered is told against its file)
    const was = { url: file(`1/${n.tx}_${n.ty}`), inner: this.ctx.innerPal };
    if (n.s === 1 && !n.foliage && msg.cols) msg.was = was;
    if (n.foliage) {
      // the base tile's column data is still here: hand over a copy instead of fetching it again
      const bn = this.nodes.get(this.key(1, n.tx, n.ty)), b = bn?.data;
      if (b) {
        const { c, transfer: t } = sendColumns(b);
        msg.under = c;
        if (bn.edited) msg.was = was;
        transfer.push(...t);
      }
    }
    return { msg, transfer };
  }

  private onReply(m: MeshReply, p: Pooled) {
    p.busy--; this.inflight--; p.idle = performance.now();
    const at = m.key.indexOf('!'), n = this.nodes.get(at < 0 ? m.key : m.key.slice(0, at));
    if (at >= 0) {
      if (n?.editJob && n.editKey === m.key) this.onEdited(n, m);
    } else if (n && m.dataOnly) {
      const job = n.dataJob;
      n.dataJob = undefined;
      if (m.type === 'error') console.warn(m.error);
      else if (m.data && !n.data) this.setData(n, m.data);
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
      if (m.data && !n.edited) this.setData(n, m.data);
      if (m.fields) n.fields = m.fields;
      n.state = 'ready';
      if (re) this.recover(n);
      // (the world's edit of it changed while it was on its way: shown now)
      if (n.s === 1 && (n.shows ?? null) !== (this.model.edited(n.tx, n.ty) ?? null)) this.onLive(n.tx, n.ty, this.model.edited(n.tx, n.ty) ?? null, null);
      // (edited while it was being meshed from the columns before: again, in place)
      if (n.again) { n.again = false; this.remeshEdited(n); }
      n.job.resolve();
    }
    this.pump();
  }

  // The world's edits changed node (tx, ty) (live: its columns now, null: its files again): its 1 m tile and its
  // foliage tile, where they are here, show it (replaceColumns; the files read through the page's model,
  // viewer-tiles.ts). A tile on its way in takes it when it is sent (syncLive) or comes (onReply).
  private onLive(tx: number, ty: number, live: LiveNode | null, region: Region) {
    const key = this.key(1, tx, ty);
    if (live) { this.replaceColumns(key, live.base, live.foliage as Columns | null, region, live); return; }
    const n = this.nodes.get(key), f = this.nodes.get(`f/${tx}_${ty}`);
    if (!n?.shows && !f?.shows) return;
    const { model } = this;
    model.acquire(tx, ty).then((v) => {
      try { if (!model.edited(tx, ty)) this.replaceColumns(key, v.base, v.foliage as Columns, null, null); } finally { model.release(tx, ty); }
    }, (e) => console.warn(`${key}: its files again`, e));
  }

  // a level-1 tile about to be meshed takes the world's edit of it, if it is not what it has (true: it does now)
  private syncLive(n: TileNode) {
    const live = this.model.edited(n.tx, n.ty);
    if (!live || n.shows === live) return !!live && !!n.edited;
    const cols = n.foliage ? live.foliage : live.base;
    if (!cols) return false;
    this.setData(n, cols as Columns);
    n.edited = true;
    n.shows = live;
    return true;
  }

  // Node `key` (a 1 m tile; not a foliage tile) holds these columns now, foliage its foliage tile's (null: as they
  // are): its column data is replaced at once (world.ts, occlusion and the like see it: version), and its mesh, and its
  // foliage tile's with the base's cover (coverBase), are made again from them in place; the meshes shown stay until
  // the new ones are in. region: the box changed (map metres). shows: the world's edit they are (onLive). Returns when
  // the new meshes are in (null: the node is not here with its data).
  private replaceColumns(key: string, base: Columns, foliage: Columns | null, region: Region, shows: LiveNode | null): Promise<void> | null {
    const n = this.nodes.get(key);
    if (!n || n.foliage || n.s !== 1 || n.state !== 'ready' || !n.data) return null;
    n.edited = true;
    n.shows = shows;
    // (the columns it changed: what the sectioned jobs mesh again)
    const hot = region ? hotBox(this.N, n.tx, n.ty, region) : null;
    this.setData(n, { ...base, planes: base.planes ?? n.data.planes, bld: base.bld ?? n.data.bld, caps: base.caps ?? n.data.caps, roofCaps: base.roofCaps ?? n.data.roofCaps });
    const f = this.nodes.get(`f/${n.tx}_${n.ty}`), wait: Promise<void>[] = [];
    // (its foliage's cover in its mesh: the foliage tile's job meshes the base again with the cover anyway, and the
    // plain mesh would be replaced by it at once -- not made, a whole node's meshing saved per edit; ADR 0003). An
    // edited node is meshed in sections (ADR 0003): with its foliage tile's cover in its mesh, the foliage's job (its
    // sections and the cover's); without a foliage tile, its own; else as a whole
    if (f && f.covers && f.state === 'ready' && n.mesh && !n.editJob) {
      n.stale = true;
      this.pend(f, hot, !!(f.sec && n.sec && n.secCovered));
    } else {
      if (!f) this.pend(n, hot, !!(n.sec && !n.secCovered));
      wait.push(this.remeshEdited(n));
    }
    if (f) {
      if (foliage && f.state === 'ready') { f.edited = true; f.shows = shows; this.setData(f, foliage); }
      wait.push(this.remeshEdited(f));
    }
    this.pump();
    return Promise.all(wait).then(() => {});
  }

  // an edited node's mesh made again (a node still on its way in: once it is in)
  private remeshEdited(n: TileNode): Promise<void> {
    if (n.state !== 'ready') {
      // (queued: its job takes the columns as they are then)
      if (n.state === 'loading') n.again = true;
      return n.ready;
    }
    if (n.editJob) {
      if (n.editJob.state === 'loading') n.again = true;
      return n.editJob.done;
    }
    n.editKey = `${n.key}!${++this.editSeq}`;
    n.editJob = makeJob(n, false, 2e9, true);
    this.enqueue(n.editJob);
    return n.editJob.done;
  }

  private onEdited(n: TileNode, m: MeshReply) {
    const job = n.editJob!;
    n.editJob = undefined;
    if (m.type === 'error') {
      console.warn(m.error);
      // (its sections lack this job's: all of them the next time)
      if (n.sec) { n.secId = undefined; n.secHot = null; }
    } else if (m.sec) {
      this.applySections(n, m.sec, false);
      n.secId = n.editKey;
    } else {
      this.unsection(n);
      if (m.quads && n.mesh) { disposeGeometry(n.mesh.geometry); n.mesh.geometry = this.makeGeometry(m); }
      else if (m.quads) n.mesh = this.makeMesh(m);
      else if (n.mesh) { disposeGeometry(n.mesh.geometry); this.group.remove(n.mesh); n.mesh = undefined; }
      if (n.foliage) {
        if (n.cover) disposeGeometry(n.cover);
        n.cover = m.base?.quads ? this.makeGeometry(m.base) : undefined;
      }
    }
    if (n.again) { n.again = false; this.remeshEdited(n); }
    const b = this.nodes.get(this.key(1, n.tx, n.ty)), f = this.nodes.get(`f/${n.tx}_${n.ty}`);
    if (n.foliage && b?.stale) {
      // the base not meshed again (replaceColumns): the new cover takes its mesh's place (it stays stale while
      // another job of the foliage is coming); none came (an error): the base meshed again plain after all
      if (m.type === 'error') { b.stale = false; this.remeshEdited(b); }
      else if (m.baseSec) {
        // (in sections: the cover's in the base's place)
        if (!n.editJob) b.stale = false;
        this.applySections(b, m.baseSec, true);
        n.covers = true;
      } else {
        if (!n.editJob) b.stale = false;
        const geo = n.cover;
        n.cover = undefined;
        this.unsection(b);
        if (b.mesh) disposeGeometry(b.mesh.geometry);
        if (geo && b.mesh) { b.mesh.geometry = geo; geo.userData.covered = true; } else if (b.mesh) { this.group.remove(b.mesh); b.mesh = undefined; }
        n.covers = true;
      }
    }
    // (a cover in sections the base did not take: the foliage's memo is ahead of what the base shows, all again next time)
    else if (n.foliage && m.type === 'node' && m.baseSec) { n.secId = undefined; n.secHot = null; }
    // the base's new mesh lacks what the grass covers once both are in (a base's new mesh has all its faces)
    else if (f?.covers && f.cover && b?.mesh && !b.mesh.geometry.userData.covered) this.coverBase(f);
    job.resolve();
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
    n.sec = n.secId = n.secHot = n.secCovered = undefined;
  }

  // an edit's columns (hot) for n's next sectioned job; cont: n's sections are there to be meshed again in part (else
  // all of them)
  private pend(n: TileNode, hot: Box | null, cont: boolean) {
    n.secHot = !cont || hot === null || n.secHot === null ? null : union(n.secHot ?? null, hot);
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
    const b = this.nodes.get(this.key(1, f.tx, f.ty));
    // (either one being meshed again after an edit: once both are in, onEdited)
    if (f.editJob || b?.editJob) { f.covers = true; return; }
    const geo = f.cover;
    f.cover = undefined;
    if (!geo) return;
    if (b?.mesh && !b.mesh.geometry.userData.covered) {
      this.unsection(b);
      disposeGeometry(b.mesh.geometry);
      b.mesh.geometry = geo;
      geo.userData.covered = true;
      f.covers = true;
    } else disposeGeometry(geo);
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
    // (a foliage tile freed before its base: the base, waiting for its cover after an edit, meshed again plain)
    const b = n.foliage ? this.nodes.get(this.key(1, n.tx, n.ty)) : undefined;
    if (b?.stale) { b.stale = false; this.remeshEdited(b); }
    // (an edit waiting is not meshed; one in a worker is not taken back: onReply finds no job for it)
    if (n.editJob) { n.editJob.state = 'loading'; n.editJob.resolve(); n.editJob = undefined; }
    n.dataJob?.resolve();
    n.dataJob = undefined;
    this.unsection(n);
    if (n.mesh) { disposeGeometry(n.mesh.geometry); this.group.remove(n.mesh); }
    this.nodes.delete(n.key);
    if (n.s === 1 && !n.foliage) this.unneed(n.tx, n.ty);
    if (n.data) this.version++;
    // (the world's edit of it stays: the world decides how long, sim/edit-keeper.ts; it shows when the node comes again)
  }

  // the edits' new meshes in (those on their way now)
  editsMeshed(): Promise<void> {
    return Promise.all([...this.nodes.values()].flatMap((n) => (n.editJob ? [n.editJob.done] : []))).then(() => {});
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
