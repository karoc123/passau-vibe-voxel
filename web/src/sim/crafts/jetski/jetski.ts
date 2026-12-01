import { frozen } from '../../../core/frozen';
import { BOAT, BoatCore, type BoatTuning } from '../../craft/boat-motion';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

const LAW: BoatTuning = frozen({
  ...BOAT,
  length: 3.2, beam: 1.25, draft: 0.35, freeboard: 1.8,
  vmax: 21, vrev: 4, thrust: 9.5,
  turn: 1.8, turnFull: 4.5, turnResponse: 8, grip: 5.2, driftGrip: 1.5,
  bankGain: 0.04, bankLimit: 0.48,
  pitchAccel: 0.02, pitchLimit: 0.21,
});

export const jetski = craft({
  type: 'jetski',
  family: 'boat',
  tuning: { law: LAW, tank: frozen({ full: 140, idle: 0.1 }) },
  core: (t) => new BoatCore(t.law, t.tank),
  health: tough(80, 0.65, 1, 1, 0.5, 9),
  solid: { body: { hx: LAW.beam / 2, hz: LAW.length / 2, y0: -LAW.draft, top: 1.05 } },
  seats: seats('pilot', at(0, 0.88, -0.48, 0.5)),
  air: false,
});
