import * as THREE from 'three';

// Water let go in the air and what it raises: drops falling (from a full bucket, a load let go), spray thrown up
// where water meets water or the ground, steam and smoke rising where it comes down on a fire. One instanced mesh of
// plain lit boxes, as the wrecks' smoke is: one draw call however much there is, no shader of its own.

const MOST = 900;
const G = 9.81;
// drops and spray fall; steam rises, slowing, and grows
type Kind = 'drop' | 'spray' | 'steam' | 'smoke';
const COLOUR: Record<Kind, number> = { drop: 0xbcd7e6, spray: 0xeef4f6, steam: 0xf2f2f0, smoke: 0x5a5a58 };

interface Bit { kind: Kind; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; size: number; spin: number }

class Splash {
  readonly mesh: THREE.InstancedMesh;
  private readonly bits: Bit[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, transparent: true, opacity: 0.75, depthWrite: false }), MOST);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 2;
  }

  private add(kind: Kind, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number) {
    if (this.bits.length >= MOST) this.bits.shift();
    this.bits.push({ kind, x, y, z, vx, vy, vz, t: 0, life, size, spin: Math.random() * 6 });
  }

  /** a drop of water at x, y, z moving at v, falling for life s at most (none of the ground: it is gone by then) */
  drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, life = 1.2, size = 0.12) {
    this.add('drop', x, y, z, vx, vy, vz, life, size);
  }

  /** a load of water falling from x, y, z at v: a cluster of drops spreading as it falls, for life s */
  load(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 2 * Math.PI, r = Math.random() * 1.6;
      this.add('drop', x + (Math.random() - 0.5) * 0.6, y + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.6,
        vx + Math.cos(a) * r, vy - Math.random() * 1.5, vz + Math.sin(a) * r, life, 0.22 + Math.random() * 0.2);
    }
  }

  /** spray thrown up at x, y, z (n bits, up to `up` m/s) */
  spray(x: number, y: number, z: number, n = 10, up = 4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 2 * Math.PI, r = 0.5 + Math.random() * 2.5;
      this.add('spray', x, y + 0.1, z, Math.cos(a) * r, up * (0.4 + Math.random() * 0.6), Math.sin(a) * r, 0.9, 0.16 + Math.random() * 0.14);
    }
  }

  /** steam and smoke rising where water came down on a fire at x, y, z */
  steam(x: number, y: number, z: number) {
    for (let i = 0; i < 5; i++) {
      const smoke = i === 4;
      this.add(smoke ? 'smoke' : 'steam', x + (Math.random() - 0.5) * 2.5, y + 0.3, z + (Math.random() - 0.5) * 2.5,
        (Math.random() - 0.5) * 0.8, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 0.8, 2.5 + Math.random(), 0.5 + Math.random() * 0.4);
    }
  }

  update(dt: number) {
    const bits = this.bits;
    let n = 0, w = 0;
    for (const b of bits) {
      b.t += dt;
      if (b.t >= b.life) continue;
      bits[w++] = b;
      const rising = b.kind === 'steam' || b.kind === 'smoke';
      if (rising) { const k = Math.exp(-0.8 * dt); b.vx *= k; b.vy *= k; b.vz *= k; } else b.vy -= G * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const ph = b.t / b.life;
      // (steam grows and shrinks away; drops and spray keep their size till they are gone)
      const size = rising ? b.size * (1 + 4 * ph) * Math.min(1, (1 - ph) * 3) : b.size;
      this.p.set(b.x, b.y, b.z);
      this.q.setFromEuler(this.e.set(b.spin, b.spin * 1.3 + ph, 0));
      this.s.set(size, b.kind === 'drop' ? size * 1.6 : size, size);
      this.mesh.setMatrixAt(n, this.m.compose(this.p, this.q, this.s));
      this.mesh.setColorAt(n, this.c.setHex(COLOUR[b.kind]));
      n++;
    }
    bits.length = w;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
  }
}

/** the page's one splash (the main loop adds it to the scene and updates it once a frame) */
export const splash = new Splash();
