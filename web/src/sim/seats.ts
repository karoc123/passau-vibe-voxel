// (the page offers a free seat and draws who sits where by it; the host, Entities, holds them to it)
import type { Vec3 } from '../core/vec';
import type { Pose } from './contract/pose';
import type { CraftType, Role, VehicleId, WeaponId } from './contract/ids';
import { AIRSHIP_SIZE, CRAFT_SCALE, GLIDER_HEIGHT } from './craft/craft-motion';
import { FIGURE_SCALE } from './figure';

/** a weapon fixed to a seat (a mount): its weapon, the point a shot leaves from in the vehicle's frame (x to its left,
 * y up from its origin, z ahead: the gunner's eyes), the middle of its swing off the bow (rad, in the sense of a
 * heading: + to the left), how far it swings either side of that, and its pitch's limits (rad, up). nose: the swing's
 * middle and the point follow the vehicle's nose, its pitch as well as its heading, and the pitch's limits are off the
 * nose (a gun fixed in an aircraft, aimed by flying it) */
export interface Mount { readonly weapon: WeaponId; readonly at: Readonly<Vec3>; readonly yaw: number; readonly arc: number; readonly pitch: readonly [number, number]; readonly nose?: boolean }

/** where the one in a seat sits in the vehicle's look: the hips' point in its frame (x to its left, y up from its
 * origin, z ahead, metres as drawn: a scaled look's numbers times its scale) and how far forward the legs reach from
 * hanging (rad) */
export interface SeatPlace { readonly x: number; readonly y: number; readonly z: number; readonly legs: number }

/** a seat of an entity's model: its role and which of that role's seats (0: the first); its place (none: nobody is
 * drawn in it: the look has its own rider, or it is flown from afar); it may have a mount (a passenger's with one is
 * a gunner's) */
export interface SeatSpec { readonly role: Role; readonly index: number; readonly place?: SeatPlace; readonly mount?: Mount }

// The places were read off the looks (sim/vehicles.ts models, view/crafts/) for a grown-up; the figure is smaller
// (figure.ts) and sits LIFT higher, its eyes and head where a grown-up's were: still in the windows, under the roofs
// and in the canopies the places were read for, the seat views and a gunner's eyes at the mount unchanged; its
// shorter legs hang in the footwell. A car's seats are under its side windows (view/meshes.ts opens the cabin of a
// car someone sits in), so the heads show in them.
const SIT = 1.35;
// the seat view's eyes over the hips (seatEye): a grown-up's, the figure's
const GROWN_EYE_UP = 0.75, EYE_UP = GROWN_EYE_UP * FIGURE_SCALE, LIFT = GROWN_EYE_UP - EYE_UP, EYE_AHEAD = 0.16;
const at = (x: number, y: number, z: number, legs = SIT): SeatPlace => Object.freeze({ x, y: y + LIFT, z, legs });
// n places in rows with a grown-up's hips at height y, across at xs, from z0 back by dz
const rows = (n: number, xs: readonly number[], y: number, z0: number, dz: number): SeatPlace[] =>
  Array.from({ length: n }, (_, i) => at(xs[i % xs.length], y, z0 - Math.floor(i / xs.length) * dz));
// (the figure is not scaled with the look: its lift is not)
const scaled = (s: number, p: SeatPlace): SeatPlace => Object.freeze({ ...p, x: p.x * s, y: (p.y - LIFT) * s + LIFT, z: p.z * s });

// The seat view's eyes: a little over the middle of the head and ahead of its face, so that the own head (not drawn
// then) would not be in the way; the near plane there short enough that a neighbour's shoulder (~0.4 m off) is not cut
/** where a player sitting at p looks from (the same frame as p) */
export const seatEye = (p: SeatPlace) => ({ x: p.x, y: p.y + EYE_UP, z: p.z + EYE_AHEAD });
/** the camera's near plane (m) at the seat view's eyes */
export const SEAT_NEAR = 0.15;
// a gunner's place: seatEye's inverse of the mount, so figure, camera and the host's shot share one point
const behind = (m: Mount, legs: number): SeatPlace => Object.freeze({ x: m.at.x, y: m.at.y - EYE_UP, z: m.at.z - EYE_AHEAD, legs });

