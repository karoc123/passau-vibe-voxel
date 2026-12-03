import { trace, type Weapon } from '../weapon';

const REACH = 2.5;
// m: its crater, enough to open a house's wall
const CHARGE_CRATER = 4;

/** the demolition charge: set on the wall in front (its first fire), set off by the next. One a find, gone once set
 * off */
export const charge: Weapon = {
  id: 'charge', kit: 'utility', name: 'Demolition charge', rate: 1 / 1.5, magazine: { size: 1, reload: 0, carry: 0 },
  range: REACH, damage: { kind: 'blast', points: 250, reach: 8 }, sets: { crater: CHARGE_CRATER },
  fire: (world, from, dir) => trace(world, from, dir, REACH),
};
