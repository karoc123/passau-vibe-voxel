import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import { BOAT, BoatCore } from '../../craft/boat-motion';
import { at, seats, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The MG beside its wheel: it covers the bow and both beams, not astern (a boat chased has to turn); from the gunner's
// eyes, so the shot leaves where they look from
const GUN: Mount = Object.freeze({ weapon: 'hmg', at: Object.freeze({ x: 0.45, y: 1.8, z: -0.04 }), yaw: 0, arc: 100 * DEG, pitch: Object.freeze([-10 * DEG, 35 * DEG]) as readonly [number, number] });

export const boat = craft({
  type: 'boat',
  family: 'boat',
  tuning: { law: BOAT, tank: frozen({ full: 180, idle: 0.1 }) },
  core: (t) => new BoatCore(t.law, t.tank),
  health: tough(120, 0.5, 1, 1, 0.4, 10),
  solid: { body: { hx: BOAT.beam / 2, hz: BOAT.length / 2, y0: -0.5, top: 1.5 } },
  // the pilot at its wheel, the gunner beside
  seats: seats('pilot', at(-0.45, 1.05, -0.2, 1.1), [{ mount: GUN, legs: 1.1 }]),
  air: false,
});
