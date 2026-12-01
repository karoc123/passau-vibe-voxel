import type { World } from '../core/world';
import type { RoofSpot } from './contract/pose';
import { roofSpot, roofUnder, type Solid } from './solids';
import { CLIMB_OUT, FLOAT, SWIM_DEPTH, Wet } from './swim';
import { HEAD, ride, STEP, walkFrame, withRoofs, type Ground } from './walk';
import { EYE } from './figure';
import { HOOK } from './hook';

const GRAV = 16;
// A body's free fall (off the paraglider): a skydiver's belly-down terminal speed, under the host's walk bound (80 m/s,
// sim/walk-bounds.ts) so a long fall is not clamped; the air takes the speed across at that rate
const TERMINAL = 55, AIR_DRAG = GRAV / TERMINAL;
/** m over what is under the feet from which a canopy opens: any time in the air (owner 2026-11-30: after a jump too),
 * but for the moment of leaving the ground and of landing, where its pilot would hang in it */
const CANOPY_DROP = 0.5;
/** feet at (x, feet, z) high enough over what is under them for a canopy to open (CANOPY_DROP) */
const canopyOpens = (w: Pick<World, 'support'>, x: number, z: number, feet: number) => feet - w.support(x, z, feet) >= CANOPY_DROP;
// Afloat the water holds the body at FLOAT (a spring of BUOY per s², damped by DAMP per s) and brakes a fall into it
// as the square of its speed (DRAG per m): from a paraglider's 55 m/s it is down to a swimmer's in about 2 m, the eyes
// a little under, and back up in a second or two
const BUOY = 14, DAMP = 5, DRAG = 1.4;
// m/s afloat (no running in the water), and the most a wade slows to (waist deep) of the walk's
const SWIM = 1.8, WADE = 0.45;
// In the air the body goes on as it took off (owner 2026-11-30: no sprint in the air). The stride steers it at
// AIR_STEER m/s², and speeds it up only to AIR_PACE m/s: enough from a standing jump to reach a ledge beside it
const AIR_STEER = 10, AIR_PACE = 3;

/** what a walker stands on: the voxels, the water read from them where there are any */
export type WalkWorld = Ground & Partial<Pick<World, 'waterColumn' | 'waterLevel' | 'hasColumn'>>;
/** a frame's stride (x, z m) for a walker facing yaw that may go d m, null: none */
export type Want = (yaw: number, d: number) => { x: number; z: number } | null;

// A body on foot, the same for a player (their page runs it, nav/foot.ts) and an NPC (the host runs it): where the
// feet are, the steps (up kerbs and stairs, sliding along walls and round the solid things near), gravity and jumps,
// wading and swimming, riding a solid thing's roof. Its pos is at the eyes (EYE over the feet).
export class Walker<P extends { x: number; y: number; z: number } = { x: number; y: number; z: number }> {
  yaw = 0;
  feet = 0;
  vy = 0;
  /** m/s across, carried through the air (the run it took off with, a fall from a craft, the hook's fling); gone on
   * landing or a wall */
  readonly carry = { x: 0, z: 0 };
  // m/s across the last stride on the ground made: what a take-off carries into the air
  private readonly run = { x: 0, z: 0 };
  /** afloat in water too deep to stand in (others see the walker swim: the pose's swim) */
  swimming = false;
  /** the eyes under the water's top */
  under = false;
  /** the voxels as the walk feels them, water in */
  readonly wet: Wet;
  // this frame's step up and the most ground climbed (out of the water: to CLIMB_OUT over it)
  private step = STEP;
  private top = Infinity;
  // the solid things near this frame; the one whose roof the feet stood on at the end of the last frame (as it was
  // then), and how fast it went (m/s across: taken along when the walker leaves it)
  private near: readonly Solid[] = [];
  protected on: Solid | null = null;
  private readonly onV = { x: 0, z: 0 };
  /** where the grappling hook reels the feet to (hookTo), null: no line out */
  hook: { x: number; y: number; z: number } | null = null;
  // the reel: s on the line, s it has made no way, its last frame's velocity (kept when the line is let go in flight)
  private reelT = 0;
  private stall = 0;
  private readonly reelV = { x: 0, y: 0, z: 0 };

