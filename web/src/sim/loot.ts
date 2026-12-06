// Loot: what players find lying about. As the vehicle stands are, it is found from the map's own ways, so any map has
// it without a list: spots along the footways, a block of the map looked at once when a player first comes near it.
// A spot lies on the floor under it, found once the ground there is in: till then it holds nothing (the ground not
// yet loaded reads as height 0, under the town). How many spots hold something is the density, a control (0: none).
// A spot emptied is filled again after a while, out of every player's sight; what a player drops lies until it is
// taken or a while has passed. No three.js, no DOM (tools/core-deps.mjs).
import { hash } from '../core/num';
import type { PickupWire } from './contract/snapshot';
import type { Kept, PutDown } from './kit';
import { at } from './path';
import type { PedEdge } from './types';
import { CARRIED } from './weapons';

/** what lies there: a weapon (its id), rounds for one ('ammo:' its id) or a bandage */
export type Item = string;

/** what the loot acts through (WorldSim's) */
export interface LootWorld {
  readonly peds: readonly PedEdge[];
  /** whether the ground at (x, z) is in, so that floor answers there (without: always) */
  known?(x: number, z: number): boolean;
  /** the floor under height top at (x, z), or undefined: no ground (the footway's own height then) */
  floor(x: number, z: number, top: number): number | undefined;
}

// (y NaN: its floor not found yet; top: the height it is looked for under; kept: the rounds of a weapon a player put
// down)
interface Spot { id: number; x: number; y: number; z: number; top: number; item: Item; roll: number; due: number; kept?: Kept }

/** what a player walking along a footway passes lying on it, per 100 m at density 1: the one place the loot's rate
 * is set (gate loot walks it) */
export const PER_100M = 1.6;
// a block's side (m); a spot every SPACING m along a footway; the share of spots holding something at density 1
const BLOCK = 96, SPACING = 22, SHARE = PER_100M * SPACING / 100;
// a spot's player-side radii (m): looked at within WAKE of one, refilled only beyond UNSEEN of all; refill (s)
const WAKE = 160, UNSEEN = 70, REFILL = 240;
// m over a footway's line its floor is looked for under (a step up, not the deck over it)
const TOP = 1.5;
/** s an item put down lies (a player's, a supply crate's) */
export const DROPPED = 300;

// What is found, by weight: bandages and rounds often, weapons seldom, the strongest rarest.
const WEIGHTS: readonly [Item, number][] = [
  ['bandage', 30],
  ...CARRIED.filter((w) => w.kit === 'primary' || w.id === 'flare').map((w): [Item, number] => [`ammo:${w.id}`, w.id === 'launcher' ? 3 : 8]),
  ...CARRIED.map((w): [Item, number] => [w.id, ({ mg: 1.5, launcher: 1, pumpgun: 2, crossbow: 2, sniper: 1, katana: 1.5, axe: 2, flare: 2.5, fuel: 4 } as Record<string, number>)[w.id] ?? 3]),
];
const TOTAL = WEIGHTS.reduce((s, [, n]) => s + n, 0);

// A supply crate's strong weapons: those rarest found lying about that fire (sim/supply-drop.ts)
const STRONG: readonly Item[] = ['mg', 'launcher', 'pumpgun'];

/** what a supply crate holds, by u (0..1): one of the strong weapons with rounds for it twice, and bandages */
export function crateLoad(u: number): Item[] {
  const w = STRONG[Math.min(STRONG.length - 1, Math.floor(u * STRONG.length))];
  return [w, `ammo:${w}`, `ammo:${w}`, 'bandage', 'bandage'];
}

function pick(u: number): Item {
  let k = u * TOTAL;
  for (const [item, n] of WEIGHTS) if ((k -= n) < 0) return item;
  return WEIGHTS[0][0];
}

export class Loot {
  /** the share of spots holding something, 1 the usual (a control) */
  density = 1;
  private readonly blocks = new Map<number, Spot[]>();
  private readonly dropped: Spot[] = [];
  // the spots taken from, till they are filled again
  private emptied: Spot[] = [];
  // the spots whose floor is not found yet
  private unfloored: Spot[] = [];
  private nextId = 1;
  private clock = 0;
  // the footways' boxes (x0, z0, x1, z1 each), made when a block first asks
  private boxes: Float64Array | null = null;

  constructor(private readonly w: LootWorld) {}

