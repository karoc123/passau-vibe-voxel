import type { Vec3 } from '../../core/vec';
import { trace, type Projectile, type Shot, type ShotWorld } from './weapon';

const GRAVITY = 9.81;
// a bouncing projectile's give: the share of its speed into what it met kept (back out of it), the share along it;
// slower than REST m/s off a floor it lies still; it is put this far (m) off the face it met
const BACK = 0.35, ALONG = 0.6, REST = 1.2, OFF = 0.03;

/** Where a projectile is t seconds after leaving its muzzle. */
export function flight(at: Vec3, v: Vec3, t: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  out.x = at.x + v.x * t;
  out.y = at.y + v.y * t - 0.5 * GRAVITY * t * t;
  out.z = at.z + v.z * t;
  return out;
}

export function ballistic(from: Vec3, dir: Vec3, speed: number, seconds: number, effect: Projectile['effect']): Projectile {
  return { kind: 'projectile', at: { ...from }, v: { x: dir.x * speed, y: dir.y * speed, z: dir.z * speed }, seconds, effect };
}

/** the pitch (rad) of the lower of the arcs a shot leaving at v m/s comes down d m off and dy m over where it left
 * along; one out of its reach: 45 degrees, its farthest */
export function lob(v: number, d: number, dy: number): number {
  const v2 = v * v, root = v2 * v2 - GRAVITY * (GRAVITY * d * d + 2 * dy * v2);
  return root < 0 ? Math.PI / 4 : Math.atan((v2 - Math.sqrt(root)) / (GRAVITY * d));
}

/** Sweep each tick's segment, including the last partial segment if it expires mid-tick; t: when it stopped (s into
 * its flight). One at rest stops only when its seconds are up. */
export function stepProjectile(p: Projectile, world: ShotWorld, t0: number, t1: number): { at: Vec3; hit: Shot['hit']; t: number; head?: true } | null {
  const end = Math.min(t1, p.seconds);
  if (p.rest) return t1 >= p.seconds ? { at: { ...p.at }, hit: null, t: end } : null;
  const a = flight(p.at, p.v, t0), b = flight(p.at, p.v, end);
  const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, len = Math.hypot(d.x, d.y, d.z);
  if (len > 1e-9) {
    d.x /= len;
    d.y /= len;
    d.z /= len;
    const s = trace(world, a, d, len);
    if (s.hit) return { at: s.to, hit: s.hit, t: t0 + (end - t0) * Math.hypot(s.to.x - a.x, s.to.y - a.y, s.to.z - a.z) / len, ...(s.head ? { head: true as const } : {}) };
  }
  return t1 >= p.seconds ? { at: b, hit: null, t: end } : null;
}

/** p, having met something at `at` t s into its flight, bounced off it: its flight on from there (its seconds what
 * was left of them), at rest once it is too slow off a floor. What it met is taken as a voxel's face: the axis on
 * which `at` lies nearest a whole metre, of those it moved along */
export function bounced(p: Projectile, at: Vec3, t: number): Projectile {
  const v = { x: p.v.x, y: p.v.y - GRAVITY * t, z: p.v.z }, n = { x: 0, y: 0, z: 0 };
  let best = Infinity, axis: 'x' | 'y' | 'z' = 'y';
  for (const k of ['x', 'y', 'z'] as const) {
    const e = Math.abs(at[k] - Math.round(at[k]));
    if (Math.abs(v[k]) > 1e-6 && e < best) { best = e; axis = k; }
  }
  n[axis] = v[axis] > 0 ? -1 : 1;
  const vn = v.x * n.x + v.y * n.y + v.z * n.z;
  const out = { x: (v.x - vn * n.x) * ALONG - vn * n.x * BACK, y: (v.y - vn * n.y) * ALONG - vn * n.y * BACK, z: (v.z - vn * n.z) * ALONG - vn * n.z * BACK };
  const from = { x: at.x + n.x * OFF, y: at.y + n.y * OFF, z: at.z + n.z * OFF }, seconds = Math.max(0, p.seconds - t);
  if (n.y > 0 && Math.hypot(out.x, out.y, out.z) < REST) return { ...p, at: from, v: { x: 0, y: 0, z: 0 }, seconds, rest: true };
  return { ...p, at: from, v: out, seconds };
}
