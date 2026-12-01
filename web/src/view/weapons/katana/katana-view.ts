import * as THREE from 'three';
import type { SwingStyle } from '../../../sim/contract/events';
import { KATANA } from '../../../sim/weapons/katana/katana';
import { boxModel, type WeaponView } from '../weapon-view';

function swordModel() {
  const grip = 0x282b36, wrap = 0x8c3549, gold = 0xa68348;
  const sword = boxModel([
    [grip, [0, 0, -0.07], [0.075, 0.087, 0.29]],
    [gold, [0, 0, 0.081], [0.175, 0.13, 0.035]],
    [gold, [0, 0, -0.212], [0.081, 0.094, 0.034]],
  ]);
  for (const z of [-0.16, -0.105, -0.05, 0.005]) {
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.081, 0.096, 0.019), new THREE.MeshLambertMaterial({ color: wrap }));
    knot.position.z = z;
    knot.rotation.y = Math.PI / 7;
    sword.add(knot);
  }
  const outline = new THREE.Shape();
  outline.moveTo(0.095, -0.038);
  outline.lineTo(0.6, -0.036);
  outline.quadraticCurveTo(1.09, -0.026, 1.24, 0.087);
  outline.lineTo(1.15, 0.111);
  outline.quadraticCurveTo(0.74, 0.053, 0.095, 0.054);
  outline.closePath();
  const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.027, bevelEnabled: false }).rotateY(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xcad4df, roughness: 0.3, metalness: 0.25 }));
  edge.position.x = 0.0135;
  sword.add(edge);
  sword.name = 'katana-pivot';
  const g = new THREE.Group();
  g.add(sword);
  return g;
}

export function katanaView(): WeaponView {
  const swings = new Map<string, { style: SwingStyle; elapsed: number }>();
  return {
    id: 'katana', group: new THREE.Group(), model: swordModel,
    event(e) {
      if (e.kind === 'swing') swings.set(e.player, { style: e.style, elapsed: 0 });
    },
    update(dt) {
      for (const [player, s] of swings) {
        s.elapsed += dt;
        if (s.elapsed >= KATANA[s.style].seconds) swings.delete(player);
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
      const progress = s.elapsed / KATANA[s.style].seconds;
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
