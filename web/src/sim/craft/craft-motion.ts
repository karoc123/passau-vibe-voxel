import { frozen } from '../../core/frozen';
import { copy, set, vec3, type Vec3 } from '../../core/vec';
import type { CraftMotionState, CraftStep } from '../contract/crafts';
import type { CraftInput } from '../contract/inputs';
import type { Sweep } from './sweep';
import { HOOK, reelTo } from '../hook';

type HoverAircraft = 'helicopter' | 'fireHelicopter' | 'gunship' | 'airship';
export type CraftKind = 'hovercraft' | HoverAircraft | 'paraglider' | 'jetpack' | 'wingsuit';
/** Whether the craft has powered steering and height control from a standstill. */
export const hoverAircraft = (kind: CraftKind): kind is HoverAircraft => kind === 'helicopter' || kind === 'fireHelicopter' || kind === 'gunship' ||
  kind === 'airship';
/** whether its pilot works its height (Space/Shift, the right stick up and down): a thumb on each stick, none left
 * for the camera's */
export const liftControl = (kind: CraftKind) => hoverAircraft(kind) || kind === 'jetpack';
// (its input, CraftInput: contract/inputs.ts)
export interface CraftMotionWorld {
  /** the ground's top (or the water's) at x, z; under: or that of the highest solid thing ending at or below it */
  surface(x: number, z: number, under?: number): { height: number; water: boolean } | null;
  sweep(p: Vec3, d: Vec3, fromHeading: number, toHeading: number): Sweep;
  landing(p: Vec3): Sweep;
}
// (what a step did, CraftStep: contract/crafts.ts)

// How much larger the helicopter is drawn and probed than the box measures it is written in: at 1x it read as a toy
// beside the cars, the bus and the houses (as a light twin, H135/H145 class: 12 m rotor, 10 m fuselage with the tail,
// the hub 3.7 m up). The hovercraft is written in metres (a 20-seat passenger craft, 12.8 x 5.8 m on its skirt, fit
// for the rivers and the wider streets). The motion's laws (m/s, m/s²) stay as they are.
export const CRAFT_SCALE = frozen({ helicopter: 1.2, paraglider: 1 });
// The origin over the surface, the skirt's foot. Its probes' undersides are 0.8 m below the origin: at 2 m the cushion
// passes over a voxel of kerb, wall or rubble anywhere under the skirt (owner 2026-11-30: at 1 m it cleared 0.2 m and
// stopped at every block not dead ahead).
export const HOVER_HEIGHT = 2.0;
export const GLIDER_HEIGHT = 0.48;
/** the jetpack's and the wingsuit's: the motion's point over its wearer's soles (the middle of a figure, sim/figure.ts) */
export const JET_HEIGHT = 0.7;
export const AIRSHIP_SIZE = frozen({
  gondolaHalfWidth: 1.24, gondolaHalfLength: 2.75, gondolaBottom: -1.05, gondolaTop: 1.12,
  envelopeCenter: 4.65, envelopeRadius: 3.10, envelopeHalfLength: 8.00,
});
// what the hovercraft climbs: a step of two voxels under its middle or its bow; higher is a wall. It rises RISE m/s
// from as far ahead as that takes at its speed, so a step is a ramp and not a jump of the whole hull in one frame.
const HOVER_STEP = 2.15, RISE = 6;
// how deep the jetpack's wearer floats in the water (m of the soles under its top: a swimmer's)
const JET_WADE = 0.9;
// the jetpack's flame (throttle) over which it is lit: lit by thrust up, it stays lit in the air until the feet are
// down or the charge is out (walked off a roof unlit, its wearer falls and is not held there)
const JET_LIT = 0.1;
// the wingsuit's climb (rad over the level) past which its lift falls away, gone STALL_SPAN further on: a flare's swoop
// ends in a fall that gathers speed again, never a loop
const STALL = 0.45, STALL_SPAN = 0.4;
const G = 9.81;

