import * as THREE from 'three';
import { ProjectileView } from '../projectile-view';
import { splash } from '../../splash';
import type { WeaponEvent, WeaponView } from '../weapon-view';

// Twelve loads a second for its whole flight, a few more for the ones still splashing
const LOADS = 64, FLIGHT = 4.6;
// a load as it flies: a slug of water as long as the way it makes between two loads (28 m/s at 12 a second), so the
// loads join into one arc, thickening and breaking up as it goes; drawn only once clear of the gunner's eyes
const SLUG = 2.4, CLEAR = 0.08, BREAK = 0.5;
// drops shed off the arc a second, each load
const DRIPS = 3;
const WATER = new THREE.MeshStandardMaterial({ color: 0xd4ecf6, roughness: 0.15, transparent: true, opacity: 0.7, depthWrite: false });

function load() {
  const g = new THREE.Group(), box = new THREE.BoxGeometry(1, 1, 1);
  // (three boxes along the way, turned about it: no single box's flat sides seen)
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(box, WATER);
    m.scale.set(0.2, 0.2, SLUG / 3 + 0.15);
    m.position.z = (i - 1) * SLUG / 3;
    m.rotation.z = i * 0.5;
    g.add(m);
  }
  g.name = 'monitor-load';
  g.userData.t = 0;
  return g;
}

/** the fire boat's water cannon: its loads drawn along the host's arcs, a stream shedding drops; spray where each
 * comes down, steam and smoke where the host says it came down on a fire */
export function monitorView(): WeaponView {
  const group = new THREE.Group();
  const loads = new ProjectileView(group, LOADS, load, FLIGHT);
  const at = new THREE.Vector3();
  return {
    id: 'monitor', group, fire: { muzzle: [0, 0, 0], flash: 'spray' },
    event(e: WeaponEvent, _own, muzzle) {
      if (e.kind === 'launch') loads.launch(e, muzzle ?? e.at).userData.t = 0;
      else if (e.kind === 'projectileEnd') {
        loads.stop(e.projectile);
        splash.spray(e.at.x, e.at.y, e.at.z, 6, 3.5);
        if (e.wet) splash.steam(e.at.x, e.at.y, e.at.z);
      }
    },
    update(dt) {
      loads.update(dt);
      loads.each((mesh) => {
        const t = mesh.userData.t += dt;
        mesh.scale.setScalar(t < CLEAR ? 0 : 1 + BREAK * t);
        if (t > 0.5 && Math.random() < DRIPS * dt) {
          mesh.getWorldPosition(at);
          splash.drop(at.x, at.y, at.z, (Math.random() - 0.5) * 2, -1, (Math.random() - 0.5) * 2, 1.5);
        }
      });
    },
  };
}
