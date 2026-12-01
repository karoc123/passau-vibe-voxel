import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

const SPEED = 30;
export const FUSE = 4.5;
const BLAST_R = 3;

/** the grenade launcher: a grenade every 1.5 s that bursts where it lands and leaves a crater */
export const launcher: Weapon = {
  id: 'launcher', kit: 'primary', magazine: { size: 4, reload: 3, carry: 12 }, name: 'Launcher', rate: 1 / 1.5, kick: { pitch: 0.065, yaw: 0.014 }, range: SPEED * FUSE, damage: { kind: 'blast', points: 120, reach: 2 * BLAST_R },
  fire: (_world, from, dir) => ballistic(from, dir, SPEED, FUSE, { kind: 'blast', radius: BLAST_R }),
};