  /** a tick at now (s of the sim's clock) with the players at foci: the blocks near them looked at, the spots emptied
   * out of sight refilled, dropped items gone after their life */
  update(now: number, foci: readonly { x: number; z: number }[]) {
    this.clock = now;
    // (none to look for at density 0: only what is put down lies about)
    if (this.density > 0) for (const f of foci) {
      for (let bz = Math.floor((f.z - WAKE) / BLOCK); bz <= Math.floor((f.z + WAKE) / BLOCK); bz++)
        for (let bx = Math.floor((f.x - WAKE) / BLOCK); bx <= Math.floor((f.x + WAKE) / BLOCK); bx++) {
          const k = bz * 65536 + bx;
          if (!this.blocks.has(k)) this.blocks.set(k, this.look(bx, bz));
        }
    }
    if (this.unfloored.length) this.unfloored = this.unfloored.filter((s) => !foci.some((f) => (f.x - s.x) ** 2 + (f.z - s.z) ** 2 < WAKE * WAKE) || !this.floor(s));
    const seen = (s: Spot) => foci.some((f) => (f.x - s.x) ** 2 + (f.z - s.z) ** 2 < UNSEEN * UNSEEN);
    this.emptied = this.emptied.filter((s) => {
      if (now < s.due || seen(s)) return true;
      s.due = 0;
      return false;
    });
    for (let i = this.dropped.length - 1; i >= 0; i--) if (now >= this.dropped[i].due) this.dropped.splice(i, 1);
  }

  /** what lies within r m of (x, z) on the map */
  *near(x: number, z: number, r: number): Generator<{ id: number; item: Item; x: number; y: number; z: number; kept?: Kept }> {
    const r2 = r * r;
    for (let bz = Math.floor((z - r) / BLOCK); bz <= Math.floor((z + r) / BLOCK); bz++)
      for (let bx = Math.floor((x - r) / BLOCK); bx <= Math.floor((x + r) / BLOCK); bx++)
        for (const s of this.blocks.get(bz * 65536 + bx) ?? []) if (this.holds(s) && (s.x - x) ** 2 + (s.z - z) ** 2 <= r2) yield s;
    for (const s of this.dropped) if ((s.x - x) ** 2 + (s.z - z) ** 2 <= r2) yield s;
  }

  /** what lies within r m of (x, z) as a page is sent it (cm) */
  wire(x: number, z: number, r: number): PickupWire[] {
    const out: PickupWire[] = [];
    for (const s of this.near(x, z, r)) {
      const p: PickupWire = [s.id, s.item, Math.round(s.x * 100), Math.round(s.y * 100), Math.round(s.z * 100)];
      if (s.kept) p.push([s.kept.left, s.kept.reserve]);
      out.push(p);
    }
    return out.sort((a, b) => a[0] - b[0]);
  }

  /** the item of id taken: its spot empty until refilled (a dropped one gone) */
  take(id: number) {
    const d = this.dropped.findIndex((s) => s.id === id);
    if (d >= 0) { this.dropped.splice(d, 1); return; }
    for (const spots of this.blocks.values()) for (const s of spots) if (s.id === id) { s.due = this.clock + REFILL; this.emptied.push(s); return; }
  }

  /** put down at (x, y, z): an item fresh (a supply crate's: a weapon with its magazine full) or a weapon out of a
   * player's kit with the rounds it holds (sim/kit.ts take) */
  drop(what: Item | PutDown, x: number, y: number, z: number) {
    const [item, kept] = typeof what === 'string' ? [what, undefined] : [what.item, what.kept && { ...what.kept }];
    this.dropped.push({ id: this.nextId++, x, y, z, top: y, item, roll: 0, due: this.clock + DROPPED, ...(kept && { kept }) });
  }

  // a spot holds its item at the density, unless emptied or its floor not found yet
  private holds(s: Spot) { return s.due === 0 && s.roll < this.density * SHARE && !Number.isNaN(s.y); }

  // s's floor found, if the ground there is in (true)
  private floor(s: Spot) {
    if (this.w.known && !this.w.known(s.x, s.z)) return false;
    s.y = this.w.floor(s.x, s.z, s.top) ?? s.top - TOP;
    return true;
  }

  // block (bx, bz)'s spots: along the footways through it, every SPACING m, each with its item and roll (by place, so
  // the same map gives the same loot)
  private look(bx: number, bz: number): Spot[] {
    const x0 = bx * BLOCK, z0 = bz * BLOCK, x1 = x0 + BLOCK, z1 = z0 + BLOCK, peds = this.w.peds, out: Spot[] = [];
    const B = this.boxes ??= Float64Array.from(peds.flatMap((e) => {
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (const q of e.p) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); }
      return [a, b, c, d];
    }));
    const pt = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < peds.length; i++) {
      if (B[4 * i] > x1 || B[4 * i + 1] > z1 || B[4 * i + 2] < x0 || B[4 * i + 3] < z0) continue;
      const e = peds[i];
      for (let s = SPACING / 2; s < e.L; s += SPACING) {
        at(e, s, 0, pt);
        if (pt.x < x0 || pt.y < z0 || pt.x >= x1 || pt.y >= z1) continue;
        const spot = { id: this.nextId++, x: pt.x, y: NaN, z: pt.y, top: pt.z + TOP, item: pick(hash(e.i * 7919 + s * 1.37)), roll: hash(e.i * 104729 + s * 3.1), due: 0 };
        if (!this.floor(spot)) this.unfloored.push(spot);
        out.push(spot);
      }
    }
    return out;
  }
}
