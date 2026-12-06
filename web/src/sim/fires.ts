// Fires: a fire burns at a point until a stream of water has been on it for OUT_S s, one on a wreck also until the
// wreck goes; what stands in it is harmed. It does not spread. No three.js, no DOM (tools/core-deps.mjs).
import type { Vec3 } from '../core/vec';
import type { FireWire } from './contract/snapshot';
import { lifeKey } from './health';
import type { Body } from './weapons/weapon';

/** m round its point (on the map) a fire reaches a body's box */
export const FIRE_R = 1.4;
/** s of a stream on a fire that put it out (the water cannon: a few seconds) */
export const OUT_S = 3;
/** points a second a fire takes off one standing in it, checked every HARM_S s (a few times a second: its cost) */
export const FIRE_POINTS = 12, HARM_S = 0.25;
// m from a fire a stream's end still wets it (on the ground beside it, on the wreck it burns on)
const WET_R = 3;
// m over its point a fire reaches (one standing on a wreck is in it, one on the floor above is not)
const UP = 2.5;
// fires burning at once at most: a control's word bounded (the pages draw the nearest ones only)
const MOST = 60;

type Wreck = { kind: 'car' | 'craft'; id: number };

export interface Fire {
  readonly id: number;
  x: number; y: number; z: number;
  /** the wreck it burns on, or null: on the ground */
  readonly on: Wreck | null;
  /** s of stream on it so far */
  wet: number;
}

export class Fires {
  readonly all = new Map<number, Fire>();
  private next = 1;
  private checked = -Infinity;

  /** a fire at `at` (on: the wreck it burns on, followed); null: MOST burn already */
  light(at: Vec3, on: Wreck | null = null): Fire | null {
    if (this.all.size >= MOST) return null;
    const f: Fire = { id: this.next++, x: at.x, y: at.y, z: at.z, on, wet: 0 };
    this.all.set(f.id, f);
    return f;
  }

  /** a stream of s s ending at `at` (r: m round it it spreads, a stream's own by default): the fires it wets, those
   * wet for OUT_S put out. Whether it met a fire */
  wet(at: Vec3, s: number, r = WET_R) {
    let met = false;
    for (const f of this.all.values()) {
      if (Math.hypot(at.x - f.x, at.y - f.y, at.z - f.z) > r) continue;
      met = true;
      f.wet += s;
      if (f.wet >= OUT_S - 1e-9) this.all.delete(f.id);
    }
    return met;
  }

  /** at clock (s), every HARM_S: each fire on a wreck moved to where the wreck is (place; null: gone, out with it),
   * then harm told each fire's points for those standing in it. Returns whether it checked */
  burn(clock: number, place: (on: Wreck) => Vec3 | null, harm: (f: Fire, points: number) => void) {
    if (clock - this.checked < HARM_S - 1e-9) return false;
    this.checked = clock;
    for (const f of this.all.values()) {
      if (f.on) {
        const p = place(f.on);
        if (!p) { this.all.delete(f.id); continue; }
        f.x = p.x; f.y = p.y; f.z = p.z;
      }
      harm(f, FIRE_POINTS * HARM_S);
    }
    return true;
  }

  /** the fires within r m of (x, z), by id, as a snapshot carries them */
  wire(x: number, z: number, r: number): FireWire[] {
    const out: FireWire[] = [];
    for (const f of this.all.values()) {
      if (Math.hypot(f.x - x, f.z - z) > r) continue;
      const w: FireWire = [f.id, Math.round(f.x * 10), Math.round(f.y * 10), Math.round(f.z * 10)];
      if (f.on) w.push(lifeKey(f.on));
      out.push(w);
    }
    return out;
  }
}

/** whether body b stands in fire f: its box within FIRE_R of the fire's point on the map, its foot from a little under
 * the point to UP over it */
export function inFire(f: Fire, b: Body) {
  const s = Math.sin(b.h), c = Math.cos(b.h), px = f.x - b.x, pz = f.z - b.z;
  const du = Math.max(0, Math.abs(px * s + pz * c) - b.l), dv = Math.max(0, Math.abs(px * c - pz * s) - b.r);
  return Math.hypot(du, dv) < FIRE_R && b.y > f.y - 1 && b.y < f.y + UP;
}
