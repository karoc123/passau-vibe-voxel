import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import { PlaneCore } from '../../craft/plane-core';
import { PLANE, type PlaneConfig } from '../../craft/plane-flight';
import { at, seats, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The MG over its cowling, fixed ahead: the pilot aims by flying. It swings a little either way, so the host, which has
// the plane a ping later than the page drew it, can still aim at the page's point without letting the pilot aim off
// the nose
const GUN: Mount = Object.freeze({ weapon: 'hmg', at: Object.freeze({ x: 0, y: 1.1, z: 3.6 }), yaw: 0, arc: 2 * DEG, pitch: Object.freeze([-2 * DEG, 2 * DEG]) as readonly [number, number], nose: true });

// The combat plane (a single-seat fighter on floats, ~10 m): the floatplane's core and flight law with its own
// numbers. Faster and stiffer than the floatplane (level top ~270 km/h, 4.5 g, rolls at 110 deg/s, banks to 75 deg), so
// it turns inside the Danube's and the Inn's valleys (~90 m at 55 m/s, full bank); it still takes off from water, and
// on the wheels in its floats from a runway too (~80 m; its stand is at an airfield's paved strip). Its gun is aimed by flying it: the pilot's seat's mount (sim/seats.ts) follows the nose.
const LAW: PlaneConfig = frozen({
  ...PLANE,
  THRUST: 6.2, // level top at full throttle sqrt(THRUST / CD0) = 75 m/s (270 km/h)
  SPOOL: 3,
  KI: 5.5,
  V_STALL: 26, // m/s (94 km/h)
  N_MAX: 4.5,
  V_MAX: 115,
  BANK_MAX: 75 * DEG,
  BANK_FOLLOW: 4,
  ROLL_RATE: 110 * DEG,
  ROLL_ACCEL: 420 * DEG,
  PITCH_RATE: 32 * DEG,
  PITCH_FOLLOW: 6,
  PITCH_ACCEL: 80 * DEG,
  ALPHA_STALL: 13 * DEG,
  WING_X: 4.6,
  WING_Y: 0.1, // (a low wing)
  WING_Z: 0.4,
  WATER_SPEED: 38,
  V_TAKEOFF: 29,
  GEAR: frozen({ height: PLANE.FLOAT_H, rollingDrag: 0.5, brake: 3, step: 0.4, sink: 3, bank: 10 * DEG }),
  RESPAWN_SPEED: 50,
});

export const fighter = craft({
  type: 'fighter',
  family: 'plane',
  tuning: { law: LAW, tank: frozen({ full: 240, idle: 0.1 }) },
  core: (t) => new PlaneCore(t.law, t.tank),
  health: tough(130, 0.5, 1, 1, 0.3, 14),
  solid: {
    body: { hx: 0.55, hz: 3.9, y0: -LAW.GEAR!.height, top: 1.5 },
    wings: { hx: LAW.WING_X + 0.1, hz: 0.85, fwd: LAW.WING_Z, y0: LAW.WING_Y - 0.25, top: LAW.WING_Y + 0.25 },
  },
  // the pilot low under the canopy, at the gun
  seats: seats('pilot', at(0, 0.3, 0.2, 1.5), [], GUN),
  air: true,
  aloft: (c) => c.flight.aloft,
});
