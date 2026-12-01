import { frozen } from '../../../core/frozen';
import { GLIDER_HEIGHT, type GliderLaw } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

const LAW: GliderLaw = frozen({
  yaw: 0.7, yawResponse: 2,
  trim: 11, bar: 4.5, brake: 4,
  // trim glide about 8:1; W dives steeply (owner 2026-11-27: down fast to a spot, as in a battle royale's drop),
  // ~2.5:1 at ~6.5 m/s down
  sink: 1.4, barSink: 5.1, brakeSink: -0.3, turnSink: 1.0,
  response: 1.5,
});

export const paraglider = craft({
  type: 'paraglider',
  family: 'special',
  tuning: { law: LAW, tank: null },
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
