import { frozen } from '../../../core/frozen';
import { CRAFT_SCALE, type HoverLaw } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { at, scaled, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

const S = CRAFT_SCALE.helicopter;

const LAW: HoverLaw = frozen({
  yaw: 1.2, yawResponse: 3,
  accel: 8, backAccel: 4, sideAccel: 6,
  drag: 0.18, // top speed 44 m/s (160 km/h)
  hoverBrake: 0.9,
  sideDamp: 0.6,
  climb: 8, sink: 6, liftResponse: 1.6,
  tilt: 0.5, maxTilt: 0.45,
});

export const helicopter = craft({
  type: 'helicopter',
  family: 'special',
  tuning: { law: LAW, tank: frozen({ full: 120, idle: 0.1 }) },
  core: (t) => new SpecialCore('helicopter', t.law, t.tank),
  health: tough(150, 0.5, 1, 1, 0.3, 10),
  // the cabin and the tail (its collision's cube)
  solid: { body: { hx: 1.09 * S, hz: 4.22 * S, fwd: -2.12 * S, y0: -1.09 * S, top: 1.6 * S } },
  // the pilot front right behind the glass
  seats: seats('pilot', scaled(S, at(-0.4, 0.03, 1.4)), [scaled(S, at(0.45, 0.05, 0.3))]),
  air: true,
  aloft: (c) => !c.motion.grounded,
});
