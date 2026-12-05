import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { MAX_BIKES, MAX_CARS, MAX_PEOPLE } from '../sim/contract/agents';
import { PALETTE, VEHICLE_IDS, VEHICLES, type Part } from '../sim/vehicles';
import type { VehicleId } from '../sim/contract/ids';
import { FIGURE_SCALE } from '../sim/figure';
import { uploadAttributePrefix } from '../util';
import { NEAR_CARS, NEAR_LOOKS } from './near-cars';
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

// a vehicle type's meshes (sim/vehicles.ts, its model's parts by colour): its paint (white, coloured per instance),
// its fixed colours (glass, tyres, trim: vertex colours), its head lamps (headMat: brighter at night) and tail lamps
// (coloured per instance: brighter when braking)
export interface VehicleMeshes { body: THREE.InstancedMesh; dark: THREE.InstancedMesh; head: THREE.InstancedMesh; tail: THREE.InstancedMesh }
/** a vehicle type's meshes with its cabin seen into: its side windows a pane of their own */
export interface OpenMeshes extends VehicleMeshes { pane: THREE.InstancedMesh }

const partBox = ([w, h, l, x, y, z, c]: Part, colour: boolean) => box(w, h, l, x, y, z, colour ? new THREE.Color(PALETTE[c as keyof typeof PALETTE]).getHex() : undefined);

/** the materials every vehicle of the traffic is drawn with: its paint, its fixed colours, its lamps, its panes */
export type VehicleMats = Record<keyof OpenMeshes, THREE.Material>;
export const vehicleMats = (head: THREE.Material): VehicleMats => ({
  body: paint(), dark: std({ vertexColors: true, roughness: 0.15, metalness: 0.5 }), head, tail: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  pane: std({ color: PALETTE.glass, roughness: 0.15, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }),
});

function vehicleMeshes(model: readonly Part[], n: number, mats: VehicleMats): VehicleMeshes {
  const parts = (want: (c: string) => boolean, colour: boolean) => {
    const gs = model.filter((p) => want(p[6])).map((p) => partBox(p, colour));
    return gs.length ? merge(...gs) : new THREE.BufferGeometry();
  };
  const fixed = (c: string) => c !== 'paint' && c !== 'head' && c !== 'tail';
  return instancedVehicle({ body: parts((c) => c === 'paint', false), dark: parts(fixed, true), head: parts((c) => c === 'head', false),
    tail: parts((c) => c === 'tail', false) }, n, mats);
}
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
const spans = (a: Part, b: Part) => a[4] < b[4] + b[1] && b[4] < a[4] + a[1] && Math.abs(a[5] - b[5]) < (a[2] + b[2]) / 2;
// a side window: glass at least as wide as a part of the body it wraps (a windscreen or a visor is narrower and stays)
const wraps = (g: Part, q: Part) => g[6] === 'glass' && q[6] !== 'glass' && q[0] <= g[0] && spans(q, g);
// an end wall this thin beside a side window is the windscreen or the rear window: glass too, so who sits in the car
// shows from ahead and from behind
const END = 0.3;
// A thicker end (a van's load space, a camper's living box) is hollowed at the windows' height instead: its sides
// stay as walls this thick, so that it looks the same from the side, and its end is the window there (in the place of
// the model's own glass, which would sit in the body below it), open where another part of the body goes on, and
// closed where neither is.
const WALL = 0.06;
const holds = (p: Part, x: number, y: number, z: number) =>
  Math.abs(x - p[3]) < p[0] / 2 && y > p[4] && y < p[4] + p[1] && Math.abs(z - p[5]) < p[2] / 2;
// q without the slab across it at g's height and length: what is below and above it, and before and after it
function carve(q: Part, g: Part, model: readonly Part[], panes: Part[], used: Set<Part>): Part[] {
  const [w, h, l, x, y, z, c] = q, top = y + h, g0 = g[5] - g[2] / 2, g1 = g[5] + g[2] / 2, q0 = z - l / 2, q1 = z + l / 2;
  const lo = Math.max(y, g[4]), hi = Math.min(top, g[4] + g[1]), out: Part[] = [];
  if (lo > y) out.push([w, lo - y, l, x, y, z, c]);
  if (top > hi) out.push([w, top - hi, l, x, hi, z, c]);
  // the end from a to b, its outer face at face, outwards s
  const end = (a: number, b: number, face: number, s: number) => {
    const piece: Part = [w, hi - lo, b - a, x, lo, (a + b) / 2, c];
    if (b - a < END) return void panes.push(piece);
    const glass = model.find((e) => e[6] === 'glass' && e[2] < END && Math.abs(e[5] - face) < e[2] && e[4] < hi && lo < e[4] + e[1]
      && Math.abs(e[3] - x) < (e[0] + w) / 2);
    const goesOn = model.some((p) => p[6] !== 'glass' && !holds(p, x, y + h / 2, z) && holds(p, x, (lo + hi) / 2, face + s * 0.05));
    if (!glass && !goesOn) return void out.push(piece);
    for (const side of [-1, 1]) out.push([WALL, hi - lo, b - a, x + side * (w - WALL) / 2, lo, (a + b) / 2, c]);
    if (glass) { panes.push([w, hi - lo, glass[2], x, lo, glass[5], 'glass']); used.add(glass); }
  };
  if (g0 > q0) end(q0, g0, q0, -1);
  if (q1 > g1) end(g1, q1, q1, 1);
  return out;
}
const inside = (a: Part, b: Part) => Math.abs(a[3] - b[3]) < (a[0] + b[0]) / 2 && spans(a, b);
/** a model's parts with its side windows cut out of the body behind them, and the glass: those windows, the end
 * walls or end windows beside them, and any glass with no body behind it any more (a windscreen before an opened end,
 * a bus's band) */
