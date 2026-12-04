import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

// thrown short and flat, under arm: 8 m/s a little over the aim lands it ~5 m off from the eyes' height on level
// ground; it flies at most CHARGE_SECONDS before it is put down where it is
const SPEED = 8, LOFT = 0.14;
export const CHARGE_SECONDS = 4;
// m: its crater, enough to open a house's wall
const CHARGE_CRATER = 4;

/** the demolition charge: thrown (its first fire), it sticks to the first wall, ground or vehicle it meets; set off by
 * its next fire. One a find, gone once set off */
export const charge: Weapon = {
  id: 'charge', kit: 'utility', name: 'Demolition charge', rate: 1 / 1.5, magazine: { size: 1, reload: 0, carry: 0 },
  range: SPEED * 2, damage: { kind: 'blast', points: 250, reach: 8 }, sets: { crater: CHARGE_CRATER },
  fire: (_world, from, dir) => {
    const pitch = Math.asin(Math.max(-1, Math.min(1, dir.y))) + LOFT, across = Math.hypot(dir.x, dir.z) || 1, c = Math.cos(pitch);
    return ballistic(from, { x: dir.x / across * c, y: Math.sin(pitch), z: dir.z / across * c }, SPEED, CHARGE_SECONDS, { kind: 'stick' });
  },
};
