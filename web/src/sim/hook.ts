import { frozen } from '../core/frozen';
import type { Vec3 } from '../core/vec';
import type { HookHold, HookLineSample } from './contract/pose';

export type { HookHold } from './contract/pose';

// The grappling hook: a line shot at the voxel or the vehicle aimed at, which reels its player there. The pull runs where the motion
// does: on foot in the walk (sim/walker.ts, the page's), under the paraglider in its motion (sim/craft/craft-motion.ts,
// the host's, run ahead on the page). No three.js, no DOM (tools/core-deps.mjs).
export const HOOK = frozen({
  range: 80, // m the line reaches
  min: 2, // m: nearer, there is nothing to reel
  speed: 40, // m/s on foot at full pull, from `start` of it over `ramp` s (a jerk from standing read as a teleport)
  start: 0.35, ramp: 0.25,
  arrive: 0.3, // m from the point: there
  stall: 0.3, // s making no way (a wall, a ceiling between): as near as it gets
  drop: 2, // m over the ground at the end: let go and landed on the feet; higher, the body hangs on the line
  hang: 1.2, // m the feet hang under a point on a wall
  ledge: 2, // m a wall's top may be over the point and the body is still pulled up onto it
  // let go in flight, the body keeps its speed up to these (m/s across, up): inside the host's walk bound, so the
  // fling is not clamped
  fling: 20, flingUp: 9,
  glide: 30, // m/s the paraglider is reeled at, its speed following at `pull` /s
  pull: 3,
  swing: 3, // rad/s at most the wing turns to where it is pulled
  near: 4, // m from the point the wing is let go (its shell's)
  slack: 10, // m past the range a point is still taken for one (the page fired at where it had the body)
  inset: 0.3, // m from a vehicle's edge the feet are reeled to on its roof
  cast: 160, // m/s a line fired at nothing flies out, and comes back
});

/** what a hook is fired into: the voxels' ray (hitAxis: the axis of the face met) and what the walk asks of them */
export interface HookWorld {
  raycast(o: Vec3, d: Vec3, max: number): number;
  hitAxis: number;
  support(x: number, z: number, top: number): number;
  blocked(x: number, z: number, y0: number, y1: number): boolean;
}

/** where a line fired from `from` along unit dir takes hold: the point on the voxel face met and the face's axis
 * (1: a floor or a ceiling); null: the sky, beyond the range, or at arm's length */
function hookPoint(w: Pick<HookWorld, 'raycast' | 'hitAxis'>, from: Vec3, dir: Vec3, range: number = HOOK.range) {
  const t = w.raycast(from, dir, range);
  if (!(t >= HOOK.min && t <= range)) return null;
  return { x: from.x + dir.x * t, y: from.y + dir.y * t, z: from.z + dir.z * t, axis: w.hitAxis };
}

/** where the feet of a body (head m tall) reeled to hold `at` (hookPoint, fired along dir) end up: on a floor; under a
 * ceiling; on a wall's top where that is within reach over the point and free to stand on, else hanging at the wall */
export function hookFeet(w: Pick<HookWorld, 'support' | 'blocked'>, at: Vec3 & { axis: number }, dir: Vec3, head: number): Vec3 {
  if (at.axis === 1) return { x: at.x, y: dir.y > 0 ? at.y - head - 0.1 : at.y, z: at.z };
  const l = Math.hypot(dir.x, dir.z) || 1, x = at.x + dir.x / l * 0.6, z = at.z + dir.z / l * 0.6, top = w.support(x, z, at.y + HOOK.ledge);
  if (top > at.y && !w.blocked(x, z, top, top + head)) return { x, y: top, z };
  return { x: at.x, y: at.y - HOOK.hang, z: at.z };
}

/** the unit vector from p to hook and how far it is; null: no hook, not a point, or none to be reeled to from p
 * (beyond the range and its slack, or there) */
export function reelTo(p: Vec3, hook: Vec3 | null | undefined) {
  if (!hook || typeof hook !== 'object') return null;
  const x = hook.x - p.x, y = hook.y - p.y, z = hook.z - p.z, l = Math.hypot(x, y, z);
  if (!(l > 0.5 && l <= HOOK.range + HOOK.slack)) return null;
  return { x: x / l, y: y / l, z: z / l, l };
}

