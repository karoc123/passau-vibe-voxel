import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

const BOLT_SPEED = 46, CROSSBOW_CYCLE = 1.4;
export const BOLT_SECONDS = 2.4;

export const crossbow: Weapon = {
  id: 'crossbow',
  kit: 'primary',
  magazine: { size: 1, reload: 0, carry: 20 },
  name: 'Crossbow',
  rate: 1 / CROSSBOW_CYCLE,
  cycle: true,
  range: BOLT_SPEED * BOLT_SECONDS,
  damage: { kind: 'bullet', points: 62 },
  fire: (_world, from, dir) => ballistic(from, dir, BOLT_SPEED, BOLT_SECONDS, { kind: 'direct' }),
};