const spec = (role: Role, index: number, place?: SeatPlace, mount?: Mount): SeatSpec => Object.freeze({ role, index, ...(place && { place }), ...(mount && { mount }) });
// a vehicle type's seats, in the order the seat switch goes round them: the controls (their place, if one is drawn
// there; their mount), then each other seat as its place or, a gunner's, its mount (the figure behind it, legs so)
const seats = (role: 'driver' | 'pilot', controls: SeatPlace | null, others: readonly (SeatPlace | { mount: Mount; legs: number })[] = [], mount?: Mount): readonly SeatSpec[] =>
  Object.freeze([spec(role, 0, controls ?? undefined, mount), ...others.map((o, i) => 'mount' in o ? spec('passenger', i, behind(o.mount, o.legs), o.mount) : spec('passenger', i, o))]);
const DEG = Math.PI / 180;
// The speedboat's MG beside its wheel: it covers the bow and both beams, not astern (a boat chased has to turn); from
// the gunner's eyes, so the shot leaves where they look from
const BOAT_GUN: Mount = Object.freeze({ weapon: 'mg', at: Object.freeze({ x: 0.45, y: 1.8, z: -0.04 }), yaw: 0, arc: 100 * DEG, pitch: Object.freeze([-10 * DEG, 35 * DEG]) as readonly [number, number] });
// The combat plane's MG over its cowling, fixed ahead: the pilot aims by flying. It swings a little either way, so the
// host, which has the plane a ping later than the page drew it, can still aim at the page's point without letting the
// pilot aim off the nose
const FIGHTER_GUN: Mount = Object.freeze({ weapon: 'mg', at: Object.freeze({ x: 0, y: 1.1, z: 3.6 }), yaw: 0, arc: 2 * DEG, pitch: Object.freeze([-2 * DEG, 2 * DEG]) as readonly [number, number], nose: true });
// The military helicopter's door guns, one in each open door: each covers its own side wide and far down (a target is
// circled or passed alongside, the pilot giving it to one side), neither the nose, the tail nor the other side. The
// eyes just outside the hull's side, so a steep shot down clears its floor and skids
const doorGun = (side: 1 | -1): Mount => Object.freeze({ weapon: 'mg', at: Object.freeze({ x: 1.2 * side, y: 0.55, z: -0.3 }), yaw: 90 * DEG * side,
  arc: 60 * DEG, pitch: Object.freeze([-70 * DEG, 10 * DEG]) as readonly [number, number] });
const AIRSHIP_LAUNCHER: Mount = Object.freeze({ weapon: 'launcher',
  at: Object.freeze({ x: -AIRSHIP_SIZE.gondolaHalfWidth, y: 0.62, z: -0.22 }), yaw: -90 * DEG, arc: 54 * DEG,
  pitch: Object.freeze([-72 * DEG, 13 * DEG]) as readonly [number, number] });
const HELI = CRAFT_SCALE.helicopter;
const WATER_CANNON: Mount = Object.freeze({ weapon: 'water', at: Object.freeze({ x: 0, y: 3.3, z: -0.86 }), yaw: 0, arc: Math.PI,
  pitch: Object.freeze([-25 * DEG, 40 * DEG]) as readonly [number, number] });

/** The seats of each vehicle type, declared once: which there are, each one's role, place and mount. Everything else
 * reads them here: the host's seat table, the seat switch (seatsAfter), the figures drawn, the seat views, the guns.
 * A car's driver sits beside the front passenger (left-hand drive), the others in rows from the front (a motorbike's
 * rider is part of its model, its pillion's legs down its sides; a bus four across behind the driver, the rows over a
 * 12 m bus: one of another length stretches them with it). The crafts' pilots: the helicopters' front right behind
 * the glass; the hovercraft's in the wheelhouse on the cabin's roof, the legs bent level so that the shoes stay over
 * the cabin's ceiling, its passengers five rows of four between the window pillars; the speedboat's at its wheel, its
 * gunner beside; the floatplane's in the left seat; the jet's and the combat plane's low under the canopy; the
 * military helicopter's gunners in its doors (the left door's first: the first to board takes a gun), its passenger
 * on the bench at the back; the paraglider's in its harness (the motion's point is the pilot's middle, GLIDER_HEIGHT
 * over the feet). A drone is flown from afar. A walker's is a player's avatar's (none on a person of the crowd: a
 * player on foot is a body of their own) */
