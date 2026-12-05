// One world's voxels at level 1: each node's files with its edits over them, and the one way they change. A write is
// one entry in the log and one Change to every view attached, so whatever is built from the voxels hears of an edit
// once, from here, and can be checked against itself built anew (tools/world-oracle.mjs). One model per world: a host
// has one (its tools: one per host), the page a mirror of it (its client's: the host's log taken, take).
// A mirror makes a node only when someone holds it: an edit far off costs its ops, not the node's ~1 MB of columns.
// Pure data: the bytes come from an injected `load`.
import { HOST_FILES } from '../core/data-contract';
import type { Frame, WorldOp } from '../core/layers';
import { decodeLog, type Entry } from './log-wire';
import { editNodeOps, opRegion, type LiveNode, type NodeView, type Region } from './node-edit';
import { TileCache, type NodeColumns } from './tile-cache';

export type { NodeColumns, NodeView, LiveNode, Region, Entry };
/** one write: the nodes it changed and their columns now (null: their files again), the box it changed in them;
 * logged: a mirror's nodes the write changed that are not made (no one holds them: made from their files and the log
 * when acquired) */
export interface Change { seq: number; box: Region; nodes: readonly (readonly [number, number, LiveNode | null])[]; logged?: readonly (readonly [number, number])[] }

/** what is built from the voxels and kept up by the changes: digest() it as it is, scratch() as it would be built now
 * from the voxels (equal unless an update missed something) */
export interface View { name: string; update(c: Change): void; digest(): string; scratch(): string }
/** the readers that hear of the changes but cannot yet be checked against a build from scratch (they come with the
 * plan's later steps, docs/plans/one-world.md) */
export const PENDING = ['mesh-1m', 'agents'] as const;
export interface Reader { name: (typeof PENDING)[number]; update(c: Change): void }

export interface WorldModelOptions {
  N: number;
  // a file's bytes (ungzipped) by its path under data/ ('tiles/1/3_4.bin'); rejects if missing
  load: (path: string) => Promise<ArrayBuffer>;
  // unheld nodes kept (default 0)
  keep?: number;
  // a mirror's: the frame the log's ops are applied in (take)
  frame?: Frame;
}

const keyOf = (tx: number, ty: number) => `${tx}_${ty}`;

// a mirror's node in the entries taken: its ops new in them, whether one was a reset, the box they change
interface Hit { tx: number; ty: number; ops: WorldOp[]; reset: boolean; box: Region }

export class WorldModel {
  readonly N: number;
  private readonly files: TileCache;
  private readonly nodes = new Map<string, LiveNode>();
  private readonly attached: (View | Reader)[] = [];
  /** the writes, oldest first; a reset takes its nodes out of the entries before it (those left with none go), so
   * the log holds what makes the edited nodes from their files, and a client that joins is sent it whole */
  readonly log: Entry[] = [];
  private last = 0;
  /** the log's id: a client that took another's (a host started again, its seqs anew) starts over. (Not from
   * Math.random: the sim's draws are its seeded rng's, and this id decides nothing in it) */
  readonly id = crypto.getRandomValues(new Uint32Array(1))[0];
  /** the tick a write is in (a host's sim sets it) */
  now: () => number = () => 0;
  private readonly frame: Frame | null;
  // a mirror's: each node's ops since its last reset (made or not), the log it took them from
  private readonly logOps = new Map<string, WorldOp[]>();
  private host: number | null = null;

  constructor(opts: WorldModelOptions) {
    this.N = opts.N;
    this.frame = opts.frame ?? null;
    if (this.frame && this.frame.N !== opts.N) throw new Error(`world model: a model of ${opts.N}, nodes of ${this.frame.N}`);
    // (a mirror's node made from the log goes with its files: made again when held again)
    this.files = new TileCache({ N: opts.N, load: (p) => opts.load(HOST_FILES.tiles + p), keep: opts.keep,
      dropped: (k) => { if (this.frame) this.nodes.delete(k); } });
  }

  /** holds node (tx, ty): resolves to it as it is when its files are in (rejects, and holds nothing, if one fails) */
  acquire(tx: number, ty: number): Promise<NodeView> {
    return this.files.acquire(tx, ty).then((files) => this.over(tx, ty, files));
  }

