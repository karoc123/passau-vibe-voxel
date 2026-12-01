import type { SwingStyle } from '../../contract/events';
import type { EntityRef } from '../../contract/ids';
import { aimDir, trace, type Weapon } from '../weapon';

const DEG = Math.PI / 180, SPRINT = 11;
export const KATANA = {
  sweep: { reach: 2.25, arc: 63 * DEG, rays: 28, seconds: 0.36 },
  dash: { reach: 2.85, arc: 14 * DEG, rays: 8, seconds: 0.21 },
} as const;

export const katana: Weapon = {
  id: 'katana',
  slot: 4,
  name: 'Katana',
  rate: 1.65,
  range: Math.max(KATANA.sweep.reach, KATANA.dash.reach),
  damage: { kind: 'melee', points: 43 },
  fire(world, from, dir, run) {
    // (a sprint into the swing makes it a lunge: the run's speed along the aim on the map)
    const forward = run ? (run.x * dir.x + run.z * dir.z) / Math.max(1e-6, Math.hypot(dir.x, dir.z)) : 0;
    const style: SwingStyle = forward >= SPRINT ? 'dash' : 'sweep';
    const { arc, reach, rays } = KATANA[style], h = Math.atan2(dir.x, dir.z);
    const pitch = Math.max(-0.75, Math.min(0.75, Math.asin(dir.y)));
    const at = { ...from, y: from.y - 0.20 };
    // Trace the fan against one body sample. A ray stops at its first body or a voxel.
    const near = reach + 6;
    const bodies = [...world.bodies([at.x - near, at.z - near, at.x + near, at.z + near])].filter((b) =>
      Math.hypot(b.x - at.x, b.z - at.z) <= reach + Math.hypot(b.r, b.l) && b.y <= at.y + reach && b.y + b.ht >= at.y - reach);
    const hitWorld = { voxels: world.voxels, bodies: () => bodies };
    const seen = new Map<string, EntityRef>();
    let front: EntityRef | null = null, closest = Infinity;
    for (let i = 0; i <= rays; i++) {
      const along = aimDir(h + arc * (2 * i / rays - 1), pitch);
      if (world.voxels?.ready && !world.voxels.ready(at, along, reach)) continue;
      const cut = trace(hitWorld, at, along, reach), hit = cut.hit;
      if (!hit || hit === 'world') continue;
      if (style === 'sweep') seen.set(`${hit.kind}:${hit.id}`, hit);
      else {
        const d = Math.hypot(cut.to.x - at.x, cut.to.y - at.y, cut.to.z - at.z);
        if (d < closest) { closest = d; front = hit; }
      }
    }
    return { kind: 'swing', at, style, hits: front ? [front] : [...seen.values()] };
  },
};
