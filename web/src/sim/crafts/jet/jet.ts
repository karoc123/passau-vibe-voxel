import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import { PlaneCore } from '../../craft/plane-core';
import { PLANE, type PlaneConfig } from '../../craft/plane-flight';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The small aerobatic jet (a two-seat trainer, ~9 m, single engine): the floatplane's core with its own numbers and the
// aerobatic flight law. Fast (level top ~450 km/h, dives to ~630), it bleeds speed in hard pulls (induced drag at up
// to 7 g), stalls at ~190 km/h and sharper than the floatplane, rolls at 200 deg/s. No floats: any water is a splash.
// On wheels it needs ~300 m of runway to lift off (its stand is at an airfield's grass strip, scripts/airfields.py).
const LAW: PlaneConfig = frozen({
  ...PLANE,
  THRUST: 5.6, // ~0.57 g at full throttle (the last 15 % drawn as the afterburner)
  SPOOL: 1.2, // a turbine spools up slower than a propeller
  CD0: 0.000358, // level top at full throttle sqrt(THRUST / CD0) = 125 m/s (450 km/h)
  KI: 12,
  V_STALL: 46, // m/s (166 km/h)
  STALL_FADE: 0.2,
  N_MAX: 7,
  V_MAX: 175, // m/s (630 km/h, a dive's limit)
  ROLL_RATE: 200 * DEG,
  ROLL_ACCEL: 520 * DEG,
  BANK_LEVEL: 1.2,
  BANK_TRIM: 35 * DEG,
  PITCH_RATE: 34 * DEG, // about the wings: a full pull at ~400 km/h is a loop ~400 m high
  PITCH_FOLLOW: 5,
  PITCH_ACCEL: 70 * DEG, // (~10 g/s of onset at 400 km/h)
  ALPHA_STALL: 12 * DEG,
  CEILING: 560, // (VoxelCollision's ceiling is meta.H + 600): room for a loop over the city
  CEILING_FADE: 200,
  RADIUS: 1.2,
  WING_X: 3.4, // (the tip tanks)
  WING_Y: -0.25,
  WING_Z: -0.9, // (swept back)
  WING_R: 0.35,
  HORIZON: 3, // s; VoxelCollision fetches along the path, so ~375 m ahead at the top speed leaves no gap
  SKIM_SINK: 5,
  FLOAT_H: 1.3, // (no floats: the belly; over RADIUS, so that water is met before the ground under it)
  GEAR: frozen({ height: 1.5, rollingDrag: 0.5, brake: 3, step: 0.4, sink: 3, bank: 10 * DEG }),
  V_TAKEOFF: 50, // m/s (180 km/h): over V_STALL, else it would lift off into a stall
  WATER_SPEED: 0, // any touch of water is a crash
  RESPAWN_AGL: 120,
  RESPAWN_SPEED: 100,
  RESPAWN_THROTTLE: 0.8,
  AEROBATIC: true,
});

export const jet = craft({
  type: 'jet',
  family: 'plane',
  // (it burns fast)
  tuning: { law: LAW, tank: frozen({ full: 150, idle: 0.1 }) },
  core: (t) => new PlaneCore(t.law, t.tank),
  health: tough(120, 0.5, 1, 1, 0.25, 14),
  // the fuselage from the wheels, the wings to the tip tanks
  solid: {
    body: { hx: 0.8, hz: 4.5, fwd: 0.1, y0: -LAW.GEAR!.height, top: 0.9 },
    wings: { hx: LAW.WING_X + 0.2, hz: 1.35, fwd: -0.9, y0: LAW.WING_Y - 0.25, top: LAW.WING_Y + 0.25 },
  },
  // the pilot low under the canopy
  seats: seats('pilot', at(0, -0.15, 1.9, 1.5)),
  air: true,
  aloft: (c) => c.flight.aloft,
});