// Arcade laws, not simulators: each craft has momentum, and what it does when the controls are let go is the calm
// thing (the helicopter hovers, the hovercraft glides on, the glider flies straight). The numbers are each craft's
// package's (Tuning.crafts); read-only.
/** a hover aircraft's: yaw rad/s at full pedal, yawResponse /s the yaw rate follows it; accel, backAccel, sideAccel
 * m/s² from the stick (forward, back, sideways); drag /s (top speed accel / drag); hoverBrake /s more with the stick
 * let go (its pilot settles it into a hover; with no one in the seat it flies on); sideDamp /s speed across the nose
 * decays (the tail fin, so turns at speed follow the nose); climb, sink m/s, liftResponse /s; drawn: the disc tilts
 * with the stick's thrust (tilt, a share of atan(a/g)), at most maxTilt rad */
export interface HoverLaw {
  readonly yaw: number; readonly yawResponse: number; readonly accel: number; readonly backAccel: number; readonly sideAccel: number;
  readonly drag: number; readonly hoverBrake: number; readonly sideDamp: number; readonly climb: number; readonly sink: number;
  readonly liftResponse: number; readonly tilt: number; readonly maxTilt: number;
}
/** the hovercraft's: yaw, yawResponse as a hover aircraft's; thrust, reverse m/s² (the fans' louvres turned back);
 * drag, landDrag /s on water and on land; grip /s the skirt holds sideways */
export interface HovercraftLaw {
  readonly yaw: number; readonly yawResponse: number; readonly thrust: number; readonly reverse: number; readonly drag: number;
  readonly landDrag: number; readonly grip: number;
}
/** the paraglider's: yaw, yawResponse; trim m/s hands up, bar what the speed bar (W) adds, brake what braking (S) takes
 * off; sink, barSink, brakeSink, turnSink m/s down so; response /s the speed follows */
export interface GliderLaw {
  readonly yaw: number; readonly yawResponse: number; readonly trim: number; readonly bar: number; readonly brake: number;
  readonly sink: number; readonly barSink: number; readonly brakeSink: number; readonly turnSink: number; readonly response: number;
}
/** the jetpack's: yaw, yawResponse; on its feet: walk m/s, walkResponse /s the pace follows, step m climbed in a
 * stride (a kerb, a block: the walker's); in the air: accel m/s² from the stick, drag /s (top speed accel / drag); with
 * charge: climb, sink m/s, liftResponse /s, the height held with the stick let go; without: gravity m/s² (the
 * walker's, so a fall harms as one on foot does) to terminal m/s */
export interface JetpackLaw {
  readonly yaw: number; readonly yawResponse: number; readonly walk: number; readonly walkResponse: number; readonly step: number;
  readonly accel: number; readonly drag: number; readonly climb: number; readonly sink: number; readonly liftResponse: number;
  readonly gravity: number; readonly terminal: number;
}
/** the wingsuit's: yaw, yawResponse, walk, walkResponse, step on its feet as the jetpack's; jump m/s up and leap m/s
 * on ahead off them (Space); in the air: airYaw rad/s, lift and drag the share of V² (/m) across the way flown and
 * against it (trim speed sqrt(g / hypot(lift, drag)), glide lift / drag); diving (W) takes dive of the lift and
 * diveDrag of the drag off, flaring (S) adds flare and flareDrag, a turn turnDrag; skid m/s² a landing's speed is lost
 * at on its feet; terminal m/s */
