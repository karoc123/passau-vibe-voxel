import { frozen } from '../../../core/frozen';
import { BoatCore, JETSKI } from '../../craft/boat-motion';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

export const jetski = craft({
  type: 'jetski',
  family: 'boat',
  tuning: { law: JETSKI, tank: frozen({ full: 140, idle: 0.1 }) },
  core: (t) => new BoatCore(t.law, t.tank),
  health: tough(80, 0.65, 1, 1, 0.5, 9),
  solid: { body: { hx: JETSKI.beam / 2, hz: JETSKI.length / 2, y0: -JETSKI.draft, top: 1.05 } },
  seats: seats('pilot', at(0, 0.88, -0.48, 0.5)),
  air: false,
});
