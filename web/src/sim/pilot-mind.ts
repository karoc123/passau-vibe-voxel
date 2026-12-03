// An enemy plane's pilot (ADR 0027): one small state machine that flies the combat plane with a player's input (the
// stick, the lever) and pulls its trigger, so its gun, fixed in the nose, hits only where the nose is flown. Passes at
// one target at a time, a pause between them. The ground goes before everything. No three.js, no DOM
// (tools/core-deps.mjs).
import type { Vec3 } from '../core/vec';
import type { PlayerId } from './contract/ids';
import type { PlaneInput } from './contract/inputs';
import type { PilotTuning } from './tuning';

/** circle: round its home, looking; setup: away from the target to turn in; attack: the pass, nose on the target;
 * break: pulling up and away after it; leave: off for good (its host takes it away out of sight) */
type PilotState = 'circle' | 'setup' | 'attack' | 'break' | 'leave';

export interface Pilot {
  /** the place it guards (its spawner's): it attacks only players within its leash of it */
  readonly home: { readonly x: number; readonly z: number };
  readonly k: PilotTuning;
  state: PilotState;
  /** when the state began; when it last looked; when it last saw its target (or came, if never) */
  since: number;
  looked: number;
  seenAt: number;
  target: PlayerId | null;
  /** where the target was when last seen, and at the look before if it was seen then too (its velocity: the point it
   * aims at is led by it) */
  seen: Vec3 | null;
  before: { at: Vec3; t: number } | null;
  /** setup: turning in now, and the bearing from the target of the point it turns in at (null: not chosen yet);
   * attack: when it first fired (-1: not yet); the side it flies out to, changed each pass */
  turning: boolean;
  line: number | null;
  fired: number;
  side: number;
  /** the passes begun */
  passes: number;
}

/** where its plane is: its place, heading and path angle (rad), airspeed (m/s), where its nose points (its gun
 * with it), its tank (0..1; null: none); its flight law's bank at full stick (rad) and gravity (m/s^2) */
export interface PilotMe {
  x: number; y: number; z: number; h: number; gamma: number; v: number; nose: { h: number; pitch: number }; fuel: number | null;
  bankMax: number; g: number;
}

/** what it perceives (its host's): the nearest player it sees for whom ok holds, where a player is if seen now, and
 * the top of what stands at (x, z) (null: not known) */
export interface PilotSenses {
  nearest(ok: (at: Vec3) => boolean): { player: PlayerId; at: Vec3 } | null;
  sees(player: PlayerId): Vec3 | null;
  top(x: number, z: number): number | null;
}

/** the tick's input, and a point to fire at (the gun's swing and the spread are the host's) */
export interface PilotAct { input: PlaneInput; fire?: Vec3 }

// A look every LOOK s (a ray a player). Aim within AIM rad of the target before a shot (the gun swings 2°); a dive no
// steeper than DIVE. The ground's lookahead (s along the path) and its sideways spread (rad).
// In a pass it looks PULL s ahead: what its pull-out needs, the elevator's lag with it.
// TURN: m from its turn-in point it turns in at; TRY: rad round the target a line is moved that had no way out.
const LOOK = 0.3, AIM = 2.5 * Math.PI / 180, DIVE = 0.45, AHEAD = [0, 1, 2, 3.5], SIDE = 0.35, PULL = 1.2, TURN = 60, TRY = 1.2;

