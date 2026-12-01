import * as THREE from 'three';

/** sparks drawn as points, each falling for life s from where a burst threw it; the live ones packed to the front
 * (the draw range is their count), none allocated after the start */
export class Sparks {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly geo = new THREE.BufferGeometry();
  private next = 0;

  constructor(private readonly cap: number, private readonly life: number, private readonly gravity: number, color: number, size = 3) {
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.age = new Float32Array(cap).fill(Infinity);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setDrawRange(0, 0);
    this.points = new THREE.Points(this.geo, new THREE.PointsMaterial({ color, size, sizeAttenuation: false, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.points.frustumCulled = false;
  }

  /** n sparks from at, thrown back (unit, the way from what was hit) at about v m/s; aged: up to this much of their
   * life already gone (a burst of many not all dying at once) */
  burst(at: THREE.Vector3Like, back: THREE.Vector3Like, n: number, v: number, aged = 0) {
    const { pos, vel, age } = this;
    for (let k = 0; k < n; k++) {
      const i = this.next++ % this.cap, j = 3 * i;
      let x = Math.random() - 0.5, y = Math.random() - 0.2, z = Math.random() - 0.5, l = Math.hypot(x, y, z) || 1;
      x = x / l + 0.8 * back.x; y = y / l + 0.8 * back.y; z = z / l + 0.8 * back.z;
      l = (Math.hypot(x, y, z) || 1) / (v * (0.4 + Math.random()));
      pos[j] = at.x; pos[j + 1] = at.y; pos[j + 2] = at.z;
      vel[j] = x / l; vel[j + 1] = y / l; vel[j + 2] = z / l;
      age[i] = Math.random() * aged;
    }
  }

  update(dt: number) {
    const { pos, vel, age, life } = this;
    let n = 0;
    for (let i = 0; i < this.cap; i++) {
      if (age[i] >= life) continue;
      age[i] += dt;
      if (age[i] >= life) continue;
      const a = 3 * i, b = 3 * n;
      vel[a + 1] -= this.gravity * dt;
      pos[b] = pos[a] + vel[a] * dt; pos[b + 1] = pos[a + 1] + vel[a + 1] * dt; pos[b + 2] = pos[a + 2] + vel[a + 2] * dt;
      if (n !== i) { vel.copyWithin(b, a, a + 3); age[n] = age[i]; age[i] = Infinity; }
      n++;
    }
    this.next = n;
    this.geo.setDrawRange(0, n);
    if (n) this.geo.attributes.position.needsUpdate = true;
  }
}
