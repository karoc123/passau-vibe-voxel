// The world's log on the wire (little-endian varints, core/layers.ts): "VXL1", the host's log id, the entries' count,
// then per entry: its seq after the one before (the first: whole), its tick likewise (zigzag), its nodes' count * 2 +
// 1 if it is a reset, its nodes as zigzag differences from the node before, and for ops their count and each op as in
// "VXO1", col, row and z from the op before. The differences run on across the message (from 0), so a crater by the
// one before costs a few bytes. Messages are whole in themselves: several in a row read as one after the other.
import { In, Out, readOp, writeOp, type WorldOp } from '../core/layers';

const MAGIC = [0x56, 0x58, 0x4c, 0x31];

/** the log's entry: a write's ops (null: a reset, its nodes given their files again), the host's tick it was written
 * in, the nodes it changed */
export interface Entry { seq: number; tick: number; ops: readonly WorldOp[] | null; nodes: readonly (readonly [number, number])[] }

/** the log message of entries (in seq order) from the host whose log is `host` */
export function encodeLog(host: number, entries: readonly Entry[]): Uint8Array {
  const o = new Out(), at = { col: 0, row: 0, z: 0 };
  o.b.push(...MAGIC);
  o.uint(host);
  o.uint(entries.length);
  let seq = 0, tick = 0, tx = 0, ty = 0;
  for (const e of entries) {
    o.uint(e.seq - seq); o.int(e.tick - tick);
    seq = e.seq; tick = e.tick;
    o.uint(e.nodes.length * 2 + (e.ops ? 0 : 1));
    for (const [x, y] of e.nodes) { o.int(x - tx); o.int(y - ty); tx = x; ty = y; }
    if (e.ops) { o.uint(e.ops.length); for (const op of e.ops) writeOp(o, op, at); }
  }
  return Uint8Array.from(o.b);
}

/** log messages one after the other: read as one (decodeLog) */
export function joinLogs(parts: readonly Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** the messages in b, in order */
export function decodeLog(b: Uint8Array): { host: number; entries: Entry[] }[] {
  const i = new In(b), out: { host: number; entries: Entry[] }[] = [];
  while (i.at < b.length) {
    i.magic(MAGIC, 'log');
    const host = i.uint(), entries: Entry[] = [], at = { col: 0, row: 0, z: 0 };
    let seq = 0, tick = 0, tx = 0, ty = 0;
    for (let n = i.uint(); n > 0; n--) {
      seq += i.uint(); tick += i.int();
      const head = i.uint(), nodes: [number, number][] = [];
      for (let k = head >> 1; k > 0; k--) { tx += i.int(); ty += i.int(); nodes.push([tx, ty]); }
      let ops: WorldOp[] | null = null;
      if (!(head & 1)) { ops = []; for (let k = i.uint(); k > 0; k--) ops.push(readOp(i, at)); }
      entries.push({ seq, tick, ops, nodes });
    }
    out.push({ host, entries });
  }
  return out;
}
