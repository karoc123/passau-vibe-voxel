// The enemies on foot, one package each (its folder): one line here adds a kind. No three.js, no DOM
// (tools/core-deps.mjs).
import type { EnemyKind } from '../contract/ids';
import type { Brain, EnemySpec } from './enemy';
import { BOMBER } from './bomber/bomber';
import { BRUTE } from './brute/brute';
import { CLIMBER } from './climber/climber';
import { GUARD } from './guard/guard';
import { SCREAMER } from './screamer/screamer';
import { SPRINTER } from './sprinter/sprinter';
import { WALKER } from './walker/walker';

export const ENEMIES: Readonly<Record<EnemyKind, EnemySpec>> = {
  guard: GUARD, walker: WALKER, sprinter: SPRINTER, screamer: SCREAMER, brute: BRUTE, bomber: BOMBER, climber: CLIMBER,
};

/** the package of a mind's kind */
export const enemyOf = <M extends Brain>(m: M) => ENEMIES[m.kind] as unknown as EnemySpec<M>;

/** the kinds a crowd is made of (those put down anywhere, with no post) */
export const CROWD: readonly EnemyKind[] = (Object.keys(ENEMIES) as EnemyKind[]).filter((k) => !!ENEMIES[k].mind);

// (a guard is put down at a post with its own mind: the camps and the debug request make one; the enemy plane's
// pilot aims as a guard does)
export { aimFrom, newMind, type Duty } from './guard/guard-mind';