export const SEATS: {
  readonly car: Readonly<Record<VehicleId, readonly SeatSpec[]>>;
  readonly craft: Readonly<Record<CraftType, readonly SeatSpec[]>>;
  readonly person: { readonly foot: readonly SeatSpec[]; readonly bike: readonly SeatSpec[] };
  readonly avatar: readonly SeatSpec[];
} = {
  car: {
    car: seats('driver', at(0.4, 0.55, 0.15), [at(-0.4, 0.55, 0.15), at(0.4, 0.55, -0.85), at(-0.4, 0.55, -0.85)]),
    city: seats('driver', at(0.31, 0.6, -0.04), [at(-0.31, 0.6, -0.04)]),
    coupe: seats('driver', at(0.38, 0.25, -0.5), [at(-0.38, 0.25, -0.5)]),
    classic: seats('driver', at(0.37, 0.42, -0.3), [at(-0.37, 0.42, -0.3)]),
    police: seats('driver', at(0.42, 0.59, 0.15), [at(-0.42, 0.59, 0.15), at(0.42, 0.59, -0.85), at(-0.42, 0.59, -0.85)]),
    electric: seats('driver', at(0.41, 0.44, 0.2), [at(-0.41, 0.44, 0.2), at(0.41, 0.44, -0.87), at(-0.41, 0.44, -0.87)]),
    fireEngine: seats('driver', at(0.52, 1.35, 2.51), [{ mount: WATER_CANNON, legs: 1.15 }, at(-0.52, 1.35, 2.51)]),
    tractor: seats('driver', at(0, 1.44, -0.92)),
    ape: seats('driver', at(0, 0.62, 0.64)),
    van: seats('driver', at(0.55, 0.9, 1.4), [at(0, 0.9, 1.4), at(-0.55, 0.9, 1.4)]),
    pickup: seats('driver', at(0.4, 0.6, 0.6), [at(-0.4, 0.6, 0.6)]),
    offroad: seats('driver', at(0.42, 0.83, 0.22), [at(-0.42, 0.83, 0.22), at(0.42, 0.83, -0.99), at(-0.42, 0.83, -0.99)]),
    bus: seats('driver', at(0.75, 1.0, 5.0), rows(30, [0.85, 0.4, -0.4, -0.85], 1.0, 3.6, 1.15)),
    // (the hips on its saddle, not lifted)
    moto: seats('driver', null, [Object.freeze({ x: 0, y: 0.88, z: -0.6, legs: 0.45 })]),
    camper: seats('driver', at(0.45, 1.05, 2.35), [at(-0.45, 1.05, 2.35), at(0.45, 1.2, -1.4), at(-0.45, 1.2, -1.4)]),
  },
  craft: {
    boat: seats('pilot', at(-0.45, 1.05, -0.2, 1.1), [{ mount: BOAT_GUN, legs: 1.1 }]),
    jetski: seats('pilot', at(0, 0.88, -0.48, 0.5)),
    hovercraft: seats('pilot', at(-0.5, 2.3, 3.0, 1.45), rows(20, [1.55, 0.85, -0.85, -1.55], 1.0, 3.55, 0.82)),
    helicopter: seats('pilot', scaled(HELI, at(-0.4, 0.03, 1.4)), [scaled(HELI, at(0.45, 0.05, 0.3))]),
    paraglider: seats('pilot', at(0, 0.87 - GLIDER_HEIGHT, -0.05)),
    drone: seats('pilot', null),
    floatplane: seats('pilot', at(0.2, 0.2, 1.2)),
    gyroplane: seats('pilot', at(0, 0.1, 0.86, 1.25), [at(0, 0.19, -0.02, 1.25)]),
    jet: seats('pilot', at(0, -0.3, 1.9, 1.5)),
    fighter: seats('pilot', at(0, 0.3, 0.2, 1.5), [], FIGHTER_GUN),
    airship: seats('pilot', at(0, -0.25, 1.78), [{ mount: AIRSHIP_LAUNCHER, legs: 1.0 }, at(0.52, -0.20, -1.74)]),
    gunship: seats('pilot', at(-0.5, -0.15, 2.3), [{ mount: doorGun(1), legs: 1.1 }, { mount: doorGun(-1), legs: 1.1 }, at(0, -0.15, -1.35)]),
  },
  person: { foot: Object.freeze([]), bike: Object.freeze([]) },
  avatar: Object.freeze([spec('walker', 0)]),
};

