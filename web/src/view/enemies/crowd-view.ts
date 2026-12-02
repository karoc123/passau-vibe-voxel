import * as THREE from 'three';
import { FIGURE_SCALE as S } from '../../sim/figure';
import { FLOAT } from '../../sim/swim';
import { flinch, GEO, HIP, HIT_RED, LEAN, RUN, SHOULDER, swingAt, WALK, type Struck } from '../figure-frame';
import { setCount } from '../meshes';
import type { EnemyLook } from './look';

// The crowd's enemies drawn instanced, a mesh per part for all of them: hundreds of zombies cost a few draw calls,
// not a few each. Those near cast shadows (NEAR of them at most), the others none: a shadow pass over a horde far off
// costs more than it shows.
const NEAR = 128, FAR = 512;
// the arms of a shamble reaching ahead (rad up from hanging), drawn back high for a blow while it warns; a sprint bent
// forward; how fast a glow pulses (rad/ms)
const REACH = 1.35, DRAWN_BACK = 2.7, SPRINT_LEAN = 0.35, PULSE = 0.02;
const SWIM_TILT = 1.3;

const SHOES = new THREE.MeshStandardMaterial({ color: '#202020', roughness: 0.9 });

/** what is drawn of one: where (its feet, heading), its eased speed and gait phase, its last hit */
export interface CrowdPose extends Struck { x: number; y: number; z: number; h: number; v: number; ph: number }

interface Batch {
  readonly cap: number;
  count: number;
  readonly parts: THREE.InstancedMesh[];
  readonly torso: THREE.InstancedMesh; readonly head: THREE.InstancedMesh; readonly hair: THREE.InstancedMesh;
  readonly legL: THREE.InstancedMesh; readonly legR: THREE.InstancedMesh; readonly shoeL: THREE.InstancedMesh; readonly shoeR: THREE.InstancedMesh;
  readonly armL: THREE.InstancedMesh; readonly armR: THREE.InstancedMesh;
}

function batch(group: THREE.Group, cap: number, shadow: boolean): Batch {
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material = mat) => {
    const o = new THREE.InstancedMesh(g, m, cap);
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (m === mat) { o.setColorAt(0, new THREE.Color()); o.instanceColor!.setUsage(THREE.DynamicDrawUsage); }
    o.castShadow = shadow;
    o.frustumCulled = false;
    o.count = 0;
    group.add(o);
    return o;
  };
  const b = { cap, count: 0, torso: mesh(GEO.torso), head: mesh(GEO.head), hair: mesh(GEO.hair), legL: mesh(GEO.leg), legR: mesh(GEO.leg),
    shoeL: mesh(GEO.shoe, SHOES), shoeR: mesh(GEO.shoe, SHOES), armL: mesh(GEO.arm), armR: mesh(GEO.arm) };
  return { ...b, parts: [b.torso, b.head, b.hair, b.legL, b.legR, b.shoeL, b.shoeR, b.armL, b.armR] };
}

const M = { root: new THREE.Matrix4(), body: new THREE.Matrix4(), limb: new THREE.Matrix4(), local: new THREE.Matrix4(), q: new THREE.Quaternion(),
  e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1), c: new THREE.Color(), g: new THREE.Color(),
  hit: { k: 0, x: 0, z: 0 } };
const COLORS = new Map<string, THREE.Color>();
const colour = (hex: string) => { let c = COLORS.get(hex); if (!c) COLORS.set(hex, c = new THREE.Color(hex)); return c; };

/** the crowd's enemies drawn each frame: begun, each one pushed, ended */
export class CrowdView {
  readonly group = new THREE.Group();
  private near: Batch | null = null;
  private far: Batch | null = null;

  begin() {
    if (this.near) this.near.count = 0;
    if (this.far) this.far.count = 0;
  }

