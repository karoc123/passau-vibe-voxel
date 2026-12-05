// An op applied to a level-1 node's columns: the one code for the host's edits (edits.ts) and a mirror making a node
// from its files and the log (model.ts), so both end with the same columns. Pure data.
import { EditableNode, opBounds, Z_MAX, type CellOp, type NodeColumns } from '../core/columns';
import { toCellOp, type Frame, type WorldOp } from '../core/layers';
import type { Columns, RawColumns } from '../core/tile-data';
import type { NodeColumns as FileColumns } from './tile-cache';

/** a node as it is now; edited: an edit's columns (its base, its foliage too where given) in place of its files' */
export interface NodeView extends FileColumns { edited: boolean }
/** an edited node: base its tiles/1 columns (with the ground); foliage its tiles/1f columns, null: as in the file; ops:
 * the edits that made them from the files, in order */
export interface LiveNode { base: Columns; foliage: (RawColumns & { ground?: Uint8Array }) | null; ops?: readonly WorldOp[] }
/** a box in map metres [x0, y0, x1, y1); null: the nodes changed, whole */
export type Region = [number, number, number, number] | null;

// the box an op may change, in map metres [x0, y0, x1, y1)
export function opRegion(f: Frame, op: WorldOp): [number, number, number, number] {
  const b = opBounds(toCellOp(f, op));
  return [b.x0, b.y0, b.x1, b.y1];
}

/** node (tx, ty) as op leaves it, from v (its columns now: its files or its live edit) and ops (the edits that made
 * v). The one code for the host and a client applying the ops it was sent over its own files, so both end with the
 * same columns */
export function editNode(frame: Frame, tx: number, ty: number, v: NodeView, op: WorldOp, ops: readonly WorldOp[]): LiveNode {
  const cell = toCellOp(frame, op), N = frame.N;
  const e = new EditableNode(N, v.base as NodeColumns, tx, ty);
  e.apply(cell);
  const enc = e.encode(), base = { ...v.base, ...enc };
  // (a foliage tile's ground is its base's, in the files too: tools/remesh-bench.mjs)
  let foliage: LiveNode['foliage'] = { ...v.foliage, ground: enc.ground };
  const f = new EditableNode(N, foliage as NodeColumns, tx, ty);
  // (a block placed takes the trees and grass in its cells with it, or they draw through it; only where the base
  // changed: painting what is solid leaves the leaves round it, and grass stays on ground the block did not touch)
  const changed = cell.id === 0 ? (f.apply(cell), true) : clearUnderBlock(f, new EditableNode(N, v.base as NodeColumns, tx, ty), e, cell);
  if (changed) foliage = { ...f.encode(), ground: enc.ground };
  return { base, foliage, ops: [...ops, op] };
}

/** editNode for several ops in order, to the same columns: in one pass when every op carves (under heavy fire a
 * page is handed a node's craters in bunches of up to a dozen: ten took ~2 ms op by op, ~0.5 in one pass, 4x that on a
 * phone). Air only lowers a column's ground, so the ground one pass gives is the least of what the passes would give */
export function editNodeOps(frame: Frame, tx: number, ty: number, v: NodeView, ops: readonly WorldOp[], before: readonly WorldOp[]): LiveNode {
  if (ops.length < 2 || ops.some((op) => op.colour !== 0)) {
    let node: LiveNode = { base: v.base, foliage: v.foliage, ops: before };
    for (const op of ops) node = editNode(frame, tx, ty, { base: node.base, foliage: node.foliage as NodeView['foliage'], edited: true }, op, node.ops ?? []);
    return node;
  }
  const N = frame.N, e = new EditableNode(N, v.base as NodeColumns, tx, ty);
  // (the foliage's own ground is never read: it takes the base's)
  const f = new EditableNode(N, { ...v.foliage, ground: v.base.ground } as NodeColumns, tx, ty);
  for (const op of ops) { const cell = toCellOp(frame, op); e.apply(cell); f.apply(cell); }
  const enc = e.encode();
  return { base: { ...v.base, ...enc }, foliage: { ...f.encode(), ground: enc.ground }, ops: [...before, ...ops] };
}

// foliage f cleared in op's cells where the base went from before to a new solid id in after; whether any was
function clearUnderBlock(f: EditableNode, before: EditableNode, after: EditableNode, op: CellOp) {
  const b = opBounds(op), ox = f.tx * f.N, oy = f.ty * f.N, z0 = Math.max(0, b.z0), z1 = Math.min(Z_MAX, b.z1);
  let hit = false;
  for (let y = Math.max(-1, b.y0 - oy); y < Math.min(f.N + 1, b.y1 - oy); y++) {
    for (let x = Math.max(-1, b.x0 - ox); x < Math.min(f.N + 1, b.x1 - ox); x++) {
      for (let z = z0; z < z1; z++) {
        const now = after.get(x, y, z);
        if (now && now !== before.get(x, y, z) && f.get(x, y, z)) { f.set(x, y, z, 0); hit = true; }
      }
    }
  }
  return hit;
}
