import * as THREE from 'three';
import type { CarState } from '../sim/contract/agents';
import type { RoadPose } from '../sim/contract/pose';
import { vehicleOf } from '../sim/vehicles';
import type { Loop } from './sound';

// a lamp's lit glass a little over its unlit part, so the two never fight for the same depth
const OVER = 0.012;
// ticks each lamp of a signal stays lit before the next one takes over
const FLASH_TICKS = 5;

/** The lit lamps of the vehicles whose signal is on, following each car as drawn (a predicted one too), and the
 * sirens they sound; the horns and alarms sounding, from where the cars are drawn. */
export class VehicleSignals {
  readonly group = new THREE.Group();
  /** the frame's sirens, horns and alarms, where their cars are drawn */
  readonly loops: Loop[] = [];
  private readonly lit = new Map<number, THREE.Mesh>();
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3499ff).multiplyScalar(3) });
  private readonly turn = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly offset = new THREE.Vector3();

  update(cars: readonly CarState[], drawn: (id: number) => RoadPose | undefined, tick: number) {
    this.loops.length = 0;
    if (!this.lit.size && !cars.some((c) => c.signal || c.noise)) return;
    const seen = new Set<number>();
    for (const car of cars) {
      const at = car.noise ? drawn(car.id) : undefined;
      if (at && car.noise) this.loops.push({ key: `${car.noise}${car.id}`, sound: car.noise, at });
      const lamps = car.signal ? vehicleOf(car).signal?.lamps : undefined, pose = lamps?.length && drawn(car.id);
      if (!lamps || !pose) continue;
      seen.add(car.id);
      let mesh = this.lit.get(car.id);
      if (!mesh) {
        this.lit.set(car.id, mesh = new THREE.Mesh(this.box, this.blue));
        mesh.name = 'signal-lamp';
        this.group.add(mesh);
      }
      const [w, h, l, x, y, z] = lamps[Math.floor(tick / FLASH_TICKS) % lamps.length];
      mesh.scale.set(w + OVER, h + OVER, l + OVER);
      mesh.rotation.copy(this.turn.set(-pose.pitch, pose.h, pose.roll));
      this.offset.set(x, y + h / 2, z).applyQuaternion(mesh.quaternion);
      mesh.position.set(pose.x, pose.y, pose.z).add(this.offset);
      this.loops.push({ key: `car${car.id}`, sound: 'siren', at: mesh.position });
    }
    for (const [id, mesh] of this.lit) if (!seen.has(id)) { this.group.remove(mesh); this.lit.delete(id); }
  }
}
