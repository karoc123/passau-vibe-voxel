import * as THREE from 'three';
import type { World } from '../core/world';
import type { Zone } from '../sim/contract/commands';

const WALL_H = 6; // m over the ground: over a car, under most eaves
const SINK = 1; // m into the ground: no gap where the ground between two posts dips
const STEP_M = 4; // m between the wall's posts along the circle
const ALPHA = 0.55; // at its foot, none at its top

/** a zone (the host's, sim/zone.ts; or the transmitter's area) as a see-through wall round it, on the ground all the
 * way round, fading upwards */
export class ZoneView {
  readonly mesh: THREE.Mesh;
  private drawn: Zone | null = null;
  // every post stood on loaded ground when last built; frames since then
  private whole = true;
  private frames = 0;

  /** zone: the one to draw (another object when it changed), or null */
  constructor(scene: THREE.Scene, private readonly zone: () => Zone | null, private readonly world: () => World | null) {
    // (fog off: a marker, not a thing in the haze; no depth written: it never hides what is behind it)
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /** the frame: built again when the zone changed, and while part of the ground it stands on is not loaded, twice a
   * second until it is */
  update() {
    const z = this.zone();
    if (z === this.drawn && (this.whole || ++this.frames % 30)) return;
    this.drawn = z;
    this.mesh.visible = !!z;
    this.whole = !z || this.build(z, this.world());
  }

  // whether every post stood on loaded ground
  private build(z: Zone, w: World | null) {
    let whole = !!w;
    const n = Math.max(24, Math.ceil((2 * Math.PI * z.r) / STEP_M)), pos = new Float32Array((n + 1) * 6), rgba = new Float32Array((n + 1) * 8);
    const c = new THREE.Color().setHex(z.color), index: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 2 * Math.PI, x = z.x + Math.sin(a) * z.r, zz = z.z + Math.cos(a) * z.r, g = w ? w.groundAt(x, zz) : 0;
      if (whole && !w!.hasColumn(x, zz)) whole = false;
      pos.set([x, g - SINK, zz, x, g + WALL_H, zz], i * 6);
      rgba.set([c.r, c.g, c.b, ALPHA, c.r, c.g, c.b, 0], i * 8);
      if (i < n) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    geo.setIndex(index);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
    return whole;
  }
}
