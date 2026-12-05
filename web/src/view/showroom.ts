import * as THREE from 'three';

import type { World } from '../core/world';
import type { CraftType } from '../sim/contract/ids';
import { modelHalf, VEHICLE_IDS, VEHICLES } from '../sim/vehicles';
import { craftShow } from './crafts';
import { typeMeshes, vehicleMats } from './meshes';
import { NEAR_LOOKS } from './near-cars';

// ?showroom: the vehicles with a finer look near the camera, each beside its far look, round the view's first target,
// so that the two levels are judged side by side in the game's own light: each road vehicle's finer look closed, opened
// (as one a player sits in) and its far look in a row facing +z, the types in rows of COLS from the target back (their
// order in sim/vehicles.ts), the aircraft behind them.

const RED = new THREE.Color('#9b2a24'), BLUE = new THREE.Color('#24467a'), TAIL = new THREE.Color(0.55, 0.06, 0.05);
const COLS = 4, CELL = 13, GAP = 4;
const AIRCRAFT: readonly CraftType[] = ['helicopter', 'gyroplane', 'paraglider', 'drone', 'floatplane', 'jet', 'fighter', 'bomberPlane', 'gunship', 'airship'];

export class Showroom {
  readonly group = new THREE.Group();
  private readonly spots: { o: THREE.Object3D; x: number; z: number; drop: number; placed: boolean }[] = [];

  constructor(at: THREE.Vector3) {
    const mats = vehicleMats(new THREE.MeshBasicMaterial({ color: 0xfff3dd })), m = new THREE.Matrix4();
    const types = VEHICLE_IDS.filter((id) => NEAR_LOOKS[id]);
    let row = 0;
    for (let i = 0; i < types.length; i += COLS) {
      const ids = types.slice(i, i + COLS), depth = Math.max(...ids.map((id) => VEHICLES[id].len)) + GAP;
      ids.forEach((id, j) => {
        const t = VEHICLES[id], step = 2 * modelHalf(t).x + 1.4, own = t.paint ? new THREE.Color(t.paint) : null;
        ([['near', false, own ?? RED, -step], ['near', true, own ?? BLUE, 0], ['far', false, own ?? RED, step]] as const).forEach(([level, open, paint, dx]) => {
          const V = typeMeshes(id, level, open, 1, mats), holder = new THREE.Group();
          V.body.setMatrixAt(0, m.identity());
          V.body.setColorAt(0, paint);
          V.tail.setColorAt(0, TAIL);
          const meshes: THREE.InstancedMesh[] = [V.body, V.dark, V.head, V.tail];
          if ('pane' in V) meshes.push(V.pane as THREE.InstancedMesh);
          for (const o of meshes) o.count = 1;
          holder.add(...meshes);
          this.spot(holder, at.x + (j - (COLS - 1) / 2) * CELL + dx, at.z - row - depth / 2, 0);
        });
      });
      row += depth;
    }
    // (the aircraft behind them, one a row: each finer level forced on the left, its far one on the right, set on the
    // ground by its lowest point)
    for (const type of AIRCRAFT) {
      const looks = [0, 1].map((level) => {
        const look = craftShow(type).look();
        look.group.visible = true;
        look.group.rotation.y = 0.6;
        look.group.traverse((o) => {
          if (!(o instanceof THREE.LOD)) return;
          o.autoUpdate = false;
          o.levels.forEach((l, i) => { l.object.visible = i === Math.min(level, o.levels.length - 1); });
        });
        return { group: look.group, box: new THREE.Box3().setFromObject(look.group) };
      });
      const size = looks[0].box.getSize(new THREE.Vector3()), centre = looks[0].box.getCenter(new THREE.Vector3());
      looks.forEach(({ group, box }, i) => {
        const dx = (i ? 1 : -1) * (size.x / 2 + 2) - centre.x;
        this.spot(group, at.x + dx, at.z - row - size.z / 2 - centre.z, box.min.y);
      });
      row += size.z + GAP;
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