  /** the seq of the last write (or entry taken) */
  get seq() { return this.last; }

  /** the log's entries after seq */
  since(seq: number): Entry[] {
    const L = this.log;
    let lo = 0, hi = L.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].seq <= seq) lo = m + 1; else hi = m; }
    return L.slice(lo);
  }

  /** whether node (tx, ty) has an edit (a mirror's: made, or waiting in the log for its files) */
  logged(tx: number, ty: number) { return this.frame ? this.logOps.has(keyOf(tx, ty)) : this.nodes.has(keyOf(tx, ty)); }

  /** A mirror takes a host's log messages (log-wire.ts): what it has taken already skipped, another log's from the
   * start (all its nodes their files again first). A node held (its files in) takes its new ops at once, in one pass,
   * one Change for each; the others wait for their files (Change logged) */
  take(bytes: Uint8Array) {
    const frame = this.frame;
    if (!frame) throw new Error('world model: only a mirror (frame) takes a log');
    for (const { host, entries } of decodeLog(bytes)) {
      if (host !== this.host) { this.forget(); this.host = host; }
      const hit = new Map<string, Hit>();
      for (const e of entries) {
        if (e.seq <= this.last) continue;
        this.last = e.seq;
        for (const [tx, ty] of e.nodes) {
          const k = keyOf(tx, ty);
          let h = hit.get(k);
          if (!h) hit.set(k, h = { tx, ty, ops: [], reset: false, box: null });
          if (!e.ops) { this.logOps.delete(k); h.ops = []; h.reset = true; h.box = null; continue; }
          let L = this.logOps.get(k);
          if (!L) this.logOps.set(k, L = []);
          for (const op of e.ops) {
            L.push(op); h.ops.push(op);
            const r = opRegion(frame, op), b = h.box;
            h.box = b ? [Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])] : r;
          }
        }
      }
      for (const [k, h] of hit) this.settle(k, h);
    }
  }

  // a mirror's node after the entries taken: h its ops new in them (after a reset among them: those after it)
  private settle(k: string, h: Hit) {
    const { tx, ty } = h, was = this.nodes.get(k), seq = this.last;
    if (h.reset) this.nodes.delete(k);
    if (!this.logOps.has(k)) { if (was) this.tell({ seq, box: null, nodes: [[tx, ty, null]] }); return; }
    const on = h.reset ? undefined : was;
    const node = on ? editNodeOps(this.frame!, tx, ty, { base: on.base, foliage: on.foliage as NodeView['foliage'], edited: true }, h.ops, on.ops ?? []) : this.live(tx, ty);
    if (!node) { this.tell({ seq, box: h.box, nodes: [], logged: [[tx, ty]] }); return; }
    this.nodes.set(k, node);
    // (made just now from its files: what showed them sees the whole node changed)
    this.tell({ seq, box: on ? h.box : null, nodes: [[tx, ty, node]] });
  }

  // every node its files again, the log taken none
  private forget() {
    const made = [...this.nodes.keys()];
    this.nodes.clear();
    this.logOps.clear();
    this.last = 0;
    for (const k of made) { const [tx, ty] = k.split('_').map(Number); this.tell({ seq: 0, box: null, nodes: [[tx, ty, null]] }); }
  }

  private tell(c: Change) { for (const v of [...this.attached]) v.update(c); }

  // node (tx, ty)'s edit; a mirror's made now from its files and its ops, if its files are in and it has ops
  private live(tx: number, ty: number): LiveNode | undefined {
    const k = keyOf(tx, ty), n = this.nodes.get(k);
    if (n || !this.frame) return n;
    const ops = this.logOps.get(k), files = ops && this.files.files(tx, ty);
    if (!ops || !files) return undefined;
    const made = editNodeOps(this.frame, tx, ty, { ...files, edited: false }, ops, []);
    this.nodes.set(k, made);
    return made;
  }

  /** lets go of node (tx, ty) (as many times as it was acquired) */
  release(tx: number, ty: number) { this.files.release(tx, ty); }

  /** holds nodes: resolves, once each is in or has failed (it never rejects), to their release */
  hold(nodes: readonly (readonly [number, number])[]): Promise<() => void> {
    if (!nodes.length) return Promise.resolve(() => {});
    return Promise.all(nodes.map(([tx, ty]) => this.acquire(tx, ty).then(() => [tx, ty] as const, () => null))).then((got) => {
      let held = got.filter((t) => t !== null);
      return () => { for (const [tx, ty] of held) this.release(tx, ty); held = []; };
    });
  }

  /** node (tx, ty) as it is now, if that needs no load: its files are in (held or kept), or an edit gives both its base
   * and foliage; else null */
  columns(tx: number, ty: number): NodeView | null {
    const files = this.files.files(tx, ty);
    if (files) return this.over(tx, ty, files);
    const live = this.nodes.get(keyOf(tx, ty));
    return live?.foliage ? { base: live.base, foliage: live.foliage, edited: true } : null;
  }

  private over(tx: number, ty: number, files: NodeColumns): NodeView {
    const live = this.live(tx, ty);
    return live ? { base: live.base, foliage: live.foliage ?? files.foliage, edited: true } : { ...files, edited: false };
  }

  /** node (tx, ty)'s edit (undefined: its files) */
  edited(tx: number, ty: number) { return this.live(tx, ty); }

  /** the edited nodes: [tx, ty, node] */
  *editedNodes(): IterableIterator<[number, number, LiveNode]> {
    for (const [k, n] of this.nodes) { const [tx, ty] = k.split('_').map(Number); yield [tx, ty, n]; }
  }

  get editedCount() { return this.nodes.size; }

  /** the nodes held or kept */
  get size() { return this.files.size; }

  /** node files fetched and decoded (each node's pair once) */
  get loads() { return this.files.loads; }

  /** ops (applied to these nodes already: their columns now, null their files again) written; box: what they changed
   * (null: the nodes whole). Every view hears of it once */
  write(ops: readonly WorldOp[] | null, nodes: readonly (readonly [number, number, LiveNode | null])[], box: Region) {
    if (this.frame) throw new Error('world model: a mirror is written by its log (take)');
    const changed = nodes.filter(([tx, ty, n]) => n || this.nodes.has(keyOf(tx, ty)));
    if (!changed.length) return;
    for (const [tx, ty, n] of changed) { if (n) this.nodes.set(keyOf(tx, ty), n); else this.nodes.delete(keyOf(tx, ty)); }
    const seq = ++this.last, at = changed.map(([tx, ty]) => [tx, ty] as const);
    if (!ops) this.compact(new Set(at.map(([tx, ty]) => keyOf(tx, ty))));
    this.log.push({ seq, tick: this.now(), ops, nodes: at });
    this.tell({ seq, box: ops ? box : null, nodes: changed });
  }

  // the nodes reset taken out of the entries before (an entry left with none gone)
  private compact(reset: ReadonlySet<string>) {
    const L = this.log;
    let w = 0;
    for (const e of L) {
      const left = e.nodes.filter(([tx, ty]) => !reset.has(keyOf(tx, ty)));
      if (left.length) L[w++] = left.length === e.nodes.length ? e : { ...e, nodes: left };
    }
    L.length = w;
  }

  /** v hears every write from now on; returns its detach. A reader not yet checkable is one of PENDING */
  attach(v: View | Reader) {
    if (!('digest' in v) && !(PENDING as readonly string[]).includes(v.name)) throw new Error(`world model: ${v.name} is neither a view nor a pending reader`);
    this.attached.push(v);
    return () => { const i = this.attached.indexOf(v); if (i >= 0) this.attached.splice(i, 1); };
  }

  /** the views attached (those with a digest) and the readers still pending, by name */
  get views(): readonly View[] { return this.attached.filter((v): v is View => 'digest' in v); }
  get pending(): readonly string[] { return this.attached.filter((v) => !('digest' in v)).map((v) => v.name); }
}

/** a short hash of typed arrays and numbers (FNV-1a over their bytes), for the views' digests */
export function digestOf(parts: readonly (ArrayBufferView | number)[]): string {
  let h = 0x811c9dc5;
  for (const p of parts) {
    const b = typeof p === 'number' ? new Uint8Array(new Float64Array([p]).buffer) : new Uint8Array(p.buffer, p.byteOffset, p.byteLength);
    for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
