// The world's ground and water where no streamer is (host/sim.worker.ts, a Node host: the sim's World): a World
// (core/world.ts) over the model's level-1 nodes, each asked for when first wanted and in from then on (the
// streamer's World answers with the finest tile it has loaded: near the focus that is level 1 too). Holds the last
// HOLD nodes asked for, and those round the points hold was last given. Attached to the model as the view 'query'
// until disposed (its host's dispose: host/node.ts nodeHost).
// No three.js, no DOM.
import { roomOffsets, type Columns } from '../core/tile-data';
import type { ColumnData, Meta } from '../core/meta';
import type { Vec3 } from '../core/vec';
import { World, type ColumnSource } from '../core/world';
import { digestOf, type WorldModel } from './model';

const HOLD = 96;

export type QueryWorld = World & { hold(around: readonly { x: number; z: number }[], r: number): void;
  ready(o: Vec3, d: Vec3, max: number): boolean; dispose(): void };

// node (tx, ty)'s columns as a World reads them (its runs' offsets made once per columns)
function columnData(N: number) {
  const S = N + 2, data = new WeakMap<Columns, ColumnData>();
  return (tx: number, ty: number, c: Columns): ColumnData => {
    let d = data.get(c);
    if (!d) {
      const off = new Uint32Array(S * S + 1);
      for (let i = 0; i < S * S; i++) off[i + 1] = off[i] + c.counts[i];
      data.set(c, d = { ...c, s: 1, x0: tx * N, y0: ty * N, S, off, roomOff: c.rooms ? roomOffsets(c.rooms, S * S) : null } as ColumnData);
    }
    return d;
  };
}

/** a World over the model's nodes in now, loading none (what the query's answers are checked against) */
export function scratchWorld(meta: Meta, model: WorldModel) {
  const N = meta.tiles.N, colData = columnData(N);
  return new World({ N, levels: [1], version: 0, columns(key: string) {
    const [tx, ty] = key.slice(2).split('_').map(Number), v = model.columns(tx, ty);
    return v ? colData(tx, ty, v.base) : undefined;
  } }, meta);
}

// a World's answers on a grid over nodes (a few per node: the ground, the top, the support from high up, the water)
function answers(w: World, N: number, nodes: Iterable<string>) {
  const out: number[] = [];
  for (const k of [...nodes].sort()) {
    const [tx, ty] = k.split('_').map(Number);
    for (let j = 1; j < N; j += 7) for (let i = 3; i < N; i += 7) {
      const x = tx * N + i + 0.5, z = ty * N + j + 0.5;
      out.push(w.groundAt(x, z) ?? -1, w.top(x, z) ?? -1, w.support(x, z, 400) ?? -1, w.waterColumn(x, z)?.water ?? -1);
    }
  }
  return new Float64Array(out);
}

/** the World over model's level-1 nodes; hold: the nodes within r m of these points (map x, z) loaded and kept, those
 * of the call before let go; dispose: detached from the model */
export function query(meta: Meta, model: WorldModel): QueryWorld {
  const N = meta.tiles.N, colData = columnData(N), held: string[] = [], asked = new Set<string>();
  // (nodes whose files could not be read: nothing to wait for)
  const failed = new Set<string>();
  const src: ColumnSource = {
    N, levels: [1], version: 0,
    columns(key: string) {
      const t = key.slice(2), [tx, ty] = t.split('_').map(Number);
      const v = model.columns(tx, ty);
      if (v) return colData(tx, ty, v.base);
      if (!asked.has(t)) {
        asked.add(t);
        model.acquire(tx, ty).then(() => {
          held.push(t);
          src.version++;
          while (held.length > HOLD) { const [x, y] = held.shift()!.split('_').map(Number); asked.delete(`${x}_${y}`); model.release(x, y); }
        }, () => { failed.add(t); }); // (a node with no files: not asked again)
      }
      return undefined;
    },
  };
  // the nodes held round the points (by "tx_ty"): one entry an acquire, in once loaded (a node that fails stays out
  // while wanted: not asked again)
  const near = new Map<string, { in: boolean }>(), nx = Math.ceil(meta.W / N), ny = Math.ceil(meta.D / N);
  const hold = (around: readonly { x: number; z: number }[], r: number) => {
    const want = new Set<string>();
    for (const { x, z } of around) {
      for (let ty = Math.max(0, Math.floor((z - r) / N)); ty <= Math.min(ny - 1, Math.floor((z + r) / N)); ty++)
        for (let tx = Math.max(0, Math.floor((x - r) / N)); tx <= Math.min(nx - 1, Math.floor((x + r) / N)); tx++) want.add(`${tx}_${ty}`);
    }
    for (const k of want) {
      if (near.has(k)) continue;
      const e = { in: false }, [tx, ty] = k.split('_').map(Number);
      near.set(k, e);
      model.acquire(tx, ty).then(() => {
        if (near.get(k) !== e) { model.release(tx, ty); return; }
        e.in = true;
        src.version++;
      }, () => { failed.add(k); });
    }
    for (const [k, e] of near) {
      if (want.has(k)) continue;
      near.delete(k);
      if (e.in) { const [tx, ty] = k.split('_').map(Number); model.release(tx, ty); }
    }
  };
  const world = new World(src, meta);
  // the nodes the ray's track on the map crosses (sampled finer than a node), each in, failed or off the built map;
  // those not yet: asked for
  const ready = (o: Vec3, d: Vec3, max: number) => {
    let all = true;
    const step = N / 4, n = Math.ceil(max / step);
    for (let i = 0; i <= n; i++) {
      const t = Math.min(max, i * step), x = o.x + d.x * t, z = o.z + d.z * t;
      if (!world.inside(x, z)) continue;
      const tx = Math.floor(x / N), ty = Math.floor(z / N), k = `${tx}_${ty}`;
      if (failed.has(k) || model.columns(tx, ty)) continue;
      src.columns(`1/${k}`);
      all = false;
    }
    return all;
  };
  // (the nodes it answers for: those in, held round the points or last asked for)
  const nodes = () => new Set([...held, ...[...near].filter(([, e]) => e.in).map(([k]) => k)]);
  const detach = model.attach({
    name: 'query',
    update: () => { src.version++; },
    digest: () => digestOf([answers(world, N, nodes())]),
    scratch: () => digestOf([answers(scratchWorld(meta, model), N, nodes())]),
  });
  return Object.assign(world, { hold, ready, dispose: detach });
}
