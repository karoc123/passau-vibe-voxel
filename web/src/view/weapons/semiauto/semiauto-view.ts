import * as THREE from 'three';
import { SEMIAUTO_SECONDS } from '../../../sim/weapons/semiauto/semiauto';
import { ProjectileView } from '../projectile-view';
import type { WeaponView } from '../weapon-view';
import { SEMIAUTO_MUZZLE, semiautoModel } from './semiauto-model';

// a streak where the bullet is (as the sniper's: a bullet itself would be gone between two frames), a little shorter
function bulletModel() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 1.8),
    new THREE.MeshBasicMaterial({ color: 0xffe0a8, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  m.geometry.translate(0, 0, -0.9);
  m.name = 'semiauto-tracer';
  m.frustumCulled = false;
  return m;
}

export function semiautoView(): WeaponView {
  const group = new THREE.Group(), bullets = new ProjectileView(group, 24, bulletModel, SEMIAUTO_SECONDS);
  return {
    id: 'semiauto', group, recoil: 1.1, model: semiautoModel, fire: { muzzle: SEMIAUTO_MUZZLE, flash: 'fire', tracer: true },
    event(e, _own, muzzle) {
      if (e.kind === 'launch') bullets.launch(e, muzzle);
      else if (e.kind === 'projectileEnd') bullets.stop(e.projectile);
    },
    update(dt) { bullets.update(dt); },
  };
}
