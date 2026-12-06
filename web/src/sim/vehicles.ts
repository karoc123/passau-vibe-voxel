// The vehicle catalog: what can be driven, as data (no three.js, no DOM, no Rapier: the world sim, the player's car and
// a server share it; tools/core-deps.mjs scans it with the sim). Each type: its body on Rapier's raycast wheels
// (physics/rapier/vehicle.ts createVehicle: the chassis' box, mass, wheels, engine, brakes, top speed, and what it
// tunes differently from the ride, RIDE), its length in the traffic, and its model (boxes in its own frame:
// x left, y up from the ground, z forward; drawn by view/meshes.ts). docs/vehicles.md "Driving": the mix.
import { frozen } from '../core/frozen';
import type { VehicleId } from './contract/ids';
import { FIGURE_SCALE } from './figure';

// The chassis and its drive: half extents of the chassis' box (m; its bottom 0.45 m under the body's origin), mass
// (kg), wheels (chassis space; the front ones steer, the rear ones are driven), the engine's force per driven wheel
// (N), the brakes (Rapier's brake impulse a wheel), the top speed (m/s, the engine cut off over it), ride: the ground's
// height under the body's origin at rest. tune: what differs from RIDE (below) and the steering (car.ts: steer,
// the front wheels' most angle, rad; steerFall, m/s: the angle halved at this speed; latG, g: at speed the angle no
// more than turns it at this sideways acceleration, the whole lock asking that and no more; steerRamp, s: the input
// turns the bars from straight to full lock over this long, back twice as fast, instead of at once). bike: a
// two-wheeler (car.ts: kept upright on its wheels, drawn leaning into its turns; its four wheels hidden, two drawn).
export interface CarBuild {
  half: { x: number; y: number; z: number }; mass: number; wheels: { x: number; z: number; front: boolean; radius?: number }[];
  engine: number; brake: number; top: number; ride: number;
  suspension?: { radius: number; rest: number; travel: number }; // m, for the raycast wheels
  tune?: Tune; bike?: boolean;
  // pedalled (a bicycle): no tank; the rider's power (W per kg of bike and rider) caps the push (engine: N per driven
  // wheel at most, a standing start), air drag slows it by drag * v^2 (per m), it freewheels with the pedals still
  pedal?: { power: number; drag: number };
  // a bike's rider is thrown off by this much speed lost head on (m/s; player-car.ts fallHead, FALL_HEAD by default)
  fall?: number;
  // every wheel driven (the engine's force per wheel on all four), not the rear ones alone
  awd?: boolean;
}
export interface Tune {
  stiffness?: number; compression?: number; relaxation?: number; downforce?: number; gripFront?: number; gripRear?: number;
  regen?: number; side?: number; powerOversteer?: number; com?: number; rollLever?: number; steer?: number; steerFall?: number; latG?: number; steerRamp?: number;
}

// The ride (physics/rapier/vehicle.ts, car.ts). Rapier's raycast wheels have no mass of their own: each pushes the chassis with
// mass * (stiffness * compression - damping * its speed) (damping: `compression` while it is pushed in, `relaxation`
// while it extends), never pulls, and leaves the ground once its spring is back at its rest length, so it hangs only
// as far as the car sags on it (g * gravity / (4 stiffness): a stiffer spring loses the ground sooner over a crest).
// - stiffness, compression, relaxation: per wheel (heave ~sqrt(stiffness) / pi Hz, damping ratio ~damping /
//   sqrt(stiffness))
// - gravity: the car's own gravity (a multiple of g): how fast it comes back down over a crest
// - downforce: pressed onto its wheels' ground (along its own down) by this many g at 50 km/h, with the speed squared
//   (at most twice that), while a wheel touches: more grip and a body that stays on the road over crests at speed
// - gripFront, gripRear: the tyres' frictionSlip (the most force per load); side: their lateral stiffness
// - regen: share of full braking when an electric car's pedals are released
// - powerOversteer: share of the rear lateral stiffness lost under full engine power
// - com: the centre of mass' drop under the body's origin (m)
// - rollLever: added leverage for lateral load transfer in a turn (m)
// - patch: the dampers take the ground's slope over this many m either side of a wheel's contact (0: the facet's, as
//   Rapier), kinkMax: ... where it differs from the facet's by less than this (normals' distance; see car.ts dampers())
// Read-only (DEFAULT_TUNING.ride, sim/tuning.ts); tools/rapier-car.mjs --set key=value,... runs the scenarios with a
// copy that differs.
export const RIDE = frozen({
  stiffness: 34, compression: 4, relaxation: 5.5, gravity: 1.25, downforce: 0.4, gripFront: 1.6, gripRear: 1.5, side: 1, com: 0.45,
  patch: 0.8, kinkMax: 0.08,
});
export type RideTuning = typeof RIDE;

// A model part: a box w x h x l (m), its bottom centre at (x, y, z), and its colour: 'paint' (the vehicle's own,
// per instance), 'head' or 'tail' (its lamps: lit at night, the tail lamps brighter when braking), or a colour of
// PALETTE. A figure's clothes are only the type Worn, which seated() alone gives: a rider written into a model on its
// own, at a size of its own, does not compile.
export type Part = [w: number, h: number, l: number, x: number, y: number, z: number, colour: 'paint' | 'head' | 'tail' | Exclude<keyof typeof PALETTE, Wear> | Worn];
export const PALETTE = {
  tyre: '#161616', glass: '#1d2329', trim: '#2b2b2b', steel: '#8c8f93', jeans: '#2b3240', jacket: '#26292e', skin: '#e0b48f', serviceBlue: '#234d88', beaconBlue: '#234777',
};
export const WEAR = ['jeans', 'jacket', 'skin'] as const;
type Wear = (typeof WEAR)[number];
declare const sized: unique symbol;
type Worn = Wear & { readonly [sized]: true };
type FigurePart = [w: number, h: number, l: number, x: number, y: number, z: number, colour: 'paint' | 'glass' | Wear];

