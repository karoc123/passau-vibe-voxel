import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import { PlaneCore } from '../../craft/plane-core';
import { PLANE, type PlaneConfig } from '../../craft/plane-flight';
import { at, seats, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The bomb aimer's sight in the glazed nose: ahead and down, never up (a bomb dropped from the plane's speed lands well
// ahead of under it, ~20 degrees down from 100 m), a little to either side. Its eyes are where the bomb leaves.
const SIGHT: Mount = Object.freeze({ weapon: 'bomb', at: Object.freeze({ x: 0, y: -0.25, z: 5.2 }), yaw: 0, arc: 35 * DEG,
  pitch: Object.freeze([-85 * DEG, -5 * DEG]) as readonly [number, number] });

// A twin-engined four-seat bomber (~12 m, 17 m span) on wheels: heavy and steady, slow to roll and to pull, so a bomb
// run is flown straight. Level top ~240 km/h, stalls at ~110, banks to 45 degrees. It takes a long field to lift off
// (~35 m/s), so from the menu it starts in the air.
const LAW: PlaneConfig = frozen({
  ...PLANE,
  THRUST: 4.4,
  SPOOL: 1.6,
  CD0: 0.00098, // level top at full throttle sqrt(THRUST / CD0) = 67 m/s (240 km/h)
  KI: 7,
  V_STALL: 30, // m/s (108 km/h)
  N_MAX: 2.5,
  V_MAX: 95,
  BANK_MAX: 45 * DEG,
  BANK_FOLLOW: 2,
  ROLL_RATE: 40 * DEG,
  ROLL_ACCEL: 120 * DEG,
  PITCH_RATE: 14 * DEG,
  PITCH_FOLLOW: 3.5,
  PITCH_ACCEL: 30 * DEG,
  WING_X: 8.3,
  WING_Y: 0.3, // (a shoulder wing)
  WING_Z: 0.6,
  WING_R: 0.35,
  FLOAT_H: 1.0, // (no floats: the belly; any water is a splash)
  WATER_SPEED: 0,
  GEAR: frozen({ height: 2.0, rollingDrag: 0.4, brake: 3, step: 0.4, sink: 3, bank: 8 * DEG }),
  BUMP_SPEED: 8,
  TAXI_TURN: 25 * DEG,
  V_TAKEOFF: 35,
  RESPAWN_AGL: 100,
  RESPAWN_SPEED: 50,
  RESPAWN_THROTTLE: 0.7,
});

export const bomberPlane = craft({
  type: 'bomberPlane',
  family: 'plane',
  tuning: { law: LAW, tank: frozen({ full: 300, idle: 0.1 }) },
  core: (t) => new PlaneCore(t.law, t.tank),
  health: tough(200, 0.4, 1, 1, 0.3, 14),
  // the fuselage from the wheels to the canopy's top, the glazed nose to the tail; the wings across their chord
  solid: {
    body: { hx: 0.9, hz: 6.1, fwd: -0.1, y0: -LAW.GEAR!.height, top: 1.5 },
    wings: { hx: LAW.WING_X + 0.2, hz: 1.2, fwd: LAW.WING_Z, y0: LAW.WING_Y - 0.3, top: LAW.WING_Y + 0.3 },
  },
  // the pilot under the canopy on top; the bomb aimer low in the glazed nose, at the sight; two passengers side by side
  // behind them in the nose, before its bulkhead, their eyes in its glass (under the blister on top the roof hid all
  // of the ground: the owner's "sees almost nothing")
  seats: seats('pilot', at(0, 0.5, 2.8, 1.4), [{ mount: SIGHT, legs: 0.6 }, at(0.38, -0.65, 4.49, 0.6), at(-0.38, -0.65, 4.49, 0.6)]),
  air: true,
  aloft: (c) => c.flight.aloft,
});
