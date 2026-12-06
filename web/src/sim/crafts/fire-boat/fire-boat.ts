import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import { BOAT, BoatCore, type BoatTuning } from '../../craft/boat-motion';
import { at, seats, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The speedboat's hull with a pump and hoses aboard: heavier, slower off the mark and at the top (54 km/h)
const LAW: BoatTuning = frozen({ ...BOAT, vmax: 15, thrust: 5.2, turn: 0.8 });

// The water cannon on the speedboat's gun post: its water lobs onto a bank, so it turns further round than the MG
// (over the pilot too: water harms no one) and lifts higher; from the gunner's eyes, as every mount's shot
const MONITOR: Mount = Object.freeze({ weapon: 'monitor', at: Object.freeze({ x: 0.45, y: 1.8, z: -0.04 }), yaw: 0, arc: 150 * DEG,
  pitch: Object.freeze([-15 * DEG, 50 * DEG]) as readonly [number, number] });

export const fireBoat = craft({
  type: 'fireBoat',
  family: 'boat',
  tuning: { law: LAW, tank: frozen({ full: 180, idle: 0.1 }) },
  core: (t) => new BoatCore(t.law, t.tank),
  health: tough(140, 0.5, 1, 1, 0.4, 10),
  solid: { body: { hx: LAW.beam / 2, hz: LAW.length / 2, y0: -0.5, top: 1.5 } },
  // the pilot at its wheel, the cannon's gunner beside
  seats: seats('pilot', at(-0.45, 1.05, -0.2, 1.1), [{ mount: MONITOR, legs: 1.1 }]),
  air: false,
});
