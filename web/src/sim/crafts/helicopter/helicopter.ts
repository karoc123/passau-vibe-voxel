import { frozen } from '../../../core/frozen';
import { CRAFT, CRAFT_SCALE } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { at, scaled, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

const S = CRAFT_SCALE.helicopter;

export const helicopter = craft({
  type: 'helicopter',
  family: 'special',
  tuning: { law: CRAFT.helicopter, tank: frozen({ full: 120, idle: 0.1 }) },
  core: (t) => new SpecialCore('helicopter', t.law, t.tank),
  health: tough(150, 0.5, 1, 1, 0.3, 10),
  // the cabin and the tail (its collision's cube)
  solid: { body: { hx: 1.09 * S, hz: 4.22 * S, fwd: -2.12 * S, y0: -1.09 * S, top: 1.6 * S } },
  // the pilot front right behind the glass
  seats: seats('pilot', scaled(S, at(-0.4, 0.03, 1.4)), [scaled(S, at(0.45, 0.05, 0.3))]),
  air: true,
  aloft: (c) => !c.motion.grounded,
});
