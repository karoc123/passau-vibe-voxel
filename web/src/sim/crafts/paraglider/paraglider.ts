import { CRAFT, GLIDER_HEIGHT } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

export const paraglider = craft({
  type: 'paraglider',
  family: 'special',
  tuning: { law: CRAFT.paraglider, tank: null },
  core: (t) => new SpecialCore('paraglider', t.law, t.tank),
  // its pilot sits in the open; its safe speed is over its trim speed (11 m/s): it has no brake to stand still with,
  // so flying into a wall hands off is its bump
  health: tough(40, 1, 1, 1, 1, 12),
  // its pilot in the harness and its canopy (an arc boxed whole, as its probes reach it)
  solid: { light: [{ hx: 0.45, hz: 0.6, y0: -GLIDER_HEIGHT, top: 0.9 }, { hx: 5, hz: 1.3, fwd: 0.15, y0: 4.2, top: 7.5 }] },
  // the pilot in its harness (the motion's point is the pilot's middle, GLIDER_HEIGHT over the feet)
  seats: seats('pilot', at(0, 0.87 - GLIDER_HEIGHT, -0.05)),
  air: true,
});
