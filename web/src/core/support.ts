// What a carve cut free (docs/adr/0032-pieces-cut-free-fall.md): the voxels round the holes that no longer reach the
// world's floor through other voxels. Asked per column segment, not per cell: a column's touching runs (water left
// out: it holds nothing up) are one segment, so a house, solid from the ground to its roof, answers with its first
// column, and a bridge's deck costs a step per column, not per voxel. Two segments in columns side by side hold
// together where their heights overlap or meet at an edge (a deck one voxel thick that climbs a metre is still one
// deck). A flood that reaches the floor, a node not loaded, or `budget` segments is held up: only a small piece all
// of whose voxels were seen is ever cut free. Pure data: no three.js, no DOM.
import type { Box } from './columns';
import type { Columns } from './tile-data';

/** the world's level-1 nodes as they are now (world/model.ts WorldModel): null, a node not loaded */
export interface NodesNow { N: number; columns(tx: number, ty: number): { base: Columns } | null }

/** the segments a flood may visit before what it found counts as held up (a 300 x 20 m bridge has ~6000; a segment
 * costs ~0.4 us, so a flood that runs into the budget ~8 ms of the host's tick) */
export const BUDGET = 20000;
/** a piece of fewer voxels than this is not worth a fall: it goes with the blast's dust */
export const CRUMB = 20;
/** a piece's fall (m/s^2): a walker's (sim/walker.ts), so a player on it sees it fall with them; a car's body, slower,
 * lands on it */
export const PIECE_G = 16;

/** a set of voxels cut free: rows of six (core/columns.ts CellOp spans) from its low corner (x, y, z) in map cells, how
 * far it falls until one of its voxels meets the world (cells), and whether it ends under water */
export interface Piece { x: number; y: number; z: number; rows: number[]; cells: number; drop: number; sinks: boolean }

const offsets = new WeakMap<Columns, Uint32Array>();
const key = (x: number, y: number, z0: number) => (y * 0x10000 + x) * 0x1000 + z0;

// the columns of the nodes as they are now, by map cell
class Reader {
  private tx = NaN;
  private ty = NaN;
  private node: Columns | null = null;
  private off: Uint32Array | null = null;

  constructor(private readonly nodes: NodesNow, private readonly wet: Uint8Array | null) {}

  // column (x, y)'s runs' index among its node's (-1: the node is not loaded)
  private at(x: number, y: number): number {
    const N = this.nodes.N, tx = Math.floor(x / N), ty = Math.floor(y / N);
    if (tx !== this.tx || ty !== this.ty) {
      this.tx = tx; this.ty = ty;
      const c = this.node = this.nodes.columns(tx, ty)?.base ?? null;
      if (c) {
        let off = offsets.get(c);
        if (!off) {
          off = new Uint32Array(c.counts.length + 1);
          for (let i = 0; i < c.counts.length; i++) off[i + 1] = off[i] + c.counts[i];
          offsets.set(c, off);
        }
        this.off = off;
      }
    }
    return this.node ? x - tx * N + 1 + (N + 2) * (y - ty * N + 1) : -1;
  }

  /** column (x, y)'s segments bottom up into out as (z0, z1) pairs; how many, -1: its node is not loaded */
  segs(x: number, y: number, out: number[]): number {
    const c = this.at(x, y);
    if (c < 0) return -1;
    const R = this.node!.runs, off = this.off!, wet = this.wet;
    let n = 0;
    for (let k = off[c] * 3, e = off[c + 1] * 3; k < e; k += 3) {
      if (wet?.[R[k + 2]]) continue;
      if (n && out[2 * n - 1] === R[k]) out[2 * n - 1] += R[k + 1];
      else { out[2 * n] = R[k]; out[2 * n + 1] = R[k] + R[k + 1]; n++; }
    }
    return n;
  }

  /** column (x, y)'s runs within [z0, z1) appended to out as (x, y, z, len, id) */
  spans(x: number, y: number, z0: number, z1: number, out: number[]) {
    const c = this.at(x, y), R = this.node!.runs, off = this.off!;
    for (let k = off[c] * 3, e = off[c + 1] * 3; k < e; k += 3) if (R[k] >= z0 && R[k] < z1) out.push(x, y, R[k], R[k + 1], R[k + 2]);
  }

  /** the top of column (x, y)'s water under z (0: none) */
  water(x: number, y: number, z: number) {
    const c = this.at(x, y), R = this.node!.runs, off = this.off!, wet = this.wet;
    let top = 0;
    if (wet) for (let k = off[c] * 3, e = off[c + 1] * 3; k < e; k += 3) if (wet[R[k + 2]] && R[k] < z) top = Math.max(top, R[k] + R[k + 1]);
    return top;
  }
}