// a figure seated on a vehicle, written at a grown-up's size, drawn at the figure's (sim/figure.ts) like every other
// one: shrunk towards at (y, z), the point that stays where the grown-up's was (the hips on the seat, the hands on the
// grips)
function seated(at: { y: number; z: number }, parts: FigurePart[]): Part[] {
  const S = FIGURE_SCALE;
  return parts.map(([w, h, l, x, y, z, c]) => [w * S, h * S, l * S, x * S, at.y + (y - at.y) * S, at.z + (z - at.z) * S, c as Part[6]]);
}

export interface VehicleType {
  id: VehicleId;
  name: string;
  build: CarBuild;
  len: number; // m: its length in the traffic (its spacing; the drive's obstacles)
  chase: { back: number; up: number }; // m from the vehicle pose at normal zoom
  paint?: string; // its own colour (a bus's yellow), else the traffic car's
  model: Part[];
  /** the parts of model that are a rider of the traffic's (gone from a vehicle a player took, or out of the traffic) */
  rider?: readonly Part[];
  /** blue lights its driver switches on and off with its siren: the lamps, flashing in turn, and their parts in model */
  signal?: Signal;
  /** where its hose comes off it (m, its frame: x to its left, y up from its base, z ahead): pulled from there by a
   * player on foot (sim/hose.ts) */
  hose?: { x: number; y: number; z: number };
  /** sat on rather than in (a motorbike, a bicycle, a quad): got on, called by its name */
  astride?: true;
}

/** a lamp of a signal, a box in the vehicle's frame (m): its size and its bottom centre, as a Part's */
export type Lamp = [w: number, h: number, l: number, x: number, y: number, z: number];
export interface Signal { lamps: readonly Lamp[] }

// (the lamps unlit are part of the model: the lit glass is drawn over them while the signal is on)
const signal = (...lamps: Lamp[]): { signal: Signal; parts: Part[] } =>
  ({ signal: { lamps }, parts: lamps.map((l): Part => [...l, 'beaconBlue']) });

const wheels4 = (x: number, zf: number, zr: number) => [
  { x, z: zf, front: true }, { x: -x, z: zf, front: true }, { x, z: zr, front: false }, { x: -x, z: zr, front: false },
];
// a car's four wheels (boxes, as the traffic's): w x d each, at x either side, front zf and rear zr
const tyres = (x: number, zf: number, zr: number, w = 0.3, d = 0.6, l = 0.7): Part[] =>
  [[w, d, l, -x, 0, zf, 'tyre'], [w, d, l, x, 0, zf, 'tyre'], [w, d, l, -x, 0, zr, 'tyre'], [w, d, l, x, 0, zr, 'tyre']];
// a pair of lamps either side of the middle, `x` out, at height y and z
const lamps = (kind: 'head' | 'tail', x: number, y: number, z: number, w = 0.4, h = 0.2): Part[] =>
  [[w, h, 0.1, -x, y, z, kind], [w, h, 0.1, x, y, z, kind]];

// a bus of `len` m (the traffic's: 12): its chassis as high as its body (the traffic's 2.55 m less the wheels)
export const busBuild = (len: number): CarBuild => ({
  half: { x: 1.25, y: 0.95, z: len / 2 - 0.1 }, mass: 11000, wheels: wheels4(1.1, len / 2 - 2.4, -(len / 2 - 3)),
  engine: 14000, brake: 400, top: 17, ride: 0.84,
});

// (VehicleId, the types' names: contract/ids.ts)

const TRACTOR_FRONT_R = 0.39, TRACTOR_REAR_R = 0.79;
const POLICE_SIGNAL = signal([0.27, 0.12, 0.26, -0.39, 1.77, 0.32], [0.27, 0.12, 0.26, 0.39, 1.77, 0.32]);
const FIRE_SIGNAL = signal([0.34, 0.14, 0.28, -0.62, 2.76, 2.95], [0.34, 0.14, 0.28, 0.62, 2.76, 2.95]);

// a motorbike's rider of the traffic: legs along the tank, torso leaning on the bars, arms to the grips, a helmet in the
// bike's colour; its hips kept on the saddle and its hands on the grips, so a smaller one sits further forward
const MOTO_RIDER = seated({ y: 0.84, z: 0.43 }, [
  [0.38, 0.2, 0.62, 0, 0.84, -0.12, 'jeans'], [0.12, 0.42, 0.18, -0.21, 0.42, 0.06, 'jeans'], [0.12, 0.42, 0.18, 0.21, 0.42, 0.06, 'jeans'],
  [0.44, 0.56, 0.3, 0, 1.0, -0.22, 'jacket'], [0.1, 0.1, 0.62, -0.25, 1.24, 0.12, 'jacket'], [0.1, 0.1, 0.62, 0.25, 1.24, 0.12, 'jacket'],
  [0.3, 0.3, 0.32, 0, 1.56, -0.12, 'paint'], [0.26, 0.1, 0.06, 0, 1.64, 0.05, 'glass'],
]);

