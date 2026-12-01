import * as THREE from 'three';
import { setCount } from './meshes';

// A body hit throws off a few dark red voxels, falling and shrinking: the hit is seen on what was hit, not only by the
// weapon. One instanced mesh, a ring of CAP of them.
const CAP = 256, BURST = 7, GRAVITY = 14;
const GEO = new THREE.BoxGeometry(0.08, 0.08, 0.08);
const COLORS = ['#8b0000', '#a81018', '#5c0a0e', '#6e2c2a', '#4a1c1f'].map((c) => new THREE.Color(c));

export class Blood {
  readonly mesh = new THREE.InstancedMesh(GEO, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), CAP);
  private readonly p = new Float32Array(CAP * 3);
  private readonly v = new Float32Array(CAP * 3);
  private readonly life = new Float32Array(CAP);
  private readonly span = new Float32Array(CAP).fill(1);
  private readonly tint = new Uint8Array(CAP);
  private next = 0;
  private live = false;
  private readonly m = new THREE.Matrix4();

  constructor() {
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** a burst at to, thrown on the way from at (where the blow came from) */
  burst(at: THREE.Vector3Like, to: THREE.Vector3Like) {
    const l = Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z) || 1;
    const nx = (to.x - at.x) / l, ny = (to.y - at.y) / l, nz = (to.z - at.z) / l;
    for (let k = 0; k < BURST; k++) {
      const i = this.next, j = 3 * i, v = 2.5 + Math.random() * 3;
      this.next = (i + 1) % CAP;
      this.p[j] = to.x; this.p[j + 1] = to.y; this.p[j + 2] = to.z;
      this.v[j] = nx * v + (Math.random() - 0.5) * 3.6;
      this.v[j + 1] = ny * v + 1.5 + Math.random() * 2.2;
      this.v[j + 2] = nz * v + (Math.random() - 0.5) * 3.6;
      this.life[i] = this.span[i] = 0.28 + Math.random() * 0.2;
      this.tint[i] = (Math.random() * COLORS.length) | 0;
    }
    this.live = true;
  }

  update(dt: number) {
    if (!this.live) return;
    const { p, v, life, m, mesh } = this;
    let n = 0;
    for (let i = 0; i < CAP; i++) {
      if (life[i] <= 0) continue;
      if ((life[i] -= dt) <= 0) continue;
      const j = 3 * i;
      v[j + 1] -= GRAVITY * dt;
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      const s = 0.35 + 0.65 * life[i] / this.span[i];
      m.makeScale(s, s, s).setPosition(p[j], p[j + 1], p[j + 2]);
      mesh.setMatrixAt(n, m);
      mesh.setColorAt(n++, COLORS[this.tint[i]]);
    }
    setCount(n, mesh);
    mesh.visible = n > 0;
    this.live = n > 0;
  }
}
