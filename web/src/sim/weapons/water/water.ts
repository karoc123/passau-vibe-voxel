import { trace, type Weapon } from '../weapon';

const RANGE = 44;

/** The roof cannon sprays a stream that harms nothing, puts fires out and knocks enemies back. */
export const water: Weapon = {
  id: 'water', name: 'Water cannon', rate: 12, range: RANGE, damage: null, wets: { knock: 0.3 },
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
