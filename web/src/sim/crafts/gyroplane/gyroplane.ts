import { frozen } from '../../../core/frozen';
import { PlaneCore } from '../../craft/plane-core';
import { GYROPLANE } from '../../craft/plane-flight';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

export const gyroplane = craft({
  type: 'gyroplane',
  family: 'plane',
  tuning: { law: GYROPLANE, tank: frozen({ full: 215, idle: 0.1 }) },
  core: (t) => new PlaneCore(t.law, t.tank),
  health: tough(80, 0.7, 1, 1, 0.4, 12),
  solid: { body: { hx: 0.8, hz: 2.55, fwd: -0.3, y0: -GYROPLANE.GEAR.height, top: 1.35 } },
  seats: seats('pilot', at(0, 0.1, 0.86, 1.25), [at(0, 0.19, -0.02, 1.25)]),
  air: true,
  aloft: (c) => c.flight.aloft,
});
