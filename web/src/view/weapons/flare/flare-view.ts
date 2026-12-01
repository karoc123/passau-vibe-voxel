import * as THREE from 'three';
import { FLARE_BURN, FLARE_SECONDS } from '../../../sim/weapons/flare/flare';
import { ProjectileView } from '../projectile-view';
import { boxModel, type WeaponView } from '../weapon-view';

// (a glow of its own, not a light: every light added or taken away makes three.js build its shaders again)
const glow = new THREE.MeshBasicMaterial({ color: 0xff3a24, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const core = new THREE.MeshBasicMaterial({ color: 0xffd2b0, toneMapped: false });

function flareModel() {
  const g = new THREE.Group(), ball = new THREE.IcosahedronGeometry(1, 1);
  const c = new THREE.Mesh(ball, core), h = new THREE.Mesh(ball, glow);
  c.scale.setScalar(0.09);
  h.scale.setScalar(0.7);
  g.add(c, h);
  g.name = 'flare-burning';
  return g;
}

// an orange break-action pistol with a wide barrel
const pistolModel = () => boxModel([
  [0x2b2d33, [0, -0.07, -0.06], [0.045, 0.13, 0.07]],
  [0xe2611c, [0, 0.01, 0.06], [0.07, 0.07, 0.24]],
  [0xd2561a, [0, 0.01, 0.2], [0.075, 0.075, 0.05]],
]);

export function flareView(): WeaponView {
  const group = new THREE.Group(), flares = new ProjectileView(group, 8, flareModel, FLARE_SECONDS);
  let t = 0;
  return {
    id: 'flare', group, recoil: 0.6, model: pistolModel,
    event(e) {
      if (e.kind === 'launch') flares.launch(e);
      else if (e.kind === 'projectileEnd') flares.stop(e.projectile, e.at, e.hit ? FLARE_BURN : 0);
    },
    update(dt) {
      flares.update(dt);
      t += dt;
      glow.opacity = 0.55 + 0.25 * Math.sin(t * 23) * Math.sin(t * 7.3);
    },
  };
}
