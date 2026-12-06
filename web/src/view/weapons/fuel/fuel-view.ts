import * as THREE from 'three';
import type { WeaponView } from '../weapon-view';
import { fuelModel } from './fuel-model';

// how long a pour is drawn (s): the can's rate is two a second
const POUR = 0.45;

export function fuelView(): WeaponView {
  const group = new THREE.Group();
  const streams = Array.from({ length: 8 }, () => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xc9b36a, transparent: true, opacity: 0.7, depthWrite: false }));
    m.visible = false;
    group.add(m);
    return { m, left: 0 };
  });
  let next = 0;
  return {
    id: 'fuel', group, model: fuelModel, fire: { by: 'pour' },
    event(e) {
      if (e.kind !== 'shot') return;
      const s = streams[next++ % streams.length], a = new THREE.Vector3().copy(e.at), b = new THREE.Vector3().copy(e.to);
      s.m.position.copy(a);
      s.m.lookAt(b);
      s.m.scale.set(1, 1, Math.max(0.1, a.distanceTo(b)));
      s.m.visible = true;
      s.left = POUR;
    },
    update(dt) {
      for (const s of streams) if (s.left > 0 && (s.left -= dt) <= 0) s.m.visible = false;
    },
  };
}
