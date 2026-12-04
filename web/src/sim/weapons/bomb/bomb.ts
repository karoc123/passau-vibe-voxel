import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

/** m/s the bomb aimer throws it along the sight, the plane's own speed on top (drops): enough that the sight places it
 * roughly, ~50 m aside at the sight's stops from 120 m up (owner 2026-12-04: a push of 4 m/s fell where the plane took
 * it whatever the sight) */
export const THROW = 20;
/** how long a bomb falls at most (s: from ~500 m) */
export const BOMB_SECONDS = 10;

/** the bomber plane's bomb, dropped from its bomb sight, one a second, no end of them. Its harm is its own burst
 * (sim/air-strike.ts BOMBER_BOMB), which the host deals where it lands (damage: none of its own). range: its own fall's;
 * the plane's speed carries it further, so the host keeps the voxels loaded round it where it falls */
export const bomb: Weapon = {
  id: 'bomb', name: 'Bomb', rate: 1, range: 150, drops: true, damage: null,
  fire: (_world, from, dir) => ballistic(from, dir, THROW, BOMB_SECONDS, { kind: 'bomb' }),
};
