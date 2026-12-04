import * as THREE from 'three';
import { BULLET_SECONDS } from '../../../sim/weapons/sniper/sniper';
import { ProjectileView } from '../projectile-view';
import { boxModel, type WeaponView } from '../weapon-view';

function sniperModel() {
  const wood = 0x5b4a36, steel = 0x2d3338, dark = 0x1b1f22, glass = 0x3d6a86;
  const g = boxModel([
    [wood, [0, -0.03, -0.05], [0.09, 0.12, 0.62]],
    [wood, [0, -0.12, -0.02], [0.07, 0.16, 0.09]],
    [steel, [0, 0.035, 0.42], [0.045, 0.045, 0.78]],
    [dark, [0, 0.035, 0.84], [0.06, 0.06, 0.07]],
    [steel, [0.06, 0.04, 0.02], [0.05, 0.02, 0.03]],
    [dark, [0, 0.07, 0.07], [0.03, 0.04, 0.03]],
    [dark, [0, 0.07, 0.25], [0.03, 0.04, 0.03]],
  ]);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 10).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: dark }));
  tube.position.set(0, 0.115, 0.16);
  tube.name = 'sniper-scope';
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 10).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: glass }));
  lens.position.set(0, 0.115, 0.345);
  g.add(tube, lens);
  g.name = 'sniper-rifle';
  return g;
}

// a streak drawn where the bullet is: a bullet itself would be a speck, and at 400 m/s gone between two frames
function bulletModel() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 2.2),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  m.geometry.translate(0, 0, -1.1);
  m.name = 'sniper-tracer';
  m.frustumCulled = false;
  return m;
}

export function sniperView(): WeaponView {
  const group = new THREE.Group(), bullets = new ProjectileView(group, 16, bulletModel, BULLET_SECONDS);
  return {
    id: 'sniper', group, recoil: 1.6, model: sniperModel, fire: { muzzle: [0, 0.035, 0.875], flash: 'fire', tracer: true },
    event(e, _own, muzzle) {
      if (e.kind === 'launch') bullets.launch(e, muzzle);
      else if (e.kind === 'projectileEnd') bullets.stop(e.projectile);
    },
    update(dt) { bullets.update(dt); },
  };
}
