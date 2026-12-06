// An edit (WorldOp) is addressed in the project grid (scripts/map.json: column = easting - grid.x0, row = grid.y0 -
// northing) and absolute height (metres a.s.l. of the cell's bottom), never in a build's map cells or tile-relative z:
// a build that grows the map (meta.json origin) or lowers the floor (meta.json base) keeps every edit in its place.
// The colour is a palette id (meta.json palette), stable across builds: the palette is append-only.
// Pure data: no three.js, no DOM.
import { REPLACE_ALL, type CellOp, type Replace } from './columns';

// A build's frame (meta.json): the map's corner in the project grid, the floor's height, the nodes' size
export interface Frame { N: number; origin: readonly [number, number]; base: number }

export function frameOf(meta: { base: number; origin?: readonly [number, number]; tiles: { N: number } }): Frame {
  return { N: meta.tiles.N, origin: meta.origin ?? [0, 0], base: meta.base };
}

// project grid <-> map cells (x = column - origin[0], y = row - origin[1]); absolute height <-> cell z (z = height -
// base, the cell [z, z + 1) over the floor)
export const gridToMap = (f: Frame, col: number, row: number): [number, number] => [col - f.origin[0], row - f.origin[1]];
export const mapToGrid = (f: Frame, x: number, y: number): [number, number] => [x + f.origin[0], y + f.origin[1]];
export const absToCellZ = (f: Frame, z: number) => z - f.base;
export const cellToAbsZ = (f: Frame, z: number) => z + f.base;

// An edit: (col, row) a project grid cell, z its absolute height (integer metres), colour a palette id (0: air).
// box: w x d x h cells from there; sphere: the cells whose centres lie within r (a multiple of 1/4 m) of that cell's;
// spans: a set of voxels as rows of six (core/columns.ts CellOp), colour 0: made air, else each row its own id.
export type WorldOp =
  | { kind: 'set'; col: number; row: number; z: number; colour: number }
  | { kind: 'box'; col: number; row: number; z: number; w: number; d: number; h: number; colour: number; replace?: Replace }
  | { kind: 'sphere'; col: number; row: number; z: number; r: number; colour: number; replace?: Replace }
  | { kind: 'spans'; col: number; row: number; z: number; colour: number; rows: readonly number[] };

export function toCellOp(f: Frame, op: WorldOp): CellOp {
  const [x, y] = gridToMap(f, op.col, op.row), z = absToCellZ(f, op.z);
  if (op.kind === 'set') return { kind: 'set', x, y, z, id: op.colour };
  if (op.kind === 'box') return { kind: 'box', x, y, z, w: op.w, d: op.d, h: op.h, id: op.colour, replace: op.replace ?? REPLACE_ALL };
  if (op.kind === 'spans') return { kind: 'spans', x, y, z, id: op.colour, rows: op.rows };
  return { kind: 'sphere', x, y, z, r: op.r, id: op.colour, replace: op.replace ?? REPLACE_ALL };
}

// --- compact binary form (little-endian varints) ---
// ops:   "VXO1", count, then per op: a byte kind | replace << 2, colour, col, row, z as zigzag differences from the
//        op before (from 0, 0, 0), then box: w, d, h; sphere: r * 4; spans: its rows' count, then each row's dx, dy, dz
//        (zigzag), w, h, id
const KINDS = ['set', 'box', 'sphere', 'spans'] as const;
const OPS_MAGIC = [0x56, 0x58, 0x4f, 0x31];

export class Out {
  b: number[] = [];
  uint(v: number) {
    if (!(Number.isSafeInteger(v) && v >= 0)) throw new Error(`ops: ${v} is not a whole number`);
    while (v >= 0x80) { this.b.push((v % 0x80) | 0x80); v = Math.floor(v / 0x80); }
    this.b.push(v);
  }
  int(v: number) { if (!Number.isSafeInteger(v)) throw new Error(`ops: ${v} is not a whole number`); this.uint(v < 0 ? -2 * v - 1 : 2 * v); }
}

export class In {
  at = 0;
  constructor(readonly b: Uint8Array) {}
  byte() { if (this.at >= this.b.length) throw new Error('ops: truncated'); return this.b[this.at++]; }
  uint() {
    let v = 0, m = 1, c;
    do { c = this.byte(); v += (c & 0x7f) * m; m *= 0x80; } while (c & 0x80);
    return v;
  }
  int() { const u = this.uint(); return u % 2 ? -(u + 1) / 2 : u / 2; }
  magic(m: number[], what: string) { for (const x of m) if (this.byte() !== x) throw new Error(`${what}: bad magic`); }
}

/** a place in the grid the next op's col, row and z are written against */
export interface OpAt { col: number; row: number; z: number }

/** op written against at (moved on to op's place) */
export function writeOp(o: Out, op: WorldOp, at: OpAt) {
  const rep = op.kind === 'set' || op.kind === 'spans' ? 0 : op.replace ?? REPLACE_ALL;
  o.b.push(KINDS.indexOf(op.kind) | (rep << 2));
  o.uint(op.colour);
  o.int(op.col - at.col); o.int(op.row - at.row); o.int(op.z - at.z);
  at.col = op.col; at.row = op.row; at.z = op.z;
  if (op.kind === 'box') { o.uint(op.w); o.uint(op.d); o.uint(op.h); } else if (op.kind === 'sphere') o.uint(op.r * 4);
  else if (op.kind === 'spans') {
    const R = op.rows;
    o.uint(R.length / 6);
    for (let k = 0; k < R.length; k += 6) { o.int(R[k]); o.int(R[k + 1]); o.int(R[k + 2]); o.uint(R[k + 3]); o.uint(R[k + 4]); o.uint(R[k + 5]); }
  }
}

function writeOps(o: Out, ops: readonly WorldOp[]) {
  o.b.push(...OPS_MAGIC);
  o.uint(ops.length);
  const at = { col: 0, row: 0, z: 0 };
  for (const op of ops) writeOp(o, op, at);
}

/** the op writeOp wrote against at (moved on to its place) */
export function readOp(i: In, at: OpAt): WorldOp {
  const h = i.byte(), kind = KINDS[h & 3], replace = (h >> 2) as Replace;
  if (!kind || replace > 2) throw new Error(`ops: bad op head ${h}`);
  const colour = i.uint();
  const col = at.col += i.int(), row = at.row += i.int(), z = at.z += i.int();
  if (kind === 'set') return { kind, col, row, z, colour };
  if (kind === 'box') { const w = i.uint(), d = i.uint(), hh = i.uint(); return { kind, col, row, z, w, d, h: hh, colour, replace }; }
  if (kind === 'spans') {
    const rows: number[] = [];
    for (let n = i.uint(); n > 0; n--) rows.push(i.int(), i.int(), i.int(), i.uint(), i.uint(), i.uint());
    return { kind, col, row, z, colour, rows };
  }
  return { kind, col, row, z, r: i.uint() / 4, colour, replace };
}

function readOps(i: In): WorldOp[] {
  i.magic(OPS_MAGIC, 'ops');
  const n = i.uint(), ops: WorldOp[] = [], at = { col: 0, row: 0, z: 0 };
  for (let k = 0; k < n; k++) ops.push(readOp(i, at));
  return ops;
}

export function encodeOps(ops: readonly WorldOp[]) { const o = new Out(); writeOps(o, ops); return Uint8Array.from(o.b); }
export function decodeOps(b: Uint8Array) { const i = new In(b), ops = readOps(i); if (i.at !== b.length) throw new Error('ops: trailing bytes'); return ops; }
