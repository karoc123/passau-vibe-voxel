import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

// slower than a crossbow's bolt (more drop), drawn again sooner than one is spanned
const ARROW_SPEED = 40, BOW_CYCLE = 0.8;
export const ARROW_SECONDS = 2.4;

/** the bow: silent like the crossbow, nocked again in little more than half its time, an arrow harming less */
export const bow: Weapon = {
  id: 'bow',
  kit: 'primary',
  magazine: { size: 1, reload: 0, carry: 24 },
  name: 'Bow',
  rate: 1 / BOW_CYCLE,
  cycle: true,
  range: ARROW_SPEED * ARROW_SECONDS,
  damage: { kind: 'bullet', points: 45 },
  fire: (_world, from, dir) => ballistic(from, dir, ARROW_SPEED, ARROW_SECONDS, { kind: 'direct' }),
};
