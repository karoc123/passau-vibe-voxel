import { trace, type Weapon } from '../weapon';

const RANGE = 6;

/** a hand fire extinguisher: a short cloud of powder that puts fires out and harms nothing; it empties in a few
 * seconds of spray (enough for three fires) and is gone, no refill (one of its own, as a grenade) */
export const extinguisher: Weapon = {
  id: 'extinguisher', kit: 'utility', name: 'Fire extinguisher', rate: 10,
  magazine: { size: 100, reload: 0, carry: 0 },
  range: RANGE, damage: null, wets: { knock: 0 },
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
