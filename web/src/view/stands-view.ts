import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CraftView, SimClient } from '../client/sim-client';
import type { CraftType, VehicleId } from '../sim/contract/ids';
import { makeCore } from '../sim/crafts';
import type { StandSpot } from '../sim/stands-file';
import { craftLook } from './crafts';
import type { CraftLook } from './crafts/craft-look';

// The stands of the data build (stands.json) drawn by the page itself: the host stocks a stand with a real vehicle only
// near a player (sim/stands.ts), so without these a helicopter would appear out of nothing as one came near. Each is
// drawn still where its vehicle will stand, unless the host lists it empty or a real one of its kind stands on it
// (then that one is drawn: the same pose, so the swap does not show). A craft is its look baked into one mesh, an
// instance per stand; a car is drawn by the street life with the parked ones (cars).

/** a real vehicle within this (m) of a stand's spot stands on it */
const ON = 3;
/** drawn out to this (m) from the viewer; the list of those in reach made again when it moved MOVE m */
const REACH = 1200, MOVE = 50;

interface Kind { mesh: THREE.InstancedMesh; look: CraftLook; core: CraftView['core']; place: THREE.Object3D }

export class StandsView {
  readonly group = new THREE.Group();
  private readonly kinds = new Map<CraftType, Kind>();
  // each craft stand's matrix, once worked out
  private readonly matrices = new Map<number, THREE.Matrix4>();
  private near: StandSpot[] = [];
  private from: { x: number; z: number } | null = null;
  private shown = '';

  constructor(parent: THREE.Object3D, private readonly list: readonly StandSpot[], private readonly client: SimClient) {
    parent.add(this.group);
  }

  /** every frame: the craft stands within reach of viewer drawn, but those empty or with a real craft on them */
  update(viewer: { x: number; z: number }) {
    if (!this.from || Math.hypot(viewer.x - this.from.x, viewer.z - this.from.z) > MOVE) {
      this.from = { x: viewer.x, z: viewer.z };
      this.near = this.list.filter((s) => (s.spot.x - viewer.x) ** 2 + (s.spot.z - viewer.z) ** 2 <= (REACH + MOVE) ** 2);
    }
    const empty = this.client.emptyStands(), crafts = this.client.crafts(), counts = new Map<CraftType, number>();
    // (a look baked a frame at most: each is a few ms)
    let key = '', made = false;
    for (const s of this.near) {
      if (s.kind !== 'craft' || empty.has(s.id)) continue;
      const { x, z } = s.spot;
      if (crafts.some((c) => c.type === s.type && (c.core.pose.x - x) ** 2 + (c.core.pose.z - z) ** 2 < ON * ON)) continue;
      const type = s.type as CraftType, k = this.kinds.get(type) ?? (made ? null : (made = true, this.kind(type))), i = counts.get(type) ?? 0;
      if (!k || i >= k.mesh.instanceMatrix.count) continue;
      k.mesh.setMatrixAt(i, this.matrix(s, k));
      counts.set(type, i + 1);
      key += `${s.id},`;
    }
    if (key === this.shown) return;
    this.shown = key;
    for (const [type, k] of this.kinds) {
      k.mesh.count = counts.get(type) ?? 0;
      k.mesh.visible = k.mesh.count > 0;
      k.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** the car stands within reach of the viewer as update last saw it, each with no car parked on it: fn(its spot, type, paint) */
  cars(fn: (spot: StandSpot['spot'], type: VehicleId, col: string) => void) {
    const empty = this.client.emptyStands(), parked = this.client.traffic.detachedCars;
    for (const s of this.near) {
      if (s.kind !== 'car' || empty.has(s.id)) continue;
      const { x, z } = s.spot;
      if (parked.some((c) => c.detachedPose && (c.detachedPose.x - x) ** 2 + (c.detachedPose.z - z) ** 2 < ON * ON)) continue;
      fn(s.spot, s.type as VehicleId, s.col!);
    }
  }

  // a craft type's look baked into one vertex-coloured mesh (its glass left out), as the look draws one standing
  private kind(type: CraftType): Kind {
    const look = craftLook(type), core = makeCore(type, this.client.tuning.crafts), place = look.anchor ?? look.group;
    const n = this.list.filter((s) => s.type === type).length;
    this.pose(type, look, core, { x: 0, y: 0, z: 0, h: 0 });
    const inv = place.matrixWorld.clone().invert(), parts: THREE.BufferGeometry[] = [];
    // (a look with levels of detail baked at its coarsest: a far stand is seen from afar)
    const finer: THREE.Object3D[] = [];
    place.traverse((o) => { if (o instanceof THREE.LOD) for (const l of o.levels.slice(0, -1)) if (l.object.visible) finer.push(l.object); });
    for (const o of finer) o.visible = false;
    place.traverseVisible((o) => {
      const m = o as THREE.Mesh, mat = m.material as THREE.MeshStandardMaterial;
      if (!m.isMesh || Array.isArray(mat) || mat.transparent || !mat.color) return;
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone());
      const pos = g.getAttribute('position'), own = g.getAttribute('color'), col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const c = own ? [own.getX(i), own.getY(i), own.getZ(i)] : [1, 1, 1];
        col.set([c[0] * mat.color.r, c[1] * mat.color.g, c[2] * mat.color.b], 3 * i);
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', pos);
      out.setAttribute('normal', g.getAttribute('normal'));
      out.setAttribute('color', new THREE.BufferAttribute(col, 3));
      parts.push(out.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)));
    });
    for (const o of finer) o.visible = true;
    look.hide();
    const mesh = new THREE.InstancedMesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), Math.max(1, n));
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    const k = { mesh, look, core, place };
    this.kinds.set(type, k);
    return k;
  }

  // where its look puts a craft standing at stand s's spot (its core put down there, as the host's stocked one is)
  private matrix(s: StandSpot, k: Kind) {
    let m = this.matrices.get(s.id);
    if (!m) {
      this.pose(s.type as CraftType, k.look, k.core, s.spot);
      k.look.hide();
      this.matrices.set(s.id, m = k.place.matrixWorld.clone());
    }
    return m;
  }

  // (drawn, and so shown: the caller hides it again)
  private pose(type: CraftType, look: CraftLook, core: CraftView['core'], spot: StandSpot['spot']) {
    core.reset(spot);
    look.draw({ id: 0, type, pilot: null, placed: true, wreck: false, core } as unknown as CraftView<never>, { dt: 0, alpha: 1, night: 0, now: 0 });
    look.group.updateMatrixWorld(true);
  }
}
