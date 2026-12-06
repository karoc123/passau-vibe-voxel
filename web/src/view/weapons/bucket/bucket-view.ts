import * as THREE from 'three';
import { ProjectileView } from '../projectile-view';
import { splash } from '../../splash';
import type { WeaponEvent, WeaponView } from '../weapon-view';

const LOADS = 40, FALL = 8;
// a load as it falls: a loose cluster of water, spreading as it goes
const BLOBS = 7, SPREAD = 0.9;
const WATER = new THREE.MeshStandardMaterial({ color: 0xcfe6f0, roughness: 0.2, transparent: true, opacity: 0.6, depthWrite: false });

function load() {
  const g = new THREE.Group(), box = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < BLOBS; i++) {
    const m = new THREE.Mesh(box, WATER), s = 0.35 + Math.random() * 0.35;
    m.scale.set(s, s * 1.8, s);
    m.position.set((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.8);
    g.add(m);
  }
  g.name = 'bucket-load';
  g.userData.t = 0;
  return g;
}

/** the fire helicopter's water let go: each load falling along the host's path, spreading, with drops shed off it;
 * spray where it comes down, steam and smoke where the host says it came down on a fire */
export function bucketView(): WeaponView {
  const group = new THREE.Group();
  const loads = new ProjectileView(group, LOADS, load, FALL);
  return {
    id: 'bucket', group, fire: { by: 'pour' },
    event(e: WeaponEvent) {
      if (e.kind === 'launch') {
        loads.launch(e).userData.t = 0;
        splash.load(e.at.x, e.at.y, e.at.z, e.v.x, e.v.y, e.v.z, 0.7);
      } else if (e.kind === 'projectileEnd') {
        loads.stop(e.projectile);
        splash.spray(e.at.x, e.at.y, e.at.z, 14, 5);
        if (e.wet) splash.steam(e.at.x, e.at.y, e.at.z);
      }
    },
    update(dt) {
      loads.update(dt);
      loads.each((mesh) => {
        const t = mesh.userData.t += dt;
        mesh.scale.setScalar(1 + SPREAD * t);
        // (falling straight: it would face down along its path and lose its spread across)
        mesh.rotation.set(0, t, 0);
      });
    },
  };
}
