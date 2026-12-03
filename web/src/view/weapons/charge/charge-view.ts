import * as THREE from 'three';
import { Blasts } from '../blast-view';
import { boxModel, type WeaponView } from '../weapon-view';

const SET = 8, BLASTS = 4, BLINK_HZ = 2;

// a block of explosive in olive wrap, taped, a detonator with a red lamp
const chargeModel = () => boxModel([
  [0x5d6440, [0, 0, 0.06], [0.16, 0.1, 0.22]],
  [0x2b2d33, [0, 0, 0.02], [0.17, 0.105, 0.025]],
  [0x2b2d33, [0, 0, 0.12], [0.17, 0.105, 0.025]],
  [0x3a3d45, [0, 0.065, 0.06], [0.05, 0.03, 0.06]],
  [0xff2a1a, [0, 0.085, 0.06], [0.015, 0.012, 0.015]],
]);

/** the demolition charge's look: one set on a wall (the host's launch, v 0) stays there, its lamp blinking, until it
 * goes off (a fireball and smoke as big as its crater) or is taken off */
export function chargeView(): WeaponView {
  const group = new THREE.Group();
  const set = Array.from({ length: SET }, () => {
    const mesh = chargeModel(), lamp = mesh.children[4] as THREE.Mesh;
    lamp.material = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
    mesh.name = 'charge-set';
    mesh.visible = false;
    group.add(mesh);
    return { mesh, lamp, id: 0 };
  });
  const blasts = new Blasts(group, BLASTS);
  let next = 0, time = 0;
  const off = (id: number) => { for (const s of set) if (s.id === id) { s.mesh.visible = false; s.id = 0; } };
  return {
    id: 'charge', group, model: chargeModel,
    event(e) {
      if (e.kind === 'launch') {
        const s = set[next++ % SET];
        s.id = e.projectile;
        s.mesh.position.set(e.at.x, e.at.y, e.at.z);
        s.mesh.visible = true;
      } else if (e.kind === 'blast') {
        off(e.projectile);
        blasts.burst(e.at, e.r);
      } else if (e.kind === 'projectileEnd') off(e.projectile);
    },
    update(dt) {
      time += dt;
      const on = (time * BLINK_HZ) % 1 < 0.5;
      for (const s of set) s.lamp.visible = on;
      blasts.update(dt);
    },
  };
}