export const VEHICLES: Record<VehicleId, VehicleType> = {
  // the traffic's car, as the player's has always driven (its numbers are tools/rapier-car.mjs's: keep them)
  car: {
    id: 'car', name: 'Car', len: 4.6,
    chase: { back: 9, up: 3.6 },
    build: { half: { x: 0.9, y: 0.45, z: 2.1 }, mass: 1200, wheels: wheels4(0.82, 1.35, -1.3), engine: 2600, brake: 45, top: 22, ride: 0.84 },
    model: [
      [1.8, 0.75, 4.4, 0, 0.3, 0, 'paint'], [1.62, 0.62, 2.3, 0, 1.05, -0.25, 'paint'],
      [1.66, 0.5, 2.2, 0, 1.1, -0.25, 'glass'], [0.3, 0.6, 0.7, -0.8, 0, 1.3, 'tyre'], [0.3, 0.6, 0.7, 0.8, 0, 1.3, 'tyre'],
      [0.3, 0.6, 0.7, -0.8, 0, -1.35, 'tyre'], [0.3, 0.6, 0.7, 0.8, 0, -1.35, 'tyre'],
      ...lamps('head', 0.6, 0.65, 2.2), ...lamps('tail', 0.6, 0.7, -2.2),
    ],
  },
  city: {
    id: 'city', name: 'City car', len: 3.04,
    chase: { back: 7.3, up: 3.1 },
    build: {
      half: { x: 0.69, y: 0.65, z: 1.45 }, mass: 820, wheels: wheels4(0.61, 1.02, -0.99),
      engine: 2100, brake: 36, top: 24, ride: 0.78,
      suspension: { radius: 0.3, rest: 0.35, travel: 0.35 },
      tune: { stiffness: 40, downforce: 0.28, steer: 0.8, steerFall: 15, latG: 0.95 },
    },
    model: [
      [1.4, 0.68, 2.93, 0, 0.27, 0.015, 'paint'], [1.27, 0.69, 1.9, 0, 0.92, -0.32, 'paint'],
      [1.36, 0.49, 1.96, 0, 1.03, -0.32, 'glass'], [1.42, 0.13, 2.03, 0, 1.52, -0.33, 'paint'],
      [1.32, 0.13, 0.2, 0, 0.37, 1.41, 'trim'], [1.31, 0.12, 0.12, 0, 0.39, -1.45, 'trim'],
      ...tyres(0.61, 1.02, -0.99, 0.24, 0.6, 0.59),
      ...lamps('head', 0.49, 0.63, 1.47, 0.26, 0.17), ...lamps('tail', 0.56, 0.68, -1.45, 0.13, 0.24),
    ],
  },
  // fast, low and grippy: twice the car's pull, stiffer and lower, more downforce
  coupe: {
    id: 'coupe', name: 'Coupé', len: 4.6,
    chase: { back: 8.5, up: 3.4 },
    build: {
      half: { x: 0.92, y: 0.36, z: 2.2 }, mass: 1250, wheels: wheels4(0.84, 1.42, -1.38), engine: 4600, brake: 62, top: 50, ride: 0.84,
      tune: { stiffness: 44, compression: 4.6, relaxation: 6.2, downforce: 0.6, gripFront: 2.0, gripRear: 1.95, com: 0.5 },
    },
    model: [
      [1.86, 0.55, 4.5, 0, 0.28, 0, 'paint'], [1.56, 0.42, 1.9, 0, 0.83, -0.4, 'paint'],
      [1.6, 0.34, 1.78, 0, 0.86, -0.38, 'glass'], [1.74, 0.06, 0.4, 0, 1.0, -2.02, 'paint'],
      [0.08, 0.2, 0.08, -0.6, 0.82, -2.02, 'trim'], [0.08, 0.2, 0.08, 0.6, 0.82, -2.02, 'trim'],
      ...tyres(0.82, 1.42, -1.38, 0.32, 0.62, 0.72),
      ...lamps('head', 0.62, 0.58, 2.22, 0.44, 0.12), ...lamps('tail', 0.62, 0.62, -2.22, 0.5, 0.12),
    ],
  },
  classic: {
    id: 'classic', name: 'Classic RWD', len: 4.77,
    chase: { back: 9.6, up: 3.5 },
    build: {
      half: { x: 0.89, y: 0.54, z: 2.27 }, mass: 1300, wheels: wheels4(0.82, 1.56, -1.32),
      engine: 4200, brake: 55, top: 35, ride: 0.84,
      tune: { stiffness: 32, gripFront: 1.85, gripRear: 1.9, powerOversteer: 0.932, downforce: 0.15, steer: 0.65, steerFall: 19, latG: 1.05 },
    },
    model: [
      [1.84, 0.55, 4.48, 0, 0.34, 0.02, 'paint'], [1.64, 0.23, 1.43, 0, 0.78, 1.34, 'paint'],
      [1.58, 0.53, 1.99, 0, 0.91, -0.58, 'paint'], [1.63, 0.4, 2.05, 0, 0.99, -0.58, 'glass'],
      [1.64, 0.11, 1.86, 0, 1.39, -0.6, 'paint'], [1.77, 0.15, 0.17, 0, 0.43, 2.28, 'steel'],
      [1.8, 0.15, 0.18, 0, 0.43, -2.29, 'steel'], [1.18, 0.16, 0.05, 0, 0.6, 2.277, 'trim'],
      ...tyres(0.82, 1.56, -1.32, 0.29, 0.69, 0.71),
      ...lamps('head', 0.68, 0.66, 2.29, 0.23, 0.21), ...lamps('tail', 0.66, 0.63, -2.26, 0.32, 0.18),
    ],
  },
  police: {
    id: 'police', name: 'Police estate', len: 4.86, paint: '#ecf1f8', signal: POLICE_SIGNAL.signal,
    chase: { back: 9.5, up: 3.8 },
    build: {
      half: { x: 0.93, y: 0.57, z: 2.37 }, mass: 1630, wheels: wheels4(0.85, 1.48, -1.52),
      engine: 4050, brake: 67, top: 39, ride: 0.84,
      tune: { stiffness: 38, gripFront: 1.7, gripRear: 1.64 },
    },
    model: [
      [1.9, 0.67, 4.76, 0, 0.32, 0, 'paint'], [1.72, 0.64, 3.15, 0, 0.98, -0.65, 'paint'],
      [1.76, 0.48, 3.19, 0, 1.08, -0.65, 'glass'], [1.8, 0.1, 3.28, 0, 1.59, -0.65, 'paint'],
      [1.92, 0.27, 4.22, 0, 0.67, -0.11, 'serviceBlue'], [1.53, 0.21, 0.07, 0, 0.71, -2.405, 'serviceBlue'],
      [1.12, 0.07, 0.32, 0, 1.694, 0.32, 'trim'], ...POLICE_SIGNAL.parts,
      ...tyres(0.85, 1.48, -1.52, 0.32, 0.68, 0.71),
      ...lamps('head', 0.63, 0.68, 2.37, 0.35, 0.16), ...lamps('tail', 0.67, 0.66, -2.38, 0.31, 0.18),
    ],
  },
  electric: {
    id: 'electric', name: 'Electric sport sedan', len: 4.9,
    chase: { back: 9.5, up: 3.5 },
    build: {
      half: { x: 0.95, y: 0.52, z: 2.39 }, mass: 1950, wheels: wheels4(0.86, 1.52, -1.5),
      engine: 10800, brake: 82, top: 52, ride: 0.84,
      tune: { stiffness: 43, compression: 4.6, relaxation: 6.1, com: 0.56, gripFront: 2.15, gripRear: 2.3, downforce: 0.36, steer: 0.57, latG: 1.1, regen: 0.28 },
    },
    model: [
      [1.92, 0.52, 4.77, 0, 0.28, 0, 'paint'], [1.85, 0.15, 4.65, 0, 0.7, 0.04, 'paint'],
      [1.62, 0.63, 2.79, 0, 0.82, -0.22, 'paint'], [1.69, 0.4, 2.86, 0, 0.97, -0.22, 'glass'],
      [1.55, 0.11, 2.5, 0, 1.38, -0.34, 'trim'], [1.8, 0.13, 0.07, 0, 0.34, 2.4, 'trim'],
      [1.8, 0.13, 0.07, 0, 0.34, -2.4, 'trim'],
      ...tyres(0.86, 1.52, -1.5, 0.32, 0.72, 0.72),
      ...lamps('head', 0.65, 0.68, 2.4, 0.37, 0.075), [1.66, 0.075, 0.09, 0, 0.69, -2.399, 'tail'],
    ],
  },
  fireEngine: {
    id: 'fireEngine', name: 'Fire engine', len: 7.42, paint: '#c92d23', signal: FIRE_SIGNAL.signal,
    // (at its tail, low on its right, under the rear bar)
    hose: { x: -0.7, y: 1.05, z: -3.62 },
    chase: { back: 13, up: 5.2 },
    build: {
      half: { x: 1.16, y: 1.29, z: 3.56 }, mass: 5800, wheels: wheels4(1.02, 2.45, -2.04),
      engine: 12200, brake: 178, top: 26, ride: 0.96,
      suspension: { radius: 0.47, rest: 0.39, travel: 0.35 },
      tune: { stiffness: 30, compression: 3.8, relaxation: 5.1, com: 0.38, gripFront: 1.65, gripRear: 1.63, steer: 0.57 },
    },
    model: [
      [2.28, 0.83, 7.08, 0, 0.42, 0, 'paint'], [2.13, 1.48, 2.48, 0, 1.22, 2.24, 'paint'],
      [2.18, 0.58, 2.55, 0, 1.91, 2.24, 'glass'], [2.23, 1.38, 4.33, 0, 1.16, -1.32, 'paint'],
      [2.3, 0.12, 4.27, 0, 1.22, -1.31, 'steel'],
      [0.09, 0.85, 3.78, -1.114, 1.42, -1.37, 'steel'], [0.09, 0.85, 3.78, 1.114, 1.42, -1.37, 'steel'],
      [1.71, 0.36, 0.08, 0, 1.59, -3.49, 'steel'], [2.18, 0.16, 0.22, 0, 0.56, 3.57, 'trim'],
      [2.18, 0.17, 0.22, 0, 0.58, -3.57, 'trim'],
      [0.43, 0.18, 0.56, 0, 2.53, -0.84, 'steel'], [0.31, 0.36, 0.34, 0, 2.69, -0.86, 'trim'],
      [0.27, 0.13, 0.27, 0, 3.055, -0.86, 'steel'],
      [1.6, 0.06, 0.34, 0, 2.7, 2.95, 'trim'], ...FIRE_SIGNAL.parts,
      ...tyres(1.02, 2.45, -2.04, 0.37, 0.94, 0.91),
      ...lamps('head', 0.77, 0.78, 3.56, 0.38, 0.25), ...lamps('tail', 0.9, 0.96, -3.57, 0.19, 0.41),
    ],
  },
  tractor: {
    id: 'tractor', name: 'Tractor', len: 4.12, paint: '#457446',
    chase: { back: 9.5, up: 4.3 },
    build: {
      half: { x: 0.94, y: 1.03, z: 1.98 }, mass: 3400,
      wheels: wheels4(0.82, 1.41, -1.02).map((w) => ({ ...w, radius: w.front ? TRACTOR_FRONT_R : TRACTOR_REAR_R })),
      engine: 13100, brake: 110, top: 7, ride: 1.12,
      suspension: { radius: 0.49, rest: 0.53, travel: 0.45 },
      tune: { stiffness: 28, compression: 3.8, relaxation: 5.3, gripFront: 1.8, gripRear: 2.45, downforce: 0, steer: 0.57 },
    },
    model: [
      [1.32, 0.52, 3.71, 0, 0.64, -0.02, 'trim'], [1.14, 0.53, 2.22, 0, 1.08, 0.88, 'paint'],
      [1.05, 0.43, 0.04, 0, 1.14, 2.01, 'trim'], [0.82, 0.13, 0.92, 0, 1.16, -0.72, 'steel'],
      [0.46, 0.14, 0.46, 0, 1.43, -1.05, 'trim'], [0.43, 0.34, 0.1, 0, 1.48, -1.26, 'trim'],
      [0.1, 0.72, 0.11, 0.42, 1.55, 1.14, 'trim'], [0.14, 0.04, 0.15, 0.42, 2.27, 1.14, 'steel'],
      [1.62, 0.1, 1.28, 0, 2.62, -0.77, 'paint'], [1.35, 0.16, 0.08, 0, 0.81, -1.92, 'steel'],
      ...[-1, 1].flatMap((side): Part[] => [
        [0.25, 2 * TRACTOR_FRONT_R, 0.7, side * 0.82, 0, 1.41, 'tyre'],
        [0.46, 2 * TRACTOR_REAR_R, 1.39, side * 0.82, 0, -1.02, 'tyre'],
        [0.055, 0.36, 0.36, side * 0.947, 0.21, 1.41, 'steel'], [0.06, 0.69, 0.64, side * 1.052, 0.45, -1.02, 'steel'],
        [0.47, 0.12, 1.51, side * 0.81, 1.59, -1.02, 'paint'],
        [0.08, 1.17, 0.08, side * 0.57, 1.46, -1.21, 'trim'], [0.07, 0.98, 0.07, side * 0.56, 1.66, -0.26, 'trim'],
      ]),
      ...lamps('head', 0.4, 1.29, 2.02, 0.21, 0.18), ...lamps('tail', 0.82, 1.62, -1.81, 0.2, 0.13),
    ],
  },
  ape: {
    id: 'ape', name: 'Ape', len: 3.17,
    chase: { back: 7.6, up: 3.15 },
    build: {
      half: { x: 0.64, y: 0.71, z: 1.53 }, mass: 530,
      wheels: [{ x: 0, z: 1.04, front: true, radius: 0.28 },
        { x: 0.53, z: -0.88, front: false }, { x: -0.53, z: -0.88, front: false }],
      engine: 1450, brake: 27, top: 9.5, ride: 0.75,
      suspension: { radius: 0.31, rest: 0.37, travel: 0.35 },
      tune: { stiffness: 32, compression: 3.9, relaxation: 5.4, com: 0.29, rollLever: 0.46, downforce: 0.08,
        gripFront: 1.65, gripRear: 1.6, steer: 0.64, latG: 0.86 },
    },
    model: [
      [0.98, 0.26, 2.67, 0, 0.36, -0.1, 'trim'], [1.01, 1.14, 1.27, 0, 0.57, 0.73, 'paint'],
      [1.05, 0.53, 1.32, 0, 1.06, 0.73, 'glass'], [1.05, 0.11, 1.38, 0, 1.65, 0.73, 'paint'],
      [0.79, 0.31, 0.26, 0, 0.68, 1.37, 'paint'], [0.43, 0.18, 0.66, 0, 0.51, 1.07, 'paint'],
      [0.33, 0.18, 0.07, 0, 0.75, 1.54, 'head'],
      [1.31, 0.19, 1.66, 0, 0.62, -0.74, 'paint'], [1.18, 0.025, 1.51, 0, 0.81, -0.75, 'steel'],
      [1.29, 0.31, 0.08, 0, 0.812, -1.542, 'paint'], [0.07, 0.31, 1.59, 0.62, 0.815, -0.743, 'paint'],
      [0.07, 0.31, 1.59, -0.62, 0.815, -0.743, 'paint'],
      [0.19, 0.56, 0.55, 0, 0, 1.04, 'tyre'], [0.22, 0.62, 0.6, 0.53, 0, -0.88, 'tyre'], [0.22, 0.62, 0.6, -0.53, 0, -0.88, 'tyre'],
      ...lamps('tail', 0.52, 0.68, -1.53, 0.16, 0.12),
    ],
  },
  // a transporter: heavy, slow, soft
  van: {
    id: 'van', name: 'Van', len: 5.4,
    chase: { back: 10.5, up: 4.2 },
    build: {
      half: { x: 1.0, y: 0.9, z: 2.55 }, mass: 2400, wheels: wheels4(0.88, 1.75, -1.7), engine: 3400, brake: 85, top: 26, ride: 0.84,
      tune: { stiffness: 24, compression: 3.0, relaxation: 4.2, downforce: 0.25, gripFront: 1.4, gripRear: 1.35, steer: 0.5 },
    },
    model: [
      [1.96, 1.8, 5.2, 0, 0.3, 0, 'paint'], [1.98, 0.55, 1.2, 0, 1.3, 1.55, 'glass'], [1.8, 0.6, 0.06, 0, 1.25, 2.6, 'glass'],
      [1.8, 0.55, 0.06, 0, 1.3, -2.6, 'glass'], [1.98, 0.08, 5.22, 0, 0.55, 0, 'trim'],
      ...tyres(0.86, 1.75, -1.7, 0.3, 0.66, 0.72),
      ...lamps('head', 0.68, 0.75, 2.58, 0.36, 0.2), ...lamps('tail', 0.86, 0.9, -2.58, 0.18, 0.38),
    ],
  },
  camper: {
    id: 'camper', name: 'Camper van', len: 6.6, paint: '#e7ddc4',
    chase: { back: 12.5, up: 5 },
    build: {
      half: { x: 1.1, y: 1.17, z: 3.15 }, mass: 3700, wheels: wheels4(0.94, 2.0, -1.83),
      engine: 4600, brake: 125, top: 20, ride: 0.84,
      tune: { stiffness: 29, compression: 3.8, relaxation: 5.2, gripFront: 1.5, gripRear: 1.42, steer: 0.48 },
    },
    model: [
      [2.17, 0.75, 6.4, 0, 0.34, 0, 'paint'], [2.07, 1.35, 1.9, 0, 1.06, 2.15, 'paint'],
      [2.18, 2.36, 4.45, 0, 0.54, -0.96, 'paint'], [2.13, 0.44, 1.55, 0, 2.45, 1.85, 'paint'],
      [1.86, 0.53, 0.06, 0, 1.64, 3.11, 'glass'], [2.09, 0.54, 0.7, 0, 1.64, 2.47, 'glass'],
      [2.2, 0.53, 1.45, 0, 1.78, -1.6, 'glass'], [2.21, 0.11, 4.4, 0, 1.32, -0.96, 'steel'],
      [1.86, 0.53, 0.06, 0, 1.78, -3.2, 'glass'], [0.78, 0.12, 0.67, 0, 2.9, -0.7, 'trim'],
      ...tyres(0.94, 2.0, -1.83, 0.34, 0.72, 0.76),
      ...lamps('head', 0.71, 0.72, 3.2), ...lamps('tail', 0.89, 0.86, -3.2, 0.2, 0.35),
    ],
  },
  // a pickup: between the car and the van, a load bed behind its cab
  pickup: {
    id: 'pickup', name: 'Pickup', len: 5.4,
    chase: { back: 10, up: 4 },
    build: {
      half: { x: 0.95, y: 0.55, z: 2.6 }, mass: 1900, wheels: wheels4(0.86, 1.7, -1.6), engine: 3800, brake: 70, top: 30, ride: 0.84,
      tune: { stiffness: 30, compression: 3.6, relaxation: 5, gripFront: 1.55, gripRear: 1.45 },
    },
    model: [
      [1.9, 0.8, 5.3, 0, 0.35, 0, 'paint'], [1.8, 0.75, 1.9, 0, 1.15, 0.6, 'paint'], [1.84, 0.5, 1.7, 0, 1.2, 0.6, 'glass'],
      [0.1, 0.42, 2.1, -0.9, 1.15, -1.55, 'paint'], [0.1, 0.42, 2.1, 0.9, 1.15, -1.55, 'paint'], [1.9, 0.42, 0.1, 0, 1.15, -2.6, 'paint'],
      [1.7, 0.02, 2.1, 0, 1.15, -1.55, 'trim'],
      ...tyres(0.86, 1.7, -1.6, 0.32, 0.7, 0.76),
      ...lamps('head', 0.66, 0.85, 2.62, 0.4, 0.18), ...lamps('tail', 0.86, 1.1, -2.62, 0.16, 0.36),
    ],
  },
  offroad: {
    id: 'offroad', name: 'Off-roader', len: 4.65,
    chase: { back: 10, up: 4.3 },
    build: {
      half: { x: 1.02, y: 0.75, z: 2.2 }, mass: 2100, wheels: wheels4(0.94, 1.46, -1.42),
      engine: 5100, brake: 82, top: 28, ride: 1.09,
      suspension: { radius: 0.53, rest: 0.56, travel: 0.45 },
      tune: { stiffness: 14, compression: 2.8, relaxation: 4, com: 0.24, rollLever: 0.9, downforce: 0.13, gripFront: 1.8, gripRear: 1.74, steer: 0.52, latG: 0.7 },
    },
    model: [
      [1.97, 0.63, 4.24, 0, 0.53, 0.08, 'paint'], [1.88, 1.02, 2.8, 0, 1.1, -0.5, 'paint'],
      [1.93, 0.65, 2.85, 0, 1.23, -0.5, 'glass'], [2, 0.13, 2.98, 0, 2.01, -0.49, 'paint'],
      [2.05, 0.17, 0.24, 0, 0.56, 2.2, 'trim'], [2.04, 0.17, 0.24, 0, 0.55, -2.04, 'trim'],
      [0.74, 0.74, 0.25, 0, 0.76, -2.11, 'tyre'], [0.35, 0.35, 0.04, 0, 0.955, -2.24, 'steel'],
      ...tyres(0.94, 1.46, -1.42, 0.42, 1.06, 1.02),
      ...lamps('head', 0.69, 0.81, 2.23, 0.28, 0.24), ...lamps('tail', 0.83, 0.79, -2.09, 0.15, 0.27),
    ],
  },
  // an armoured car on four big wheels (never in the traffic): a slab-sided hull over a narrow belly, the wheels out
  // under its fenders, vision blocks for windows, a turret ring on its roof (its turret and MG turn with the gunner's
  // aim: view/mount-guns.ts); heavy, slow to pick up, soft over rough ground, 50 km/h at most (owner)
  armouredCar: {
    id: 'armouredCar', name: 'Armoured car', len: 5.8, paint: '#59613f',
    chase: { back: 12.5, up: 5.2 },
    build: {
      half: { x: 1.15, y: 0.8, z: 2.7 }, mass: 7200, wheels: wheels4(1.0, 1.75, -1.75),
      engine: 15500, brake: 230, top: 13.75, ride: 1.12,
      suspension: { radius: 0.56, rest: 0.56, travel: 0.42 },
      tune: { stiffness: 24, compression: 3.6, relaxation: 5, com: 0.3, rollLever: 0.5, downforce: 0.1, gripFront: 1.7, gripRear: 1.68, steer: 0.5, latG: 0.75 },
    },
    model: [
      [1.76, 0.8, 5.0, 0, 0.42, 0, 'paint'], [2.36, 0.52, 5.36, 0, 1.18, -0.02, 'paint'],
      [2.0, 0.3, 0.62, 0, 1.7, 2.04, 'paint'], [2.1, 0.66, 3.5, 0, 1.7, -0.6, 'paint'],
      [2.14, 0.2, 3.3, 0, 1.98, -0.6, 'glass'],
      [1.36, 0.28, 1.36, 0, 2.36, -0.82, 'paint'], [1.04, 0.3, 0.07, 0, 2.62, -0.22, 'paint'],
      [0.15, 0.15, 0.6, 0, 2.7, -0.2, 'trim'], [0.07, 0.07, 0.95, 0, 2.74, 0.55, 'steel'],
      [2.0, 0.22, 0.2, 0, 0.78, 2.8, 'trim'], [0.86, 0.86, 0.22, 0, 0.98, -2.82, 'tyre'],
      [0.08, 0.5, 0.08, 0.9, 2.36, -2.2, 'steel'],
      ...tyres(1.0, 1.75, -1.75, 0.44, 1.12, 1.12),
      ...lamps('head', 0.82, 1.38, 2.7, 0.24, 0.16), ...lamps('tail', 0.95, 1.4, -2.7, 0.16, 0.2),
    ],
  },
  // the traffic's bus (12 m)
  bus: {
    id: 'bus', name: 'Bus', len: 12, paint: '#f2c230',
    chase: { back: 17, up: 6.8 },
    build: busBuild(12),
    model: [
      [2.5, 1.0, 12, 0, 0.3, 0, 'paint'], [2.52, 1.05, 11.62, 0, 1.3, 0.2, 'glass'], [2.5, 0.55, 12, 0, 2.35, 0, 'paint'],
      [2.52, 0.12, 12.02, 0, 0.6, 0, 'trim'],
      ...tyres(1.06, 3.6, -3, 0.34, 0.9, 1.0),
      ...lamps('head', 0.85, 0.6, 6.0, 0.4, 0.22), ...lamps('tail', 1.0, 0.75, -6.0, 0.3, 0.35),
    ],
  },
  // a motorbike: four wheels under it (hidden, a narrow track: car.ts keeps it upright), two drawn; nimble, quick,
  // leaning into its turns (drawn: car.ts lean). Its steering: a ~2.7 m circle at walking pace (a real bike's ~2.5-3),
  // at speed well inside the car's circle (latG 3.5, the grip to hold it: at a real bike's 1 g it drew full lean on a
  // circle wider than a car's from 25 km/h on), the turn within a quarter second (tools/vehicles.mjs bike_turn)
  moto: {
    id: 'moto', name: 'Motorbike', len: 2.2,
    chase: { back: 6.5, up: 2.6 },
    build: {
      half: { x: 0.32, y: 0.5, z: 1.0 }, mass: 260, wheels: wheels4(0.3, 0.72, -0.72), engine: 1100, brake: 13, top: 39, ride: 0.84,
      tune: { gripFront: 2.4, gripRear: 2.3, com: 0.62, steer: 0.6, steerFall: 22, latG: 3.5, steerRamp: 0.25, downforce: 0.3 },
      bike: true,
    },
    astride: true,
    model: [
      [0.14, 0.64, 0.64, 0, 0, 0.72, 'tyre'], [0.16, 0.64, 0.64, 0, 0, -0.72, 'tyre'],
      [0.32, 0.34, 0.62, 0, 0.3, 0, 'trim'], [0.06, 0.06, 1.3, 0, 0.32, 0, 'steel'],
      [0.36, 0.26, 0.62, 0, 0.62, 0.2, 'paint'], [0.3, 0.12, 0.66, 0, 0.74, -0.36, 'trim'], [0.26, 0.14, 0.4, 0, 0.62, -0.72, 'paint'],
      [0.06, 0.62, 0.06, -0.1, 0.32, 0.66, 'steel'], [0.06, 0.62, 0.06, 0.1, 0.32, 0.66, 'steel'],
      [0.4, 0.32, 0.22, 0, 0.78, 0.6, 'paint'], [0.72, 0.05, 0.05, 0, 1.0, 0.46, 'trim'],
      [0.18, 0.12, 0.06, 0, 0.86, 0.72, 'head'], [0.16, 0.08, 0.06, 0, 0.78, -0.93, 'tail'],
      ...MOTO_RIDER,
    ],
    rider: MOTO_RIDER,
  },
  // a bicycle: the motorbike's machinery (four hidden wheels, kept upright, leaning) on a narrow, light frame that
  // fits footways, lanes and park paths; pedalled (~23 km/h on the flat, slower up, faster down: the rider's power
  // against the climb and the air), freewheeling, its rider thrown off by ~15 km/h lost head on. No rider of its own:
  // only players ride one (the traffic's cyclists are people on the crowd's bikes)
  bicycle: {
    id: 'bicycle', name: 'Bicycle', len: 1.75,
    chase: { back: 5.8, up: 2.7 },
    build: {
      half: { x: 0.22, y: 0.45, z: 0.82 }, mass: 90, wheels: wheels4(0.18, 0.55, -0.55), engine: 110, brake: 4, top: 14, ride: 0.84,
      tune: { gripFront: 2.2, gripRear: 2.1, com: 0.6, steer: 0.65, steerFall: 12, latG: 2.5, steerRamp: 0.22, downforce: 0.2 },
      bike: true, pedal: { power: 2.6, drag: 0.0099 }, fall: 4.2,
    },
    astride: true,
    model: [
      [0.06, 0.68, 0.68, 0, 0, 0.55, 'tyre'], [0.06, 0.68, 0.68, 0, 0, -0.55, 'tyre'],
      [0.05, 0.06, 0.1, 0, 0.3, 0.55, 'steel'], [0.05, 0.06, 0.1, 0, 0.3, -0.55, 'steel'],
      [0.05, 0.06, 1.0, 0, 0.62, 0, 'paint'], [0.05, 0.06, 0.62, 0, 0.32, -0.25, 'paint'],
      [0.05, 0.46, 0.06, 0, 0.32, -0.12, 'paint'], [0.05, 0.4, 0.06, 0, 0.32, 0.5, 'steel'],
      [0.05, 0.3, 0.05, 0, 0.66, 0.5, 'steel'], [0.56, 0.05, 0.05, 0, 0.96, 0.48, 'trim'],
      [0.05, 0.3, 0.05, 0, 0.68, -0.14, 'steel'], [0.16, 0.06, 0.26, 0, 0.98, -0.16, 'trim'],
      [0.16, 0.08, 0.08, 0, 0.26, 0.04, 'steel'], [0.1, 0.06, 0.04, 0, 0.82, 0.6, 'head'], [0.08, 0.05, 0.03, 0, 0.62, -0.84, 'tail'],
    ],
  },
  // a quad: four fat wheels close together under a light frame, sat astride, for the forest's and the fields' tracks a
  // car is too wide or heavy for. Fun before realism (owner): every wheel driven and grippy, so it claws up raw ground
  // stepping a metre every 1.6 m, where the off-roader stops; quick off the mark (0-50 in under 2 s), ~60 km/h; soft,
  // lightly damped springs with long travel, so it bounces over a rough track; its weight carried low (com), or a
  // landing off a terrace at speed rolled it over; a short wheelbase that turns on a few metres. Never in the traffic
  quad: {
    id: 'quad', name: 'Quad', len: 2.0,
    chase: { back: 6.6, up: 2.9 },
    build: {
      half: { x: 0.5, y: 0.28, z: 0.92 }, mass: 330, wheels: wheels4(0.47, 0.62, -0.62), engine: 700, brake: 14, top: 16.5, ride: 0.82,
      suspension: { radius: 0.3, rest: 0.42, travel: 0.4 },
      tune: { stiffness: 22, compression: 2.2, relaxation: 2.6, com: 0.8, downforce: 0.15, gripFront: 2.4, gripRear: 2.5,
        steer: 0.7, steerFall: 14, latG: 1.05, rollLever: 0.2 },
      awd: true,
    },
    astride: true,
    model: [
      ...tyres(0.47, 0.62, -0.62, 0.26, 0.6, 0.58),
      // the frame and footboards, the body over the engine, the mudguards over the wheels (the racks' rods on them too
      // thin to be seen this far: drawn as plates they were steel where the near look is the mudguards' paint)
      [0.46, 0.2, 1.5, 0, 0.3, 0, 'trim'], [0.22, 0.04, 0.5, 0.42, 0.36, 0, 'trim'], [0.22, 0.04, 0.5, -0.42, 0.36, 0, 'trim'],
      [0.44, 0.26, 0.62, 0, 0.5, 0.2, 'paint'], [1.12, 0.08, 0.66, 0, 0.66, 0.64, 'paint'], [1.12, 0.08, 0.66, 0, 0.68, -0.62, 'paint'],
      // the seat, the bars on their column
      [0.34, 0.12, 0.66, 0, 0.76, -0.28, 'trim'], [0.06, 0.32, 0.06, 0, 0.7, 0.36, 'steel'], [0.72, 0.05, 0.05, 0, 1.0, 0.34, 'trim'],
      ...lamps('head', 0.22, 0.6, 0.98, 0.14, 0.08), ...lamps('tail', 0.3, 0.66, -0.97, 0.12, 0.06),
    ],
  },
};
export const VEHICLE_IDS = Object.keys(VEHICLES) as VehicleId[];

