// One world's voxels at level 1: each node's files with its edits over them, and the one way they change. A write is
// one entry in the log and one Change to every view attached, so whatever is built from the voxels hears of an edit
// once, from here, and can be checked against itself built anew (tools/world-oracle.mjs). One model per world: a host
// has one (its tools: one per host), the page another (its client's: the edits it is sent).
// Pure data: the bytes come from an injected `load`.
import { HOST_FILES } from '../core/data-contract';
import type { WorldOp } from '../core/layers';
import type { Columns, RawColumns } from '../core/tile-data';
import { TileCache, type NodeColumns } from './tile-cache';

export type { NodeColumns };
/** a node as it is now; edited: an edit's columns (its base, its foliage too where given) in place of its files' */
export interface NodeView extends NodeColumns { edited: boolean }
/** an edited node: base its tiles/1 columns (with the ground); foliage its tiles/1f columns, null: as in the file; ops:
 * the edits that made them from the files, in order */
export interface LiveNode { base: Columns; foliage: (RawColumns & { ground?: Uint8Array }) | null; ops?: readonly WorldOp[] }
/** a box in map metres [x0, y0, x1, y1); null: the nodes changed, whole */
export type Region = [number, number, number, number] | null;
/** one write: the nodes it changed and their columns now (null: their files again), the box it changed in them */
export interface Change { seq: number; box: Region; nodes: readonly (readonly [number, number, LiveNode | null])[] }
/** the log's entry: a write's ops (null: its nodes given their files again) */
export interface Entry { seq: number; ops: readonly WorldOp[] | null; nodes: readonly (readonly [number, number])[] }

/** what is built from the voxels and kept up by the changes: digest() it as it is, scratch() as it would be built now
 * from the voxels (equal unless an update missed something) */
export interface View { name: string; update(c: Change): void; digest(): string; scratch(): string }
/** the readers that hear of the changes but cannot yet be checked against a build from scratch (they come with the
 * plan's later steps, docs/plans/one-world.md) */
export const PENDING = ['mesh-1m', 'agents', 'wire'] as const;
export interface Reader { name: (typeof PENDING)[number]; update(c: Change): void }

export interface WorldModelOptions {
  N: number;
  // a file's bytes (ungzipped) by its path under data/ ('tiles/1/3_4.bin'); rejects if missing
  load: (path: string) => Promise<ArrayBuffer>;
  // unheld nodes kept (default 0)
  keep?: number;
}

// (the entries kept: what the oracle replays; the wire reads the nodes' ops, not this)
const LOG = 4096;

export class WorldModel {
  readonly N: number;
  private readonly files: TileCache;
  private readonly nodes = new Map<string, LiveNode>();
  private readonly attached: (View | Reader)[] = [];
  /** the last writes, oldest first */
  readonly log: Entry[] = [];
  private seq = 0;

  constructor(opts: WorldModelOptions) {
    this.N = opts.N;
    this.files = new TileCache({ N: opts.N, load: (p) => opts.load(HOST_FILES.tiles + p), keep: opts.keep });
  }

  /** holds node (tx, ty): resolves to it as it is when its files are in (rejects, and holds nothing, if one fails) */
  acquire(tx: number, ty: number): Promise<NodeView> {
    return this.files.acquire(tx, ty).then((files) => this.over(tx, ty, files));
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
    const live = this.nodes.get(`${tx}_${ty}`);
    return live?.foliage ? { base: live.base, foliage: live.foliage, edited: true } : null;
  }

  private over(tx: number, ty: number, files: NodeColumns): NodeView {
    const live = this.nodes.get(`${tx}_${ty}`);
    return live ? { base: live.base, foliage: live.foliage ?? files.foliage, edited: true } : { ...files, edited: false };
  }

  /** node (tx, ty)'s edit (undefined: its files) */
  edited(tx: number, ty: number) { return this.nodes.get(`${tx}_${ty}`); }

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
    const changed = nodes.filter(([tx, ty, n]) => n || this.nodes.has(`${tx}_${ty}`));
    if (!changed.length) return;
    for (const [tx, ty, n] of changed) { if (n) this.nodes.set(`${tx}_${ty}`, n); else this.nodes.delete(`${tx}_${ty}`); }
    const seq = ++this.seq;
    this.log.push({ seq, ops, nodes: changed.map(([tx, ty]) => [tx, ty] as const) });
    if (this.log.length > LOG) this.log.splice(0, this.log.length - LOG);
    const c: Change = { seq, box: ops ? box : null, nodes: changed };
    for (const v of [...this.attached]) v.update(c);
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
