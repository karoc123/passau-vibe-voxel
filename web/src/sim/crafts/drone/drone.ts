import { DroneCore } from '../../craft/drone-core';
import { DRONE } from '../../craft/fpv-flight';
import { seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

export const drone = craft({
  type: 'drone',
  family: 'drone',
  tuning: { law: DRONE, tank: null },
  core: (t) => new DroneCore(t.law),
  // its pilot is not in it, and its bumps are its play (it bounces off and flies on): only weapons harm it
  health: tough(30, 1, 1, 0, 0, 8),
  // its frame and props
  solid: { light: [{ hx: 0.18, hz: 0.18, y0: -0.06, top: 0.06 }] },
  // flown from afar
  seats: seats('pilot', 'afar'),
  air: true,
});