  constructor(readonly pos: P, protected readonly world: () => WalkWorld | null, private readonly eyeClear = true) {
    this.wet = new Wet(world);
  }

  /** a jump, at once if standing (afloat there is nothing to push off); on the hook's line: off it, with a kick up
   * from a hang */
  jump() {
    if (this.hook) { this.unhook(); this.vy = Math.max(this.vy, 5.2); } else if (this.vy === 0 && !this.swimming) this.vy = 5.2;
  }

  /** the hook's line out: the feet reeled to `feet` (sim/hook.ts hookFeet) from the next frame */
  hookTo(feet: { x: number; y: number; z: number }) {
    this.hook = { x: feet.x, y: feet.y, z: feet.z };
    this.reelT = this.stall = 0;
    this.reelV.x = this.reelV.y = this.reelV.z = 0;
    this.vy = this.carry.x = this.carry.z = this.run.x = this.run.z = 0;
    this.on = null;
  }

  /** the point the feet are reeled to has moved (the vehicle the line holds did) */
  hookMoved(feet: { x: number; y: number; z: number }) {
    const H = this.hook;
    if (H) { H.x = feet.x; H.y = feet.y; H.z = feet.z; }
  }

  /** the line let go: in flight the body flies on with the reel's speed (HOOK.fling), hanging it falls */
  unhook() {
    if (!this.hook) return;
    const v = this.flight;
    this.hook = null;
    this.carry.x = v.x; this.carry.z = v.z;
    // (never 0 in the air: 0 is standing)
    this.vy = v.y || -0.01;
  }

  /** m/s the body goes at in the air; on the hook's line: what it flies on with let go now */
  get flight() {
    const v = this.reelV, C = this.carry, R = this.run;
    if (!this.hook) return { x: C.x + R.x, y: this.vy, z: C.z + R.z };
    const across = Math.hypot(v.x, v.z), k = across > HOOK.fling ? HOOK.fling / across : 1;
    return { x: v.x * k, y: Math.min(v.y, HOOK.flingUp), z: v.z * k };
  }

  /** falling from the feet at (x, y, z) with velocity v, facing yaw (out of a craft in the air; put down: v 0) */
  fallAt(at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, yaw: number) {
    this.pos.x = at.x; this.pos.y = at.y + EYE; this.pos.z = at.z;
    this.feet = at.y;
    this.on = null;
    this.hook = null;
    this.vy = Math.max(v.y, -TERMINAL);
    this.carry.x = v.x; this.carry.z = v.z;
    this.run.x = this.run.z = 0;
    this.yaw = yaw;
  }

  /** in the air (jumped, falling, on the hook's line) high enough over what is under the feet for a canopy
   * (CANOPY_DROP) */
  get canOpen() {
    const w = this.world();
    return !!w && !this.swimming && canopyOpens(withRoofs(w, this.near), this.pos.x, this.pos.z, this.feet);
  }

  /** where a canopy opens over the body now (the feet's place) and how it flies off: the way the body goes across at
   * that speed, standing in the air the way it faces; null: not in the air (canOpen) */
  canopySpot() {
    if (!this.canOpen) return null;
    const v = this.flight, speed = Math.hypot(v.x, v.z);
    return { x: this.pos.x, y: this.feet, z: this.pos.z, h: speed > 1 ? Math.atan2(v.x, v.z) : this.yaw, speed };
  }

  /** the spot on the roof of the solid thing the feet stand on (the host puts the walker there on the thing as it has
   * it), or null: on the voxels, in the air, or on something without an id */
  roof(): RoofSpot | null {
    const s = this.on;
    return s && s.id !== undefined ? roofSpot(s as Solid & { id: string }, this.pos, this.feet) : null;
  }

  /** pushed (dx, dz) m across among the solid things near (a blow), in steps short enough for the walk's own checks:
   * never into a wall or through a thin one */
  shove(dx: number, dz: number, near: readonly Solid[]) {
    this.near = near;
    const d = Math.hypot(dx, dz), n = Math.ceil(d / 0.25);
    for (let i = 0; i < n; i++) if (!this.stepBy({ x: dx / n, z: dz / n })) break;
  }

