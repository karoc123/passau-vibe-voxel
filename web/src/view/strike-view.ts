import * as THREE from 'three';
import type { SimClient } from '../client/sim-client';
import type { World } from '../core/world';
import type { StrikeWire } from '../sim/contract/snapshot';

const WALL_H = 2.5; // m over what it stands on: low, a mark on the ground rather than the zone's wall
const SINK = 1; // m into it: no gap where it dips between two posts
const STEP_M = 2; // m between the posts along the circle
const PULSE_HZ = 2;
const RED = new THREE.Color(0xff2a1a);

/** the air strikes under way (the host's, sim/air-strike.ts) as a red ring on what is there, roofs too (the bombs
 * fall on them), blinking: one mesh for all of them */
export class StrikeView {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.MeshBasicMaterial;
  private drawn: readonly StrikeWire[] = [];
  // every post stood on loaded ground when last built; frames since then
  private whole = true;
  private frames = 0;
  private t = 0;

  constructor(scene: THREE.Scene, private readonly client: SimClient, private readonly world: () => World | null) {
    // (fog off: a warning seen from afar; no depth written: it never hides what is behind it)
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /** the frame: built again when the strikes changed, and while part of the ground under them is not loaded, twice a
   * second until it is */
  update(dt: number) {
    this.t += dt;
    this.mat.opacity = 0.55 + 0.45 * Math.cos(this.t * PULSE_HZ * 2 * Math.PI);
    const s = this.client.held('strikes');
    if (s === this.drawn && (this.whole || ++this.frames % 30)) return;
    this.drawn = s;
    this.mesh.visible = s.length > 0;
    this.whole = !s.length || this.build(s, this.world());
  }

  // whether every post stood on loaded ground
  private build(list: readonly StrikeWire[], w: World | null) {
    let whole = !!w, base = 0;
    const posts = list.map(([, , , , r10]) => Math.ceil((2 * Math.PI * r10) / 10 / STEP_M));
    const n = posts.reduce((a, p) => a + p + 1, 0), pos = new Float32Array(n * 6), rgba = new Float32Array(n * 8), index: number[] = [];
    list.forEach(([, x10, y10, z10, r10], k) => {
      const cx = x10 / 10, cz = z10 / 10, r = r10 / 10, P = posts[k];
      for (let i = 0; i <= P; i++) {
        const a = (i / P) * 2 * Math.PI, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        if (whole && !w!.hasColumn(x, z)) whole = false;
        const g = w?.hasColumn(x, z) ? w.topSolid(x, z) : y10 / 10;
        pos.set([x, g - SINK, z, x, g + WALL_H, z], (base + i) * 6);
        rgba.set([RED.r, RED.g, RED.b, 0.9, RED.r, RED.g, RED.b, 0], (base + i) * 8);
        if (i < P) { const j = (base + i) * 2; index.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
      }
      base += P + 1;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    geo.setIndex(index);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
    return whole;
  }
}