export interface WingsuitLaw {
  readonly yaw: number; readonly yawResponse: number; readonly walk: number; readonly walkResponse: number; readonly step: number;
  readonly jump: number; readonly leap: number; readonly airYaw: number; readonly lift: number; readonly drag: number;
  readonly dive: number; readonly diveDrag: number; readonly flare: number; readonly flareDrag: number; readonly turnDrag: number;
  readonly skid: number; readonly terminal: number;
  /** the pull out of a fall: the way turned up at least `pull` rad/s while steeper than `path` (rad down), unless
   * diving, from `pullFrom` m/s */
  readonly pull: number; readonly path: number; readonly pullFrom: number;
}
interface Laws { helicopter: HoverLaw; fireHelicopter: HoverLaw; gunship: HoverLaw; airship: HoverLaw; hovercraft: HovercraftLaw; paraglider: GliderLaw; jetpack: JetpackLaw; wingsuit: WingsuitLaw }
/** one kind's numbers */
export type SpecialLaw<K extends CraftKind = CraftKind> = Laws[K];

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const follow = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt));
const AXIS = ['x', 'y', 'z'] as const;

/** The three craft share the fixed-step pose and the voxel contacts, each with its own motion law. */
export class CraftMotion {
  readonly p = vec3();
  readonly velocity = vec3();
  heading = 0;
  yaw = 0; // rad/s, + turning right (the heading falls)
  bank = 0; // drawn: + the right side down
  pitch = 0; // drawn: + the nose up
  grounded = false; // a helicopter on its skids
  throttle = 0; // drawn: the hovercraft's fans, the jetpack's flame, the thrust asked (0..1, either way) eased
  private readonly delta = vec3();
  private readonly raised = vec3();

  // cfg: its kind's numbers
  constructor(readonly kind: CraftKind, readonly cfg: SpecialLaw) {}

  get speed() { return Math.hypot(this.velocity.x, this.velocity.z); }

  /** its state on the wire (contract/crafts.ts); not: delta, raised (the steps') */
  save(): CraftMotionState {
    const { heading, yaw, bank, pitch, grounded, throttle } = this;
    return { p: { ...this.p }, velocity: { ...this.velocity }, heading, yaw, bank, pitch, grounded, throttle };
  }

  restore(s: CraftMotionState) {
    copy(this.p, s.p); copy(this.velocity, s.velocity);
    this.heading = s.heading; this.yaw = s.yaw; this.bank = s.bank; this.pitch = s.pitch; this.grounded = s.grounded;
    this.throttle = s.throttle;
  }

  reset(p: Vec3, heading: number, speed = 0) {
    set(this.p, p.x, p.y, p.z);
    this.heading = heading;
    this.yaw = this.bank = this.pitch = this.throttle = 0;
    this.grounded = false;
    set(this.velocity, Math.sin(heading) * speed, 0, Math.cos(heading) * speed);
  }

  // flown: someone is at the controls (false: an empty seat's hands off, or no power; the jetpack's: no thrust)
  step(input: CraftInput, dt: number, world: CraftMotionWorld, flown = true): CraftStep {
    if (hoverAircraft(this.kind)) return this.hoverFlight(this.cfg as HoverLaw, input, dt, world, flown);
    if (this.kind === 'hovercraft') return this.hovercraft(input, dt, world);
    if (this.kind === 'jetpack') return this.jetpack(input, dt, world, flown);
    if (this.kind === 'wingsuit') return this.wingsuit(input, dt, world, flown);
    return this.paraglider(input, dt, world);
  }

  // Turn in place first: a turn that would swing the hull, rotor or wing into a wall is not taken.
  private turn(target: number, response: number, dt: number, world: CraftMotionWorld): 'loading' | void {
    this.yaw = follow(this.yaw, target, response, dt);
    const h = this.heading - this.yaw * dt;
    if (h === this.heading) return;
    const hit = world.sweep(this.p, set(this.delta, 0, 0, 0), this.heading, h);
    if (hit === 'loading') return hit;
    if (hit.hit) this.yaw = 0;
    else this.heading = h;
  }