/** the seats of a car of type id or a craft of type */
export const vehicleSeats = (kind: 'car' | 'craft', type: string): readonly SeatSpec[] => (kind === 'car' ? SEATS.car[type as VehicleId] : SEATS.craft[type as CraftType]) ?? [];

/** the place of seat (of seats), or null: nobody is drawn in it */
export function placeOf(seats: readonly SeatSpec[], seat: { role: Role; index: number }): SeatPlace | null {
  return seats.find((q) => q.role === seat.role && q.index === seat.index)?.place ?? null;
}

/** The seat switch's order: the other seats of a vehicle (seats) from the one after held, round to the one before it.
 * The one mechanism for every vehicle: the host takes the first of them it can give (WorldSim changeSeat), the page
 * offers the switch while the snapshot shows one free (nav/board.ts) */
export function seatsAfter(seats: readonly SeatSpec[], held: { role: Role; index: number }): SeatSpec[] {
  const i = seats.findIndex((q) => q.role === held.role && q.index === held.index);
  if (i < 0) return [];
  const round = [...seats.slice(i + 1), ...seats.slice(0, i)];
  // a plain seat is as good as another: from one, on to the guns and the controls first, the next plain seat only when
  // they are all held (a bus's driver alone came back to the wheel after 30 presses: owner 2026-11-29)
  return plainSeat(seats[i]) ? [...round.filter((q) => !plainSeat(q)), ...round.filter(plainSeat)] : round;
}

/** a passenger's seat with nothing to do on it (no mount) */
export const plainSeat = (q: SeatSpec) => q.role === 'passenger' && !q.mount;

/** the mount at seat (of seats), or null */
export function mountOf(seats: readonly SeatSpec[], seat: { role: Role; index: number }): Mount | null {
  return seats.find((q) => q.role === seat.role && q.index === seat.index)?.mount ?? null;
}

/** where m is in the world on a vehicle at pose p (turned with its heading, and its nose's pitch if given: a hull's
 * pitch and roll are drawn, an aircraft's nose aims its gun) */
export function mountPoint(m: Mount, p: Pose & { pitch?: number; roll?: number }): Vec3 {
  const c = Math.cos(p.h), s = Math.sin(p.h), cp = Math.cos(p.pitch ?? 0), sp = Math.sin(p.pitch ?? 0), a = m.at;
  const cr = Math.cos(p.roll ?? 0), sr = Math.sin(p.roll ?? 0);
  const x = a.x * cr - a.y * sr, up = a.x * sr + a.y * cr;
  const y = up * cp + a.z * sp, z = a.z * cp - up * sp;
  return { x: p.x + x * c + z * s, y: p.y + y, z: p.z - x * s + z * c };
}

/** heading h and pitch kept within m's swing on a vehicle heading hv (and, for a nose mount, its nose pitched pv): the
 * nearest it reaches, and whether that is at one of its stops */
export function inArc(m: Mount, hv: number, h: number, pitch: number, pv = 0) {
  const mid = hv + m.yaw, off = Math.atan2(Math.sin(h - mid), Math.cos(h - mid)), lo = m.pitch[0] + pv, hi = m.pitch[1] + pv;
  const o = Math.max(-m.arc, Math.min(m.arc, off)), p = Math.max(lo, Math.min(hi, pitch));
  return { h: mid + o, pitch: p, stop: Math.abs(o) >= m.arc - 1e-6 || p <= lo + 1e-6 || p >= hi - 1e-6 };
}
