// How a vehicle's seats are declared (each car's and craft's own: sim/seats.ts gathers them)
import type { Vec3 } from '../core/vec';
import type { Role, WeaponId } from './contract/ids';
import { FIGURE_SCALE } from './figure';

/** a weapon fixed to a seat (a mount): its weapon, the point a shot leaves from in the vehicle's frame (x to its left,
 * y up from its origin, z ahead: the gunner's eyes), the middle of its swing off the bow (rad, in the sense of a
 * heading: + to the left), how far it swings either side of that, and its pitch's limits (rad, up). nose: the swing's
 * middle and the point follow the vehicle's nose, its pitch as well as its heading, and the pitch's limits are off the
 * nose (a gun fixed in an aircraft, aimed by flying it) */
export interface Mount { readonly weapon: WeaponId; readonly at: Readonly<Vec3>; readonly yaw: number; readonly arc: number; readonly pitch: readonly [number, number]; readonly nose?: boolean }

/** where the one in a seat sits in the vehicle's look: the hips' point in its frame (x to its left, y up from its
 * origin, z ahead, metres as drawn: a scaled look's numbers times its scale) and how far forward the legs reach from
 * hanging (rad); paddle: the one in it paddles */
export interface SeatPlace { readonly x: number; readonly y: number; readonly z: number; readonly legs: number;
  /** the one in it turned this far from the vehicle's nose (rad, + to the left): standing on a board across it */
  readonly turn?: number; readonly paddle?: true }

/** a seat of an entity's model: its role and which of that role's seats (0: the first); its place (none: nobody is
 * drawn in it, the vehicle flown from afar); it may have a mount (a passenger's with one is a gunner's) */
export interface SeatSpec { readonly role: Role; readonly index: number; readonly place?: SeatPlace; readonly mount?: Mount }

// The places were read off the looks (the cars' models, the crafts' looks) for a grown-up; the figure is smaller
// (figure.ts) and sits LIFT higher, its eyes and head where a grown-up's were: still in the windows, under the roofs
// and in the canopies the places were read for, the seat views and a gunner's eyes at the mount unchanged; its
// shorter legs hang in the footwell. A car's seats are under its side windows (view/meshes.ts opens the cabin of a
// car someone sits in), so the heads show in them.
const SIT = 1.35;
// the seat view's eyes over the hips (seatEye): a grown-up's, the figure's
const GROWN_EYE_UP = 0.75, EYE_UP = GROWN_EYE_UP * FIGURE_SCALE, LIFT = GROWN_EYE_UP - EYE_UP, EYE_AHEAD = 0.16;
export const at = (x: number, y: number, z: number, legs = SIT): SeatPlace => Object.freeze({ x, y: y + LIFT, z, legs });
// a place the one in it paddles from (a double-bladed paddle in the hands, stroking as the craft goes)
export const paddled = (p: SeatPlace): SeatPlace => Object.freeze({ ...p, paddle: true });
/** the place of one standing in what they wear (the jetpack, the wingsuit): the hips at y over its origin as on foot,
 * the legs straight, not lifted as a sitter is (their soles on its feet) */
export const standing = (y: number): SeatPlace => Object.freeze({ x: 0, y, z: 0, legs: 0 });
// n places in rows with a grown-up's hips at height y, across at xs, from z0 back by dz
export const rows = (n: number, xs: readonly number[], y: number, z0: number, dz: number): SeatPlace[] =>
  Array.from({ length: n }, (_, i) => at(xs[i % xs.length], y, z0 - Math.floor(i / xs.length) * dz));
// (the figure is not scaled with the look: its lift is not)
export const scaled = (s: number, p: SeatPlace): SeatPlace => Object.freeze({ ...p, x: p.x * s, y: (p.y - LIFT) * s + LIFT, z: p.z * s });

// The seat view's eyes: a little over the middle of the head and ahead of its face, so that the own head (not drawn
// then) would not be in the way; the near plane there short enough that a neighbour's shoulder (~0.4 m off) is not cut
/** where a player sitting at p looks from (the same frame as p) */
export const seatEye = (p: SeatPlace) => ({ x: p.x, y: p.y + EYE_UP, z: p.z + EYE_AHEAD });
/** the camera's near plane (m) at the seat view's eyes */
export const SEAT_NEAR = 0.15;
// a gunner's place: seatEye's inverse of the mount, so figure, camera and the host's shot share one point
const behind = (m: Mount, legs: number): SeatPlace => Object.freeze({ x: m.at.x, y: m.at.y - EYE_UP, z: m.at.z - EYE_AHEAD, legs });

export const spec = (role: Role, index: number, place?: SeatPlace, mount?: Mount): SeatSpec => Object.freeze({ role, index, ...(place && { place }), ...(mount && { mount }) });
// a vehicle type's seats, in the order the seat switch goes round them: the controls (their place, or 'afar': flown
// from afar, nobody drawn there; their mount), then each other seat as its place or, a gunner's, its mount (the figure
// behind it, legs so). Sat in, the controls always have a place: a look's own figure (a motorbike's rider of the
// traffic) is gone once a player sits there, so the player's figure is the only one drawn on it
/** a type with no controls: one gunner's seat at mount, the figure behind it, legs so (a gun standing on its own) */
export const gunOnly = (mount: Mount, legs: number): readonly SeatSpec[] => Object.freeze([spec('passenger', 0, behind(mount, legs), mount)]);
export const seats = (role:'driver' | 'pilot', controls: SeatPlace | 'afar', others: readonly (SeatPlace | { mount: Mount; legs: number })[] = [], mount?: Mount): readonly SeatSpec[] =>
  Object.freeze([spec(role, 0, controls === 'afar' ? undefined : controls, mount), ...others.map((o, i) => 'mount' in o ? spec('passenger', i, behind(o.mount, o.legs), o.mount) : spec('passenger', i, o))]);