const SIDES = [1, 0, -1, 0, 0, 1, 0, -1];

/** the pieces the carves in `boxes` (map cells, as core/columns.ts opBounds gives an op's) cut free of the world as
 * nodes are now; wet: per palette id, 1 for water; visited: the segments the floods saw (what it cost) */
export function cutFree(nodes: NodesNow, wet: Uint8Array | null, boxes: readonly Box[], budget = BUDGET): { pieces: Piece[]; visited: number } {
  const R = new Reader(nodes, wet), seen = new Map<number, number>(), pieces: Piece[] = [];
  const seeds: number[] = [], near: number[] = [], below: number[] = [];
  let floods = 0;
  for (const b of boxes) {
    for (let y = b.y0 - 1; y <= b.y1; y++) for (let x = b.x0 - 1; x <= b.x1; x++) {
      const n = R.segs(x, y, seeds);
      for (let i = 0; i < n; i++) {
        const z0 = seeds[2 * i], z1 = seeds[2 * i + 1];
        if (z0 === 0 || z0 > b.z1 || z1 < b.z0 || seen.has(key(x, y, z0))) continue;
        const id = floods++, mine = [x, y, z0, z1], stack = [x, y, z0, z1];
        let held = false;
        seen.set(key(x, y, z0), id);
        flood: while (stack.length) {
          const t = stack.pop()!, a = stack.pop()!, sy = stack.pop()!, sx = stack.pop()!;
          for (let d = 0; d < 8; d += 2) {
            const nx = sx + SIDES[d], ny = sy + SIDES[d + 1], m = R.segs(nx, ny, near);
            if (m < 0) { held = true; break flood; }
            for (let j = 0; j < m; j++) {
              const n0 = near[2 * j], n1 = near[2 * j + 1];
              if (n0 > t || n1 < a) continue;
              const k = key(nx, ny, n0), was = seen.get(k);
              if (was === id) continue;
              // (the floor, or a flood before this one: that one was held up, a piece cut free has no neighbours left)
              if (n0 === 0 || was !== undefined || mine.length >= budget * 4) { held = true; break flood; }
              seen.set(k, id);
              mine.push(nx, ny, n0, n1);
              stack.push(nx, ny, n0, n1);
            }
          }
        }
        if (!held) pieces.push(piece(R, mine, seen, id, below));
      }
    }
  }
  return { pieces, visited: seen.size };
}

// the piece of the flood `id`'s segments (x, y, z0, z1)
function piece(R: Reader, segs: number[], seen: Map<number, number>, id: number, below: number[]): Piece {
  const spans: number[] = [];
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, drop = Infinity;
  for (let i = 0; i < segs.length; i += 4) {
    const x = segs[i], y = segs[i + 1], a = segs[i + 2];
    R.spans(x, y, a, segs[i + 3], spans);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, a);
    // (the segment under it in its column, unless that is the piece's own)
    const n = R.segs(x, y, below);
    let floor = 0;
    for (let j = 0; j < n && below[2 * j] < a; j++) floor = seen.get(key(x, y, below[2 * j])) === id ? -1 : below[2 * j + 1];
    if (floor >= 0) drop = Math.min(drop, a - floor);
  }
  let under = 0;
  for (let i = 0; i < segs.length; i += 4) if (segs[i + 3] - drop <= R.water(segs[i], segs[i + 1], segs[i + 2])) under++;
  // rows: the spans of one height and id side by side along x
  const order = Array.from({ length: spans.length / 5 }, (_, i) => i * 5), S = spans;
  order.sort((p, q) => S[p + 1] - S[q + 1] || S[p + 2] - S[q + 2] || S[p + 3] - S[q + 3] || S[p + 4] - S[q + 4] || S[p] - S[q]);
  const rows: number[] = [];
  let cells = 0;
  for (const p of order) {
    const n = rows.length;
    cells += S[p + 3];
    if (n && rows[n - 5] === S[p + 1] - y0 && rows[n - 4] === S[p + 2] - z0 && rows[n - 2] === S[p + 3] && rows[n - 1] === S[p + 4]
      && rows[n - 6] + rows[n - 3] === S[p] - x0) rows[n - 3]++;
    else rows.push(S[p] - x0, S[p + 1] - y0, S[p + 2] - z0, 1, S[p + 3], S[p + 4]);
  }
  return { x: x0, y: y0, z: z0, rows, cells, drop, sinks: under * 2 > segs.length / 4 };
}
