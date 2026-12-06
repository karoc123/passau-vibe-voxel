import { clamp } from '../../core/num';
import type { Vec3 } from '../../core/vec';
import type { EntityRef } from '../contract/ids';
import { aimDir, fewBodies, trace, type ShotWorld, type Volley } from './weapon';

/** a shotgun's pellets: a central one and a ring of `ring` at spread (rad) round it, the same on the host and every
 * page (a volley is sent as its aim and its stops alone) */
export function pelletFan(spread: number, ring: number): (h: number, pitch: number) => Vec3[] {
  const pattern = [[0, 0], ...Array.from({ length: ring }, (_, i) => {
    const phi = (i + 0.5) * 2 * Math.PI / ring;
    return [spread * Math.cos(phi), spread * Math.sin(phi)];
  })];
  return (h, pitch) => {
    const f = aimDir(h, pitch), sh = Math.sin(h), ch = Math.cos(h), sp = Math.sin(pitch), cp = Math.cos(pitch);
    return pattern.map(([x, y]) => {
      const l = Math.hypot(1, x, y);
      return { x: (f.x + ch * x - sh * sp * y) / l, y: (f.y + cp * y) / l, z: (f.z - sh * x - ch * sp * y) / l };
    });
  };
}

/** a volley of fan's pellets out to range m: a body's share of the damage summed over the pellets that met it, each
 * pellet's falling from whole at near m to `kept` of it at far m */
export function volley(world: ShotWorld, from: Vec3, dir: Vec3, fan: (h: number, pitch: number) => Vec3[], spread: number,
  range: number, fade: { near: number; far: number; kept: number }): Volley {
  const h = Math.round(Math.atan2(dir.x, dir.z) * 1e4) / 1e4;
  const pitch = Math.round(Math.asin(clamp(dir.y, -1, 1)) * 1e4) / 1e4;
  const endX = from.x + dir.x * range, endZ = from.z + dir.z * range;
  const pad = 8 + spread * range;
  const bodies = [...world.bodies([Math.min(from.x, endX) - pad, Math.min(from.z, endZ) - pad,
    Math.max(from.x, endX) + pad, Math.max(from.z, endZ) + pad])];
  const hitWorld = fewBodies(world.voxels, bodies);
  const impacts = new Map<string, { entity: EntityRef; share: number }>();
  const pellets = fan(h, pitch);
  const stops = pellets.map((pellet) => {
    if (world.voxels?.ready && !world.voxels.ready(from, pellet, range)) return -1;
    const shot = trace(hitWorld, from, pellet, range);
    if (!shot.hit) return 0;
    const d = Math.hypot(shot.to.x - from.x, shot.to.y - from.y, shot.to.z - from.z);
    if (shot.hit !== 'world') {
      const key = `${shot.hit.kind}:${shot.hit.id}`, prior = impacts.get(key);
      const falloff = (1 - (1 - fade.kept) * clamp((d - fade.near) / (fade.far - fade.near), 0, 1)) / pellets.length;
      if (prior) prior.share += falloff;
      else impacts.set(key, { entity: shot.hit, share: falloff });
    }
    return Math.max(1, Math.round(d * 100));
  });
  return { kind: 'volley', at: { ...from }, h, pitch, stops, impacts: [...impacts.values()] };
}
