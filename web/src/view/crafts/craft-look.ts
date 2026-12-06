import * as THREE from 'three';
import type { CraftView } from '../../client/sim-client';
import type { CraftFamilies, CraftType } from '../../sim/contract/ids';
import type { CoreOf } from '../../sim/crafts';
import type { Mount } from '../../sim/seat-spec';
import type { Vec3 } from '../../core/vec';

// A craft type's look is a package of its own (view/crafts/<type>/, listed once in index.ts): its model and what
// moves on it. The same draw runs for the craft the local player flies (its shell), another player's and one left in
// the world (crafts-view.ts), so a rotor or a fan that turns is the package's business alone.

/** what a frame gives every look: s since the last, between the world's last two ticks (alpha), 0 day .. 1 night, ms */
/** mount: the one on this craft the page's player looks out from (a look leaves out what is in front of their eyes) */
export interface CraftFrame { dt: number; alpha: number; night: number; now: number; mount?: Mount }

export interface CraftLook<K extends CraftType = CraftType> {
  /** what the look adds to the scene (hidden until drawn) */
  readonly group: THREE.Object3D;
  /** what is placed where the craft is, when that is not the group (which then stays at the origin) */
  readonly anchor?: THREE.Object3D;
  /** placed where the craft is drawn this frame and animated from its state (its pilot, its core), shown */
  draw(c: CraftView<CoreOf<K>>, f: CraftFrame): void;
  /** Draw the local pilot’s shot on the craft before the host’s tracer arrives. */
  readonly fired?: () => void;
  /** out of sight (left by its shell, or gone): what trails behind it let go of */
  hide(): void;
}

/** the icon of the health bar of the vehicle the player is in */
type CraftIcon = 'boat' | 'plane' | 'helicopter' | 'gun' | 'pack' | 'wing' | 'board';
/** a shell's help: its keys ('key what · key what'), what the thumbs do */
export type CraftHelp = readonly [keys: string, touch: string];
/** a plane's chase camera: back and up from it, how far ahead it looks (m), how fast it follows its path and its roll
 * (/s), its field of view at a speed (m/s) */
export interface PlaneChase { back: number; up: number; look: number; lag: number; rollLag: number; fov: (v: number) => number }
/** a special craft's: back and up from it, at what it looks (m over the model's origin); the feet `drop` m under the
 * motion's point (the paraglider's is the pilot's middle) */
interface SpecialChase { back: number; up: number; look: number; drop: number }
// what a family's shell asks of each of its crafts besides its look (a boat's and the drone's shells have their own)
interface FamilyShow {
  boat: unknown; drone: unknown; stand: unknown;
  plane: { help: CraftHelp; chase: PlaneChase };
  /** group: the garage's it is offered in (none: the air's) */
  special: { help: CraftHelp; chase: SpecialChase; group?: 'Road' };
}

/** what a craft is to the page: a new look of it, what the menu, the panel and the bar call it, its bar's icon, and
 * what its family's shell asks; its turning guns */
export type CraftShow<K extends CraftType> = { look: () => CraftLook<K>; name: string; icon: CraftIcon;
  /** its guns at passengers' seats, drawn turned with their gunners' aim (none: it has none, or none to be seen) */
  guns?: readonly GunLook[] } & FamilyShow[CraftFamilies[K]];

/** a box of colour hex, w x h x l round x, y, z (turned rx about x, then rz about z), vertex-coloured to be merged */
export function box(w: number, h: number, l: number, x: number, y: number, z: number, hex: number, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, l);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

const basis = new THREE.Matrix4(), left = new THREE.Vector3();
/** a model (nose +z, up +y, left +x) at p, its nose along fwd and its up along up (unit, across each other) */
export function orient(g: THREE.Object3D, p: THREE.Vector3Like, fwd: THREE.Vector3, up: THREE.Vector3) {
  g.position.copy(p);
  g.quaternion.setFromRotationMatrix(basis.makeBasis(left.crossVectors(up, fwd), up, fwd));
}

/** separate box meshes of one material per colour, for a model whose parts move apart (rotors, vanes) */
export function parts() {
  const unit = new THREE.BoxGeometry(), materials = new Map<number, THREE.MeshStandardMaterial>();
  return (parent: THREE.Object3D, color: number, size: [number, number, number], x: number, y: number, z: number) => {
    let material = materials.get(color);
    if (!material) { material = new THREE.MeshStandardMaterial({ color, roughness: 0.8 }); materials.set(color, material); }
    const mesh = new THREE.Mesh(unit, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(...size);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
}
export type Part = ReturnType<typeof parts>;

/** the gun at a passenger's seat as drawn: its parts in two frames, both with the barrel level and straight ahead (+z)
 * before it is turned. turn turns about the vehicle's up through pivot (the look's frame, m as drawn) by the mount's
 * middle plus its aim's yaw; lift, at trunnion from the pivot, lifts by the aim's pitch; the muzzle is the barrel's
 * end in lift's frame */
export interface GunLook {
  readonly seat: number;
  readonly pivot: Vec3;
  readonly trunnion: Vec3;
  readonly muzzle: Vec3;
  build(part: Part, turn: THREE.Object3D, lift: THREE.Object3D, rod: Rod): void;
}

/** a round bar of colour hex, radius r, from z0 to z1 along z at (x, y) of parent */
export type Rod = (parent: THREE.Object3D, hex: number, r: number, x: number, y: number, z0: number, z1: number) => THREE.Mesh;

/** a spinning part's angle: its rate follows target (rad/s) at response /s, so it spins up and runs down */
export class Spin {
  angle = 0;
  rate = 0;
  step(target: number, response: number, dt: number) {
    this.rate += (target - this.rate) * (1 - Math.exp(-response * dt));
    this.angle = (this.angle + this.rate * dt) % (2 * Math.PI);
    return this.angle;
  }
}

/** a pose as the special crafts draw it: heading, pitch (+ nose up), bank (+ the right side down) */
export function placeYXZ(g: THREE.Object3D, m: { x: number; y: number; z: number; h: number; pitch: number; bank: number }, drop = 0) {
  g.position.set(m.x, m.y - drop, m.z);
  g.rotation.set(-m.pitch, m.h, m.bank, 'YXZ');
}
