import type { Vec3 } from '../../core/vec';
import { trace, type Projectile, type Shot, type ShotWorld } from './weapon';

const GRAVITY = 9.81;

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

/** Sweep each tick's segment, including the last partial segment if it expires mid-tick. */
export function stepProjectile(p: Projectile, world: ShotWorld, t0: number, t1: number): { at: Vec3; hit: Shot['hit']; head?: true } | null {
  const a = flight(p.at, p.v, t0), b = flight(p.at, p.v, Math.min(t1, p.seconds));
  const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, len = Math.hypot(d.x, d.y, d.z);
  if (len > 1e-9) {
    d.x /= len;
    d.y /= len;
    d.z /= len;
    const s = trace(world, a, d, len);
    if (s.hit) return s.head ? { at: s.to, hit: s.hit, head: true } : { at: s.to, hit: s.hit };
  }
  return t1 >= p.seconds ? { at: b, hit: null } : null;
}
