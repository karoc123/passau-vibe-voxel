// A guard, a spawner's or one put down on its own (a lookout, a patrol: the same with another post or other numbers): an
// MG at a post, the players it sees fired at in bursts, the zombies it sees when it fights no player. No three.js, no DOM (tools/core-deps.mjs).
import { HEALTH } from '../../health';
import { weaponById } from '../../weapons';
import type { EnemySpec } from '../enemy';
import { flank } from './flank';
import { aimFrom, think, type Mind } from './guard-mind';
import { wary } from './wary';

const MG = 'mg';
const rate = weaponById(MG)?.rate ?? 10;

const PLAIN: EnemySpec<Mind> = {
  kind: 'guard',
  side: 'humans',
  // (as tough as a player: ten MG hits, a grenade at its feet)
  toughness: HEALTH.npc,
  speed: 4,
  gait: { drop: 3, crowd: false, climb: false },
  arm: MG,
  aim: (m, from, to, rnd) => aimFrom(from, to, rnd, m.k),
  sight: (m) => m.k.sight,
  hear: (m) => m.k.hear,
  think(m, me, s, now) {
    const was = m.state, act = think(m, me, s, now, rate);
    // (one that notices a player alarms its squad: the fight comes from several sides)
    if (was !== 'attack' && m.state === 'attack') act.alarm = true;
    return act;
  },
  stun(m, until) { m.ready = Math.max(m.ready, until); },
};

// (PLAIN alone: a guard that sees all round, stands in the open and comes straight on; wary outside: under fire its
// cover wins over a flank)
export const GUARD = wary(flank(PLAIN));
