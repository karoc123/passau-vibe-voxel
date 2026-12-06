// Loot: what players find lying about. As the vehicle stands are, it is found from the map's own ways, so any map has
// it without a list: spots along the footways, a block of the map looked at once when a player first comes near it.
// Weapons and rounds are not scarce (owner): a gun lies with rounds for it beside it, and round the places players
// fight (the spawners) nearly every spot holds something.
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
  /** the places players fight, round which more lies about (WorldSim's spawner places; without: none) */
  fights?(): readonly { x: number; z: number }[];
}

// (y NaN: its floor not found yet; top: the height it is looked for under; share: of the rolls it holds its item at
// density 1; kept: the rounds of a weapon a player put down)
interface Spot { id: number; x: number; y: number; z: number; top: number; item: Item; roll: number; share: number; due: number; kept?: Kept }

/** what a player walking along a footway away from the fights passes lying on it, per 100 m at density 1 (a gun's
 * rounds beside it counted): the one place the loot's rate is set (gate loot walks it) */
export const PER_100M = 4.5;
/** m round a place players fight (LootWorld fights) within which FIGHT_K times as many spots hold something */
export const FIGHT_R = 150;
const FIGHT_K = 1.8;
// a block's side (m); a spot every SPACING m along a footway; ROUNDS_AT m along it from a gun, the rounds for it
const BLOCK = 96, SPACING = 14, ROUNDS_AT = 0.8;
// a spot's player-side radii (m): looked at within WAKE of one, refilled only beyond UNSEEN of all; refill (s)
const WAKE = 160, UNSEEN = 70, REFILL = 240;
// m over a footway's line its floor is looked for under (a step up, not the deck over it)
const TOP = 1.5;
/** s an item put down lies (a player's, a supply crate's) */
export const DROPPED = 300;

// What is found, by weight: rounds and weapons often, the guns most, the strongest a little rarer, bandages less.
// A gun found lies with rounds for it (ROUNDED: those with rounds of their own to find: the guns, the bow, the flare gun).
const ROUNDED = new Set(CARRIED.filter((w) => (w.kit !== 'utility' && w.magazine) || w.id === 'flare').map((w) => w.id));
const WEIGHTS: readonly [Item, number][] = [
  ['bandage', 20],
  ...[...ROUNDED].map((id): [Item, number] => [`ammo:${id}`, id === 'launcher' ? 4 : 8]),
  ...CARRIED.map((w): [Item, number] => [w.id, ({ mg: 5, assault: 4, launcher: 2.5, revolver: 7, pistol: 7, pumpgun: 6, doublebarrel: 5, crossbow: 5, bow: 4, semiauto: 3.5, sniper: 3, katana: 2.5, sledgehammer: 2.5, grenade: 5, fuel: 4, extinguisher: 4 } as Record<string, number>)[w.id] ?? 3]),
];
const TOTAL = WEIGHTS.reduce((s, [, n]) => s + n, 0);
// the share of spots holding something at density 1, so that a footway holds PER_100M items per 100 m with the
// rounds beside each gun
const SHARE = PER_100M * SPACING / 100 / (1 + WEIGHTS.reduce((s, [item, n]) => s + (ROUNDED.has(item) ? n : 0), 0) / TOTAL);

// A supply crate's strong weapons: of those that fire, the ones that hit hardest (sim/supply-drop.ts)
const STRONG: readonly Item[] = ['mg', 'assault', 'launcher', 'pumpgun'];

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

  /** everything taken lying again, everything put down gone (a round's world reset) */
  reset() {
    for (const s of this.emptied) s.due = 0;
    this.emptied = [];
    this.dropped.length = 0;
  }

  /** put down at (x, y, z): an item fresh (a supply crate's: a weapon with its magazine full) or a weapon out of a
   * player's kit with the rounds it holds (sim/kit.ts take) */
  drop(what: Item | PutDown, x: number, y: number, z: number) {
    const [item, kept] = typeof what === 'string' ? [what, undefined] : [what.item, what.kept && { ...what.kept }];
    this.dropped.push({ id: this.nextId++, x, y, z, top: y, item, roll: 0, share: 1, due: this.clock + DROPPED, ...(kept && { kept }) });
  }

  // a spot holds its item at the density, unless emptied or its floor not found yet
  private holds(s: Spot) { return s.due === 0 && s.roll < this.density * s.share && !Number.isNaN(s.y); }

  // s's floor found, if the ground there is in (true)
  private floor(s: Spot) {
    if (this.w.known && !this.w.known(s.x, s.z)) return false;
    s.y = this.w.floor(s.x, s.z, s.top) ?? s.top - TOP;
    return true;
  }

  // block (bx, bz)'s spots: along the footways through it, every SPACING m, each with its item and roll (by place, so
  // the same map gives the same loot); a gun's rounds a spot of their own beside it, holding with it
  private look(bx: number, bz: number): Spot[] {
    const x0 = bx * BLOCK, z0 = bz * BLOCK, x1 = x0 + BLOCK, z1 = z0 + BLOCK, peds = this.w.peds, out: Spot[] = [];
    const fights = (this.w.fights?.() ?? []).filter((f) => f.x > x0 - FIGHT_R && f.x < x1 + FIGHT_R && f.z > z0 - FIGHT_R && f.z < z1 + FIGHT_R);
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
        const item = pick(hash(e.i * 7919 + s * 1.37)), roll = hash(e.i * 104729 + s * 3.1);
        const share = fights.some((f) => (f.x - pt.x) ** 2 + (f.z - pt.y) ** 2 < FIGHT_R * FIGHT_R) ? SHARE * FIGHT_K : SHARE;
        out.push(this.spot(pt.x, pt.y, pt.z, item, roll, share));
        if (ROUNDED.has(item) && s + ROUNDS_AT < e.L) {
          at(e, s + ROUNDS_AT, 0, pt);
          out.push(this.spot(pt.x, pt.y, pt.z, `ammo:${item}`, roll, share));
        }
      }
    }
    return out;
  }

  // a spot on a footway at (x, z), its line at height y
  private spot(x: number, z: number, y: number, item: Item, roll: number, share: number): Spot {
    const s = { id: this.nextId++, x, y: NaN, z, top: y + TOP, item, roll, share, due: 0 };
    if (!this.floor(s)) this.unfloored.push(s);
    return s;
  }
}
