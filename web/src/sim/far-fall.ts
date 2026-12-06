// A far fall without physics (owner): on along the heading at its speed and down at FALL_G m/s^2 onto the first solid
// under it, where it lies. The cars put out of the traffic over a gap (sim/traffic.ts) and the coaches off a broken
// track (sim/coaches.ts, on the host and on every page alike) fall by this one rule.
const FALL_G = 9.81;

export interface FallWorld {
  // the top of what is solid under height `top` at (x, z)
  support(x: number, z: number, top: number): number;
  // whether anything solid is in [z0, z1) at (x, z) (a ground without it: only steps stop a fall's way on)
  blocked?(x: number, z: number, z0: number, z1: number): boolean;
}

/** what falls: its bottom's middle (x, z map; y up), heading h, speed on v and down vy (m/s, up positive) */
export interface Falling { x: number; y: number; z: number; h: number; v: number; vy: number }

/** f on by dt over w (none: it falls on where it is): whether it has landed (then at rest on what holds it) */
export function fallStep(f: Falling, dt: number, w: FallWorld | null): boolean {
  const nx = f.x + Math.sin(f.h) * f.v * dt, nz = f.z + Math.cos(f.h) * f.v * dt;
  // (on only where nothing solid stands higher than a step ahead, a wall taller than the support's look included:
  // else it stops at the hole's far wall)
  if (w && (w.support(nx, nz, f.y + 2) > f.y + 0.5 || w.blocked?.(nx, nz, f.y + 0.5, f.y + 2))) f.v = 0;
  else { f.x = nx; f.z = nz; }
  const vy = f.vy - FALL_G * dt, y = f.y + vy * dt, floor = w ? w.support(f.x, f.z, f.y + 0.5) : f.y;
  if (y > floor) { f.y = y; f.vy = vy; return false; }
  f.y = floor; f.v = 0; f.vy = 0;
  return true;
}
