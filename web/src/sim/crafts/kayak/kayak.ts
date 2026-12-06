import { frozen } from '../../../core/frozen';
import { BOAT, BoatCore, type BoatTuning } from '../../craft/boat-motion';
import { at, paddled, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// Slow and steady: a walker's pace and a bit, so the rivers last; narrow and low, so it goes where the motorboats
// cannot (close under the banks; the paddler ducks under low branches and footbridges); light, so it is carried over
// the weirs that wall the Ilz into its pools. It turns on the spot (a sweep on one side) and stops soon when the paddle
// rests.
const LAW: BoatTuning = frozen({
  ...BOAT,
  length: 3.8, beam: 0.75, draft: 0.15, freeboard: 0.9,
  vmax: 3.4, vrev: 1.4, thrust: 1.6, revThrust: 1.1, brake: 2.2, linDrag: 0.1,
  turn: 1.1, turnFull: 1.2, turnIdle: 0.7, turnResponse: 4,
  grip: 3.2, driftGrip: 1.2, driftTurn: 1.5, driftDrag: 0.3, driftCarry: 0.3,
  bankGain: 0.03, bankLimit: 0.1, pitchAccel: 0.004, pitchLimit: 0.03,
  coastDrag: 0.25, restitution: 0.15, wallFriction: 0.85,
  carry: 16,
});

export const kayak = craft({
  type: 'kayak',
  family: 'boat',
  // (paddled: nothing to run dry)
  tuning: { law: LAW, tank: null },
  core: (t) => new BoatCore(t.law, t.tank),
  health: tough(40, 1, 1, 1, 1, 9),
  solid: { body: { hx: LAW.beam / 2, hz: LAW.length / 2, y0: -LAW.draft, top: 0.45 } },
  // sat low in the cockpit, the hips at the waterline and the legs out under the deck
  seats: seats('pilot', paddled(at(0, -0.1, -0.2, 1.45))),
  air: false,
});
