// An NPC's behaviour: one small state machine (owner 2026-11-27: iterative steps, not too much at once); cover and
// flanking wrap it (wary.ts, flank.ts). No three.js, no DOM (tools/core-deps.mjs).
import type { Vec3 } from '../../../core/vec';
import type { NpcTuning } from '../../tuning';
import { keep, type Act, type Brain, type Me, type Senses } from '../enemy';

/** what an NPC does at its post: a guard stands at (x, z) facing h, a lookout too (with its own numbers,
 * Tuning.lookout); a patrol walks its loop's points in turn */
export type Duty = { kind: 'guard' | 'lookout'; x: number; z: number; h: number } | { kind: 'patrol'; loop: readonly { x: number; z: number }[] };

/** post: on its duty (a zombie in sight fired at from where it is); attack: a player in sight; search: walking to where it last saw them; back: to its post */
type MindState = 'post' | 'attack' | 'search' | 'back';

export interface Mind extends Brain {
  readonly kind: 'guard';
  readonly duty: Duty;
  /** its own numbers (Tuning.npc, a lookout's Tuning.lookout) */
  readonly k: NpcTuning;
  /** the spawner whose squad it is in (null: none, a debug NPC) */
  readonly squad: number | null;
  state: MindState;
  /** when the target was last seen (s; seen: where, the point it aims at: a chest, a vehicle's middle) */
  seenAt: number;
  /** when the state began; the patrol's point walked to; when it may first fire at the target; the burst's shots
   * left; when it last looked; when a search reached its place (-1: not yet) */
  since: number;
  leg: number;
  ready: number;
  burst: number;
  looked: number;
  there: number;
  /** the zombie it fires at, as it last looked (no player in sight; null: none) */
  foe: Vec3 | null;
}

// A player is looked for every LOOK s (a ray a player near costs, each NPC each look). Out of sight LOST s it
// searches; at the place, it looks round for SEARCH s. It walks towards a target further than ENGAGE m.
const LOOK = 0.1, LOST = 1, SEARCH = 4, ENGAGE = 20;
// m/s: a patrol's stroll, the pace of an attack or a search
const STROLL = 1.6, RUN = 4;

export function newMind(duty: Duty, now: number, k: NpcTuning, squad: number | null = null): Mind {
  return { kind: 'guard', duty, k, squad, cue: null, state: 'post', target: null, seen: null, seenAt: -Infinity, since: now, leg: 0, ready: Infinity, burst: k.burst,
    looked: -Infinity, there: -1, foe: null };
}


/** the mind's tick at clock now (s): rate, the weapon's shots a second */
export function think(m: Mind, me: Me, s: Senses, now: number, rate: number): Act {
  const go = (state: MindState) => { m.state = state; m.since = now; m.there = -1; };
  if (now - m.looked >= LOOK - 1e-9) {
    m.looked = now;
    const at = m.target ? s.sees(m.target) : null;
    if (at) { keep(m, at); m.seenAt = now; }
    if (m.state !== 'attack' || !at) {
      const n = s.nearest();
      if (n && (n.player !== m.target || m.state !== 'attack')) {
        m.target = n.player; keep(m, n.at); m.seenAt = now; m.ready = now + m.k.react; m.burst = m.k.burst;
        go('attack');
      }
    }
    // (a player first: a zombie only when it fights none)
    const f = m.state === 'attack' ? null : s.bystander(m.k.sight);
    if (f && !m.foe) { m.ready = now + m.k.react; m.burst = m.k.burst; }
    if (!f) m.foe = null;
    else if (m.foe) { m.foe.x = f.x; m.foe.y = f.y; m.foe.z = f.z; } else m.foe = { x: f.x, y: f.y, z: f.z };
  }
  if (m.state !== 'attack' && m.foe) {
    // (it stands where it is: a zombie comes to it)
    const act: Act = { goal: null, speed: RUN, face: Math.atan2(m.foe.x - me.x, m.foe.z - me.z) };
    fire(m, act, m.foe, now, rate);
    return act;
  }
  const c = m.cue;
  m.cue = null;
  if (c && m.state !== 'attack') {
    if (c.player) m.target = c.player;
    keep(m, c.at); m.seenAt = now;
    go('search');
    return { goal: leashed(m, c.at), speed: RUN, face: Math.atan2(c.at.x - me.x, c.at.z - me.z) };
  }
  const seen = m.seen;
  switch (m.state) {
    case 'attack': {
      if (!seen) { go('back'); break; }
      if (now - m.seenAt > LOST) { go('search'); return { goal: leashed(m, seen), speed: RUN }; }
      // (at its leash it stands and fires from there)
      const d = Math.hypot(seen.x - me.x, seen.z - me.z), to = d > ENGAGE ? leashed(m, seen) : null;
      const act: Act = { goal: to && Math.hypot(to.x - me.x, to.z - me.z) > 1 ? to : null, speed: RUN, face: Math.atan2(seen.x - me.x, seen.z - me.z) };
      // (a shot only at a target seen at the last look: none into the wall it went behind)
      if (now - m.seenAt < LOOK * 1.5) fire(m, act, seen, now, rate);
      return act;
    }
    case 'search': {
      if (me.walking || !seen) return { speed: RUN };
      // (there: it looks round, then gives up)
      if (m.there < 0) m.there = now;
      if (now - m.there > SEARCH) { m.target = null; go('back'); break; }
      return { speed: RUN, face: Math.atan2(seen.x - me.x, seen.z - me.z) + Math.sin((now - m.there) * 1.5) * 1.5 };
    }
    case 'back': break;
    case 'post': return post(m, me);
  }
  // back: to the post (a patrol: its nearest point, walked on from there)
  const D = m.duty;
  let to: { x: number; z: number } = D.kind !== 'patrol' ? D : D.loop[m.leg];
  if (D.kind === 'patrol' && m.state === 'back' && now === m.since) {
    m.leg = nearestIndex(D.loop, me);
    to = D.loop[m.leg];
  }
  if (now > m.since && !me.walking) { go('post'); return post(m, me); }
  return { goal: { x: to.x, z: to.z }, speed: RUN };
}

