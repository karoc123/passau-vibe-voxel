// A wary guard: it sees players only ~120° ahead, so one can sneak up from behind; hit, it takes the nearest cover
// within COVER m and fires from there. Apart from the guard's mind so the plain guard is back by one line in guard.ts.
// Zombies it still sees all round: one shuffling up from behind is heard. No three.js, no DOM (tools/core-deps.mjs).
import type { Vec3 } from '../../../core/vec';
import { CHEST, EYE } from '../../figure';
import type { EnemySpec, Me, Senses } from '../enemy';
import type { Mind } from './guard-mind';

// half its field of view (rad); cover looked for within COVER m, on a grid of 1 m, at most CLIMB m up or down; under
// fire for UNDER s after a hit, its cover checked against the shooter every CHECK s (a search costs up to four rays a
// cell)
const HALF = Math.PI / 3, COVER = 10, CLIMB = 1, UNDER = 5, CHECK = 1, SIDE = 0.6;

/** under fire: the shooter's eyes as last hit by, when, the cover taken (null: none found) and when last checked */
interface Fire { from: Vec3; at: number; spot: Vec3 | null; checked: number }
const fired = new WeakMap<Mind, Fire>();

// the cells within COVER m round a point, nearest first
const CELLS: readonly { dx: number; dz: number }[] = (() => {
  const out: { dx: number; dz: number }[] = [];
  for (let dx = -COVER; dx <= COVER; dx++) for (let dz = -COVER; dz <= COVER; dz++) if (Math.hypot(dx, dz) <= COVER) out.push({ dx, dz });
  return out.sort((a, b) => Math.hypot(a.dx, a.dz) - Math.hypot(b.dx, b.dz));
})();

/** spec's guard made wary */
export function wary(spec: EnemySpec<Mind>): EnemySpec<Mind> {
  return {
    ...spec,
    think(m, me, s, now, rnd) {
      const act = spec.think(m, me, ahead(me, s), now, rnd), f = fired.get(m);
      if (!f) return act;
      if (now - f.at > UNDER || m.state === 'post' || m.state === 'back') { fired.delete(m); return act; }
      if (now - f.checked >= CHECK) {
        f.checked = now;
        if (!f.spot || !hides(f.spot, f.from, s)) f.spot = cover(me, f.from, s);
      }
      // (its mind still faces and fires: only where it stands is the cover's)
      if (f.spot) act.goal = Math.hypot(f.spot.x - me.x, f.spot.z - me.z) > 0.5 ? { x: f.spot.x, z: f.spot.z } : null;
      return act;
    },
    hit(m, from, now) {
      const f = fired.get(m);
      if (f) { f.from = { ...from }; f.at = now; } else fired.set(m, { from: { ...from }, at: now, spot: null, checked: -Infinity });
    },
  };
}

// s with the players seen only within its field of view
function ahead(me: Me, s: Senses): Senses {
  const look = (at: Vec3) => {
    const d = Math.atan2(at.x - me.x, at.z - me.z) - me.h;
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) <= HALF;
  };
  return { ...s, nearest: () => s.nearest(look), sees: (p) => { const at = s.sees(p); return at && look(at) ? at : null; } };
}

// the nearest floor within COVER m of me that hides its chest from the shooter's eyes at `from` while its eyes see
// the shooter's chest over the voxels (a low wall, a parapet); null: none
function cover(me: Me, from: Vec3, s: Senses): Vec3 | null {
  const x0 = Math.floor(me.x) + 0.5, z0 = Math.floor(me.z) + 0.5;
  for (const c of CELLS) {
    const x = x0 + c.dx, z = z0 + c.dz, y = s.floor(x, z, me.y + CLIMB + 0.5);
    if (y === undefined || Math.abs(y - me.y) > CLIMB) continue;
    const spot = { x, y, z };
    if (hides(spot, from, s)) return spot;
  }
  return null;
}

// whether standing at spot (its feet) hides the chest from `from` (a shooter's eyes) and leaves its eyes the
// shooter's chest. The chest is hidden also SIDE m to either side across the line of fire: a walker stops short of
// its goal, and a cover's very edge hides half a body
function hides(spot: Vec3, from: Vec3, s: Senses) {
  const dx = spot.x - from.x, dz = spot.z - from.z, d = Math.hypot(dx, dz) || 1, sx = dz / d * SIDE, sz = -dx / d * SIDE;
  for (const k of [0, 1, -1]) if (s.clear(from, { x: spot.x + sx * k, y: spot.y + CHEST, z: spot.z + sz * k })) return false;
  return s.clear({ x: spot.x, y: spot.y + EYE, z: spot.z }, { x: from.x, y: from.y - EYE + CHEST, z: from.z });
}