  // Move p by v dt, sliding along what it meets (a pass per axis met). The velocity loses what went into a face.
  // Returns the signed axes met, or 'loading'.
  private slide(world: CraftMotionWorld, dt: number, from: Vec3 = this.p): number[] | 'loading' {
    const v = this.velocity, d = set(this.delta, v.x * dt, v.y * dt, v.z * dt), met: number[] = [];
    if (from !== this.p) set(this.p, from.x, from.y, from.z);
    for (let pass = 0; pass < 3 && (d.x || d.y || d.z); pass++) {
      const hit = world.sweep(this.p, d, this.heading, this.heading);
      if (hit === 'loading') return hit;
      const f = hit.hit ? Math.max(0, hit.fraction - 0.002) : 1;
      set(this.p, this.p.x + d.x * f, this.p.y + d.y * f, this.p.z + d.z * f);
      if (!hit.hit) break;
      met.push(hit.axis);
      const k = AXIS[Math.abs(hit.axis) - 1];
      set(d, d.x * (1 - f), d.y * (1 - f), d.z * (1 - f));
      d[k] = 0;
      v[k] = 0;
    }
    return met;
  }

  private hoverFlight(H: HoverLaw, input: CraftInput, dt: number, world: CraftMotionWorld, flown: boolean): CraftStep {
    const v = this.velocity;
    const onSkids = this.grounded && input.lift <= 0;
    if (this.turn(onSkids ? 0 : input.turn * H.yaw, H.yawResponse, dt, world) === 'loading') return 'loading';
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    // the speed along the nose and across it (to the right: -cos, +sin)
    let vf = v.x * s + v.z * c, vr = -v.x * c + v.z * s;
    // (the hover is its pilot's: left in the air it keeps the speed it had and loses it to the drag alone as it
    // sinks, owner 2026-11-29, where a brake stood it still over the one who had just got out)
    const idle = flown && Math.abs(input.drive) < 0.05 && Math.abs(input.side) < 0.05;
    let tf = 0, tr = 0;
    if (onSkids) vf = vr = 0;
    else {
      tf = input.drive * (input.drive < 0 ? H.backAccel : H.accel) - (idle ? H.hoverBrake * vf : 0);
      tr = input.side * H.sideAccel - (idle ? H.hoverBrake * vr : 0);
      vf += (tf - H.drag * vf) * dt;
      vr += (tr - (H.drag + H.sideDamp) * vr) * dt;
    }
    set(v, vf * s - vr * c, v.y, vf * c + vr * s);
    // the collective: climb and sink at set rates, hold the height with it let go; on the skids it presses down
    v.y = onSkids ? -1 : follow(v.y, input.lift * (input.lift > 0 ? H.climb : H.sink), H.liftResponse, dt);
    const met = this.slide(world, dt);
    if (met === 'loading') return met;
    this.grounded = met.includes(2);
    if (this.grounded) v.y = 0;
    // drawn: the disc leans with the thrust the stick asks for (nose down to speed up, up to flare), and banks into
    // a turn as much as the turn at this speed needs
    const lean = (a: number) => Math.max(-H.maxTilt, Math.min(H.maxTilt, H.tilt * Math.atan(a / G)));
    this.pitch = follow(this.pitch, onSkids ? 0 : -lean(tf), 3, dt);
    this.bank = follow(this.bank, onSkids ? 0 : lean(tr + this.yaw * vf), 3, dt);
    return met.some((a) => Math.abs(a) !== 2) ? 'blocked' : 'moving';
  }