  /** one at d, looking as look; swim: afloat, down: lying dead, warn: about to strike (or burst); near: casting a
   * shadow if room is left for one; t: the frame's clock (ms) */
  push(d: CrowdPose, look: EnemyLook, swim: boolean, down: boolean, warn: boolean, near: boolean, t: number) {
    this.near ??= batch(this.group, NEAR, true);
    this.far ??= batch(this.group, FAR, false);
    let b = near && this.near.count < this.near.cap ? this.near : this.far;
    if (b.count >= b.cap) {
      if (b === this.near) return;
      b = this.far = this.grow(this.far);
    }
    const i = b.count++, sprint = look.gait === 'sprint', swing = swingAt(d.v), s = Math.sin(d.ph);
    const run = Math.min(1, Math.max(0, (d.v - WALK) / (RUN - WALK)));
    // (the root: down on its back along its heading; afloat lying forward; else upright, bobbing with its steps)
    let rx = 0, y = d.y + 0.04 * S * swing * Math.abs(s);
    if (down) { rx = -Math.PI / 2; y = d.y + 0.15 * S; } else if (swim) { rx = SWIM_TILT; y = d.y + FLOAT - (0.2 + HIP) * S; }
    M.root.compose(M.p.set(d.x, y, d.z), M.q.setFromEuler(M.e.set(rx, d.h, 0, 'YXZ')), M.one);
    const lean = down || swim ? 0 : (sprint ? SPRINT_LEAN : LEAN) * Math.max(run, sprint ? 1 : 0.3);
    const hit = flinch(d, d.h, t, M.hit), back = down || swim ? 0 : 1;
    M.local.compose(M.p.set(0, 0, 0), M.q.setFromEuler(M.e.set(lean + back * hit.x, 0, back * hit.z)), M.s.setScalar(S * look.scale));
    M.body.multiplyMatrices(M.root, M.local);
    const legs = down ? 0 : swing * s, arms = down ? -2.6 : swim ? -Math.PI + s * 1.2 : warn && !look.glow ? -DRAWN_BACK
      : sprint ? 0.9 * swing * s : -REACH + 0.15 * s;
    this.limb(b.legL, i, 0.1, HIP, legs, down ? 0.2 : 0); b.shoeL.setMatrixAt(i, M.limb);
    this.limb(b.legR, i, -0.1, HIP, -legs, down ? -0.2 : 0); b.shoeR.setMatrixAt(i, M.limb);
    this.limb(b.armL, i, 0.29, SHOULDER, sprint ? -arms : arms, 0);
    this.limb(b.armR, i, -0.29, SHOULDER, arms, 0);
    b.torso.setMatrixAt(i, M.body); b.head.setMatrixAt(i, M.body); b.hair.setMatrixAt(i, M.body);
    // (one that warns with a glow: its shirt pulsing towards it; one just hit: all of it flashing red)
    let shirt = colour(look.shirt);
    if (warn && look.glow && !down) {
      const k = 0.5 + 0.5 * Math.sin(t * PULSE);
      shirt = M.c.copy(shirt).lerp(M.g.copy(colour(look.glow)), 0.6 * k).multiplyScalar(1 + 0.6 * k);
    }
    const tint = (part: THREE.InstancedMesh, c: THREE.Color) =>
      part.setColorAt(i, hit.k ? M.g.copy(c).lerp(HIT_RED, 0.75 * hit.k).multiplyScalar(1 + 0.7 * hit.k) : c);
    tint(b.torso, shirt); tint(b.armL, shirt); tint(b.armR, shirt);
    tint(b.head, colour(look.skin)); tint(b.hair, colour(look.hair));
    tint(b.legL, colour(look.trousers)); tint(b.legR, colour(look.trousers));
  }

  end() {
    for (const b of [this.near, this.far]) if (b) { setCount(b.count, ...b.parts); for (const m of b.parts) m.visible = b.count > 0; }
  }

  // limb part of b's instance i hung at (x, y) of the body, swung rx forward and rz out (rad); its matrix in M.limb
  private limb(part: THREE.InstancedMesh, i: number, x: number, y: number, rx: number, rz: number) {
    M.local.compose(M.p.set(x, y, 0), M.q.setFromEuler(M.e.set(rx, 0, rz)), M.one);
    M.limb.multiplyMatrices(M.body, M.local);
    part.setMatrixAt(i, M.limb);
  }

  private grow(b: Batch) {
    // Keep the figures already written this frame when the camera turns towards a larger crowd.
    const larger = batch(this.group, b.cap * 2, false);
    larger.count = b.count;
    for (let i = 0; i < b.parts.length; i++) {
      const old = b.parts[i], next = larger.parts[i];
      next.instanceMatrix.array.set(old.instanceMatrix.array);
      if (old.instanceColor && next.instanceColor) next.instanceColor.array.set(old.instanceColor.array);
      this.group.remove(old);
      old.dispose();
    }
    return larger;
  }
}
