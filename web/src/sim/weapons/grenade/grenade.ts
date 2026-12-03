import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

const SPEED = 14;
/** s from the throw until it goes off, wherever it is then */
export const GRENADE_FUSE = 3;
// m: its crater, smaller than the launcher's
const GRENADE_CRATER = 2;

/** the hand grenade: thrown, it bounces off what it meets and goes off when its fuse is up. One a find, gone once
 * thrown */
export const grenade: Weapon = {
  id: 'grenade', kit: 'utility', name: 'Grenade', rate: 1, magazine: { size: 1, reload: 0, carry: 0 },
  range: SPEED * GRENADE_FUSE, damage: { kind: 'blast', points: 120, reach: 5 },
  fire: (_world, from, dir) => ballistic(from, dir, SPEED, GRENADE_FUSE, { kind: 'blast', radius: GRENADE_CRATER, bounce: true }),
};
