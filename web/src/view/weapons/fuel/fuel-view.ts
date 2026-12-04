import * as THREE from 'three';
import { boxModel, type WeaponView } from '../weapon-view';

// a red jerrycan with its spout
const canModel = () => boxModel([
  [0xb3241c, [0, -0.06, 0.08], [0.11, 0.3, 0.22]],
  [0x2b2d33, [0, 0.11, 0.0], [0.03, 0.04, 0.12]],
  [0x9aa0a6, [0, 0.12, 0.2], [0.03, 0.03, 0.09]],
]);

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
    id: 'fuel', group, model: canModel, fire: { by: 'pour' },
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
