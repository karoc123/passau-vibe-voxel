import * as THREE from 'three';
import type { Vec3 } from '../core/vec';
import type { HookHold, HookLineSample } from '../sim/contract/pose';
import { castReach } from '../sim/hook';

const UP = new THREE.Vector3(0, 1, 0);
const LINE_GEOMETRY = new THREE.CylinderGeometry(0.025, 0.025, 1, 5, 1, true);
const LINE_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x1c1c1c });

/** the grappling hook's line as drawn: a thin dark rod from the hand to where the hook holds, or, fired at nothing,
 * out to its range and back (a mesh, as a 1 px line is lost against the houses) */
export class HookLine {
  readonly mesh = new THREE.Mesh(LINE_GEOMETRY, LINE_MATERIAL);
  private readonly d = new THREE.Vector3();

  // a line fired at nothing: the way it flies (a unit vector) and for how long it has
  private thrown: { dir: THREE.Vector3; t: number } | null = null;

  constructor() { this.mesh.name = 'hook-line'; this.mesh.visible = false; }

  /** fired at nothing along unit dir: out and back over the frames shown from now */
  cast(dir: { x: number; y: number; z: number }) { this.thrown = { dir: new THREE.Vector3(dir.x, dir.y, dir.z), t: 0 }; }

  /** a line fired at nothing is still out */
  get flying() { return !!this.thrown; }

  /** The tip independent of the reel's target (on foot that target is the player's feet). */
  sample(from: Vec3, anchor: Vec3 | null | false, hold: HookHold | null): HookLineSample | undefined {
    if (anchor) return { at: { x: anchor.x, y: anchor.y, z: anchor.z }, ...(hold && { hold }) };
    const t = this.thrown, reach = t && castReach(t.t);
    if (!t || reach === null) return;
    return { at: { x: from.x + t.dir.x * reach, y: from.y + t.dir.y * reach, z: from.z + t.dir.z * reach } };
  }

  /** from a to b this frame; no b: a line fired at nothing dt s further on its way from a; neither: no line out */
  show(a: THREE.Vector3 | null, b?: { x: number; y: number; z: number } | null, dt = 0) {
    if (b || !a) this.thrown = null;
    const m = this.mesh, T = this.thrown, out = T ? castReach(T.t += dt) : null;
    if (out === null) this.thrown = null;
    m.visible = !!a && (!!b || out !== null);
    if (!a || !m.visible) return;
    const d = b ? this.d.set(b.x - a.x, b.y - a.y, b.z - a.z) : this.d.copy(T!.dir).multiplyScalar(out!), l = d.length() || 1;
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(UP, d.divideScalar(l));
    m.scale.set(1, l, 1);
  }
}
