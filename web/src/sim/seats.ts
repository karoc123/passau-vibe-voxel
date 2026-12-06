// (the page offers a free seat and draws who sits where by it; the host, Entities, holds them to it)
import { DEG } from '../core/num';
import type { Vec3 } from '../core/vec';
import type { Pose } from './contract/pose';
import type { CraftType, Role, VehicleId } from './contract/ids';
import { byCraft } from './crafts';
import { at, rows, seats, spec, type Mount, type SeatPlace, type SeatSpec } from './seat-spec';

const WATER_CANNON: Mount = Object.freeze({ weapon: 'water', at: Object.freeze({ x: 0, y: 3.3, z: -0.86 }), yaw: 0, arc: Math.PI,
  pitch: Object.freeze([-25 * DEG, 40 * DEG]) as readonly [number, number] });
// (the gunner's head and shoulders out of the turret's hatch, over the gun behind its shield, the eyes high enough over
// the shield to see the street ahead below the horizon; the turret goes all round)
const TURRET: Mount = Object.freeze({ weapon: 'hmg', at: Object.freeze({ x: 0, y: 3.15, z: -0.62 }), yaw: 0, arc: Math.PI,
  pitch: Object.freeze([-12 * DEG, 45 * DEG]) as readonly [number, number] });

/** The seats of each vehicle type, declared once: which there are, each one's role, place and mount. Everything else
 * reads them here: the host's seat table, the seat switch (seatsAfter), the figures drawn, the seat views, the guns.
 * A car's driver sits beside the front passenger (left-hand drive), the others in rows from the front (a motorbike's
 * rider on its saddle, its pillion behind, legs down its sides; a bus four across behind the driver, the rows over a
 * 12 m bus: one of another length stretches them with it); a craft's are its package's. A walker's is a player's
 * avatar's (none on a person of the crowd: a player on foot is a body of their own) */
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
    pickup: seats('driver', at(0.4, 0.85, 0.6), [at(-0.4, 0.85, 0.6)]),
    offroad: seats('driver', at(0.42, 0.83, 0.22), [at(-0.42, 0.83, 0.22), at(0.42, 0.83, -0.99), at(-0.42, 0.83, -0.99)]),
    bus: seats('driver', at(0.75, 1.0, 5.0), rows(30, [0.85, 0.4, -0.4, -0.85], 1.0, 3.6, 1.15)),
    // (the hips on its saddle, not lifted, the rider where the traffic's sits)
    moto: seats('driver', Object.freeze({ x: 0, y: 0.88, z: -0.15, legs: 0.6 }), [Object.freeze({ x: 0, y: 0.88, z: -0.6, legs: 0.45 })]),
    // (the hips on its saddle, the feet on the pedals: legs down, swung by the pedalling, view/avatars.ts)
    bicycle: seats('driver', Object.freeze({ x: 0, y: 1.02, z: -0.18, legs: 0.35 })),
    // (the hips on its seat over the engine, the feet on the footboards either side; a passenger behind on the seat's end)
    quad: seats('driver', Object.freeze({ x: 0, y: 0.9, z: -0.2, legs: 0.5 }), [Object.freeze({ x: 0, y: 0.92, z: -0.58, legs: 0.45 })]),
    armouredCar: seats('driver', at(0.5, 1.15, 0.45), [{ mount: TURRET, legs: 1.2 }, at(-0.5, 1.15, 0.45), at(0.5, 1.15, -1.75)]),
    camper: seats('driver', at(0.45, 1.05, 2.35), [at(-0.45, 1.05, 2.35), at(0.45, 1.2, -1.4), at(-0.45, 1.2, -1.4)]),
  },
  craft: byCraft((c) => c.seats),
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
export const mountPoint = (m: Mount, p: Pose & { pitch?: number; roll?: number }): Vec3 => pointOn(m.at, p);

/** where point a of a vehicle's frame (m: x to its left, y up from its base, z ahead) is in the world on a vehicle at
 * pose p, as mountPoint */
export function pointOn(a: Vec3, p: Pose & { pitch?: number; roll?: number }): Vec3 {
  const c = Math.cos(p.h), s = Math.sin(p.h), cp = Math.cos(p.pitch ?? 0), sp = Math.sin(p.pitch ?? 0);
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
  return { h: mid + o, yaw: o, pitch: p, stop: Math.abs(o) >= m.arc - 1e-6 || p <= lo + 1e-6 || p >= hi - 1e-6 };
}

/** a mount aim (yaw off m's middle, pitch on the vehicle) kept within m's swing: what the host holds a gunner's at */
export function laid(m: Mount, yaw: number, pitch: number): [yaw: number, pitch: number] {
  const a = inArc(m, 0, m.yaw + yaw, pitch);
  return [a.yaw, a.pitch];
}
