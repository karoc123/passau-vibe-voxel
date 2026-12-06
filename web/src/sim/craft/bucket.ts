// The fire helicopter's water bucket on its long line: where it hangs, filled where it dips into a river, let go a
// share at a time over a fire (sim/weapons/bucket/). Where it hangs is the host's and every page's alike (its water
// falls from there; the look swings it about there). No three.js, no DOM (tools/core-deps.mjs).
import type { Vec3 } from '../../core/vec';
import type { CraftMotionWorld } from './craft-motion';

/** line: m from the craft's middle down to the bucket's bottom; fill: s dipped from empty to full; dip: m of its
 * bottom under the water's top that fills it; height: m of the bucket (it sinks no deeper than that); side: m it lies
 * beside the craft at most when the line is slack (set down beside the skids, not under them) */
export interface BucketTuning { readonly line: number; readonly fill: number; readonly dip: number; readonly height: number; readonly side: number }

// m/s squared over which the air's drag lays the line back 45° (a heavy bucket trails little at a walk, far at a dash)
const TRAIL = 900;

export class Bucket {
  /** full 1 .. empty 0 */
  load = 0;
  /** the top of what is under it (ground or water) the last step it was in, and whether that was water */
  floor = 0;
  water = false;

  constructor(readonly t: BucketTuning) {}

  /** where its bottom is (out), from a craft at p flying at v turned to h: trailing back on the line as the air takes
   * it, down to what is under it, and with the line slack set down beside the craft. Whether it rests on what is under
   * it (or in the water as deep as it sinks) */
  where(p: Vec3, v: Vec3, h: number, out: Vec3): boolean {
    const t = this.t, sp = Math.hypot(v.x, v.z), a = Math.atan(sp * sp / TRAIL), back = sp > 1e-6 ? -Math.sin(a) * t.line / sp : 0;
    out.x = p.x + v.x * back; out.z = p.z + v.z * back; out.y = p.y - Math.cos(a) * t.line;
    const floor = this.water ? this.floor - t.height : this.floor;
    if (out.y < floor) {
      const slack = Math.min(t.side, floor - out.y);
      out.x += Math.cos(h) * slack; out.z -= Math.sin(h) * slack; out.y = floor;
      return true;
    }
    return false;
  }

  /** dt s on from a craft at p flying at v (h: its heading): filled while dipped deep enough */
  step(p: Vec3, v: Vec3, h: number, dt: number, world: CraftMotionWorld) {
    const at = SCRATCH;
    this.where(p, v, h, at);
    const s = world.surface(at.x, at.z);
    if (s) { this.floor = s.height; this.water = s.water; }
    if (this.dipped(at)) this.load = Math.min(1, this.load + dt / this.t.fill);
  }

  /** whether its bottom at `at` is in the water deep enough to fill */
  dipped(at: Vec3) { return this.water && at.y <= this.floor - this.t.dip + 1e-6; }

  /** a share let go; false: it was empty */
  empty(share: number) {
    if (this.load <= 1e-6) return false;
    this.load = Math.max(0, this.load - share);
    return true;
  }

  save() { return { load: this.load, floor: this.floor, water: this.water }; }
  restore(s: { load: number; floor: number; water: boolean }) { this.load = s.load; this.floor = s.floor; this.water = s.water; }
}

const SCRATCH: Vec3 = { x: 0, y: 0, z: 0 };
