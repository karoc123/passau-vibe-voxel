// Each level-1 node's tiles/1 and tiles/1f fetched and decoded once while anyone holds it. Its files alone: the edits
// lie over them in the model. Pure: the bytes come from an injected `load` (the viewer: fetch + gunzip; a Node tool: a
// file reader).
//
// Reference-counted: acquire() a node (its load starts or is shared), release() it when done; a node nobody holds is
// dropped, the last `keep` of them kept (most recently released last) for a reader coming back to it.
import { decodeTile, type Columns, type Fields, type RawColumns } from '../core/tile-data';

// a node's tiles/1 columns (with the ground, planes, bld, rooms) and its tiles/1f columns; fields: its tiles/1's
// shader fields (kept only if asked for, TileCacheOptions.fields)
export interface NodeColumns { base: Columns; foliage: RawColumns; fields?: Fields | null }

export interface TileCacheOptions {
  N: number;
  // a node file's bytes (ungzipped) by its path under data/tiles/ ('1/3_4.bin', '1f/3_4.bin'); rejects if missing
  load: (path: string) => Promise<ArrayBuffer>;
  // unheld nodes kept (default 0)
  keep?: number;
  // a node's files let go ("tx_ty"): held by none and not kept
  dropped?: (key: string) => void;
  // keep each node's shader fields too (a mesher's: a node's first mesh hands them to the page)
  fields?: boolean;
}

// The columns alone, counts and ground copied out of the file: their views would keep the whole file, and the shader's
// fields with it, which no reader here takes unless asked (then copied); a node held costs about half
const columnsOf = ({ counts, ground, runs, planes, bld, rooms, caps, roofCaps }: ReturnType<typeof decodeTile>): Columns =>
  ({ counts: counts.slice(), ground: ground.slice(), runs, planes, bld, rooms, caps, roofCaps });

interface Entry { refs: number; files: NodeColumns | null; ready: Promise<NodeColumns> }

export class TileCache {
  readonly N: number;
  private readonly load: (path: string) => Promise<ArrayBuffer>;
  private readonly keep: number;
  private readonly dropped: (key: string) => void;
  private readonly fields: boolean;
  private readonly entries = new Map<string, Entry>();
  // unheld entries kept, oldest first
  private readonly idle: string[] = [];
  // files fetched and decoded (each node's pair counts once)
  loads = 0;

  constructor(opts: TileCacheOptions) {
    this.N = opts.N;
    this.load = opts.load;
    this.keep = opts.keep ?? 0;
    this.dropped = opts.dropped ?? (() => {});
    this.fields = opts.fields ?? false;
  }

  // Holds node (tx, ty): resolves to its files when they are in (rejects, and holds nothing, if one fails)
  acquire(tx: number, ty: number): Promise<NodeColumns> {
    const k = `${tx}_${ty}`;
    let e = this.entries.get(k);
    if (e) {
      e.refs++;
      const i = this.idle.indexOf(k);
      if (i >= 0) this.idle.splice(i, 1);
    } else {
      const ready = Promise.all(['1', '1f'].map((s) => this.load(`${s}/${k}.bin`))).then(([b, f]) => {
        this.loads++;
        const d = decodeTile(b, this.N), fd = this.fields && d.fields;
        const files: NodeColumns = { base: columnsOf(d), foliage: columnsOf(decodeTile(f, this.N)), fields: fd ? { cell: fd.cell.slice(), spill: fd.spill.slice() } : null };
        if (this.entries.get(k) === entry) entry.files = files;
        return files;
      });
      const entry: Entry = e = { refs: 1, files: null, ready };
      this.entries.set(k, entry);
      // (a failed load is forgotten: the next acquire tries again)
      ready.catch(() => { if (this.entries.get(k) === entry) { this.drop(k); const i = this.idle.indexOf(k); if (i >= 0) this.idle.splice(i, 1); } });
    }
    const held = e;
    return held.ready.catch((err) => { held.refs = Math.max(0, held.refs - 1); throw err; });
  }

  // Lets go of node (tx, ty) (as many times as it was acquired; more is ignored)
  release(tx: number, ty: number) {
    const k = `${tx}_${ty}`, e = this.entries.get(k);
    if (!e || e.refs <= 0 || --e.refs > 0) return;
    if (this.keep > 0 && e.files) {
      this.idle.push(k);
      while (this.idle.length > this.keep) this.drop(this.idle.shift()!);
    } else this.drop(k);
  }

  private drop(k: string) { this.entries.delete(k); this.dropped(k); }

  // node (tx, ty)'s files if they are in (held or kept), else null
  files(tx: number, ty: number): NodeColumns | null {
    return this.entries.get(`${tx}_${ty}`)?.files ?? null;
  }

  // the nodes held or kept
  get size() { return this.entries.size; }
}
