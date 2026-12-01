import { frozen } from '../../../core/frozen';
import { PlaneCore } from '../../craft/plane-core';
import { FIGHTER } from '../../craft/plane-flight';
import { at, DEG, seats, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The MG over its cowling, fixed ahead: the pilot aims by flying. It swings a little either way, so the host, which has
// the plane a ping later than the page drew it, can still aim at the page's point without letting the pilot aim off
// the nose
const GUN: Mount = Object.freeze({ weapon: 'mg', at: Object.freeze({ x: 0, y: 1.1, z: 3.6 }), yaw: 0, arc: 2 * DEG, pitch: Object.freeze([-2 * DEG, 2 * DEG]) as readonly [number, number], nose: true });

export const fighter = craft({
  type: 'fighter',
  family: 'plane',
  tuning: { law: FIGHTER, tank: frozen({ full: 240, idle: 0.1 }) },
  core: (t) => new PlaneCore(t.law, t.tank),
  health: tough(130, 0.5, 1, 1, 0.3, 14),
  solid: {
    body: { hx: 0.55, hz: 3.9, y0: -FIGHTER.FLOAT_H, top: 1.5 },
    wings: { hx: FIGHTER.WING_X + 0.1, hz: 0.85, fwd: FIGHTER.WING_Z, y0: FIGHTER.WING_Y - 0.25, top: FIGHTER.WING_Y + 0.25 },
  },
  // the pilot low under the canopy, at the gun
  seats: seats('pilot', at(0, 0.3, 0.2, 1.5), [], GUN),
  air: true,
  aloft: (c) => c.flight.aloft,
});
