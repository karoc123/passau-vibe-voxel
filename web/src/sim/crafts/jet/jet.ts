import { frozen } from '../../../core/frozen';
import { PlaneCore } from '../../craft/plane-core';
import { JET } from '../../craft/plane-flight';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

export const jet = craft({
  type: 'jet',
  family: 'plane',
  // (it burns fast)
  tuning: { law: JET, tank: frozen({ full: 150, idle: 0.1 }) },
  core: (t) => new PlaneCore(t.law, t.tank),
  health: tough(120, 0.5, 1, 1, 0.25, 14),
  // the fuselage from the belly's bottom, the wings to the tip tanks
  solid: {
    body: { hx: 0.8, hz: 4.5, fwd: 0.1, y0: -JET.FLOAT_H, top: 0.9 },
    wings: { hx: JET.WING_X + 0.2, hz: 1.35, fwd: -0.9, y0: JET.WING_Y - 0.25, top: JET.WING_Y + 0.25 },
  },
  // the pilot low under the canopy
  seats: seats('pilot', at(0, -0.3, 1.9, 1.5)),
  air: true,
  aloft: (c) => c.flight.aloft,
});
