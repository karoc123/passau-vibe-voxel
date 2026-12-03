import * as THREE from 'three';
import { FUSE } from '../../../sim/weapons/launcher/launcher';
import { Blasts } from '../blast-view';
import { ProjectileView } from '../projectile-view';
import type { WeaponEvent, WeaponView } from '../weapon-view';
import { boxModel } from '../weapon-view';

const GRENADES = 16, BLASTS = 8, PUFF_S = 0.15;

/** the grenade launcher's look: a puff at the muzzle, the grenade along the host's arc, a fireball and smoke where it
 * bursts (the crater is the world's edit) */
export function launcherView(): WeaponView {
  const group = new THREE.Group(), ball = new THREE.IcosahedronGeometry(1, 2);
  const shell = new THREE.MeshLambertMaterial({ color: 0x3a4030 });
  const puffMat = new THREE.MeshBasicMaterial({ color: 0xd8d0c0, transparent: true, depthWrite: false, opacity: 0.6 });
  const grenades = new ProjectileView(group, GRENADES, () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.2), shell);
    mesh.name = 'grenade';
    return mesh;
  }, FUSE);
  const blasts = new Blasts(group, BLASTS);
  const puff = new THREE.Mesh(ball, puffMat);
  puff.visible = false;
  group.add(puff);
  let puffT = Infinity;

  return {
    id: 'launcher', group,
    event(e: WeaponEvent, _own, muzzle) {
      if (e.kind === 'launch') grenades.launch(e, muzzle);
      else if (e.kind === 'blast') {
        grenades.stop(e.projectile);
        blasts.burst(e.at, e.r);
      }
    },
    fired(muzzle, dir) {
      puff.position.copy(muzzle).addScaledVector(dir, 0.15);
      puff.scale.setScalar(0.1);
      puff.visible = true;
      puffT = 0;
    },
    update(dt) {
      if (puff.visible) {
        puffT += dt;
        puff.scale.setScalar(0.1 + puffT * 2);
        (puff.material as THREE.MeshBasicMaterial).opacity = 0.6 * Math.max(0, 1 - puffT / PUFF_S);
        if (puffT >= PUFF_S) puff.visible = false;
      }
      grenades.update(dt);
      blasts.update(dt);
    },
    // a fat short tube on a drum and a grip, olive
    model: () => boxModel([
      [0x4a5236, [0, 0, 0.1], [0.11, 0.11, 0.5]],
      [0x2b2e26, [0, 0, 0.36], [0.13, 0.13, 0.04]],
      [0x3a3f2c, [0, -0.02, -0.08], [0.15, 0.15, 0.16]],
      [0x2b2e26, [0, -0.12, -0.1], [0.04, 0.12, 0.05]],
      [0x2b2e26, [0, -0.04, -0.26], [0.05, 0.08, 0.2]],
    ]),
  };
}
