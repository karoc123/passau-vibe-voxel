import * as THREE from 'three';
import type { WeaponId } from '../../sim/contract/ids';
import { Sparks } from './sparks';
import type { WeaponEvent, WeaponView } from './weapon-view';

// A tracer is drawn slower than a bullet flies: at 900 m/s it would cross a street in a frame and never be seen.
const TRACER_V = 350, TRACER_L = 3, TRACER_W = 0.05, TRACERS = 48;
// Fire from afar must be traced back to its gun: a tracer is never thinner than FAR_W of its distance from the eye (a
// few pixels), and another's is a long streak, where the own would blind.
const FAR_W = 0.0025, THEIR_L = 14;
const FORWARD = new THREE.Vector3(0, 0, 1);
const SPARKS = 512, SPARKS_PER_HIT = 10, SPARK_S = 0.35, SPARK_V = 5, GRAVITY = 12;

const glow = (color: number) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });

// (hit: sparks where it ends, once its head is there)
interface Tracer { mesh: THREE.Mesh; from: THREE.Vector3; dir: THREE.Vector3; len: number; s: number; hit: boolean; tail: number }

interface BulletView extends WeaponView {
  streak(from: THREE.Vector3, to: THREE.Vector3, hit: boolean, own: boolean): void;
}

/** a gun firing bullets: its tracers and the sparks where they hit (its flash is the shared one: weapons-view.ts);
 * muzzle: where on its model (the hand's frame) they leave */
export function bulletView(id: WeaponId, model: () => THREE.Object3D, muzzle: readonly [number, number, number], recoil = 1): BulletView {
  const group = new THREE.Group(), unit = new THREE.BoxGeometry(1, 1, 1);
  const tracerMat = glow(0xffd27a);
  const tracers: Tracer[] = [];
  for (let i = 0; i < TRACERS; i++) {
    const mesh = new THREE.Mesh(unit, tracerMat);
    mesh.name = `${id}-tracer`;
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    tracers.push({ mesh, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0, s: Infinity, hit: false, tail: TRACER_L });
  }
  const sparks = new Sparks(SPARKS, SPARK_S, GRAVITY, 0xffc060);
  group.add(sparks.points);
  let nextTracer = 0;

  const tracer = (from: THREE.Vector3, to: THREE.Vector3, hit: boolean, tail: number) => {
    const T = tracers[nextTracer++ % TRACERS];
    T.tail = tail;
    if (T.hit && T.s < T.len) spark(T.from.clone().addScaledVector(T.dir, T.len), T.dir.clone().negate());
    T.from.copy(from);
    T.len = T.dir.subVectors(to, from).length();
    T.hit = hit;
    if (T.len < 1e-3) { T.s = Infinity; if (hit) spark(to, new THREE.Vector3(0, 1, 0)); return; }
    T.dir.divideScalar(T.len);
    T.s = 0;
    T.mesh.quaternion.setFromUnitVectors(FORWARD, T.dir);
  };
  const spark = (at: THREE.Vector3, back: THREE.Vector3) => sparks.burst(at, back, SPARKS_PER_HIT, SPARK_V, 0.1);

  const streak = (from: THREE.Vector3, to: THREE.Vector3, hit: boolean, own: boolean) => {
    tracer(from, to, hit, own ? TRACER_L : THEIR_L);
  };
  return {
    id, group, model, recoil, streak, fire: { muzzle, flash: 'fire', tracer: true },
    event(e: WeaponEvent, own: boolean) {
      if (e.kind !== 'shot') return;
      streak(new THREE.Vector3(e.at.x, e.at.y, e.at.z), new THREE.Vector3(e.to.x, e.to.y, e.to.z), !!e.hit, own);
    },
    update(dt, eye) {
      for (const T of tracers) {
        if (T.s >= T.len) { T.mesh.visible = false; continue; }
        T.s += TRACER_V * dt;
        if (T.s >= T.len && T.hit) spark(T.from.clone().addScaledVector(T.dir, T.len), T.dir.clone().negate());
        // (the tracer's head along the shot, its tail behind, both kept within the shot)
        const head = Math.min(T.s, T.len), tail = Math.max(0, head - T.tail), L = head - tail;
        T.mesh.visible = L > 1e-3;
        T.mesh.position.copy(T.from).addScaledVector(T.dir, (head + tail) / 2);
        const w = Math.max(TRACER_W, FAR_W * T.mesh.position.distanceTo(eye));
        T.mesh.scale.set(w, w, Math.max(L, 1e-3));
        if (T.s >= T.len) T.mesh.visible = false;
      }
      sparks.update(dt);
    },
  };
}
