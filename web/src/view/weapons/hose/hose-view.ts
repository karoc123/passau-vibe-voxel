import * as THREE from 'three';
import { HOSE, hoseEnd } from '../../../sim/hose';
import { sprayView } from '../spray-view';
import type { PoseOf, WeaponView } from '../weapon-view';
import { W } from '../weapon-model';
import { hoseModel, NOZZLE, TAIL } from './hose-model';

// The hose from where it leaves its vehicle to the nozzle in a player's hands: a line of SEGMENTS rods sagging by
// the hose it has to spare (HOSE.length less the span), lying no lower than the ground under its ends (a line, no
// rope: owner Q94)
const SEGMENTS = 24, MOST = 8, RADIUS = 0.035, UP = new THREE.Vector3(0, 1, 0);
// m the hand is above the feet (where the snapshot has no figure), the hose above the ground it lies on
const HAND = 1.1, LIES = 0.04;

/** one hose drawn: who holds it, from where it leaves the vehicle to the nozzle (for the gates) */
interface HoseDrawn { player: string; from: THREE.Vector3; to: THREE.Vector3 }

export function hoseView(): WeaponView {
  let poseOf: PoseOf = () => null;
  const line = new THREE.InstancedMesh(new THREE.CylinderGeometry(RADIUS, RADIUS, 1, 6, 1, true),
    new THREE.MeshLambertMaterial({ color: W.red }), SEGMENTS * MOST);
  line.name = 'hose-line';
  line.count = 0;
  line.frustumCulled = false;
  const drawn: HoseDrawn[] = line.userData.hoses = [];
  const seg = new THREE.Object3D(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  const v = sprayView('hose', 'hose', { stream: 0xb9edff, opacity: 0.77, r0: 0.03, r1: 0.08, splash: 0xdef7ff },
    { muzzle: NOZZLE, flash: 'spray' }, {
      model: hoseModel,
      ride(f) { poseOf = f; },
      hands(client, handOf) {
        drawn.length = 0;
        let n = 0;
        // (a gate's stand-in client may tell no hoses)
        for (const [player, car] of client.hoses?.() ?? []) {
          const pose = poseOf({ kind: 'car', id: car }), c = client.traffic.detachedCars.find((k) => k.id === car);
          const from = pose && c ? hoseEnd(c, pose) : null, to = from && handOf(player, TAIL);
          if (!from || !to || drawn.length >= MOST) continue;
          drawn.push({ player, from: new THREE.Vector3(from.x, from.y, from.z), to: to.clone() });
          // (the ground under the holder: their figure's feet, a kerb above the road the vehicle stands on)
          const feet = client.traffic.avatars.find((q) => q.player === player)?.pose.y ?? to.y - HAND;
          const span = to.distanceTo(a.set(from.x, from.y, from.z));
          // (a parabola's dip for a hose this much longer than its span)
          const dip = Math.sqrt(3 / 8 * span * Math.max(0, HOSE.length - span));
          let prev = a.clone();
          for (let i = 1; i <= SEGMENTS; i++) {
            const t = i / SEGMENTS, floor = pose!.y + (feet - pose!.y) * t + LIES;
            b.lerpVectors(a.set(from.x, from.y, from.z), to, t);
            b.y = i === SEGMENTS ? to.y : Math.max(floor, b.y - dip * 4 * t * (1 - t));
            d.subVectors(b, prev);
            const l = d.length() || 1e-3;
            seg.position.copy(prev).addScaledVector(d, 0.5);
            seg.quaternion.setFromUnitVectors(UP, d.divideScalar(l));
            seg.scale.set(1, l, 1);
            seg.updateMatrix();
            line.setMatrixAt(n++, seg.matrix);
            prev = b.clone();
          }
        }
        line.count = n;
        if (n) line.instanceMatrix.needsUpdate = true;
      },
    });
  v.group.add(line);
  return v;
}
