import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

const SPEED = 26;
/** how long a flare flies at most (s) */
export const FLARE_SECONDS = 4;
/** how long a flare burns where it came down (s) */
export const FLARE_BURN = 25;

/** the flare gun: a signal shot that arcs, harms nothing and burns where it lands */
export const flare: Weapon = {
  id: 'flare', kit: 'utility', name: 'Flare gun', rate: 1 / 1.5, kick: { pitch: 0.028, yaw: 0.005 },
  magazine: { size: 1, reload: 1.5, carry: 6 },
  range: SPEED * FLARE_SECONDS, damage: null, burns: { s: FLARE_BURN, lure: 60 },
  fire: (_world, from, dir) => ballistic(from, dir, SPEED, FLARE_SECONDS, { kind: 'direct' }),
};