  private hovercraft(input: CraftInput, dt: number, world: CraftMotionWorld): CraftStep {
    const V = this.cfg as HovercraftLaw, v = this.velocity;
    if (this.turn(input.turn * V.yaw, V.yawResponse, dt, world) === 'loading') return 'loading';
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    const under = world.surface(this.p.x, this.p.z);
    if (!under) return 'loading';
    const drag = under.water ? V.drag : V.landDrag;
    let vf = v.x * s + v.z * c, vr = -v.x * c + v.z * s;
    // backwards: the louvres brake hard while it still goes forward, then back it slowly (7 m/s)
    const tf = input.drive * (input.drive >= 0 ? V.thrust : vf > 1 ? V.reverse : 0.4 * V.reverse);
    vf += (tf - drag * vf) * dt;
    vr -= (drag + V.grip) * vr * dt;
    set(v, vf * s - vr * c, 0, vf * c + vr * s);

    // The skirt follows land and water. Raise it before crossing a small step, with an upward sweep for headroom.
    const dx = v.x * dt, dz = v.z * dt;
    const reach = Math.sign(vf) * 6.9; // the skirt's end (the probes', CRAFT_RADIUS) and a little
    // (what it rides on: the ground and whatever solid ends within a step of its foot, a kerb, a low wall, rubble)
    const within = this.p.y - HOVER_HEIGHT + HOVER_STEP;
    const ahead = world.surface(this.p.x + dx + s * reach, this.p.z + dz + c * reach, within);
    const next = world.surface(this.p.x + dx, this.p.z + dz, within);
    const far = reach + vf * HOVER_STEP / RISE, lead = world.surface(this.p.x + dx + s * far, this.p.z + dz + c * far, within);
    if (!ahead || !next || !lead) return 'loading';
    // (ground it cannot climb is a wall: no rising in front of a cliff)
    const top = (h: number) => (h <= next.height + HOVER_STEP ? h : next.height);
    // (and what is under the hull's length: over a wall shorter than the hull it would sink between its bow and its
    // middle and be thrown up again)
    let high = Math.max(next.height, top(ahead.height));
    for (let a = -6; a <= 6; a++) {
      const q = a ? world.surface(this.p.x + dx + s * a, this.p.z + dz + c * a, within) : next;
      if (!q) return 'loading';
      high = Math.max(high, top(q.height));
    }
    const floor = high + HOVER_HEIGHT - this.p.y;
    const rise = Math.max(floor, Math.min(Math.max(floor, top(lead.height) + HOVER_HEIGHT - this.p.y), RISE * dt));
    let start: Vec3 = this.p, drop = 0;
    if (rise > 0 && rise <= HOVER_STEP) {
      const lift = world.sweep(this.p, set(this.raised, 0, rise, 0), this.heading, this.heading);
      if (lift === 'loading') return lift;
      start = set(this.raised, this.p.x, this.p.y + rise * (lift.hit ? Math.max(0, lift.fraction - 0.01) : 1), this.p.z);
    } else if (rise < 0) drop = Math.max(rise, -5 * dt);
    const met = this.slide(world, dt, start);
    if (met === 'loading') return met;
    // The trailing skirt can still overlap the bank when the centre reaches water. Lower only as far as the full
    // skirt permits at its new position.
    if (drop < 0) {
      const down = world.sweep(this.p, set(this.delta, 0, drop, 0), this.heading, this.heading);
      if (down === 'loading') return down;
      this.p.y += drop * (down.hit ? Math.max(0, down.fraction - 0.01) : 1);
    }
    // drawn: the bow lifts under thrust, the hull leans out of a turn, the fans follow the throttle
    this.throttle = follow(this.throttle, Math.abs(input.drive), 2.5, dt);
    this.pitch = follow(this.pitch, 0.035 * Math.max(0, tf / V.thrust) - 0.02 * Math.max(0, -input.drive), 3, dt);
    this.bank = follow(this.bank, -0.12 * Math.max(-1, Math.min(1, this.yaw * vf / 20)), 3, dt);
    return met.some((a) => Math.abs(a) !== 2) ? 'blocked' : 'moving';
  }

