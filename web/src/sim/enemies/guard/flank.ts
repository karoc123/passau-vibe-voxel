// Guards that flank: of several fighting one player, the first to engage holds and fires where it stands, the others
// go round to its sides and back, each to a spot from which it sees the player (the way there is the walk's, round the
// houses). A lone guard fights as before. A lookout never leaves its place. No three.js, no DOM (tools/core-deps.mjs).
import type { PlayerId } from '../../contract/ids';
import { EYE } from '../../figure';
import type { EnemySpec, Senses } from '../enemy';
import { leashed, type Mind } from './guard-mind';

// the bearings round the player from the holder's, by the order they engaged (past these: it holds too); a spot
// picked again every PICK s if the player moved MOVED m since; ring: as far off as it is, NEAR..FAR m; within ARRIVED
// m it stands
const SIDES = [0, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4];
const PICK = 1, MOVED = 3, NEAR = 12, FAR = 20, ARRIVED = 1;
// (the minds live in no shared place a mind can see: one fighting a player marks itself here each thought; one
// unmarked for STALE s (three ticks) is dead, gone, or another host's)
const STALE = 0.1;
const fighting = new Map<PlayerId, Map<Mind, { t: number; x: number; z: number }>>();

/** where it goes round to: the player as at the pick, when picked, the spot (null: none fits, it holds) */
interface Round { target: PlayerId; px: number; pz: number; at: number; spot: { x: number; z: number } | null }
const rounds = new WeakMap<Mind, Round>();

/** spec's guard flanking */
export function flank(spec: EnemySpec<Mind>): EnemySpec<Mind> {
  return {
    ...spec,
    think(m, me, s, now, rnd) {
      const act = spec.think(m, me, s, now, rnd), T = m.target, seen = m.seen;
      for (const [p, all] of fighting) if (p !== T || m.state !== 'attack') { all.delete(m); if (!all.size) fighting.delete(p); }
      if (m.state !== 'attack' || !T || !seen || m.duty.kind === 'lookout') { rounds.delete(m); return act; }
      let all = fighting.get(T);
      if (!all) fighting.set(T, (all = new Map()));
      const mine = all.get(m);
      if (mine) { mine.t = now; mine.x = me.x; mine.z = me.z; } else all.set(m, { t: now, x: me.x, z: me.z });
      let rank = 0, holder: { x: number; z: number } | null = null;
      for (const [o, e] of all) {
        if (o === m) break;
        if (Math.abs(now - e.t) > STALE) { all.delete(o); continue; }
        holder ??= e;
        rank++;
      }
      if (!holder || rank >= SIDES.length) { rounds.delete(m); return act; }
      let r = rounds.get(m);
      if (!r || r.target !== T || (now - r.at >= PICK && Math.hypot(seen.x - r.px, seen.z - r.pz) > MOVED)) {
        const base = Math.atan2(holder.x - seen.x, holder.z - seen.z), d = Math.hypot(me.x - seen.x, me.z - seen.z);
        r = { target: T, px: seen.x, pz: seen.z, at: now, spot: spot(m, s, seen, base + SIDES[rank], Math.min(Math.max(d, NEAR), FAR)) };
        rounds.set(m, r);
      }
      if (r.spot) act.goal = Math.hypot(r.spot.x - me.x, r.spot.z - me.z) > ARRIVED ? r.spot : null;
      return act;
    },
  };
}

// a spot on the ring of radius R round the player at `at` near bearing h (from the player) with a floor about the
// player's and a clear view of them, within m's leash; null: none (up to ten floors and rays, once a pick)
function spot(m: Mind, s: Senses, at: { x: number; y: number; z: number }, h: number, R: number) {
  for (const dr of [0, -4]) for (const dh of [0, 0.3, -0.3, 0.6, -0.6]) {
    const p = leashed(m, { x: at.x + Math.sin(h + dh) * (R + dr), z: at.z + Math.cos(h + dh) * (R + dr) });
    const y = s.floor(p.x, p.z, at.y + 2);
    if (y === undefined || Math.abs(y + EYE - at.y) > 3) continue;
    if (s.clear({ x: p.x, y: y + EYE, z: p.z }, at)) return { x: Math.floor(p.x) + 0.5, z: Math.floor(p.z) + 0.5 };
  }
  return null;
}
