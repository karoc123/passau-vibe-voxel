import * as THREE from 'three';

import type { World } from '../core/world';
import type { CraftType, VehicleId } from '../sim/contract/ids';
import { modelHalf, VEHICLE_IDS, VEHICLES } from '../sim/vehicles';
import { shipLook } from './boats';
import { craftShow } from './crafts';
import { typeMeshes, vehicleMats, type VehicleMats } from './meshes';

// ?showroom: the vehicles' looks near the camera, each beside its far look, round the view's first target,
// so that the two levels are judged side by side in the game's own light: each road vehicle's finer look closed, opened
// (as one a player sits in) and its far look in a row facing +z, the types in rows of COLS from the target back (their
// order in sim/vehicles.ts), the aircraft behind them; the boats and the river's ships behind those, or round a point
// of their own (on the water where it is wet there, else on the ground).

const RED = new THREE.Color('#9b2a24'), BLUE = new THREE.Color('#24467a'), TAIL = new THREE.Color(0.55, 0.06, 0.05);
const COLS = 4, CELL = 13, GAP = 4;
const AIRCRAFT: readonly CraftType[] = ['helicopter', 'fireHelicopter', 'gyroplane', 'glider', 'paraglider', 'drone', 'floatplane', 'jet', 'fighter', 'bomberPlane', 'gunship', 'airship', 'jetpack', 'wingsuit', 'skateboard'];
const BOATS: readonly CraftType[] = ['kayak', 'jetski', 'boat', 'fireBoat', 'zille', 'hovercraft'];
/** a road vehicle's look alone, facing +z: its finer look (opened, as one a player sits in) or its far one, in its own
 * paint or else red (blue opened); mats: vehicleMats, shared between the looks of one scene */
export function vehicleLook(id: VehicleId, level: 'near' | 'far', open: boolean, mats: VehicleMats) {
  const t = VEHICLES[id], V = typeMeshes(id, level, open, 1, mats), holder = new THREE.Group();
  V.body.setMatrixAt(0, new THREE.Matrix4());
  V.body.setColorAt(0, t.paint ? new THREE.Color(t.paint) : open ? BLUE : RED);
  V.tail.setColorAt(0, TAIL);
  const meshes: THREE.InstancedMesh[] = [V.body, V.dark, V.head, V.tail];
  if ('pane' in V) meshes.push(V.pane as THREE.InstancedMesh);
  for (const o of meshes) o.count = 1;
  holder.add(...meshes);
  return holder;
}

/** a craft's look with one of its levels forced on (0: the finer, 1: the far one) */
export function craftLevel(type: CraftType, level: number) {
  const look = craftShow(type).look();
  look.group.visible = true;
  look.group.traverse((o) => {
    if (!(o instanceof THREE.LOD)) return;
    o.autoUpdate = false;
    o.levels.forEach((l, i) => { l.object.visible = i === Math.min(level, o.levels.length - 1); });
  });
  return look.group;
}

// a level's look and its box
type Shown = { group: THREE.Object3D; box: THREE.Box3 };

export class Showroom {
  readonly group = new THREE.Group();
  // drop: how far its origin lies under its lowest point (on the ground); float: its origin over the water, where wet
  private readonly spots: { o: THREE.Object3D; x: number; z: number; drop: number; float?: number; placed: boolean }[] = [];

  constructor(at: THREE.Vector3, water: THREE.Vector3 | null) {
    const mats = vehicleMats(new THREE.MeshBasicMaterial({ color: 0xfff3dd }));
    const types = VEHICLE_IDS;
    let row = 0;
    for (let i = 0; i < types.length; i += COLS) {
      const ids = types.slice(i, i + COLS), depth = Math.max(...ids.map((id) => VEHICLES[id].len)) + GAP;
      ids.forEach((id, j) => {
        const step = 2 * modelHalf(VEHICLES[id]).x + 1.4;
        ([['near', false, -step], ['near', true, 0], ['far', false, step]] as const).forEach(([level, open, dx]) => {
          this.spot(vehicleLook(id, level, open, mats), at.x + (j - (COLS - 1) / 2) * CELL + dx, at.z - row - depth / 2, 0);
        });
      });
      row += depth;
    }
    const craft = (type: CraftType) => [0, 1].map((level): Shown => {
      const group = craftLevel(type, level);
      group.rotation.y = 0.6;
      return { group, box: new THREE.Box3().setFromObject(group) };
    });
    // one a row back from o: the finer level on the left, the far one on the right; float, given: where it rides on water
    const pair = (looks: Shown[], o: THREE.Vector3, back: number, float?: (box: THREE.Box3) => number) => {
      const size = looks[0].box.getSize(new THREE.Vector3()), centre = looks[0].box.getCenter(new THREE.Vector3());
      looks.forEach(({ group, box }, i) => {
        const dx = (i ? 1 : -1) * (size.x / 2 + 2) - centre.x;
        this.spot(group, o.x + dx, o.z - back - size.z / 2 - centre.z, box.min.y, float?.(box));
      });
      return size.z + GAP;
    };
    for (const type of AIRCRAFT) row += pair(craft(type), at, row);
    // (a boat on its waterline, the hovercraft at its height over the water as over the ground)
    const o = water ?? at;
    let back = water ? 0 : row;
    for (const type of BOATS) back += pair(craft(type), o, back, (box) => (type === 'hovercraft' ? -box.min.y : 0));
    for (const kind of ['boat', 'ship'] as const) {
      back += pair([true, false].map((near) => {
        const group = shipLook(kind, near);
        return { group, box: new THREE.Box3().setFromObject(group) };
      }), o, back, () => 0);
    }
  }

  private spot(o: THREE.Object3D, x: number, z: number, drop: number, float?: number) {
    o.position.set(x, -1e4, z);
    this.group.add(o);
    this.spots.push({ o, x, z, drop, float, placed: false });
  }

  /** each put on the ground (or the water) once its column is streamed in */
  update(world: World | null) {
    for (const s of this.spots) {
      if (s.placed || !world?.hasColumn(s.x, s.z)) continue;
      const wet = s.float === undefined ? null : world.waterLevel(s.x, s.z);
      s.o.position.y = wet === null ? world.groundAt(s.x, s.z) - s.drop : wet + (s.float ?? 0);
      s.placed = true;
    }
  }
}