// a car of the traffic or the player's (Car: its vt, else a bus or the car)
export function vehicleOf(c: { vt?: VehicleId; bus: boolean }): VehicleType { return VEHICLES[c.vt ?? (c.bus ? 'bus' : 'car')]; }
// what drives it: a bus of its own length, the catalog's otherwise
export function buildOf(c: { vt?: VehicleId; bus: boolean; len: number }): CarBuild {
  const t = vehicleOf(c);
  return t.id === 'bus' ? busBuild(c.len) : t.build;
}

// the box a type's model fills (m): half its width, height and length (its bottom on the ground)
export function modelHalf(t: VehicleType) {
  let x = 0, y = 0, z = 0;
  for (const [w, h, l, px, py, pz] of t.model) { x = Math.max(x, Math.abs(px) + w / 2); y = Math.max(y, py + h); z = Math.max(z, Math.abs(pz) + l / 2); }
  return { x, y: y / 2, z };
}

// Vehicle types are chosen by id without a random draw, as shares of 16800 among vehicles other than buses: a city
// car 1 in 10, a van 1 in 12, a coupé 1 in 14, a pickup 1 in 16, a motorbike 1 in 20, an electric 1 in 25, an
// off-roader 1 in 30, a camper van 1 in 56, a classic 1 in 60 and a police car 1 in 80. The rest are cars.
const SHARES = 16800;
const DRIVEN: readonly [VehicleId, number][] = [
  ['city', 1680], ['van', 1400], ['coupe', 1200], ['pickup', 1050], ['moto', 840], ['electric', 672], ['offroad', 560],
  ['camper', 300], ['classic', 280], ['police', 210],
];
// by the road also those too slow or too big for the traffic's lanes: a tractor and an Ape 1 in 40 each, a fire
// engine 1 in 80
const PARKED: readonly [VehicleId, number][] = [['tractor', 420], ['ape', 420], ['fireEngine', 210], ...DRIVEN];
function typeOf(id: number, types: readonly [VehicleId, number][]): VehicleId {
  let k = (Math.imul(id + 1, 2654435761) >>> 0) % SHARES;
  for (const [t, n] of types) { if (k < n) return t; k -= n; }
  return 'car';
}
export const trafficType = (id: number) => typeOf(id, DRIVEN);
export const parkedType = (id: number) => typeOf(id, PARKED);
