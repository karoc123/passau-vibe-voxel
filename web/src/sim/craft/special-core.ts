// The helicopters (the fire helicopter's bucket with it: bucket.ts), the hovercraft, the paraglider, the jetpack and the skateboard as WorldSim steps them (craft-core.ts): their motion
// (craft-motion.ts CraftMotion) at 1/60 s (two a world tick), through their probes (craft-collision.ts
// craftWorld). A landing on foot or on the water (the paraglider's) ends it: it steps no more, and its pilot hears of it
// (events: 'landed', 'splash'). An empty seat: hands off (the helicopter let down onto its skids, flying on meanwhile). Drawn between the
// world's last two ticks (heading, pitch and bank the shorter way: they never roll over). No three.js, no DOM
// (tools/core-deps.mjs).
import { FixedStep } from '../../core/fixed-step';
import { lerpAngle, type Vec3 } from '../../core/vec';
import type { CraftSpot } from '../contract/commands';
import type { CraftStep, SpecialCoreState, SpecialEvent } from '../contract/crafts';
import type { CraftInput } from '../contract/inputs';
import type { CraftCore } from './craft-core';
import { Tank, type TankTuning } from '../tank';
import { Bucket, type BucketTuning } from './bucket';
import { craftWorld, CRAFT_RADIUS } from './craft-collision';
import { CraftMotion, hoverAircraft, type CraftKind, type CraftMotionWorld, type SpecialLaw } from './craft-motion';
import type { VoxelCollision } from './voxel-collision';

export const NO_CRAFT_INPUT: CraftInput = Object.freeze({ turn: 0, drive: 0, lift: 0, side: 0 });
// the load of a helicopter holding itself in the air (of its full climb's)
const HOVER = 0.6;
// the jetpack's load holding its height and letting itself down (of its climb's)
const JET_HOLD = 0.75, JET_LET_DOWN = 0.45;
const LET_DOWN: CraftInput = Object.freeze({ turn: 0, drive: 0, lift: -1, side: 0 });
// (its events, SpecialEvent: contract/crafts.ts)
/** as drawn: the motion's point (the paraglider's: the pilot's middle), its heading, pitch (+: nose up), bank (+: the
 * right side down) */
export interface SpecialDrawn extends Vec3 { h: number; pitch: number; bank: number }

export class SpecialCore implements CraftCore<CraftInput, SpecialEvent, SpecialDrawn, SpecialCoreState> {
  readonly motion: CraftMotion;
  readonly clock = new FixedStep(1 / 60, 6, 0.1);
  readonly reach: { radius: number };
  readonly neutral: CraftInput;
  readonly events: SpecialEvent[] = [];
  readonly tank: Tank;
  /** its water bucket on its line (the fire helicopter's), or null: none */
  readonly bucket: Bucket | null;
  /** what the last step did ('blocked': met a wall; 'loading': waited for a tile) */
  result: CraftStep = 'moving';
  private worlds = new WeakMap<VoxelCollision, CraftMotionWorld>();
  // drawn: where it was at the world tick's start
  private readonly from: SpecialDrawn = { x: 0, y: 0, z: 0, h: 0, pitch: 0, bank: 0 };

  // fuel: its tank's numbers (none: it has none, the paraglider); bucket: its bucket's, if it carries one
  constructor(readonly kind: CraftKind, cfg: SpecialLaw, fuel: TankTuning | null, bucket?: BucketTuning) {
    this.tank = new Tank(fuel);
    this.bucket = bucket ? new Bucket(bucket) : null;
    this.motion = new CraftMotion(kind, cfg);
    this.reach = { radius: CRAFT_RADIUS[kind] };
    this.neutral = hoverAircraft(kind) ? LET_DOWN : NO_CRAFT_INPUT;
  }

  /** the craft's view of the collision (its probes, the surface under it) */
  world(col: VoxelCollision) {
    let w = this.worlds.get(col);
    if (!w) this.worlds.set(col, w = craftWorld(this.kind, col));
    return w;
  }

  /** landed on foot or on the water: it steps no more */
  get ended() { return this.result === 'landed' || this.result === 'splash'; }

  reset(spot: CraftSpot) {
    this.motion.reset({ x: spot.x, y: spot.y ?? 0, z: spot.z }, spot.h, spot.speed ?? 0);
    this.result = 'moving';
    this.keep();
  }

  keep() {
    const m = this.motion, f = this.from;
    f.x = m.p.x; f.y = m.p.y; f.z = m.p.z; f.h = m.heading; f.pitch = m.pitch; f.bank = m.bank;
  }