function opened(model: readonly Part[]): { parts: Part[]; panes: Part[] } {
  const sides = model.filter((g) => model.some((q) => wraps(g, q))), panes = [...sides], used = new Set<Part>();
  let parts = model.filter((p) => !sides.includes(p));
  for (const g of sides) parts = parts.flatMap((q) => (wraps(g, q) ? carve(q, g, model, panes, used) : [q]));
  parts = parts.filter((p) => !used.has(p));
  const free = parts.filter((g) => g[6] === 'glass' && !parts.some((q) => q[6] !== 'glass' && inside(g, q)));
  return { parts: parts.filter((p) => !free.includes(p)), panes: [...panes, ...free] };
}

// The solid cabin shows a windscreen and a rear window where the opened one has them (a thin end beside a side
// window): the side window's glass drawn on through that end, standing out of it as it stands out of the sides. Else
// the traffic's cars looked windowless until one was got into.
function closed(model: readonly Part[]): Part[] {
  return model.map((g) => {
    const q = model.find((q) => wraps(g, q));
    if (!q) return g;
    const q0 = q[5] - q[2] / 2, q1 = q[5] + q[2] / 2, out = (g[0] - q[0]) / 2;
    // (an end with a window of its own keeps it)
    const bare = (face: number) => !model.some((e) => e !== g && e[6] === 'glass' && e[2] < END && Math.abs(e[5] - face) < e[2]);
    let a = g[5] - g[2] / 2, b = g[5] + g[2] / 2;
    if (a > q0 && a - q0 < END && bare(q0)) a = q0 - out;
    if (q1 > b && q1 - b < END && bare(q1)) b = q1 + out;
    return [g[0], g[1], b - a, g[3], g[4], (a + b) / 2, g[6]];
  });
}

// a pane without its top and bottom, its sides PANE_IN m inside its box: they lie on the sill and the lintel that the
// opening leaves, on the walls of a hollowed end and beside them, and a see-through face at the same depth as a solid
// one flickers (BoxGeometry's faces: +x, -x, +y, -y, +z, -z, six indices each)
const PANE_IN = 0.005;
function paneBox([w, h, l, x, y, z]: Part) {
  const g = box(w - 2 * PANE_IN, h, l - 2 * PANE_IN, x, y, z), i = g.index!.array;
  return g.setIndex([...i.slice(0, 12), ...i.slice(24, 36)]);
}

/** a vehicle type's meshes at a level (near: its finer look, view/near-cars.ts, where it has one), closed (the
 * traffic's) or opened (a player in it), n instances */
export function typeMeshes(id: VehicleId, level: 'near' | 'far', open: true, n: number, mats: VehicleMats): OpenMeshes;
export function typeMeshes(id: VehicleId, level: 'near' | 'far', open: boolean, n: number, mats: VehicleMats): VehicleMeshes;
export function typeMeshes(id: VehicleId, level: 'near' | 'far', open: boolean, n: number, mats: VehicleMats): VehicleMeshes | OpenMeshes {
  const fine = level === 'near' ? NEAR_LOOKS[id] : undefined;
  if (fine) {
    const g = fine(open), V = instancedVehicle(g, n, mats);
    if (!open) return V;
    const window = instanced(g.pane, mats.pane, n);
    window.instanceMatrix = V.body.instanceMatrix;
    return { ...V, pane: window };
  }
  const t = VEHICLES[id];
  if (!open) return vehicleMeshes(closed(t.model), n, mats);
  // (open: a player sits in it, or it is out of the traffic; its rider of the traffic's is not)
  const { parts, panes } = opened(t.model.filter((p) => !t.rider?.includes(p)));
  const glass = panes.length ? merge(...panes.map(paneBox)) : new THREE.BufferGeometry();
  const V = vehicleMeshes(parts, n, mats), window = instanced(glass, mats.pane, n);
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
  /** the types with a finer look near the camera (view/near-cars.ts), closed and opened, and the gap between it and
   * the boxes (view/near-far.ts) */
  readonly near: Partial<Record<VehicleId, { closed: VehicleMeshes; open: OpenMeshes; gap: number }>> = {};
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
      if (NEAR_LOOKS[id]) this.near[id] = { closed: typeMeshes(id, 'near', false, NEAR_CARS, mats), open: typeMeshes(id, 'near', true, OPEN_CARS, mats), gap: gapOf(id) };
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
      if (N) this.group.add(N.closed.body, N.closed.dark, N.closed.head, N.closed.tail, N.open.body, N.open.dark, N.open.head, N.open.tail, N.open.pane);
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
