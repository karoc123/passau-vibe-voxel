// What every zombie does, whatever its kind: it wanders, goes after a player it sees or hears, and strikes when in
// reach after drawing back its blow (a windup to see coming and step away from). With no player to go after it goes
// for a person of the crowd or a guard near (they run, so mostly the slow are caught, or those it meets). Never ranged: a roof out of its
// reach is a refuge (but from a climber). A kind's package gives its numbers and what it does besides (a scream, a
// fuse, climbing). No three.js, no DOM (tools/core-deps.mjs).
import type { EnemyKind } from '../contract/ids';
import { CHEST } from '../figure';
import { tough } from '../toughness';
import { keep, type Act, type Brain, type Burst, type EnemySpec } from './enemy';

/** a zombie kind's numbers: its toughness (tough's: max, bullet, blast, crash, through, safe), pace (m/s), a blow's
 * points, its windup and the pause after it (s); scream: wakes those within radius m every pause s while it sees its
 * target; fuse: lit within reach m of its target, it bursts after s; climb: up walls to its target */
export interface ZombieSpec {
  kind: EnemyKind;
  toughness: Parameters<typeof tough>;
  speed: number;
  blow: number;
  windup: number;
  pause: number;
  scream?: { radius: number; pause: number };
  fuse?: Burst & { s: number; within: number };
  climb?: boolean;
}

type State = 'wander' | 'chase' | 'search';

export interface ZombieMind extends Brain {
  state: State;
  seenAt: number;
  // seen at its last look; when it looks next, and how often; when a search reached its place (-1: not yet); when it
  // wanders on next; when its blow lands (-1: none drawn back), when it may draw back the next; when it may scream
  // next; when its fuse burns down (-1: not lit); stunned till
  inSight: boolean;
  lookAt: number;
  lookEvery: number;
  there: number;
  wanderAt: number;
  blowAt: number;
  ready: number;
  screamAt: number;
  fuseAt: number;
  stunned: number;
  /** the bystander it goes for, as it last looked (no player in sight) */
  prey: { x: number; y: number; z: number } | null;
}

// m it sees and hears a player within; reach of a blow across and up; m/s it wanders at; m round it the crowd wakes
// when it notices a player
const SIGHT = 45, HEAR = 90, REACH = 1.6, REACH_Y = 1.8, WANDER = 1.1, RALLY = 12;
// m it goes for a bystander within (one further off has run before it comes)
const PREY = 12;
// a look every LOOK s (LOOK_FAR when its target is far or it has none: each look a ray); out of sight LOST s it
// searches where it last saw them, looks round there SEARCH s; past LEASH m it gives up. A crouching player is seen
// within LOW m only, lost after LOST_LOW s, given up past LEASH_LOW m: sneaking past a crowd works, outrunning it too
const LOOK = 0.2, LOOK_FAR = 0.6, FAR = 45, LOST = 3, SEARCH = 4, LEASH = 55, LOW = 22, LOST_LOW = 1.5, LEASH_LOW = 28;

// (one act for all: read by the host before the next mind thinks)
const ACT: Act = { speed: 0 };
const CLEAR: Act = { goal: undefined, speed: 0, direct: undefined, goalY: undefined, face: undefined, fire: undefined, strike: undefined, maul: undefined, warn: undefined,
  alarm: undefined, call: undefined, burst: undefined };
const GOAL = { x: 0, z: 0 };