  step(input: CraftInput, dt: number, col: VoxelCollision) {
    if (this.ended) return false;
    if (this.kind === 'jetpack') return this.worn(input, dt, col);
    if (this.kind === 'skateboard') return this.ridden(input, dt, col);
    if (!this.tank.power) input = this.neutral;
    // (an empty seat is the engine off; a helicopter off its skids works to hold itself up)
    else if (input !== this.neutral) this.tank.burn(Math.max(Math.abs(input.drive), Math.abs(input.side), Math.abs(input.lift), hoverAircraft(this.kind) && !this.motion.grounded ? HOVER : 0), dt);
    this.result = this.motion.step(input, dt, this.world(col), input !== this.neutral);
    const m = this.motion;
    this.bucket?.step(m.p, m.velocity, m.heading, dt, this.world(col));
    if (this.result === 'landed' || this.result === 'splash') { this.events.push(this.result); return false; }
    return this.result !== 'loading';
  }

  // The jetpack's charge goes on its thrust alone (climbing, holding the height, letting down) and comes back on its
  // feet with the thrust off; with none left, or no one wearing it, it falls. Its wearer walks it whatever the charge.
  private worn(input: CraftInput, dt: number, col: VoxelCollision) {
    const m = this.motion, tank = this.tank, thrust = tank.power && input !== this.neutral;
    if (m.lit(input, thrust)) tank.burn(input.lift > 0 ? input.lift : input.lift < 0 ? JET_LET_DOWN : JET_HOLD, dt);
    else if (m.grounded) tank.rest(dt);
    this.result = m.step(input, dt, this.world(col), thrust);
    return this.result !== 'loading';
  }

  // The skateboard has no tank; its rider's input is the board's (none: left alone it rolls to a stop). In the water
  // it ends, as the paraglider does: its rider swims.
  private ridden(input: CraftInput, dt: number, col: VoxelCollision) {
    this.result = this.motion.step(input, dt, this.world(col), input !== this.neutral);
    if (this.result === 'splash') { this.events.push(this.result); return false; }
    return this.result !== 'loading';
  }

  unrest() { if (this.result === 'landed') this.result = 'moving'; }

  // pushed out of a solid thing as far as its probes let it; the speed into it lost, as into a wall (CraftMotion slide)
  meet(n: { x: number; z: number }, depth: number, col: VoxelCollision) {
    if (this.ended) return;
    const m = this.motion, d = { x: n.x * (depth + 1e-3), y: 0, z: n.z * (depth + 1e-3) };
    const hit = this.world(col).sweep(m.p, d, m.heading, m.heading);
    if (hit === 'loading') return;
    const f = hit.hit ? Math.max(0, hit.fraction - 0.002) : 1;
    m.p.x += d.x * f; m.p.z += d.z * f;
    const v = m.velocity, vn = v.x * n.x + v.z * n.z;
    if (vn < 0) { v.x -= vn * n.x; v.z -= vn * n.z; }
  }

  // (the helicopters on skids alone: a skid's step onto a deck; the hovercraft and the paraglider meet a deck as a wall)
  stand(rise: number) {
    if ((this.kind !== 'helicopter' && this.kind !== 'fireHelicopter') || this.ended) return false;
    const m = this.motion;
    m.p.y += rise;
    if (m.velocity.y < 0) m.velocity.y = 0;
    m.grounded = true;
    return true;
  }

  carry(d: Vec3, dh: number) {
    const m = this.motion;
    m.p.x += d.x; m.p.y += d.y; m.p.z += d.z;
    m.heading += dh;
  }

  save(): SpecialCoreState {
    return { motion: this.motion.save(), result: this.result, from: { ...this.from }, ...this.tank.save(), ...(this.bucket && { bucket: this.bucket.save() }) };
  }
  load(s: SpecialCoreState) {
    this.motion.restore(s.motion);
    if (this.bucket && s.bucket) this.bucket.restore(s.bucket);
    this.result = s.result;
    this.tank.load(s);
    Object.assign(this.from, s.from);
  }

  get pose() { const { p, heading } = this.motion; return { x: p.x, y: p.y, z: p.z, h: heading }; }
  get velocity() { return this.motion.velocity; }
  drawn(alpha: number): SpecialDrawn {
    const m = this.motion, a = this.from, t = Math.min(1, Math.max(0, alpha)), l = (u: number, v: number) => u + (v - u) * t;
    return { x: l(a.x, m.p.x), y: l(a.y, m.p.y), z: l(a.z, m.p.z), h: lerpAngle(a.h, m.heading, t), pitch: lerpAngle(a.pitch, m.pitch, t),
      bank: lerpAngle(a.bank, m.bank, t) };
  }
}
