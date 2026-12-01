import type { SwingStyle } from '../contract/events';
import type { EntityRef, WeaponId } from '../contract/ids';
import { aimDir, trace, type Fan, type Swing, type Weapon } from './weapon';

/** a close weapon: a wide sweep, and a narrow lunge when the player sprints into it (no dash: always the sweep); its
 * windup (s), knock (m) and how far its blow is heard (m) */
export interface MeleeSpec { id: WeaponId; name: string; rate: number; points: number; sweep: Fan; dash?: Fan; windup: number; knock: number; noise: number }

export const DEG = Math.PI / 180;
// the run along the aim (m/s) that makes a swing a lunge: a sprint, not a walk
const SPRINT = 11;

export function melee(spec: MeleeSpec): Weapon {
  const fans = { sweep: spec.sweep, dash: spec.dash ?? spec.sweep };
  return {
    id: spec.id, name: spec.name, rate: spec.rate, kit: 'melee', swing: { ...fans, windup: spec.windup, knock: spec.knock, noise: spec.noise },
    range: Math.max(fans.sweep.reach, fans.dash.reach),
    damage: { kind: 'melee', points: spec.points },
    fire(world, from, dir, run): Swing {
      const forward = run ? (run.x * dir.x + run.z * dir.z) / Math.max(1e-6, Math.hypot(dir.x, dir.z)) : 0;
      const style: SwingStyle = spec.dash && forward >= SPRINT ? 'dash' : 'sweep';
      const { arc, reach, rays } = fans[style], h = Math.atan2(dir.x, dir.z);
      const pitch = Math.max(-0.75, Math.min(0.75, Math.asin(dir.y)));
      const at = { ...from, y: from.y - 0.20 };
      // Trace the fan against one body sample. A ray stops at its first body or a voxel, so a wall shields.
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
}
