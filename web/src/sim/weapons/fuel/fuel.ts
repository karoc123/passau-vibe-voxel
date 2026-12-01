import { trace, type Weapon } from '../weapon';

const RANGE = 2.5;

/** the fuel can: poured into the vehicle in front of it, a share of a full tank a pour; a can holds a magazine of
 * pours, a second one carried besides */
export const fuel: Weapon = {
  id: 'fuel', kit: 'utility', name: 'Fuel can', rate: 2,
  magazine: { size: 10, reload: 1.2, carry: 10 },
  range: RANGE, damage: null, fills: 0.05,
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