  private paraglider(input: CraftInput, dt: number, world: CraftMotionWorld): CraftStep {
    const P = this.cfg as GliderLaw, v = this.velocity, reel = reelTo(this.p, input.hook);
    // on the hook's line the wing swings round to where it is pulled: let go, it glides on that way with the speed
    // gained (a steep line's climb carries it up before the sink is back)
    const off = reel && Math.hypot(reel.x, reel.z) > 0.2 ? Math.atan2(reel.x, reel.z) - this.heading : 0;
    const swing = Math.max(-HOOK.swing, Math.min(HOOK.swing, -3 * Math.atan2(Math.sin(off), Math.cos(off))));
    if (this.turn(reel ? swing : input.turn * P.yaw, reel ? HOOK.pull * 2 : P.yawResponse, dt, world) === 'loading') return 'loading';
    const bar = Math.max(0, input.drive), brake = Math.max(0, -input.drive);
    if (reel) set(v, follow(v.x, reel.x * HOOK.glide, HOOK.pull, dt), follow(v.y, reel.y * HOOK.glide, HOOK.pull, dt), follow(v.z, reel.z * HOOK.glide, HOOK.pull, dt));
    else {
      const speed = P.trim + P.bar * bar - P.brake * brake;
      const sink = P.sink + P.barSink * bar + P.brakeSink * brake + P.turnSink * Math.abs(input.turn);
      // the wing flies where it points: the speed turns with the heading, its size follows the bar and the brakes
      const now = Math.max(0, follow(Math.hypot(v.x, v.z), speed, P.response, dt));
      set(v, Math.sin(this.heading) * now, follow(v.y, -sink, P.response, dt), Math.cos(this.heading) * now);
    }
    const met = this.slide(world, dt);
    if (met === 'loading') return met;
    const { x, y, z } = this.p;
    const ground = world.surface(x, z);
    if (!ground) return 'loading';
    if (ground.water && y <= ground.height + GLIDER_HEIGHT) {
      set(this.p, x, ground.height + GLIDER_HEIGHT, z);
      return 'splash';
    }
    if (met.includes(2)) {
      // A wing or boot can touch a ledge before the pilot is over it: land only with support under the pilot.
      const below = world.landing(this.p);
      if (below === 'loading') return below;
      if (below.hit && below.axis === 2) return 'landed';
    }
    // drawn: the pilot swings into a turn, forward on the bar and back on the brakes
    this.bank = follow(this.bank, 0.4 * input.turn, 3, dt);
    this.pitch = follow(this.pitch, -0.35 * bar + 0.13 * brake, 3, dt);
    return met.some((a) => Math.abs(a) !== 2) ? 'blocked' : 'moving';
  }

  /** the jetpack's thrust working (thrust: someone wears it with charge left): lifting off, or lit in the air */
  lit(input: CraftInput, thrust: boolean) { return thrust && (input.lift > 0 || (!this.grounded && this.throttle > JET_LIT)); }

  // Worn: on its feet it walks (up a kerb or a block as a walker does) and rests; Space lifts it off, and in the air
  // its thrust holds the height with the stick let go (Shift: down at a landing's pace) while the charge lasts.
  // Unlit (no charge, no one wearing it, or walked off a roof) it falls as a body does. On the water it floats its wearer.
  private jetpack(input: CraftInput, dt: number, world: CraftMotionWorld, thrust: boolean): CraftStep {
    const J = this.cfg as JetpackLaw, v = this.velocity, p = this.p;
    const under = world.surface(p.x, p.z);
    if (!under) return 'loading';
    const float = under.height - JET_WADE + JET_HEIGHT, wet = under.water && p.y <= float + 0.05;
    const lit = this.lit(input, thrust), standing = (this.grounded || wet) && !(lit && input.lift > 0);
    // (on its feet each step starts a hair over where it stood and presses down again: resting on the floor its probe
    // may sit a rounding's width in it (the wire's numbers too), and a sweep out of that met the floor every way,
    // holding it there, lift-off and turn too)
    if (this.grounded && !wet) p.y += 0.01;
    if (this.turn(input.turn * J.yaw, J.yawResponse, dt, world) === 'loading') return 'loading';
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    let vf = v.x * s + v.z * c, vr = -v.x * c + v.z * s;
    if (standing) { vf = follow(vf, input.drive * J.walk, J.walkResponse, dt); vr = follow(vr, input.side * J.walk, J.walkResponse, dt); }
    else { vf += (input.drive * J.accel - J.drag * vf) * dt; vr += (input.side * J.accel - J.drag * vr) * dt; }
    set(v, vf * s - vr * c, v.y, vf * c + vr * s);
    // (afloat: drawn up to the float line and a fall into the water braked over a metre or two, as a swimmer's)
    if (wet && (standing || v.y < 0)) v.y = follow(v.y, Math.max(standing ? 0 : v.y, (float - p.y) * 4), 8, dt);
    else if (standing) v.y = -1;
    else if (lit) v.y = follow(v.y, input.lift * (input.lift > 0 ? J.climb : J.sink), J.liftResponse, dt);
    else v.y = Math.max(-J.terminal, v.y - J.gravity * dt);
    const met = this.stride(world, dt, standing && !wet, J.step);
    if (met === 'loading') return met;
    this.grounded = met.includes(2) || wet;
    if (met.includes(2)) v.y = Math.max(0, v.y);
    // drawn: the flame follows the thrust it works at (full climbing, less holding, least letting down); the wearer
    // leans into the stick in the air
    const work = !lit || standing ? 0 : input.lift > 0 ? 0.4 + 0.6 * input.lift : input.lift < 0 ? 0.3 : 0.55;
    this.throttle = follow(this.throttle, work, 8, dt);
    this.pitch = follow(this.pitch, standing ? 0 : -0.25 * input.drive, 4, dt);
    this.bank = follow(this.bank, standing ? 0 : 0.2 * input.side + 0.15 * input.turn, 4, dt);
    return met.some((a) => Math.abs(a) !== 2) ? 'blocked' : 'moving';
  }

