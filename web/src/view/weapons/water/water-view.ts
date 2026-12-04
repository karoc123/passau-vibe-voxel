import * as THREE from 'three';
import type { WeaponView } from '../weapon-view';

const SPEED = 64, STREAM_M = 8, MUZZLE_M = 0.22, SPLASH_S = 0.32;
const BURSTS = 32, DROPS = 10, UP = new THREE.Vector3(0, 1, 0);
const SPRAY = Array.from({ length: DROPS }, (_, i) => {
  const angle = 2 * Math.PI * i / DROPS, speed = 1.3 + i % 3 * 0.6;
  return new THREE.Vector3(Math.cos(angle) * speed, 1.2 + i % 4 * 0.7, Math.sin(angle) * speed);
});

interface Burst {
  jet: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  dir: THREE.Vector3;
  length: number;
  age: number;
  hit: boolean;
}

export function waterView(): WeaponView {
  const group = new THREE.Group();
  const streamShape = new THREE.CylinderGeometry(0.096, 0.05, 1, 6);
  const stream = new THREE.MeshBasicMaterial({ color: 0xb9edff, transparent: true, opacity: 0.77, depthWrite: false });
  const splash = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0xdef7ff, transparent: true, opacity: 0.8, depthWrite: false }), BURSTS * DROPS);
  splash.name = 'water-splash';
  splash.count = 0;
  splash.frustumCulled = false;
  group.add(splash);
  const bursts: Burst[] = Array.from({ length: BURSTS }, () => {
    const jet = new THREE.Mesh(streamShape, stream);
    jet.name = 'water-stream';
    jet.visible = false;
    group.add(jet);
    return { jet, from: new THREE.Vector3(), to: new THREE.Vector3(), dir: new THREE.Vector3(), length: 0, age: Infinity, hit: false };
  });
  const drop = new THREE.Object3D();
  let next = 0;

  return {
    id: 'water', group, fire: { muzzle: [0, 0, 0], flash: 'spray' },
    event(e) {
      if (e.kind !== 'shot') return;
      const b = bursts[next++ % BURSTS];
      b.from.set(e.at.x, e.at.y, e.at.z);
      b.to.set(e.to.x, e.to.y, e.to.z);
      b.dir.subVectors(b.to, b.from);
      b.length = b.dir.length();
      if (b.length > 0) b.dir.divideScalar(b.length);
      b.jet.quaternion.setFromUnitVectors(UP, b.dir);
      b.age = 0;
      b.hit = e.hit !== null;
    },
    update(dt) {
      let count = 0;
      for (const b of bursts) {
        if (!Number.isFinite(b.age)) continue;
        b.age += dt;
        const head = Math.min(b.length, b.age * SPEED), tail = Math.max(MUZZLE_M, b.age * SPEED - STREAM_M);
        b.jet.visible = head > tail;
        if (b.jet.visible) {
          b.jet.position.copy(b.from).addScaledVector(b.dir, (head + tail) / 2);
          b.jet.scale.y = head - tail;
        }
        const t = b.age - b.length / SPEED;
        if (b.hit && t >= 0 && t < SPLASH_S) {
          for (const velocity of SPRAY) {
            drop.position.copy(b.to).addScaledVector(velocity, t).addScaledVector(b.dir, -0.08 - t);
            drop.position.y -= 2.5 * t * t;
            drop.scale.setScalar(0.065 * (1 - 0.8 * t / SPLASH_S));
            drop.updateMatrix();
            splash.setMatrixAt(count++, drop.matrix);
          }
        }
        if (t >= SPLASH_S) b.age = Infinity;
      }
      splash.count = count;
      if (count) splash.instanceMatrix.needsUpdate = true;
    },
  };
}