  /** off the ground and not afloat: jumped, fallen or flung (not on the hook's line) */
  get airborne() { return this.vy !== 0 && !this.swimming; }

  /** a frame of dt s among the solid things near: carried by what it stands on, the stride want asks for at speed
   * (m/s on land; in water slower; in the air it only steers what the body took off with), the speed carried through
   * the air, then stood on what is under the feet */
  move(dt: number, near: readonly Solid[], speed: number, want: Want) {
    this.near = near;
    if (this.hook) { this.reel(dt); return; }
    this.ride(dt);
    const pace = this.wade(speed) * dt;
    if (this.airborne) this.steer(dt, want(this.yaw, pace));
    else {
      const P = this.pos, x = P.x, z = P.z;
      this.stepBy(want(this.yaw, pace));
      this.run.x = (P.x - x) / dt; this.run.z = (P.z - z) / dt;
    }
    this.drift(dt);
    this.stand(dt);
    this.landed();
  }

  // in the air: the last stride's speed taken along (once), then turned towards where the stride `to` (this frame's,
  // m) wants to go, no faster for it than it is already (or the stride's own pace, up to AIR_PACE)
  private steer(dt: number, to: { x: number; z: number } | null) {
    const C = this.carry, R = this.run;
    C.x += R.x; C.z += R.z;
    R.x = R.z = 0;
    const l = to ? Math.hypot(to.x, to.z) : 0;
    if (!to || !l) return;
    const most = Math.max(Math.hypot(C.x, C.z), Math.min(AIR_PACE, l / dt)), k = AIR_STEER * dt / l;
    C.x += to.x * k; C.z += to.z * k;
    const v = Math.hypot(C.x, C.z);
    if (v > most) { C.x *= most / v; C.z *= most / v; }
  }

  // On the hook's line: the feet straight at its point in steps short enough for the walk's own checks (a long one
  // would skip a thin wall), up and down kept between the ceiling and the floor, across as a stride (sliding along a
  // wall, up onto a ledge within a step). There, or making no way: let go where the ground is near, else hanging
  private reel(dt: number) {
    const H = this.hook!, P = this.pos, w = withRoofs(this.wet, this.near), x0 = P.x, y0 = this.feet, z0 = P.z;
    // (what the line holds has driven or flown out of its reach: it lets go)
    if (Math.hypot(H.x - x0, H.y - y0, H.z - z0) > HOOK.range + HOOK.slack) { this.unhook(); return; }
    this.step = STEP; this.top = Infinity;
    this.swimming = false;
    this.reelT += dt;
    const want = HOOK.speed * Math.min(1, HOOK.start + (1 - HOOK.start) * this.reelT / HOOK.ramp) * dt;
    let left = want, there = false;
    while (left > 1e-6) {
      const dx = H.x - P.x, dy = H.y - this.feet, dz = H.z - P.z, L = Math.hypot(dx, dy, dz);
      if (L < HOOK.arrive) { there = true; break; }
      const s = Math.min(left, 0.5, L), k = s / L, up = dy * k;
      left -= s;
      if (up > 0) { if (!w.blocked(P.x, P.z, this.feet + HEAD, this.feet + HEAD + up)) this.feet += up; }
      else this.feet = Math.max(this.feet + up, Math.min(this.feet, w.support(P.x, P.z, this.feet + 0.01)));
      this.stepBy({ x: dx * k, z: dz * k });
      const sup = w.support(P.x, P.z, this.feet + STEP);
      if (sup > this.feet) this.feet = sup;
    }
    const v = this.reelV, made = Math.hypot(P.x - x0, this.feet - y0, P.z - z0);
    v.x = (P.x - x0) / dt; v.y = (this.feet - y0) / dt; v.z = (P.z - z0) / dt;
    this.stall = made < 0.25 * want ? this.stall + dt : 0;
    P.y = this.feet + EYE;
    const water = this.wet.surface(P.x, P.z);
    this.under = water !== null && P.y < water;
    if (!there && this.stall < HOOK.stall) return;
    v.x = v.y = v.z = 0;
    if (this.feet - w.support(P.x, P.z, this.feet + 0.01) < HOOK.drop) this.unhook();
  }

