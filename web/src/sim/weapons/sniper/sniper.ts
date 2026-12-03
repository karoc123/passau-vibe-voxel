import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

// Slower than a real rifle's ~850 m/s so its drop is there to learn: a hand's breadth at 100 m, about a body's length
// at 250 m; close up it goes where the crosshair is
const SPEED = 400;
export const BULLET_SECONDS = 0.625;

/** the sniper rifle: a bolt-action rifle with a 4x and an 8x scope, its bullet falling over its flight. Two body hits
 * fell a player, one in the head anything on foot */
export const sniper: Weapon = {
  id: 'sniper',
  kit: 'primary',
  name: 'Sniper rifle',
  magazine: { size: 5, reload: 2.8, carry: 20 },
  rate: 1 / 1.3,
  cycle: true,
  kick: { pitch: 0.05, yaw: 0.01 },
  scope: [4, 8],
  loud: true,
  range: SPEED * BULLET_SECONDS,
  damage: { kind: 'bullet', points: 55, head: Infinity },
  fire: (_world, from, dir) => ballistic(from, dir, SPEED, BULLET_SECONDS, { kind: 'direct' }),
};
