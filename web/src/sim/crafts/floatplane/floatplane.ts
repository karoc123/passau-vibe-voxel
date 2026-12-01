import { frozen } from '../../../core/frozen';
import { PlaneCore } from '../../craft/plane-core';
import { PLANE } from '../../craft/plane-flight';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

export const floatplane = craft({
  type: 'floatplane',
  family: 'plane',
  // (it flies far)
  tuning: { law: PLANE, tank: frozen({ full: 240, idle: 0.1 }) },
  core: (t) => new PlaneCore(t.law, t.tank),
  health: tough(100, 0.6, 1, 1, 0.3, 14),
  // the fuselage from the floats' bottom, the wings a flat box at their tips' height (the flight's own wing cubes)
  solid: {
    body: { hx: 1.4, hz: 3.6, y0: -PLANE.FLOAT_H, top: 1.3 },
    wings: { hx: PLANE.WING_X + 0.25, hz: 0.75, fwd: PLANE.WING_Z, y0: PLANE.WING_Y - 0.25, top: PLANE.WING_Y + 0.25 },
  },
  // the pilot in the left seat
  seats: seats('pilot', at(0.2, 0.2, 1.2)),
  air: true,
  aloft: (c) => c.flight.aloft,
});