/** a zombie kind's package made from its numbers */
export function zombie(z: ZombieSpec): EnemySpec<ZombieMind> {
  return {
    kind: z.kind,
    toughness: tough(...z.toughness),
    speed: z.speed,
    gait: { drop: 100, crowd: true, climb: !!z.climb, side: 96, most: 2500 },
    blow: z.blow,
    burst: z.fuse,
    rally: RALLY,
    side: 'zombies',
    mind: (now, rnd) => ({
      kind: z.kind, cue: null, target: null, seen: null, seenAt: -Infinity, state: 'wander', inSight: false,
      // (their first looks spread over the ticks: not all of a horde's rays in one)
      lookAt: now + rnd() * LOOK, lookEvery: LOOK, there: -1, wanderAt: now + rnd() * 3, blowAt: -1, ready: now,
      screamAt: now + rnd() * 2, fuseAt: -1, stunned: -Infinity, prey: null,
    }),
    sight: () => SIGHT,
    low: LOW,
    hear: () => HEAR,
    stun(m, until) { m.stunned = Math.max(m.stunned, until); m.blowAt = -1; },
    think(m, me, s, now, rnd) {
      // (a climber goes up to where its target's feet are; the others keep to the floor)
      const up = (p: { y: number }) => (z.climb ? p.y - CHEST : undefined);
      const act: Act = Object.assign(ACT, CLEAR, { speed: z.speed });
      if (m.fuseAt >= 0) {
        act.goal = null; act.warn = true;
        if (now >= m.fuseAt) act.burst = true;
        return act;
      }
      const wandering = m.state === 'wander';
      if (now >= m.lookAt) {
        let at = m.target ? s.sees(m.target) : null;
        if (!at) { const n = s.nearest(); if (n) { m.target = n.player; at = n.at; } }
        m.inSight = !!at;
        if (at) { keep(m, at); m.seenAt = now; m.state = 'chase'; }
        const b = at ? null : s.bystander(PREY);
        if (!b) m.prey = null;
        else if (m.prey) { m.prey.x = b.x; m.prey.y = b.y; m.prey.z = b.z; } else m.prey = { x: b.x, y: b.y, z: b.z };
        m.lookEvery = m.prey || (m.seen && (m.seen.x - me.x) ** 2 + (m.seen.z - me.z) ** 2 <= FAR * FAR) ? LOOK : LOOK_FAR;
        m.lookAt = now + m.lookEvery;
      }
      if (wandering && m.state === 'chase') act.alarm = true;
      const c = m.cue;
      m.cue = null;
      if (c && m.state !== 'chase') {
        if (c.player) m.target = c.player;
        keep(m, c.at);
        Object.assign(m, { seenAt: now, state: 'search', inSight: false, there: -1, blowAt: -1 });
        act.goal = to(c.at.x, c.at.z); act.face = Math.atan2(c.at.x - me.x, c.at.z - me.z); act.goalY = up(c.at);
        return act;
      }
      if (now < m.stunned) { act.goal = null; return act; }
      if (z.scream && m.inSight && now >= m.screamAt) { m.screamAt = now + z.scream.pause; act.call = z.scream.radius; act.warn = true; }
      const seen = m.seen;
      if (m.state === 'chase' && seen) {
        const d = Math.hypot(seen.x - me.x, seen.z - me.z), dy = Math.abs(seen.y - (me.y + CHEST)), face = Math.atan2(seen.x - me.x, seen.z - me.z);
        const low = !!m.target && s.low(m.target), leash = low ? LEASH_LOW : LEASH;
        if (d > leash || now - m.seenAt > (low ? LOST_LOW : LOST)) {
          Object.assign(m, { target: null, inSight: false, there: -1, blowAt: -1, state: 'search' });
          if (d > leash + 10) { m.seen = null; return wander(m, me, now, rnd, act); }
          act.goal = to(seen.x, seen.z); act.goalY = up(seen);
          return act;
        }
        if (z.fuse && d <= z.fuse.within && dy <= REACH_Y) { m.fuseAt = now + z.fuse.s; act.goal = null; act.face = face; act.warn = true; return act; }
        if (d <= REACH && dy <= REACH_Y) {
          if (m.blowAt < 0 && now >= m.ready) m.blowAt = now + z.windup;
          if (m.blowAt >= 0 && now >= m.blowAt) { act.strike = m.target ?? undefined; m.blowAt = -1; m.ready = now + z.pause; }
          act.goal = null; act.face = face; act.warn ||= m.blowAt >= 0 || !!act.strike;
          return act;
        }
        // (stepped back out of reach while it drew back: the blow is lost)
        if (m.blowAt >= 0 && d > REACH * 1.15) m.blowAt = -1;
        act.goal = to(seen.x, seen.z); act.face = face; act.direct = z.climb || m.inSight; act.goalY = up(seen);
        act.warn ||= m.blowAt >= 0;
        return act;
      }
      if (m.state === 'search' && seen) {
        if (me.walking) return act;
        if (m.there < 0) m.there = now;
        if (now - m.there <= SEARCH) { act.face = Math.atan2(seen.x - me.x, seen.z - me.z) + Math.sin((now - m.there) * 1.5) * 1.2; return act; }
        Object.assign(m, { target: null, seen: null, state: 'wander' });
      }
      const p = m.prey;
      if (p && m.state === 'wander') {
        const d = Math.hypot(p.x - me.x, p.z - me.z), face = Math.atan2(p.x - me.x, p.z - me.z);
        if (d <= REACH && Math.abs(p.y - (me.y + CHEST)) <= REACH_Y) {
          if (m.blowAt < 0 && now >= m.ready) m.blowAt = now + z.windup;
          if (m.blowAt >= 0 && now >= m.blowAt) { act.maul = true; m.blowAt = -1; m.ready = now + z.pause; }
          act.goal = null; act.face = face; act.warn = m.blowAt >= 0 || !!act.maul;
          return act;
        }
        if (m.blowAt >= 0 && d > REACH * 1.15) m.blowAt = -1;
        act.goal = to(p.x, p.z); act.face = face; act.direct = true; act.warn = m.blowAt >= 0;
        return act;
      }
      return wander(m, me, now, rnd, act);
    },
  };
}

// a few metres off somewhere now and then, slowly
function wander(m: ZombieMind, me: { x: number; z: number; walking: boolean }, now: number, rnd: () => number, act: Act) {
  m.state = 'wander';
  act.speed = WANDER;
  if (!me.walking && now >= m.wanderAt) {
    m.wanderAt = now + 3 + rnd() * 5;
    const a = rnd() * Math.PI * 2, r = 6 + rnd() * 8;
    act.goal = to(me.x + Math.sin(a) * r, me.z + Math.cos(a) * r);
  }
  return act;
}

const to = (x: number, z: number) => { GOAL.x = x; GOAL.z = z; return GOAL; };
