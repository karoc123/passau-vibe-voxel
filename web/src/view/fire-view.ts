import * as THREE from 'three';
import type { SimClient } from '../client/sim-client';
import { wreckSmoke } from './wreck-smoke';

// The fires (the host's, sim/fires.ts) as flames of unlit voxels that glow by themselves and an orange patch added to
// the ground under each. No light of their own: a light more is a cost on every lit pixel, and twenty of them a
// phone's frame. Two instanced meshes for any number of fires, the nearest DRAWN of them; the smoke a column of the
// wrecks' (view/wreck-smoke.ts; a wreck's fire: the wreck's own column), so no third.

const DRAWN = 24, FLAMES = 10;
// m: how high the flames lick (at size 1), how far from the middle they rise; the patch's radius
const HIGH = 1.9, SPREAD = 0.55, PATCH_R = 3.2;
// s a flame takes to rise and go
const RISE_S = 0.8;
// the patch's strength by day and by night (added light: by day it would wash the street orange)
const DAY = 0.25, NIGHT = 0.9;

interface Drawn { id: number; x: number; y: number; z: number; ground: number; size: number; seed: number }

export class FireView {
  readonly flames: THREE.InstancedMesh;
  readonly patches: THREE.InstancedMesh;
  private t = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly hot = new THREE.Color(1, 0.86, 0.32);
  private readonly red = new THREE.Color(0.92, 0.22, 0.04);
  private readonly drawn: Drawn[] = [];

  constructor(scene: THREE.Scene, private readonly client: SimClient) {
    const n = DRAWN * FLAMES, box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    // (unlit and not tone mapped: as bright at night as by day)
    this.flames = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
    this.flames.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const plane = new THREE.PlaneGeometry(2 * PATCH_R, 2 * PATCH_R).rotateX(-Math.PI / 2);
    this.patches = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({
      color: 0xff7a24, map: glow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }), DRAWN);
    this.patches.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(DRAWN * 3), 3);
    for (const mesh of [this.flames, this.patches]) {
      // (spread over the map: three's bounds of the one box would cull them)
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      scene.add(mesh);
    }
    this.patches.renderOrder = 1;
  }

  /** once a frame, after the wrecks drawn have told the smoke where they are and before it updates: the fires
   * nearest viewer, at night (0..1) */
  update(dt: number, viewer: THREE.Vector3Like, night: number) {
    const t = this.t += dt, D = this.drawn;
    D.length = 0;
    for (const [id, x, y, z, on] of this.client.held('fires')) {
      const w = on ? wreckSmoke.where(on) : null, gx = x / 10, gy = y / 10, gz = z / 10;
      // (one on a wreck: where the page draws the wreck, up into it)
      if (w) D.push({ id, x: w.x, y: w.y - 0.6 * w.size, z: w.z, ground: gy, size: w.size, seed: seedOf(id) });
      else D.push({ id, x: gx, y: gy, z: gz, ground: gy, size: 1, seed: seedOf(id) });
      if (!on) wreckSmoke.at(`fire:${id}`, gx, gy + 1.2, gz, 0.6);
    }
    if (D.length > DRAWN) {
      const d = (f: Drawn) => (f.x - viewer.x) ** 2 + (f.z - viewer.z) ** 2;
      D.sort((a, b) => d(a) - d(b)).length = DRAWN;
    }
    let n = 0;
    const strength = DAY + (NIGHT - DAY) * night;
    for (let k = 0; k < D.length; k++) {
      const f = D[k], z = f.size;
      for (let i = 0; i < FLAMES; i++) {
        const ph = (t / RISE_S + i / FLAMES + f.seed * 7.3 * (1 + i)) % 1, a = f.seed * 50 + i * 2.4;
        // (born wide at the foot, rising and thinning; the inner ones hotter)
        const r = SPREAD * z * (0.35 + 0.65 * ((i * 0.618) % 1)) * (1 - 0.6 * ph), w = (0.55 - 0.4 * ph) * z * (1.1 - 0.5 * r / (SPREAD * z));
        this.p.set(f.x + Math.sin(a) * r, f.y + ph * HIGH * z * (0.7 + 0.3 * Math.sin(a * 3)), f.z + Math.cos(a) * r);
        this.q.setFromEuler(this.e.set(0, a + ph, 0.15 * Math.sin(t * 5 + a)));
        this.flames.setMatrixAt(n, this.m.compose(this.p, this.q, this.s.set(w, w * 1.6, w)));
        this.flames.setColorAt(n, this.c.copy(this.hot).lerp(this.red, Math.min(1, ph * 1.3)));
        n++;
      }
      const flicker = strength * (0.8 + 0.12 * Math.sin(t * 11 + f.seed * 30) + 0.08 * Math.sin(t * 23 + f.seed * 70));
      this.patches.setMatrixAt(k, this.m.makeTranslation(f.x, f.ground + 0.03, f.z));
      this.patches.setColorAt(k, this.c.setScalar(flicker));
    }
    this.flames.count = n;
    this.patches.count = D.length;
    this.flames.visible = this.patches.visible = n > 0;
    if (n) for (const mesh of [this.flames, this.patches]) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }
  }
}

// the patch's falloff: full at the middle, none at its rim (data, not a canvas: the gates draw no page)
function glow() {
  const N = 32, px = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const d = Math.hypot((i + 0.5) / N * 2 - 1, (j + 0.5) / N * 2 - 1), v = Math.round(255 * Math.max(0, 1 - d) ** 2);
    px.set([v, v, v, 255], (j * N + i) * 4);
  }
  const tex = new THREE.DataTexture(px, N, N);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// (a fire's own phase, so two fires side by side do not flicker in step)
const seedOf = (id: number) => ((Math.imul(id, 2654435761) >>> 0) / 2 ** 32);
