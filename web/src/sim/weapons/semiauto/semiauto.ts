import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

// faster than the sniper's bullet (less drop to learn at the middle ranges it is for), its flight shorter
const SPEED = 520;
export const SEMIAUTO_SECONDS = 0.4;

/** the semi-automatic rifle: a scoped rifle for the middle range, precise, weaker than the sniper rifle but three
 * times as quick; a head hit counts double (three body hits or a head and a body fell a player) */
export const semiauto: Weapon = {
  id: 'semiauto',
  kit: 'primary',
  name: 'Semi-automatic rifle',
  magazine: { size: 10, reload: 2.4, carry: 40 },
  rate: 2.5,
  kick: { pitch: 0.032, yaw: 0.006 },
  scope: [2.5],
  loud: true,
  range: SPEED * SEMIAUTO_SECONDS,
  damage: { kind: 'bullet', points: 34, head: 68 },
  fire: (_world, from, dir) => ballistic(from, dir, SPEED, SEMIAUTO_SECONDS, { kind: 'direct' }),
};
