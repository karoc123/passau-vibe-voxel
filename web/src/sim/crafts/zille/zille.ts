import { frozen } from '../../../core/frozen';
import { BOAT, BoatCore, type BoatTuning } from '../../craft/boat-motion';
import { at, rows, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The Zille: the long flat-bottomed wooden boat of the Danube and the Inn with an outboard on its transom. A boat to
// take a few friends along the river: slow and steady (31 km/h), a long hull that keeps its line, turns wide and lies
// level at speed, a flat bottom that slides sideways when drifted; the outboard swung round turns it on the spot
const LAW: BoatTuning = frozen({
  ...BOAT,
  length: 10, beam: 2.2, draft: 0.35, freeboard: 1.8,
  vmax: 8.5, vrev: 3, thrust: 3, revThrust: 1.8, brake: 3.5, coastDrag: 0.3,
  turn: 0.42, turnFull: 4, turnIdle: 0.9, turnResponse: 3,
  grip: 3.2, driftGrip: 1, driftTurn: 1.4,
  bankGain: 0.012, bankLimit: 0.06, pitchAccel: 0.005, pitchLimit: 0.04, planing: 0.2,
  restitution: 0.2,
});

/** the floorboards' height over the waterline: what one standing aboard stands on (its look draws them there) */
const ZILLE_FLOOR = 0.2;

export const zille = craft({
  type: 'zille',
  family: 'boat',
  tuning: { law: LAW, tank: frozen({ full: 300, idle: 0.1 }) },
  core: (t) => new BoatCore(t.law, t.tank),
  // (wood: bullets bite; open: half of what it takes reaches those aboard)
  health: tough(110, 0.6, 1, 1, 0.5, 8),
  // its top the floorboards: whoever does not sit stands on them, carried along; a swimmer climbs aboard
  solid: { body: { hx: LAW.beam / 2, hz: LAW.length / 2, y0: -LAW.draft, top: ZILLE_FLOOR } },
  // the pilot on the stern thwart beside the outboard's tiller, eight more on four thwarts, two a thwart
  seats: seats('pilot', at(-0.42, 0.55, -3.95, 1.2), rows(8, [0.45, -0.45], 0.55, 1.7, 1.4)),
  air: false,
});
