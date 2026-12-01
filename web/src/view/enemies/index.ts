// The one list of the enemy packages' looks (sim/enemies/index.ts lists their sims): one line each.
import type { EnemyKind } from '../../sim/contract/ids';
import { BOMBER_LOOK } from './bomber/bomber-look';
import { BRUTE_LOOK } from './brute/brute-look';
import { CLIMBER_LOOK } from './climber/climber-look';
import { GUARD_LOOK } from './guard/guard-look';
import type { EnemyLook } from './look';
import { SCREAMER_LOOK } from './screamer/screamer-look';
import { SPRINTER_LOOK } from './sprinter/sprinter-look';
import { WALKER_LOOK } from './walker/walker-look';

export const ENEMY_LOOKS: Readonly<Record<EnemyKind, EnemyLook>> = {
  guard: GUARD_LOOK, walker: WALKER_LOOK, sprinter: SPRINTER_LOOK, screamer: SCREAMER_LOOK, brute: BRUTE_LOOK, bomber: BOMBER_LOOK, climber: CLIMBER_LOOK,
};
