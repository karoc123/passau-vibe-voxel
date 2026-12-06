import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

/** m/s the water leaves the bucket downwards, its craft's speed on top (drops) */
const POUR = 3;
/** s it falls at most (from ~300 m) */
const FALL = 8;
const DOWN = Object.freeze({ x: 0, y: -1, z: 0 });

/** The fire helicopter's bucket let go: a sixteenth of it eight times a second (a full bucket in 2 s held), each a
 * load of water worth half a second of a stream, spread over 5 m where it comes down. A full one is worth 8 s of the
 * water cannon: a fire is out after six loads on it (sim/fires.ts), so a slow pass over it puts it out and a fast one
 * does not. It harms nothing and knocks the enemies it comes down on back */
export const bucket: Weapon = {
  id: 'bucket', name: 'Water bucket', rate: 8, range: 120, drops: true, damage: null, empties: 1 / 16,
  wets: { knock: 0.6, s: 0.5, r: 5 },
  fire: (_world, from) => ballistic(from, DOWN, POUR, FALL, { kind: 'direct' }),
};
