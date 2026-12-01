import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import { PlaneCore } from '../../craft/plane-core';
import { PLANE } from '../../craft/plane-flight';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

const LAW = frozen({
  ...PLANE,
  THRUST: 4.8, SPOOL: 3.8, CD0: 0.0040, KI: 0.65,
  V_STALL: 12, STALL_FADE: 0.28, N_MAX: 2, V_MIN: 4, V_MAX: 48,
  BANK_MAX: 38 * DEG, BANK_FOLLOW: 3, ROLL_RATE: 55 * DEG,
  PITCH_RATE: 16 * DEG, ALPHA_STALL: 12 * DEG,
  RADIUS: 0.67, WING_X: 3.25, WING_Y: 1.95, WING_Z: 0, WING_R: 0.28,
  FLOAT_H: 0.93, WATER_SPEED: 0,
  GEAR: frozen({ height: 0.92, rollingDrag: 0.60, brake: 3.8, step: 0.45, sink: 3.8, bank: 14 * DEG }),
  BUMP_SPEED: 7, TAXI_TURN: 43 * DEG, V_TAKEOFF: 15,
  RESPAWN_SPEED: 25, RESPAWN_AGL: 26,
});

export const gyroplane = craft({
  type: 'gyroplane',
  family: 'plane',
  tuning: { law: LAW, tank: frozen({ full: 215, idle: 0.1 }) },
  core: (t) => new PlaneCore(t.law, t.tank),
  health: tough(80, 0.7, 1, 1, 0.4, 12),
  solid: { body: { hx: 0.8, hz: 2.55, fwd: -0.3, y0: -LAW.GEAR.height, top: 1.35 } },
  seats: seats('pilot', at(0, 0.1, 0.86, 1.25), [at(0, 0.19, -0.02, 1.25)]),
  air: true,
  aloft: (c) => c.flight.aloft,
});