  // Moved on its feet or in the air (slide). A kerb or a block in its way on its feet (feet): stepped up onto, step m
  // at most, if the stride goes further from up there and ends on something (else the stride along the floor stands)
  private stride(world: CraftMotionWorld, dt: number, feet: boolean, step: number): number[] | 'loading' {
    const v = this.velocity, p = this.p;
    const x0 = p.x, y0 = p.y, z0 = p.z, vx = v.x, vz = v.z;
    let met = this.slide(world, dt);
    if (met === 'loading') return met;
    if (feet && met.some((a) => Math.abs(a) !== 2)) {
      const fx = p.x, fy = p.y, fz = p.z, fvx = v.x, fvy = v.y, fvz = v.z, flat = met;
      const up = world.sweep(set(this.raised, x0, y0, z0), set(this.delta, 0, step, 0), this.heading, this.heading);
      if (up === 'loading') return up;
      const rise = step * (up.hit ? Math.max(0, up.fraction - 0.01) : 1);
      set(v, vx, 0, vz);
      const high = this.slide(world, dt, set(this.raised, x0, y0 + rise, z0));
      if (high === 'loading') return high;
      const down = world.sweep(p, set(this.delta, 0, -rise, 0), this.heading, this.heading);
      if (down === 'loading') return down;
      p.y -= rise * (down.hit ? Math.max(0, down.fraction - 0.002) : 1);
      if (down.hit && Math.hypot(p.x - x0, p.z - z0) > Math.hypot(fx - x0, fz - z0) + 1e-4) met = [...high.filter((a) => Math.abs(a) !== 2), 2];
      else { set(p, fx, fy, fz); set(v, fvx, fvy, fvz); met = flat; }
    }
    return met;
  }

