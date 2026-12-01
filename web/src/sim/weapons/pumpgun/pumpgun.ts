import { clamp } from '../../../core/num';
import type { Vec3 } from '../../../core/vec';
import type { EntityRef } from '../../contract/ids';
import { aimDir, trace, type Weapon } from '../weapon';

export const PUMP_CYCLE = 0.90;
export const PUMP_RANGE = 45;
const SPREAD = 0.054, RING = 8;
const PATTERN = [[0, 0], ...Array.from({ length: RING }, (_, i) => {
  const phi = (i + 0.5) * 2 * Math.PI / RING;
  return [SPREAD * Math.cos(phi), SPREAD * Math.sin(phi)];
})];

/** The host and the view build the same pellet fan, including its central ray. */
export function pumpDirections(h: number, pitch: number): Vec3[] {
  const f = aimDir(h, pitch), sh = Math.sin(h), ch = Math.cos(h), sp = Math.sin(pitch), cp = Math.cos(pitch);
  return PATTERN.map(([x, y]) => {
    const l = Math.hypot(1, x, y);
    return { x: (f.x + ch * x - sh * sp * y) / l, y: (f.y + cp * y) / l, z: (f.z - sh * x - ch * sp * y) / l };
  });
}

export const pumpgun: Weapon = {
  id: 'pumpgun',
  kit: 'primary',
  magazine: { size: 6, reload: 2.6, carry: 30 },
  name: 'Pumpgun',
  rate: 1 / PUMP_CYCLE, kick: { pitch: 0.05, yaw: 0.012 },
  cycle: true,
  range: PUMP_RANGE,
  damage: { kind: 'bullet', points: 90 },
  fire(world, from, dir) {
    const h = Math.round(Math.atan2(dir.x, dir.z) * 1e4) / 1e4;
    const pitch = Math.round(Math.asin(clamp(dir.y, -1, 1)) * 1e4) / 1e4;
    const endX = from.x + dir.x * PUMP_RANGE, endZ = from.z + dir.z * PUMP_RANGE;
    const pad = 8 + SPREAD * PUMP_RANGE;
    const bodies = [...world.bodies([Math.min(from.x, endX) - pad, Math.min(from.z, endZ) - pad,
      Math.max(from.x, endX) + pad, Math.max(from.z, endZ) + pad])];
    const hitWorld = { voxels: world.voxels, bodies: () => bodies };
    const impacts = new Map<string, { entity: EntityRef; share: number }>();
    const stops = pumpDirections(h, pitch).map((pellet) => {
      if (world.voxels?.ready && !world.voxels.ready(from, pellet, PUMP_RANGE)) return -1;
      const shot = trace(hitWorld, from, pellet, PUMP_RANGE);
      if (!shot.hit) return 0;
      const d = Math.hypot(shot.to.x - from.x, shot.to.y - from.y, shot.to.z - from.z);
      if (shot.hit !== 'world') {
        const key = `${shot.hit.kind}:${shot.hit.id}`, prior = impacts.get(key);
        const falloff = 1 - 0.82 * clamp((d - 4) / 27, 0, 1);
        if (prior) prior.share += falloff / PATTERN.length;
        else impacts.set(key, { entity: shot.hit, share: falloff / PATTERN.length });
      }
      return Math.max(1, Math.round(d * 100));
    });
    return { kind: 'volley', at: { ...from }, h, pitch, stops, impacts: [...impacts.values()] };
  },
};