  // pushed out of what moved into the walker, then one collision-checked horizontal step (none: null), sliding along
  // walls and cars; true if it stepped
  private stepBy(m: { x: number; z: number } | null) {
    return walkFrame(this.wet, this.pos, this.feet, m, this.near, this.step, this.top, this.eyeClear);
  }

  // on a roof: carried along with what it is on (a car driving off with the walker on top), turned with it
  private ride(dt: number) {
    const a = this.on, to = a && ride(this.wet, this.pos, this.feet, a, this.near);
    this.onV.x = this.onV.z = 0;
    if (!to) return;
    this.onV.x = (to.x - this.pos.x) / dt; this.onV.z = (to.z - this.pos.z) / dt;
    this.pos.x = to.x; this.pos.z = to.z;
    this.feet += to.dy;
    this.yaw += to.dh;
  }

  // what the feet stand on now among the solids (null: the voxels, or the air); leaving it, its speed is kept as a jump
  // off a moving car's would be
  private landed() {
    const was = this.on, r = this.vy === 0 && !this.swimming ? roofUnder(this.near, this.pos.x, this.pos.z, this.feet + 0.02) : null;
    this.on = r && r.y + r.top > this.feet - 0.02 ? r : null;
    if (was && !this.on) { this.carry.x += this.onV.x; this.carry.z += this.onV.z; }
  }

  // in water (its top over the soles): a bank up to CLIMB_OUT over it climbed out onto, no higher; the pace's share
  // of the walk's (afloat: SWIM m/s whatever the walk's pace), and whether running is out
  private wade(pace: number) {
    const water = this.wet.surface(this.pos.x, this.pos.z), d = water === null ? 0 : water - this.feet;
    this.step = d > 0 ? Math.max(STEP, d + CLIMB_OUT) : STEP;
    this.top = d > 0 ? water! + CLIMB_OUT : Infinity;
    if (this.swimming) return SWIM;
    return d > 0 ? pace * (1 - (1 - WADE) * Math.min(1, d / SWIM_DEPTH)) : pace;
  }

  // on whatever is underfoot: up kerbs and stairs (and out of the water), off ledges, jumps; afloat in deep water
  private stand(dt: number) {
    const P = this.pos, sup = withRoofs(this.wet, this.near).support(P.x, P.z, this.feet + this.step), top = this.wet.surface(P.x, P.z);
    const water = top !== null && top > sup ? top : null, was = this.swimming;
    this.swimming = water !== null && water - sup > SWIM_DEPTH && this.feet < water;
    // (out of the deep water the float's bob is no jump: up a bank it climbs)
    if (was && !this.swimming) this.vy = Math.min(this.vy, 0);
    if (this.swimming) {
      // (no landing in the water, never under its bed)
      this.vy /= 1 + (DAMP + DRAG * Math.abs(this.vy)) * dt;
      this.vy += BUOY * (water! - FLOAT - this.feet) * dt;
      this.feet += this.vy * dt;
      if (this.feet <= sup) { this.feet = sup; this.vy = Math.max(0, this.vy); }
    } else if (this.feet < sup - 0.01 && this.vy <= 0.5) {
      this.vy = 0;
      this.feet = Math.min(sup, this.feet + 6 * dt);
    } else if (this.vy !== 0 || this.feet > sup + 0.01) {
      this.vy = Math.max(this.vy - GRAV * dt, -TERMINAL);
      this.feet += this.vy * dt;
      // a hard landing is only a landing: there is no health to take yet
      if (this.feet <= sup) { this.feet = sup; this.vy = 0; this.carry.x = this.carry.z = 0; }
    } else this.feet = sup;
    P.y = this.feet + EYE;
    this.under = water !== null && P.y < water;
  }

  // the speed across carried through the air, slowing; a wall or a solid thing stops it
  private drift(dt: number) {
    const C = this.carry;
    if (!C.x && !C.z) return;
    // Ground friction stops carry quickly; water and air keep momentum longer.
    const drag = this.swimming ? 3 : this.airborne ? AIR_DRAG : 18;
    const k = Math.exp(-drag * dt);
    C.x *= k; C.z *= k;
    if (!this.stepBy({ x: C.x * dt, z: C.z * dt }) || Math.hypot(C.x, C.z) < 0.05) C.x = C.z = 0;
  }
}