// a shot of its burst at `at` when it is ready (rate: the weapon's shots a second)
function fire(m: Mind, act: Act, at: Vec3, now: number, rate: number) {
  if (now < m.ready) return;
  act.fire = { x: at.x, y: at.y, z: at.z };
  if (--m.burst > 0) m.ready = now + 1 / rate - 1e-9;
  else { m.burst = m.k.burst; m.ready = now + m.k.pause; }
}

// on its duty: a guard (a lookout) back on its spot and facing its way; a patrol on to its next point when one is
// reached (or given up)
function post(m: Mind, me: Me): Act {
  const D = m.duty;
  if (D.kind !== 'patrol') {
    const far = Math.hypot(D.x - me.x, D.z - me.z) > 1;
    return far && !me.walking ? { goal: { x: D.x, z: D.z }, speed: STROLL } : { speed: STROLL, face: D.h, ...(far ? {} : { goal: null }) };
  }
  if (!me.walking) m.leg = (m.leg + 1) % D.loop.length;
  return { goal: D.loop[m.leg], speed: STROLL };
}

/** p, or the nearest point to it on the NPC's leash round its post */
export function leashed(m: Mind, p: { x: number; z: number }) {
  const D = m.duty, L = m.k.leash;
  let ax = 0, az = 0;
  if (D.kind !== 'patrol') { ax = D.x; az = D.z; } else { for (const q of D.loop) { ax += q.x / D.loop.length; az += q.z / D.loop.length; } }
  const d = Math.hypot(p.x - ax, p.z - az);
  return d <= L ? { x: p.x, z: p.z } : { x: ax + (p.x - ax) * L / d, z: az + (p.z - az) * L / d };
}

const nearestIndex = (pts: readonly { x: number; z: number }[], p: { x: number; z: number }) => {
  let best = 0, d = Infinity;
  pts.forEach((q, i) => { const e = Math.hypot(q.x - p.x, q.z - p.z); if (e < d) { d = e; best = i; } });
  return best;
};

/** the unit direction from `from` towards `to`, strayed by k's spread, which grows with the distance (rnd: 0..1
 * numbers, seeded by the host so a run repeats) */
export function aimFrom(from: Vec3, to: Vec3, rnd: () => number, k: Pick<NpcTuning, 'spread' | 'spreadPerM'>): Vec3 {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz) || 1;
  const spread = k.spread + k.spreadPerM * d, a = rnd() * 2 * Math.PI, r = spread * Math.sqrt(rnd());
  const h = Math.atan2(dx, dz) + r * Math.cos(a), p = Math.asin(dy / d) + r * Math.sin(a);
  return { x: Math.sin(h) * Math.cos(p), y: Math.sin(p), z: Math.cos(h) * Math.cos(p) };
}
