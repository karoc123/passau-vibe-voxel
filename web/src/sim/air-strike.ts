// Air strikes: a marked circle WARN_S s ahead, then bombs falling in it one after another. Who stands in the circle is
// in reach of every bomb; the bombs fall nearer its middle so its rim is a fair warning. No three.js, no DOM
// (tools/core-deps.mjs).
import type { Vec3 } from '../core/vec';
import type { StrikeWire } from './contract/snapshot';
import type { Burst } from './enemies/enemy';

/** s from the call to the first bomb: time to run out of the circle */
export const WARN_S = 5;
/** m: the marked circle's radius */
export const STRIKE_R = 10;
// bombs a strike drops, s between two
const BOMBS = 3, APART_S = 0.4;
// m from the middle a bomb falls at most: with BOMB.reach, every one reaches the whole circle
const SPREAD = 5;
/** a bomb's blast: deadly at its point, still felt at the circle's far rim */
export const BOMB: Burst = { points: 200, reach: STRIKE_R + SPREAD + 1, crater: 3.5 };
/** the bomber plane's bomb's (sim/weapons/bomb/): twice the strike's harm over its reach, a larger crater (owner
 * 2026-12-04: a bomb run is flown and aimed, the strike's circle is a warning) */
export const BOMBER_BOMB: Burst = { points: 2 * BOMB.points, reach: BOMB.reach, crater: 5 };
// strikes under way at once at most: a control's word bounded
const MOST = 8;

export interface Strike {
  readonly id: number;
  readonly x: number; readonly y: number; readonly z: number;
  /** clock (s) the first bomb falls */
  readonly at: number;
  /** the bombs still to fall, in order: where on the map */
  readonly bombs: { x: number; z: number }[];
}

export class AirStrikes {
  readonly all = new Map<number, Strike>();
  private next = 1;

  /** a strike called on the circle round `at` at clock now; null: MOST under way already */
  call(at: Vec3, now: number, rnd: () => number): Strike | null {
    if (this.all.size >= MOST) return null;
    const bombs = Array.from({ length: BOMBS }, () => {
      const a = rnd() * 2 * Math.PI, r = SPREAD * Math.sqrt(rnd());
      return { x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r };
    });
    const s: Strike = { id: this.next++, x: at.x, y: at.y, z: at.z, at: now + WARN_S, bombs };
    this.all.set(s.id, s);
    return s;
  }

  /** the bombs due by clock now, each once; a strike whose last has fallen is over */
  fall(now: number): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    for (const s of this.all.values()) {
      const dropped = BOMBS - s.bombs.length;
      for (let i = dropped; i < BOMBS && now >= s.at + i * APART_S - 1e-9; i++) out.push(s.bombs.shift()!);
      if (!s.bombs.length) this.all.delete(s.id);
    }
    return out;
  }

  /** the strikes within r m of (x, z), as a snapshot carries them */
  wire(x: number, z: number, r: number): StrikeWire[] {
    const out: StrikeWire[] = [];
    for (const s of this.all.values()) {
      if (Math.hypot(s.x - x, s.z - z) <= r) out.push([s.id, Math.round(s.x * 10), Math.round(s.y * 10), Math.round(s.z * 10), STRIKE_R * 10]);
    }
    return out;
  }
}
