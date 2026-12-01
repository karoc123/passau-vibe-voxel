import { frozen } from '../../core/frozen';
import { copy, set, vec3, type Vec3 } from '../../core/vec';
import type { CraftMotionState, CraftStep } from '../contract/crafts';
import type { CraftInput } from '../contract/inputs';
import type { Sweep } from './sweep';
import { HOOK, reelTo } from '../hook';

type HoverAircraft = 'helicopter' | 'gunship' | 'airship';
export type CraftKind = 'hovercraft' | HoverAircraft | 'paraglider';
/** Whether the craft has powered steering and height control from a standstill. */
export const hoverAircraft = (kind: CraftKind): kind is HoverAircraft => kind === 'helicopter' || kind === 'gunship' || kind === 'airship';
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
export const AIRSHIP_SIZE = frozen({
  gondolaHalfWidth: 1.24, gondolaHalfLength: 2.75, gondolaBottom: -1.05, gondolaTop: 1.12,
  envelopeCenter: 4.65, envelopeRadius: 3.10, envelopeHalfLength: 8.00,
});
// what the hovercraft climbs: a step of two voxels under its middle or its bow; higher is a wall. It rises RISE m/s
// from as far ahead as that takes at its speed, so a step is a ramp and not a jump of the whole hull in one frame.
const HOVER_STEP = 2.15, RISE = 6;
const G = 9.81;

// All the numbers, in one place. Arcade laws, not simulators: each craft has momentum, and what it does when the
// controls are let go is the calm thing (the helicopter hovers, the hovercraft glides on, the glider flies straight).
// Read-only (Tuning.crafts, by kind); a craft given others differs.
export const CRAFT = frozen({
  helicopter: frozen({
    yaw: 1.2, yawResponse: 3, // rad/s at full pedal, /s the yaw rate follows it
    accel: 8, backAccel: 4, sideAccel: 6, // m/s² from the stick (forward, back, sideways)
    drag: 0.18, // /s: top speed accel / drag = 44 m/s (160 km/h)
    hoverBrake: 0.9, // /s more with the stick let go: its pilot settles it into a hover (with no one in the seat it flies on)
    sideDamp: 0.6, // /s: speed across the nose decays (the tail fin), so turns at speed follow the nose
    climb: 8, sink: 6, liftResponse: 1.6, // m/s, /s
    tilt: 0.5, maxTilt: 0.45, // drawn: the disc tilts with the stick's thrust (share of atan(a/g)), at most rad
  }),
  // the military helicopter (a medium twin, 15 m rotor, written in metres): heavier, so slower to gather speed and
  // to turn, a lower top speed (38 m/s, 137 km/h); its door guns want a steady platform more than a quick one
  gunship: frozen({
    yaw: 0.9, yawResponse: 2.5,
    accel: 6.5, backAccel: 3.5, sideAccel: 5,
    drag: 0.17,
    hoverBrake: 0.8,
    sideDamp: 0.6,
    climb: 7, sink: 6, liftResponse: 1.3,
    tilt: 0.5, maxTilt: 0.4,
  }),
  airship: frozen({
    yaw: 0.42, yawResponse: 1.35,
    accel: 2.0, backAccel: 1.1, sideAccel: 1.15,
    drag: 0.17, hoverBrake: 0.36, sideDamp: 0.35,
    climb: 2.7, sink: 2.2, liftResponse: 1.0,
    tilt: 0, maxTilt: 0,
  }),
  hovercraft: frozen({
    yaw: 1.1, yawResponse: 2.5,
    thrust: 5.5, reverse: 4, // m/s² (the fans' louvres turned back)
    drag: 0.22, landDrag: 0.3, // /s: 25 m/s (90 km/h) on water, 18 m/s on land
    grip: 0.8, // /s: the skirt barely holds sideways, it drifts through turns
  }),
  paraglider: frozen({
    yaw: 0.7, yawResponse: 2, // rad/s
    trim: 11, bar: 4.5, brake: 4, // m/s: hands up, on the speed bar (W) adds, braked (S) takes off
    // m/s: trim glide about 8:1; W dives steeply (owner 2026-11-27: down fast to a spot, as in a battle royale's drop),
    // ~2.5:1 at ~6.5 m/s down
    sink: 1.4, barSink: 5.1, brakeSink: -0.3, turnSink: 1.0,
    response: 1.5, // /s: the speed follows
  }),
});
export type CraftTuning = typeof CRAFT;
/** one kind's numbers (the host's: Tuning.crafts) */
export type SpecialLaw<K extends CraftKind = CraftKind> = CraftTuning[K];
type HoverLaw = SpecialLaw<HoverAircraft>;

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
  throttle = 0; // drawn: the hovercraft's fans, the thrust asked (0..1, either way) eased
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

  // flown: someone is at the controls (false: an empty seat's hands off, or no power)
  step(input: CraftInput, dt: number, world: CraftMotionWorld, flown = true): CraftStep {
    if (hoverAircraft(this.kind)) return this.hoverFlight(this.cfg as HoverLaw, input, dt, world, flown);
    if (this.kind === 'hovercraft') return this.hovercraft(input, dt, world);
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

  private hoverFlight(H: CraftTuning[HoverAircraft], input: CraftInput, dt: number, world: CraftMotionWorld, flown: boolean): CraftStep {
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
    const V = this.cfg as SpecialLaw<'hovercraft'>, v = this.velocity;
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
    const P = this.cfg as SpecialLaw<'paraglider'>, v = this.velocity, reel = reelTo(this.p, input.hook);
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
}