export function newPilot(home: { x: number; z: number }, now: number, k: PilotTuning): Pilot {
  return { home: { x: home.x, z: home.z }, k, state: 'circle', since: now, looked: -Infinity, seenAt: now, target: null, seen: null, before: null,
    turning: false, line: null, fired: -1, side: 1, passes: 0 };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** the pilot's tick at clock now (s) */
export function think(m: Pilot, me: PilotMe, s: PilotSenses, now: number): PilotAct {
  const k = m.k, go = (state: PilotState) => { m.state = state; m.since = now; m.turning = false; m.fired = -1; };
  const leashed = (p: { x: number; z: number }) => Math.hypot(p.x - m.home.x, p.z - m.home.z) <= k.leash;
  if (m.state !== 'leave' && now - m.looked >= LOOK - 1e-9) {
    m.looked = now;
    let at = m.target ? s.sees(m.target) : null;
    if (at && !leashed(at)) at = null;
    if (!at && m.state !== 'attack') {
      const n = s.nearest(leashed);
      if (n) { if (n.player !== m.target) m.seen = null; m.target = n.player; at = n.at; }
    }
    if (at) {
      // (two looks in a row only: one seen again after cover may have stopped or turned there)
      m.before = m.seen && now - m.seenAt < LOOK * 1.5 ? { at: m.seen, t: m.seenAt } : null;
      m.seen = at; m.seenAt = now;
    }
  }
  if (m.state !== 'leave' && ((me.fuel !== null && me.fuel < k.fuelLeave) || now - m.seenAt > k.leaveAfter)) go('leave');
  const seen = m.seen, lost = now - m.seenAt;
  const to = seen ? { d: Math.hypot(seen.x - me.x, seen.z - me.z), h: Math.atan2(seen.x - me.x, seen.z - me.z) } : null;
  let want: Want | null = null;
  switch (m.state) {
    case 'circle': {
      if (seen && to && lost < 1) { go('setup'); return think(m, me, s, now); }
      // (round home at its radius, turning right; from afar straight there)
      const dx = me.x - m.home.x, dz = me.z - m.home.z, r = Math.hypot(dx, dz), a = Math.atan2(dx, dz);
      want = { h: r > 2 * k.circle ? a + Math.PI : a - Math.PI / 2 - clamp((r - k.circle) / k.circle, -1, 1) * 0.8, agl: k.cruise, throttle: 0.6 };
      break;
    }
    case 'setup': {
      if (!seen || !to || lost > k.lost) { go('circle'); return think(m, me, s, now); }
      // (out to a point its run-in off the target, on from where it is, a little to one side, and from there in; or
      // in at once from beyond its leash)
      m.line ??= Math.atan2(me.x - seen.x, me.z - seen.z) + m.side * 0.4;
      const px = seen.x + Math.sin(m.line) * k.setup, pz = seen.z + Math.cos(m.line) * k.setup;
      if (Math.hypot(px - me.x, pz - me.z) < TURN || Math.hypot(me.x - m.home.x, me.z - m.home.z) > k.leash + k.setup || now - m.since > 40) m.turning = true;
      // (no pass at a target not seen now: it may have gone under cover)
      if (m.turning && lost < 1 && (Math.abs(wrap(to.h - me.h)) < 0.25 || now - m.since > 30)) {
        // (no pass without a way out past the target: else out again on another line)
        if (exit(seen, to.h, s, k)) { go('attack'); m.passes++; return think(m, me, s, now); }
        m.line = Math.atan2(me.x - seen.x, me.z - seen.z) + TRY;
        m.turning = false;
        m.since = now;
      }
      // (its height over the target's, not the ground's: a target up a slope is dived at as steeply as one below it)
      want = { h: m.turning ? to.h : Math.atan2(px - me.x, pz - me.z), alt: seen.y + k.runIn, throttle: 0.9 };
      break;
    }
    case 'attack': {
      if (!seen || !to) { go('circle'); return think(m, me, s, now); }
      // (its rounds are rays, there at once: it leads the target only by the age of its sighting, along its velocity
      // between the last two; at 20 m/s across that is up to 6 m)
      const b = m.before, dt = b ? m.seenAt - b.t : 1;
      const tv = b ? { x: (seen.x - b.at.x) / dt, y: (seen.y - b.at.y) / dt, z: (seen.z - b.at.z) / dt } : { x: 0, y: 0, z: 0 };
      const at = { x: seen.x + tv.x * lost, y: seen.y + tv.y * lost, z: seen.z + tv.z * lost };
      const dx = at.x - me.x, dz = at.z - me.z, d = Math.hypot(dx, dz), h = Math.atan2(dx, dz);
      const dy = at.y - me.y, wantP = Math.atan2(dy, d), eh = wrap(h - me.nose.h), ep = wantP - me.nose.pitch;
      // (pulled out: close, its burst fired, the target gone a while, too steep, or the ground before it)
      const done = d < k.breakAt || (m.fired >= 0 && now - m.fired > k.fireFor) || lost > 1 || wantP < -DIVE;
      const low = ground(me, s, k.attackClear, me.v * PULL) > me.gamma + 0.05;
      if (done || low) {
        // (a line the ground cut short before a shot is not flown again)
        m.line = m.fired < 0 && low ? Math.atan2(me.x - seen.x, me.z - seen.z) + TRY : null;
        m.side = -m.side;
        go('break');
        return think(m, me, s, now);
      }
      // (the stick alone lags a bearing that turns: the error it needs to bank is behind a crossing target, past its aim
      // at 20 m/s. So it banks for the bearing's rate as well, the target's and its own way across the line between
      // them, as a level turn at that rate needs, the error steered out on top)
      const cg = Math.cos(me.gamma), vh = me.v * cg;
      const rate = (dz * (tv.x - Math.sin(me.h) * vh) - dx * (tv.z - Math.cos(me.h) * vh)) / Math.max(d * d, 1);
      const bank = Math.atan(rate * me.v * cg / me.g) / me.bankMax;
      const act: PilotAct = { input: { turn: clamp(-bank - eh * 6, -1, 1), pitch: clamp(ep * 8, -1, 1), throttle: 0.8 } };
      // (a shot only at a target seen at the last look: none into the roof it went under)
      if (d <= k.fireFrom && Math.abs(eh) < AIM && Math.abs(ep) < AIM && lost < LOOK * 1.5) {
        if (m.fired < 0) m.fired = now;
        act.fire = { x: at.x, y: at.y, z: at.z };
      }
      return act;
    }
    case 'break': {
      if (now - m.since > k.climbFor) { go(seen ? 'setup' : 'circle'); return think(m, me, s, now); }
      // (straight up and away: the turn is the setup's, with the ground ahead in view)
      want = { h: me.h, g: k.climb, throttle: 1 };
      break;
    }
    case 'leave': {
      // (straight away from home, high: its host takes it away once no player is near)
      want = { h: Math.atan2(me.x - m.home.x, me.z - m.home.z), agl: k.cruise, throttle: 0.8 };
      break;
    }
  }
  if (!want) return { input: { turn: 0, pitch: 0, throttle: 0.8 } };
  return { input: steer(me, s, want, k) };
}

/** a heading to fly, and a path angle (g), a height (alt) or one over the ground ahead (agl) */
type Want = { h: number; g?: number; alt?: number; agl?: number; throttle: number };

// the stick towards the heading and path angle wanted, with the ground before all: a climb it needs to keep its
// clearance over the ground ahead overrides, wings near level
function steer(me: PilotMe, s: PilotSenses, w: Want, k: PilotTuning): PlaneInput {
  let g = w.g ?? 0;
  if (w.g === undefined) {
    let top = w.alt ?? -Infinity;
    if (w.alt === undefined) for (const t of AHEAD) {
      const d = me.v * t, q = s.top(me.x + Math.sin(me.h) * d, me.z + Math.cos(me.h) * d);
      if (q !== null) top = Math.max(top, q + (w.agl ?? k.cruise));
    }
    g = Number.isFinite(top) ? clamp((top - me.y) * 0.015, -0.25, 0.3) : 0;
  }
  const floor = ground(me, s, k.clear, Infinity), pull = floor > g;
  g = Math.max(g, floor);
  const eh = wrap(w.h - me.h), most = pull && floor > me.gamma + 0.05 ? 0.3 : 0.9;
  return { turn: clamp(-eh * 2, -most, most), pitch: clamp((g - me.gamma) * 2.5, -1, 1), throttle: pull ? 1 : w.throttle };
}

// whether the ground past target at (heading h) lets a plane pulling out over it climb away: none higher than its
// climb's line from there, its clearance in a pass over it
function exit(at: Vec3, h: number, s: PilotSenses, k: PilotTuning) {
  for (let e = 0; e <= k.breakAt * 3; e += 30) {
    const top = s.top(at.x + Math.sin(h) * e, at.z + Math.cos(h) * e);
    if (top !== null && top > at.y + (e + k.breakAt) * Math.tan(k.climb) * 0.8) return false;
  }
  return true;
}

// the least path angle that keeps clear m over the ground along its heading (and a little to either side) up to
// within m ahead: points out to AHEAD s, each one's top cleared at its distance (one under it: a steep climb)
function ground(me: PilotMe, s: PilotSenses, clear: number, within: number) {
  let g = -Infinity;
  for (const t of AHEAD) {
    const d = Math.min(me.v * t, within);
    if (t > 0 && d < me.v * t && d < 30) break;
    for (const a of t ? [0, -SIDE, SIDE] : [0]) {
      const top = s.top(me.x + Math.sin(me.h + a) * d, me.z + Math.cos(me.h + a) * d);
      if (top === null) continue;
      g = Math.max(g, d < 1 ? (me.y < top + clear ? 0.5 : -Infinity) : Math.atan2(top + clear - me.y, d));
    }
  }
  return Math.min(0.5, g);
}