  // Worn as the jetpack is, with no thrust: on its feet it walks, and Space jumps (a step off an edge with a run-up);
  // in the air its wings carry it at a lift and a drag that grow with the square of the speed, so a fall turns into
  // speed ahead and the speed into a glide, flying where it points (the speed across turned with the heading, as the
  // paraglider's). W dives (faster, steeper), S flares (a swoop up out of the speed, then the fall again). Down on its
  // feet the speed flown in is lost at a skid's pace over the roof or the street; what meets a wall loses it at once,
  // as a crash (the host's). On the water it floats its wearer.
  private wingsuit(input: CraftInput, dt: number, world: CraftMotionWorld, worn: boolean): CraftStep {
    const W = this.cfg as WingsuitLaw, v = this.velocity, p = this.p;
    const under = world.surface(p.x, p.z);
    if (!under) return 'loading';
    const float = under.height - JET_WADE + JET_HEIGHT, wet = under.water && p.y <= float + 0.05;
    const jump = worn && this.grounded && !wet && input.lift > 0, standing = (this.grounded || wet) && !jump;
    // (a hair over where it stood: the jetpack's)
    if (this.grounded && !wet) p.y += 0.01;
    if (this.turn(input.turn * (standing ? W.yaw : W.airYaw), W.yawResponse, dt, world) === 'loading') return 'loading';
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    let vf = v.x * s + v.z * c, vr = -v.x * c + v.z * s;
    const pace = Math.hypot(vf, vr), dive = Math.max(0, input.drive), flare = Math.max(0, -input.drive);
    if (standing) {
      // (a landing's speed skids out down to the walk's, then the legs have it)
      if (pace > W.walk + 0.5) { const k = Math.max(0, 1 - W.skid * dt / pace); vf *= k; vr *= k; }
      else { vf = follow(vf, input.drive * W.walk, W.walkResponse, dt); vr = follow(vr, input.side * W.walk, W.walkResponse, dt); }
      v.y = wet ? follow(v.y, Math.max(0, (float - p.y) * 4), 8, dt) : -1;
    } else if (jump) {
      vf = Math.max(vf, 0) + W.leap;
      v.y = W.jump;
    } else {
      // the flight in the upright plane along the heading: u ahead, w up
      const u = vf >= 0 ? pace : vf, w = v.y, V = Math.hypot(u, w), climb = Math.atan2(w, Math.max(u, 1e-3));
      const lift = W.lift * (1 - W.dive * dive + W.flare * flare) * clamp01(1 - (climb - STALL) / STALL_SPAN);
      const drag = W.drag * (1 - W.diveDrag * dive + W.flareDrag * flare + W.turnDrag * Math.abs(input.turn));
      let u1 = Math.max(0, u + (-lift * V * w - drag * V * u) * dt), w1 = w + (lift * V * u - drag * V * w - G) * dt;
      // (a fall turned into flight within a few metres, its speed kept, where the lift alone would take a tower's
      // height: a roof's is enough to fly from)
      const V1 = Math.hypot(u1, w1), along = Math.atan2(w1, u1);
      if (!dive && V1 > W.pullFrom && along < -W.path) {
        const to = Math.min(-W.path, along + W.pull * dt);
        u1 = V1 * Math.cos(to); w1 = V1 * Math.sin(to);
      }
      vf = u1;
      vr = 0;
      v.y = Math.max(-W.terminal, w1);
      // (into the water: braked as the jetpack's)
      if (wet && v.y < 0) v.y = follow(v.y, (float - p.y) * 4, 8, dt);
    }
    set(v, vf * s - vr * c, v.y, vf * c + vr * s);
    const met = this.stride(world, dt, standing && !wet, W.step);
    if (met === 'loading') return met;
    this.grounded = met.includes(2) || wet;
    if (met.includes(2)) v.y = Math.max(0, v.y);
    // drawn: in the air the wearer lies on the wings (a quarter turn nose down, give or take the way flown), the wings
    // spread (throttle), banked into the turn; on the feet upright, the wings folded
    const flying = !this.grounded, way = Math.atan2(v.y, Math.max(1, Math.hypot(v.x, v.z)));
    this.throttle = follow(this.throttle, flying ? 1 : 0, 6, dt);
    this.pitch = follow(this.pitch, flying ? -Math.PI / 2 + Math.max(-0.6, Math.min(0.6, way + 0.25)) : 0, 6, dt);
    this.bank = follow(this.bank, flying ? 0.6 * input.turn : 0, 4, dt);
    return met.some((a) => Math.abs(a) !== 2) ? 'blocked' : 'moving';
  }
}
