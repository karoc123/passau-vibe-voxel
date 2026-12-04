import * as THREE from 'three';
import type { Sweep } from '../sim/craft/sweep';
import type { Vec3 } from '../core/vec';

// The chase camera's shared parts: smoothing that is the same at any frame rate,
// the pull-in where the collision meets something between the craft and the camera, the shake, and the glide in from
// where the map camera was. Each craft says where its camera wants to be (behind and over it, its own distances and
// lags); ChaseRig puts the camera there, swung round the craft while its driver looks round (lookRound): every chase
// camera the same, no craft its own. The field of view is put back by Nav on leaving (its orbitFov).

/** the share of the way to a target covered in dt by a follower of rate k (/s): 1 - exp(-k dt), at any frame rate */
export const follow = (k: number, dt: number) => 1 - Math.exp(-k * dt);

/** angle a moved towards b by follow(k, dt), the short way round */
export const followAngle = (a: number, b: number, k: number, dt: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * follow(k, dt);

/** how much of the boom `off` (from the craft to the camera) is clear: 1, or pulled in to `margin` m before what the
 *  sweep hit, never under `min` of it (a tile not loaded: the whole boom) */
export function clearShare(hit: Sweep, off: THREE.Vector3, min: number, margin: number) {
  return hit === 'loading' || !hit.hit ? 1 : Math.max(min, hit.fraction - margin / off.length());
}

/** a shake of amplitude a (m) at time now (ms) added to p: the same wobble for a bump, a crash and a splash */
export function shake(p: THREE.Vector3, a: number, now: number) {
  p.x += Math.sin(now * 0.071) * a;
  p.y += Math.sin(now * 0.093 + 1) * a;
  p.z += Math.sin(now * 0.057 + 2) * a;
  return p;
}

export class ChaseRig {
  private intro: { pos: THREE.Vector3; q: THREE.Quaternion; fov: number; t0: number; ms: number } | null = null;
  private fov: number | null = null;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();

  private readonly off = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  /** sweep: the craft's collision (null: not in it), that keeps the camera swung round it out of walls */
  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly sweep: (p: Vec3, d: Vec3) => Sweep | null) {}

  /** a craft starts: the camera glides from where it is now to the chase pose over ms */
  begin(ms: number) {
    const cam = this.camera;
    this.intro = { pos: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, t0: performance.now(), ms };
    this.fov = null;
  }

  /** the craft is left: the camera's up back to +y (Nav puts the map's field of view back) */
  end() {
    this.intro = null;
    this.camera.up.set(0, 1, 0);
  }

  /** the orientation looking from pos at `at` with `up` */
  look(pos: THREE.Vector3, at: THREE.Vector3, up: THREE.Vector3 = THREE.Object3D.DEFAULT_UP) {
    return this.q.setFromRotationMatrix(this.m.lookAt(pos, at, up));
  }

  /** the camera to pos and q; its field of view follows fov (rate 2/s); over the glide in, blended from the start.
   *  pivot: the craft's point the view swings round while its driver looks round (lookRound), pulled in where its
   *  collision meets something; null: a seat's own view, never swung (a passenger's, a gunner's). The camera returned */
  place(pos: THREE.Vector3, q: THREE.Quaternion, fov: number, dt: number, pivot: THREE.Vector3 | null) {
    const cam = this.camera, I = this.intro;
    if (pivot && lookRound.turn(this.turn, cam.up, this.off.subVectors(pos, pivot), dt)) {
      const off = this.off.applyQuaternion(this.turn), hit = this.sweep(pivot, off);
      pos.copy(pivot).addScaledVector(off, hit ? clearShare(hit, off, 0.12, 0.3) : 1);
      q.premultiply(this.turn);
    }
    this.fov = this.fov === null ? fov : this.fov + (fov - this.fov) * follow(2, dt);
    let f = this.fov;
    if (I) {
      const t = Math.min(1, (performance.now() - I.t0) / I.ms), e = t * t * (3 - 2 * t);
      cam.position.lerpVectors(I.pos, pos, e);
      cam.quaternion.slerpQuaternions(I.q, q, e);
      f = I.fov + (f - I.fov) * e;
      if (t >= 1) this.intro = null;
    } else {
      cam.position.copy(pos);
      cam.quaternion.copy(q);
    }
    if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
    return cam;
  }
}

// rad per px of the mouse (a passenger's drag's); the rate (/s) the view swings back at once let go
const PER_PX = 0.005, BACK_RATE = 3;

/** The driver's look round, one for every chase camera (ChaseRig.place): the view swung round the craft and over it
 *  while the right button is held or a finger is on the camera's side (Nav.holdLook), as a passenger's drag swings
 *  theirs; let go, it swings back behind (the driver steers by the view behind) */
class LookRound {
  private yaw = 0;
  private pitch = 0;
  private held = false;
  private readonly a = new THREE.Vector3();
  private readonly qa = new THREE.Quaternion();

  /** looking round (on) or let go */
  hold(on: boolean) { this.held = on; }

  /** the mouse or the finger moved by dx, dy px (right, down +): the view swung, while held */
  move(dx: number, dy: number) {
    if (!this.held) return;
    this.yaw -= dx * PER_PX;
    this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch - dy * PER_PX * 0.8));
  }

  reset() { this.yaw = this.pitch = 0; this.held = false; }

  /** out: the turn of this frame of dt s for the boom off (craft to camera) about up (round) and its side (over);
   *  false: none, the view behind */
  turn(out: THREE.Quaternion, up: THREE.Vector3, off: THREE.Vector3, dt: number) {
    if (!this.held) { const k = follow(BACK_RATE, dt); this.yaw -= this.yaw * k; this.pitch -= this.pitch * k; }
    if (Math.abs(this.yaw) < 1e-4 && Math.abs(this.pitch) < 1e-4) return false;
    out.setFromAxisAngle(up, this.yaw);
    const side = this.a.crossVectors(up, off);
    if (side.lengthSq() > 1e-6) out.multiply(this.qa.setFromAxisAngle(side.normalize(), this.pitch));
    return true;
  }
}
export const lookRound = new LookRound();
