import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { MAX_BIKES, MAX_CARS, MAX_PEOPLE } from '../sim/contract/agents';
import { PALETTE, VEHICLE_IDS } from '../sim/vehicles';
import type { VehicleId } from '../sim/contract/ids';
import { FIGURE_SCALE } from '../sim/figure';
import { uploadAttributePrefix } from '../util';
import { LOOKS, NEAR_CARS } from './near-cars';
import { gapOf } from './near-far';
export { MAX_BIKES, MAX_PEOPLE };

function box(w: number, h: number, l: number, x: number, y: number, z: number, hex?: number) {
  const g = new THREE.BoxGeometry(w, h, l).translate(x, y + h / 2, z);
  if (hex === undefined) return g;
  const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const merge = (...gs: THREE.BufferGeometry[]) => mergeGeometries(gs);
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.25, ...o });

// A paint's faces the sun does not reach had the sky's light alone, a tenth of their sunlit level: a yellow that dark
// reads olive green, so a bus seen from above (its roof in the sun) was yellow and the same bus from the street (its
// sides) green. The paint takes PAINT_FILL times the sky's light: the shaded side at half its sunlit value.
const PAINT_FILL = 3;
const LIT = '#include <lights_fragment_end>';
function paint() {
  const m = std({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    if (!sh.fragmentShader.includes(LIT)) throw new Error('three: the standard material without lights_fragment_end');
    sh.fragmentShader = sh.fragmentShader.replace(LIT, `${LIT}\n\treflectedLight.indirectDiffuse *= ${PAINT_FILL.toFixed(1)};`);
  };
  return m;
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, n: number, { shadow = false, color = false } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  m.frustumCulled = false;
  if (color) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  return m;
}

// a vehicle type's meshes (its look's roles, view/near-parts.ts): its paint (white, coloured per instance),
// its fixed colours (glass, tyres, trim: vertex colours), its head lamps (headMat: brighter at night) and tail lamps
// (coloured per instance: brighter when braking)
export interface VehicleMeshes { body: THREE.InstancedMesh; dark: THREE.InstancedMesh; head: THREE.InstancedMesh; tail: THREE.InstancedMesh }
/** a vehicle type's meshes with its cabin seen into: its side windows a pane of their own */
export interface OpenMeshes extends VehicleMeshes { pane: THREE.InstancedMesh }

/** the materials every vehicle of the traffic is drawn with: its paint, its fixed colours, its lamps, its panes */
export type VehicleMats = Record<keyof OpenMeshes, THREE.Material>;
export const vehicleMats = (head: THREE.Material): VehicleMats => ({
  body: paint(), dark: std({ vertexColors: true, roughness: 0.15, metalness: 0.5 }), head, tail: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  pane: std({ color: PALETTE.glass, roughness: 0.15, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }),
});

function instancedVehicle(g: Record<keyof VehicleMeshes, THREE.BufferGeometry>, n: number, mats: VehicleMats): VehicleMeshes {
  const body = instanced(g.body, mats.body, n, { shadow: true, color: true });
  const dark = instanced(g.dark, mats.dark, n, { shadow: true });
  const head = instanced(g.head, mats.head, n);
  const tail = instanced(g.tail, mats.tail, n, { color: true });
  // Every part follows the same transform. Sharing the attribute also shares its GPU buffer.
  dark.instanceMatrix = head.instanceMatrix = tail.instanceMatrix = body.instanceMatrix;
  return { body, dark, head, tail };
}

// A car a seated player is drawn in (sim/seats.ts) has its cabin opened, so that who sits in it shows. All the others
// keep the solid cabin: an empty one seen into would change the look of every car of the traffic. As many of a type
// as the server is meant to have players (up to 50), so that a whole round driving cars of one type still shows them all; only
// those drawn are uploaded.
export const OPEN_CARS = 50;
/** a vehicle type's meshes at a level (view/near-cars.ts: near its fine look, far its coarse one), closed (the
 * traffic's) or opened (a player in it), n instances */
export function typeMeshes(id: VehicleId, level: 'near' | 'far', open: true, n: number, mats: VehicleMats): OpenMeshes;
export function typeMeshes(id: VehicleId, level: 'near' | 'far', open: boolean, n: number, mats: VehicleMats): VehicleMeshes;
export function typeMeshes(id: VehicleId, level: 'near' | 'far', open: boolean, n: number, mats: VehicleMats): VehicleMeshes | OpenMeshes {
  const g = LOOKS[id](open, level === 'near'), V = instancedVehicle(g, n, mats);
  if (!open) return V;
  const window = instanced(g.pane, mats.pane, n);
  window.instanceMatrix = V.body.instanceMatrix;
  return { ...V, pane: window };
}

// instanced meshes for every car (of each type), person, bike and signal head; the simulation writes their matrices
export class LifeMeshes {
  readonly group = new THREE.Group();
  // the vehicles' meshes by type; the car's also as body, dark, head and tail
  readonly vehicles = {} as Record<VehicleId, VehicleMeshes>;
  // the same with the cabin seen into (OPEN_CARS each)
  readonly open = {} as Record<VehicleId, OpenMeshes>;
  /** the same with the fine look near the camera (view/near-cars.ts), closed and opened, and the gap between the
   * levels (view/near-far.ts) */
  readonly near = {} as Record<VehicleId, { closed: VehicleMeshes; open: OpenMeshes; gap: number }>;
  readonly body: THREE.InstancedMesh;
  readonly dark: THREE.InstancedMesh;
  readonly head: THREE.InstancedMesh;
  readonly tail: THREE.InstancedMesh;
  readonly legs: THREE.InstancedMesh;
  readonly torso: THREE.InstancedMesh;
  readonly pole: THREE.InstancedMesh;
  readonly bike: THREE.InstancedMesh;
  readonly lamp: THREE.InstancedMesh;
  readonly headMat = new THREE.MeshBasicMaterial({ color: 0xfff3dd });

  constructor(scene: THREE.Scene, heads: [number, number, number, number, ...number[]][]) {
    const mats = vehicleMats(this.headMat);
    for (const id of VEHICLE_IDS) {
      this.vehicles[id] = typeMeshes(id, 'far', false, MAX_CARS, mats);
      this.open[id] = typeMeshes(id, 'far', true, OPEN_CARS, mats);
      this.near[id] = { closed: typeMeshes(id, 'near', false, NEAR_CARS, mats), open: typeMeshes(id, 'near', true, OPEN_CARS, mats), gap: gapOf(id) };
    }
    ({ body: this.body, dark: this.dark, head: this.head, tail: this.tail } = this.vehicles.car);
    const P = MAX_PEOPLE + MAX_BIKES;
    // (a grown-up's figure drawn at the figure's size, as the players' and the NPCs')
    const S = FIGURE_SCALE;
    this.legs = instanced(merge(box(0.18, 0.85, 0.22, -0.1, 0, 0, 0x2b3240), box(0.18, 0.85, 0.22, 0.1, 0, 0, 0x2b3240),
      box(0.3, 0.3, 0.28, 0, 1.45, 0, 0xe0b48f), box(0.32, 0.1, 0.32, 0, 1.72, 0, 0x3a2a20)).scale(S, S, S), std({ vertexColors: true, roughness: 0.9, metalness: 0 }), P);
    this.torso = instanced(box(0.46, 0.62, 0.3, 0, 0.85, 0).scale(S, S, S), std({ color: 0xffffff, roughness: 0.9, metalness: 0 }), P, { color: true });
    this.torso.instanceMatrix = this.legs.instanceMatrix;
    this.legs.castShadow = this.torso.castShadow = true;
    const wheelB = (z: number) => box(0.07, 0.68, 0.68, 0, 0, z, 0x1a1a1a);
    this.bike = instanced(merge(wheelB(-0.55), wheelB(0.55), box(0.06, 0.07, 1.05, 0, 0.62, 0, 0x8c8f93), box(0.06, 0.5, 0.06, 0, 0.3, -0.18, 0x8c8f93),
      box(0.5, 0.05, 0.05, 0, 1.0, 0.5, 0x2b2b2b)), std({ vertexColors: true, roughness: 0.5, metalness: 0.4 }), MAX_BIKES, { shadow: true });
    const H = Math.max(1, heads.length);
    this.pole = instanced(merge(box(0.18, 3.3, 0.18, 0, 0, 0, 0x3a3e42), box(0.42, 1.25, 0.36, 0, 3.0, 0, 0x202225)), std({ vertexColors: true, roughness: 0.6 }), H);
    this.pole.castShadow = true;
    this.lamp = instanced(new THREE.BoxGeometry(0.3, 0.3, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff }), H, { color: true });
    this.pole.count = 0; // (the signals near the focus: poles())
    for (const id of VEHICLE_IDS) {
      const V = this.vehicles[id], O = this.open[id], N = this.near[id];
      this.group.add(V.body, V.dark, V.head, V.tail, O.body, O.dark, O.head, O.tail, O.pane);
      this.group.add(N.closed.body, N.closed.dark, N.closed.head, N.closed.tail, N.open.body, N.open.dark, N.open.head, N.open.tail, N.open.pane);
    }
    this.group.add(this.legs, this.torso, this.bike, this.pole, this.lamp);
    scene.add(this.group);
  }

  // the signals' poles: those of heads[which] (life.ts: near the focus)
  poles(heads: [number, number, number, number, ...number[]][], which: number[]) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    which.forEach((h, i) => { const [x, y, z, rot] = heads[h]; this.pole.setMatrixAt(i, m.compose(p.set(x, z, y), q.setFromAxisAngle(up, rot + Math.PI), one)); });
    setCount(which.length, this.pole);
  }
}

// the instances drawn; only those are uploaded (not the whole MAX_* buffer), and nothing when there are none
export function setCount(n: number, ...meshes: THREE.InstancedMesh[]) {
  const matrix = meshes[0]?.instanceMatrix;
  if (n && matrix) uploadAttributePrefix(matrix, n);
  for (const m of meshes) {
    m.count = n;
    if (n === 0) continue; // (a range of 0 would upload the whole array: WebGL's bufferSubData takes length 0 as "to the end")
    if (m.instanceMatrix !== matrix) uploadAttributePrefix(m.instanceMatrix, n);
    if (m.instanceColor) uploadAttributePrefix(m.instanceColor, n);
  }
}
