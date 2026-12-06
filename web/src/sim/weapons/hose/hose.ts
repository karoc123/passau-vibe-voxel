import { trace, type Weapon } from '../weapon';

const RANGE = 24;

/** the fire engine's hose (sim/hose.ts), its stream from the nozzle in the hand: water without end while it is
 * pulled, a fire out in a few seconds, an enemy knocked back with each burst and kept off its feet while it is on it */
export const hose: Weapon = {
  id: 'hose', name: 'Hose', rate: 12, range: RANGE, damage: null, wets: { knock: 0.3 },
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