// a solid thing as a line meets it (sim/solids.ts Solid, which imports the crafts' motion and so this file)
interface Solid { x: number; y: number; z: number; h: number; hx: number; hz: number; top: number; id?: string }

// The rendered line can start in a hand above the feet, and the sender saw its target a round trip ago.
export function lineInReach(from: Vec3, at: Vec3) {
  return [at.x, at.y, at.z].every(Number.isFinite) &&
    Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z) <= HOOK.range + HOOK.slack + 2;
}

export function boundedLine(from: Vec3, line?: HookLineSample): HookLineSample | undefined {
  const at = line?.at;
  if (!at || !lineInReach(from, at)) return;
  const { x, y, z } = at, h = line.hold;
  const hold = h && typeof h.id === 'string' && h.id.length <= 40 && [h.v, h.u, h.y].every(Number.isFinite) && Math.hypot(h.v, h.u, h.y) <= HOOK.range
    ? { id: h.id, v: h.v, u: h.u, y: h.y } : undefined;
  return { at: { x, y, z }, ...(hold && { hold }) };
}

// how far along the ray from o (unit d) solid box s is entered; Infinity: missed (0: o is in it)
function raySolid(s: Solid, o: Vec3, d: Vec3) {
  const c = Math.cos(s.h), n = Math.sin(s.h), dx = o.x - s.x, dz = o.z - s.z;
  const from = [dx * c - dz * n, o.y - s.y - s.top / 2, dx * n + dz * c], dir = [d.x * c - d.z * n, d.y, d.x * n + d.z * c], half = [s.hx, s.top / 2, s.hz];
  let t0 = 0, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(dir[k]) < 1e-9) { if (Math.abs(from[k]) > half[k]) return Infinity; continue; }
    const a = (-half[k] - from[k]) / dir[k], b = (half[k] - from[k]) / dir[k];
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 <= t1 ? t0 : Infinity;
}

/** What a line fired from `from` along unit dir takes hold of: the voxels (hookPoint) or, nearer, a vehicle among
 * solids (those with an id: a car, a coach, a vessel, a craft; a person has none and is not hooked), with the hold
 * on it. null: nothing within the range */
export function hookAim(w: Pick<HookWorld, 'raycast' | 'hitAxis'>, solids: readonly Solid[], from: Vec3, dir: Vec3, range: number = HOOK.range) {
  const at = hookPoint(w, from, dir, range);
  let best: Solid | null = null, bt = at ? Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z) : range;
  for (const s of solids) {
    if (s.id === undefined) continue;
    const t = raySolid(s, from, dir);
    if (t >= HOOK.min && t <= bt) { best = s; bt = t; }
  }
  if (!best) return at ? { at, hold: null } : null;
  const x = from.x + dir.x * bt, y = from.y + dir.y * bt, z = from.z + dir.z * bt, c = Math.cos(best.h), n = Math.sin(best.h), dx = x - best.x, dz = z - best.z;
  const hold: HookHold = { id: best.id!, v: dx * c - dz * n, u: dx * n + dz * c, y: y - best.y };
  return { at: { x, y, z, axis: 1 }, hold };
}

/** A hold as the vehicle among solids is now: the point the line holds, and where the feet are reeled to, on its
 * roof over that point (HOOK.inset in from its edge): there the body is let go and stands on it, carried along as
 * any walker on a roof. null: the vehicle is not among solids (gone, or out of sight) */
export function holdAt(solids: readonly Solid[], hold: HookHold) {
  const s = solids.find((q) => q.id === hold.id);
  if (!s) return null;
  const c = Math.cos(s.h), n = Math.sin(s.h), place = (v: number, u: number, y: number) => ({ x: s.x + v * c + u * n, y: s.y + y, z: s.z - v * n + u * c });
  const inside = (a: number, half: number) => { const m = Math.max(0, half - HOOK.inset); return Math.max(-m, Math.min(m, a)); };
  return { solid: s, anchor: place(hold.v, hold.u, hold.y), feet: place(inside(hold.v, s.hx), inside(hold.u, s.hz), s.top) };
}

/** how far out (m) the end of a line fired at nothing is t s after the shot: out to the range, then back; null: back
 * in the hand */
export function castReach(t: number) {
  const d = HOOK.cast * t;
  return d < 2 * HOOK.range ? Math.min(d, 2 * HOOK.range - d) : null;
}
