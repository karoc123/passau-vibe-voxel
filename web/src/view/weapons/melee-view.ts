import * as THREE from 'three';
import type { SwingStyle } from '../../sim/contract/events';
import type { WeaponId } from '../../sim/contract/ids';
import { weaponById } from '../../sim/weapons';
import type { WeaponView } from './weapon-view';

/** a close weapon's drawing: its model (none: bare hands) swung on each of its swing events, a cut across or a lunge,
 * as long as the sim's fan lasts */
export function meleeView(id: WeaponId, model?: () => THREE.Object3D): WeaponView {
  const fans = weaponById(id)?.swing;
  if (!fans) throw new Error(`${id}: no swing`);
  const swings = new Map<string, { style: SwingStyle; elapsed: number }>();
  return {
    id, group: new THREE.Group(),
    // (the model under a pivot of its own: the swing turns that, the hand's grip stays as the avatar holds it)
    ...(model && { model: () => { const g = new THREE.Group(), m = model(); m.name = `${id}-pivot`; g.add(m); return g; } }),
    event(e) {
      if (e.kind === 'swing') swings.set(e.player, { style: e.style, elapsed: 0 });
    },
    update(dt) {
      for (const [player, s] of swings) {
        s.elapsed += dt;
        if (s.elapsed >= fans[s.style].seconds) swings.delete(player);
      }
    },
    pose(player, model, held) {
      const blade = model.children[0], s = swings.get(player);
      const restPitch = held ? -0.52 : -0.44, restYaw = held ? -0.32 : -0.2;
      if (!s) {
        blade.position.set(0, 0, 0);
        blade.rotation.set(restPitch, restYaw, 0);
        return;
      }
      const progress = s.elapsed / fans[s.style].seconds;
      const extension = Math.sin(progress * Math.PI);
      if (s.style === 'dash') {
        blade.position.set(-0.15 * extension, 0.02 * extension, 0.36 * extension);
        blade.rotation.set(restPitch * (1 - 0.9 * extension), restYaw * (1 - extension), 0.18 * extension);
      } else {
        const wind = progress < 0.20 ? progress / 0.20 : 1 - Math.min(1, (progress - 0.20) / 0.30);
        const follow = progress < 0.20 ? 0 : progress < 0.50 ? (progress - 0.20) / 0.30 : (1 - progress) / 0.50;
        blade.position.set(-0.12 * extension, 0.03 * extension, 0.11 * extension);
        blade.rotation.set(restPitch + 0.4 * extension, restYaw - 1.05 * wind + 1.28 * follow, -0.38 * extension);
      }
    },
  };
}
