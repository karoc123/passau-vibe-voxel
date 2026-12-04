import * as THREE from 'three';

import type { World } from '../core/world';
import { CRAFT_SCALE } from '../sim/craft/craft-motion';
import { craftShow } from './crafts';
import { typeMeshes, vehicleMats } from './meshes';

// ?showroom: the vehicles with a finer look near the camera, each beside its far look, round the view's first target,
// so that the two levels are judged side by side in the game's own light: the car (closed, and opened as one a player
// sits in) in front, the helicopter behind.

const RED = new THREE.Color('#9b2a24'), BLUE = new THREE.Color('#24467a'), TAIL = new THREE.Color(0.55, 0.06, 0.05);

export class Showroom {
  readonly group = new THREE.Group();
  private readonly spots: { o: THREE.Object3D; x: number; z: number; drop: number; placed: boolean }[] = [];

  constructor(at: THREE.Vector3) {
    const mats = vehicleMats(new THREE.MeshBasicMaterial({ color: 0xfff3dd })), m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.6), one = new THREE.Vector3(1, 1, 1);
    ([['near', false, RED, -5], ['near', true, BLUE, 0], ['far', false, RED, 5]] as const).forEach(([level, open, paint, dx]) => {
      const V = typeMeshes('car', level, open, 1, mats), holder = new THREE.Group();
      V.body.setMatrixAt(0, m.compose(new THREE.Vector3(), q, one));
      V.body.setColorAt(0, paint);
      V.tail.setColorAt(0, TAIL);
      const meshes: THREE.InstancedMesh[] = [V.body, V.dark, V.head, V.tail];
      if ('pane' in V) meshes.push(V.pane as THREE.InstancedMesh);
      for (const o of meshes) o.count = 1;
      holder.add(...meshes);
      this.spot(holder, at.x + dx, at.z, 0);
    });
    // (the helicopter's look: its finer level forced on the left, its far one on the right)
    for (const [level, dx] of [[0, 3], [1, 16]] as const) {
      const look = craftShow('helicopter').look();
      look.group.visible = true;
      look.group.rotation.y = 0.6;
      look.group.traverse((o) => {
        if (!(o instanceof THREE.LOD)) return;
        o.autoUpdate = false;
        o.levels.forEach((l, i) => { l.object.visible = i === Math.min(level, o.levels.length - 1); });
      });
      this.spot(look.group, at.x + dx, at.z - 13, -1.05 * CRAFT_SCALE.helicopter);
    }
  }

  private spot(o: THREE.Object3D, x: number, z: number, drop: number) {
    o.position.set(x, -1e4, z);
    this.group.add(o);
    this.spots.push({ o, x, z, drop, placed: false });
  }

  /** each put on the ground once its column is streamed in */
  update(world: World | null) {
    for (const s of this.spots) {
      if (s.placed || !world?.hasColumn(s.x, s.z)) continue;
      s.o.position.y = world.groundAt(s.x, s.z) - s.drop;
      s.placed = true;
    }
  }
}
