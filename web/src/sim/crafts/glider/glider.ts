import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import { PlaneCore } from '../../craft/plane-core';
import { PLANE, type PlaneConfig } from '../../craft/plane-flight';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The glider (a single-seat sailplane, 15 m span): the planes' core and flight law with no engine. It glides 30:1 at
// 90 km/h and sinks slowest (0.73 m/s) at 68 km/h; circling at 45 deg it sinks ~1.2 m/s on a ~50 m radius, so a
// thermal's core (sim/thermals.ts) lifts it and the air between them brings it down in a few minutes. Hands off it
// settles at its trim speed. It is winched up from its stand at a grass strip to ~300 m and lands on its skid and
// wheel on any flat open ground.
const LAW: PlaneConfig = frozen({
  ...PLANE,
  THRUST: 0,
  // best glide where CD0 v^2 = KI g^2 / v^2: 25 m/s, ratio g / (2 CD0 v^2) = 30
  CD0: 2.62e-4,
  KI: 1.06,
  V_STALL: 16, // m/s (58 km/h)
  N_MAX: 4,
  V_MIN: 6,
  V_MAX: 70, // (never exceed, 250 km/h)
  BANK_MAX: 50 * DEG,
  BANK_FOLLOW: 2.5,
  ROLL_RATE: 40 * DEG, // (long wings roll slowly)
  ROLL_ACCEL: 160 * DEG,
  PITCH_RATE: 18 * DEG,
  ALPHA_STALL: 12 * DEG,
  CEILING: 900, // (over the thermals' tops: sim/thermals.ts)
  RADIUS: 0.5,
  HORIZON: 4,
  WING_X: 7.5,
  WING_Y: 0.35, // (a shoulder wing)
  WING_Z: 0.35,
  WING_R: 0.25,
  FLOAT_H: 0.75,
  WATER_SPEED: 0,
  // its skid and its one wheel: it slides to a stop, over a field's 1 m terraces too (its wingtips skidding over the
  // next one), and puts down more forgivingly than the light planes: a landing out is the end of every flight
  GEAR: frozen({ height: 0.75, rollingDrag: 1.2, brake: 3, step: 1.1, sink: 4, bank: 16 * DEG, rough: 1.1 }),
  BUMP_SPEED: 6,
  TAXI_TURN: 15 * DEG,
  V_TAKEOFF: 18,
  RESPAWN_SPEED: 25,
  RESPAWN_THROTTLE: 0,
  SOARS: true,
  TRIM_SPEED: 24,
  WINCH: frozen({ pull: 14, speed: 30, height: 300, time: 45, near: 40, climb: 32 * DEG }),
});

export const glider = craft({
  type: 'glider',
  family: 'plane',
  tuning: { law: LAW, tank: null },
  core: (t) => new PlaneCore(t.law, t.tank),
  health: tough(60, 0.8, 1, 1, 0.5, 10),
  solid: { body: { hx: 0.4, hz: 3.4, fwd: 0.2, y0: -LAW.GEAR!.height, top: 0.75 }, wings: { hx: LAW.WING_X, hz: 0.5, fwd: LAW.WING_Z, y0: LAW.WING_Y - 0.15, top: LAW.WING_Y + 0.15 } },
  seats: seats('pilot', at(0, -0.15, 1.5, 1.1)),
  air: true,
  aloft: (c) => c.flight.aloft,
});
