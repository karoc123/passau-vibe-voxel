import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

// let go along the sight at a push, the plane's own speed on top (drops)
const PUSH = 4;
/** how long a bomb falls at most (s: from ~500 m) */
export const BOMB_SECONDS = 10;

/** the bomber plane's bomb: the air strike's, dropped from its bomb sight, one a second, no end of them. Its harm is
 * the air strike's bomb's blast, which the host deals where it lands (damage: none of its own). range: its own fall's;
 * the plane's speed carries it further, so the host keeps the voxels loaded round it where it falls */
export const bomb: Weapon = {
  id: 'bomb', name: 'Bomb', rate: 1, range: 150, drops: true, damage: null,
  fire: (_world, from, dir) => ballistic(from, dir, PUSH, BOMB_SECONDS, { kind: 'bomb' }),
};
