// A supply drop: a transport plane flies a straight line high over a spot, a crate leaves it overhead and comes down
// under a parachute, smoke rises where it lies, its load (sim/loot.ts crateLoad) laid out beside it. All of it follows
// from the few numbers a drop is (its spot, the ground there, the plane's heading, the tick it was called at): the host
// keeps those, the page draws plane and crate from the same numbers between the ticks, nothing sent while it flies.
// No three.js, no DOM (tools/core-deps.mjs).
import type { SupplyDrop } from './contract/snapshot';
import { STEP } from './road-net';

// the plane: its speed (m/s, a transport's slow pass), how far off the spot it comes in and goes out (m: past the
// crafts' send radius, a speck at first), its height over the spot's ground (m: over every roof and the hills round)
const PLANE_V = 70, PLANE_RUN = 1000, PLANE_UP = 140;
// m under the plane's middle the crate leaves it; its fall under the canopy (m/s: a cargo chute's); how long the
// smoke rises once it lies (s: long enough to walk to it from a few streets off)
const UNDER = 3, SINK = 7, SMOKE_S = 120;
// drops under way at once at most (the host's cost of a page's word)
const MOST = 4;

/** s from the call: the crate leaves the plane, it lies on the ground */
const OVER = PLANE_RUN / PLANE_V, LANDS = OVER + (PLANE_UP - UNDER) / SINK;

/** where a drop's parts are at a time: the plane (null: out of its run), the crate (null: still aboard; its y the
 * underside's), whether it hangs under its canopy, whether smoke rises from it */
export interface DropPose {
  plane: { x: number; y: number; z: number } | null;
  crate: { x: number; y: number; z: number } | null;
  hanging: boolean;
  smoke: boolean;
}

/** drop d at ticks (the world's, fractional between two) */
export function dropAt(d: SupplyDrop, ticks: number): DropPose {
  const s = (ticks - d.tick) * STEP, along = s * PLANE_V - PLANE_RUN, top = d.y + PLANE_UP;
  const plane = Math.abs(along) <= PLANE_RUN ? { x: d.x + Math.sin(d.h) * along, y: top, z: d.z + Math.cos(d.h) * along } : null;
  const crate = s >= OVER ? { x: d.x, y: Math.max(d.y, top - UNDER - (s - OVER) * SINK), z: d.z } : null;
  return { plane, crate, hanging: !!crate && s < LANDS, smoke: s >= LANDS && s < LANDS + SMOKE_S };
}

/** the drops a host keeps */
export class SupplyDrops {
  /** the drops under way (replaced, never changed in place: the wire sends it when it is another array) */
  all: readonly SupplyDrop[] = [];
  private next = 1;
  private last = -1;

  /** lies: s a crate lies once down (its load's: the loot's, the host's own) */
  constructor(private readonly lies: number) {}

  /** a plane called over (x, z), the ground there at y, flying heading h (rad), at tick: false, too many under way */
  call(x: number, z: number, y: number, h: number, tick: number) {
    if (this.all.length >= MOST) return false;
    this.all = [...this.all, { id: this.next++, x, y, z, h, tick }];
    return true;
  }

  /** the tick: the drops whose crate came down since the last (each once); those gone taken away */
  update(tick: number): SupplyDrop[] {
    const from = this.last, landed = this.all.filter((d) => { const t = d.tick + LANDS / STEP; return t > from && t <= tick; });
    this.last = tick;
    const gone = (d: SupplyDrop) => (tick - d.tick) * STEP >= LANDS + this.lies;
    if (this.all.some(gone)) this.all = this.all.filter((d) => !gone(d));
    return landed;
  }
}
