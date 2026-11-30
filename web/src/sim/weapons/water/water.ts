import { trace, type Weapon } from '../weapon';

const RANGE = 44;

/** The roof cannon sprays a stream without firing a damaging shot. */
export const water: Weapon = {
  id: 'water', name: 'Water cannon', rate: 12, range: RANGE, damage: null,
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
