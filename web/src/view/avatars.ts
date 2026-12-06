import * as THREE from 'three';
import type { AvatarState } from '../sim/contract/snapshot';
import type { Pose, RoadPose } from '../sim/contract/pose';
import { STEP } from '../sim/road-net';
import { CHEST, FIGURE_SCALE as S, FIGURE_TOP } from '../sim/figure';
import { FLOAT } from '../sim/swim';
import { weaponById } from '../sim/weapons';
import type { WeaponId } from '../sim/contract/ids';
import { ARM, flinch, GEO, HIP, HIT_RED, LABEL_UP, LEAN, RUN, SHOULDER, STEP_M, STEP_V, swingAt, V_MAX, V_S, WALK, WING_ARMS, WING_LEGS, type Struck } from './figure-frame';
import { Blood } from './blood';
import { CrowdView } from './enemies/crowd-view';
import { ENEMY_LOOKS } from './enemies';
import type { EnemyLook } from './enemies/look';

// The other players on foot, each a figure of its own (owner: on foot always an avatar of its own, never one of the
// crowd): limbs that swing with its speed and an outfit by player, so two players are told apart and neither is
// taken for the street life. Kept out of the crowd's instanced meshes: the crowd's caps and counts are the crowd's,
// and a player in a busy square is drawn all the same. A few players at most: one small group each, no instancing.

// m from the viewer within which a crowd's enemy casts a shadow
const SHADOW = 30;

/** where a player's figure is drawn (its feet, heading) and what it carries from frame to frame: its gait's phase,
 * its speed eased (input reaches the host unevenly: a tick without a step would stop the legs), its last frame drawn */
interface Drawn extends RoadPose, Struck { ph: number; v: number; frame: number; arm?: WeaponId; down?: boolean; crouch?: boolean; crowd?: EnemyLook; swim?: boolean; warn?: boolean }

/** an avatar's drawn pose d eased dt s towards where it is between its ticks (a tick its walker's input missed
 * stands still: this keeps it walking on) */
export function easeAvatar(d: Pose, to: Pose, dt: number) {
  const k = 1 - Math.exp(-dt * 10);
  d.x += (to.x - d.x) * k; d.y += (to.y - d.y) * k; d.z += (to.z - d.z) * k;
  d.h += Math.atan2(Math.sin(to.h - d.h), Math.cos(to.h - d.h)) * k;
  return d;
}

// Outfits: brighter shirts than the crowd's, each with its own trousers and hair; a cap on every other player. The
// host names its players p1, p2, ... (sim-server.ts): by that number the first ones present differ in shirt for sure
const SHIRTS = ['#ff4b3e', '#2f9bff', '#ffd23f', '#3fdc6b', '#c45bff', '#ff8a1f', '#19d3c5', '#ff5fa8'];
const TROUSERS = ['#1f2a44', '#3b3b3b', '#5a4632', '#2e4a2e', '#6b6f78'];
const HAIR = ['#2a1d14', '#6b4428', '#c9a25a', '#151515', '#8a3b1e'];
const SKIN = ['#e0b48f', '#c68e62', '#8d5a3b', '#f1c9a5'];
const hashOf = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
/** a player's outfit (colours as #rrggbb; cap: the cap's colour or none) */
interface Look { shirt: string; trousers: string; hair: string; skin: string; cap: string | null }
// (an NPC: the host names its avatar npc<id>; one of no kind looks a guard)
function lookOf(player: string): Look {
  if (player.startsWith('npc')) return ENEMY_LOOKS.guard;
  const m = /^p(\d+)$/.exec(player), n = m ? +m[1] : hashOf(player);
  return {
    shirt: SHIRTS[n % SHIRTS.length], trousers: TROUSERS[(n * 3) % TROUSERS.length], hair: HAIR[(n * 7 + 1) % HAIR.length],
    skin: SKIN[(n >>> 1) % SKIN.length], cap: n % 2 ? SHIRTS[(n + 3) % SHIRTS.length] : null,
  };
}

// a gun held: the right arm reaching ahead and down to its grip (AIM rad up from hanging), the left under its fore-end
const AIM = 1.2, AIM_LEFT = 1.0;
// crouching: the figure lowered (its own measure), bent forward and its legs forward (rad)
const CROUCH_DOWN = 0.3, CROUCH_LEAN = 0.35, CROUCH_LEGS = 0.7;

const SHOES = new THREE.MeshStandardMaterial({ color: '#202020', roughness: 0.9 });

/** one player's figure: limbs pivoting at the hips and shoulders; label: where a name hangs over it; hand: where its
 * gun is held */
class Figure {
  readonly group = new THREE.Group();
  /** over the head, turning with the figure: a name label added here hangs over the player */
  readonly label = new THREE.Group();
  readonly legs: [THREE.Group, THREE.Group];
  readonly arms: [THREE.Group, THREE.Group];
  readonly body = new THREE.Group();
  /** the right hand's grip, at the end of the right arm, kept level ahead whatever the arm does: a gun added here is
   * held, its barrel along +z */
  readonly hand = new THREE.Group();
  /** a double-bladed paddle held across in front of the chest (seated in a paddled craft only) */
  private readonly paddle = paddle();
  private readonly mats: THREE.MeshStandardMaterial[];

  constructor(readonly look: Look) {
    const mat = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
    const shirt = mat(look.shirt), trousers = mat(look.trousers), skin = mat(look.skin), hair = mat(look.hair), cap = look.cap ? mat(look.cap) : null;
    this.mats = [shirt, trousers, skin, hair, ...(cap ? [cap] : [])];
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = true; return o; };
    const limb = (x: number, y: number, parts: THREE.Mesh[]) => { const p = new THREE.Group(); p.position.set(x, y, 0); p.add(...parts); this.body.add(p); return p; };
    this.legs = [limb(0.1, HIP, [mesh(GEO.leg, trousers), mesh(GEO.shoe, SHOES)]), limb(-0.1, HIP, [mesh(GEO.leg, trousers), mesh(GEO.shoe, SHOES)])];
    this.arms = [limb(0.29, SHOULDER, [mesh(GEO.arm, shirt)]), limb(-0.29, SHOULDER, [mesh(GEO.arm, shirt)])];
    this.hand.position.y = -ARM;
    // (a gun is the world's size, not the figure's)
    this.hand.scale.setScalar(1 / S);
    this.arms[1].add(this.hand);
    this.body.add(mesh(GEO.torso, shirt), mesh(GEO.head, skin), cap ? mesh(GEO.cap, cap) : mesh(GEO.hair, hair));
    if (cap) this.body.add(mesh(GEO.peak, cap));
    this.body.add(this.paddle);
    this.body.scale.setScalar(S);
    this.label.position.y = FIGURE_TOP + LABEL_UP;
    this.group.add(this.body, this.label);
  }

  /** at d (eased speed d.v, gait phase d.ph, armed: d.arm a weapon, its last hit as of t ms), walking or swimming */
  pose(d: Drawn, swim: boolean, armed: boolean, down: boolean, t: number) {
    const G = this.group, B = this.body, [l, r] = this.legs, [al, ar] = this.arms, hit = flinch(d, d.h, t, SW.hit);
    for (const m of this.mats) m.emissive.copy(HIT_RED).multiplyScalar(0.6 * hit.k);
    al.rotation.z = ar.rotation.z = 0;
    if (down) { // on its back along its heading, the limbs splayed
      G.position.set(d.x, d.y + 0.15 * S, d.z);
      G.quaternion.setFromEuler(SW.e.set(-Math.PI / 2, d.h, 0, 'YXZ'));
      B.rotation.set(0, 0, 0);
      l.rotation.x = r.rotation.x = 0; l.rotation.z = 0.2; r.rotation.z = -0.2;
      al.rotation.x = ar.rotation.x = -2.6; al.rotation.z = 0;
      this.hand.rotation.x = -ar.rotation.x;
      return;
    }
    l.rotation.z = r.rotation.z = 0;
    if (swim) { // lying forward along its heading, the chest at the water's top, the arms in turn over the head, the legs kicking
      const q = G.quaternion.setFromEuler(SW.e.set(SWIM_TILT, d.h, 0, 'YXZ')), up = SW.v.set(0, 1, 0).applyQuaternion(q);
      G.position.set(d.x, d.y + FLOAT - 0.2 * S, d.z).addScaledVector(up, -HIP * S);
      B.rotation.set(0, 0, 0);
      al.rotation.x = -Math.PI + Math.sin(d.ph) * 1.2; ar.rotation.x = -Math.PI - Math.sin(d.ph) * 1.2;
      l.rotation.x = 0.25 * Math.sin(d.ph * 3); r.rotation.x = -l.rotation.x;
      this.hand.rotation.x = -ar.rotation.x;
      return;
    }
    const run = Math.min(1, Math.max(0, (d.v - WALK) / (RUN - WALK))), swing = swingAt(d.v), s = Math.sin(d.ph);
    // (crouching: lower, bent forward, the legs reaching ahead from the hips)
    const low = d.crouch ? 1 : 0;
    G.position.set(d.x, d.y + 0.04 * S * swing * Math.abs(s) - CROUCH_DOWN * S * low, d.z);
    G.rotation.set(0, d.h, 0);
    B.rotation.set(LEAN * run + CROUCH_LEAN * low + hit.x, 0, hit.z);
    l.rotation.x = swing * s - CROUCH_LEGS * low; r.rotation.x = -swing * s - CROUCH_LEGS * low;
    al.rotation.x = armed ? -AIM_LEFT : -0.8 * swing * s; ar.rotation.x = armed ? -AIM : 0.8 * swing * s;
    al.rotation.z = armed ? -0.35 : 0;
    this.hand.rotation.x = -ar.rotation.x;
  }

  /** seated at s: feet as if standing there, turned as q; the legs reaching forward legs rad from hanging, the hands on
   * the knees */
  sit(s: Seated) {
    for (const m of this.mats) m.emissive.setScalar(0);
    const G = this.group, [l, r] = this.legs, [al, ar] = this.arms;
    G.position.copy(s.at);
    G.quaternion.copy(s.q);
    this.body.rotation.set(0, 0, 0);
    // (pedalling: the legs swung in turn about their reach, a crank's turn a turn of the swing)
    const pedal = s.pedal === undefined ? 0 : PEDAL_SWING * Math.sin(s.pedal);
    l.rotation.x = -s.legs + pedal; r.rotation.x = -s.legs - pedal;
    // (in a wingsuit the arms and legs spread to its wings as far as they are spread)
    const w = s.spread ?? 0;
    l.rotation.z = WING_LEGS * w; r.rotation.z = -WING_LEGS * w;
    al.rotation.x = ar.rotation.x = -0.6 * (1 - w);
    al.rotation.z = WING_ARMS * w; ar.rotation.z = -WING_ARMS * w;
    this.paddle.visible = s.paddle !== undefined;
    if (s.paddle !== undefined) {
      // a stroke a side in turn: the shaft rolled so the one blade dips to the water, swept from ahead to aft as it
      // does, the arms reaching after it (the near-side hand forward and low on the catch)
      const roll = Math.sin(s.paddle), sweep = Math.cos(s.paddle);
      this.paddle.rotation.set(0, PADDLE_SWEEP * sweep, PADDLE_ROLL * roll, 'YXZ');
      al.rotation.x = -PADDLE_REACH - PADDLE_ARM * roll; ar.rotation.x = -PADDLE_REACH + PADDLE_ARM * roll;
      al.rotation.z = 0.25; ar.rotation.z = -0.25;
    }
    this.hand.rotation.x = -ar.rotation.x;
  }

  dispose() { for (const m of this.mats) m.dispose(); }
}

/** a player drawn sitting in a vehicle (sim/seats.ts): their feet's point as if standing (the hips HIP over it), the
 * vehicle's turn, the legs' reach forward (rad); pedal: the cranks' angle (rad) of one pedalling (a bicycle's rider);
 * spread: how far the limbs are spread to a wingsuit's wings (0..1); paddle: the stroke's phase (rad) of one
 * paddling (a kayak's) */
export interface Seated { player: string; at: THREE.Vector3; q: THREE.Quaternion; legs: number; pedal?: number; spread?: number; paddle?: number }
// rad: how far a pedalling leg swings either side of its seat's reach
const PEDAL_SWING = 0.45;
// the paddle: how far its shaft rolls (rad: a blade at the water from the figure's chest), sweeps round, the arms'
// reach forward and their swing with the stroke
const PADDLE_ROLL = 0.5, PADDLE_SWEEP = 0.45, PADDLE_REACH = 1.15, PADDLE_ARM = 0.3;
// (world metres, not the figure's: a paddle is a paddle's size whoever holds it)
let paddleGeo: ReturnType<typeof makePaddleGeo> | undefined;
const makePaddleGeo = () => ({
  shaft: new THREE.CylinderGeometry(0.016, 0.016, 2.2, 6).rotateZ(Math.PI / 2),
  blade: new THREE.BoxGeometry(0.42, 0.012, 0.16),
  shaftMat: new THREE.MeshStandardMaterial({ color: '#30363c', roughness: 0.6 }),
  bladeMat: new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.7 }),
});
function paddle() {
  const g = (paddleGeo ??= makePaddleGeo()), p = new THREE.Group(), shaft = new THREE.Mesh(g.shaft, g.shaftMat);
  shaft.castShadow = true;
  p.add(shaft);
  for (const sx of [-1, 1]) {
    // (the blades feathered a little against each other, as a real paddle's)
    const b = new THREE.Mesh(g.blade, g.bladeMat);
    b.position.x = sx * 1.12; b.rotation.x = sx * 0.4; b.castShadow = true;
    p.add(b);
  }
  // in front of the chest, a little under the shoulders (the figure's units, the paddle's own metres)
  p.position.set(0, SHOULDER - 0.22, 0.42);
  p.scale.setScalar(1 / S);
  p.visible = false;
  return p;
}
/** the hips' height over a figure's feet */
export const HIPS = HIP * S;
const SWIM_TILT = 1.3, SW = { e: new THREE.Euler(), v: new THREE.Vector3(), hit: { k: 0, x: 0, z: 0 } };


/** the other players on foot, a figure each by player at their avatar's pose, and those riding along, sitting in their
 * seats */
export class Avatars {
  readonly group = new THREE.Group();
  private readonly crowd = new CrowdView();
  private readonly frustum = new THREE.Frustum();
  private readonly viewProjection = new THREE.Matrix4();
  private readonly crowdBounds = new THREE.Sphere();
  private readonly figures = new Map<string, Figure>();
  private readonly drawnBy = new Map<number, Drawn & { player: string }>();
  private readonly blood = new Blood();
  private frame = 0;

  /** an avatar hit by a blow from at: flashing, flinching, bleeding at to (none: its chest) */
  struck(id: number, at: THREE.Vector3Like, to?: THREE.Vector3Like) {
    const d = this.drawnBy.get(id);
    if (!d) return;
    const x = d.x - at.x, z = d.z - at.z, l = Math.hypot(x, z) || 1;
    d.hitAt = performance.now();
    d.hx = x / l; d.hz = z / l;
    this.bleed(at, to ?? { x: d.x, y: d.y + CHEST, z: d.z });
  }

  /** a body bleeding at to, struck from at */
  bleed(at: THREE.Vector3Like, to: THREE.Vector3Like) {
    if (!this.blood.mesh.parent) this.group.add(this.blood.mesh);
    this.blood.burst(at, to);
  }

  /** the frame's drawing of avatars (all but me's and those of seated, the players in a vehicle), a (0..1) of the way
   * from their tick before to their tick; at: where an avatar is between its ticks (TrafficMirror avatarPose). The
   * avatars are drawn on the render clock, a tick or two behind who sits in which vehicle (the newest snapshot's): a
   * player got in is the vehicle only from its first frame, never a figure beside it too. sitting: the players in their
   * seats this frame (me among them when seen from outside: StreetLife decides) */
  update(avatars: readonly AvatarState[], me: string | null, seated: ReadonlySet<string>, a: number, dt: number, at: (av: AvatarState, a: number, out: Pose) => Pose,
    sitting: readonly Seated[] = []) {
    this.frame++;
    const to = { x: 0, y: 0, z: 0, h: 0 }, here = new Set<string>(), t = performance.now();
    for (const s of sitting) {
      if (here.has(s.player)) continue;
      this.figureOf(s.player).sit(s);
      here.add(s.player);
    }
    for (const av of avatars) {
      if (av.player === me || seated.has(av.player)) continue;
      at(av, a, to);
      let d = this.drawnBy.get(av.id);
      if (!d || d.player !== av.player || Math.hypot(d.x - to.x, d.z - to.z) > 6) {
        d = { ...to, pitch: 0, roll: 0, ph: 0, v: 0, frame: this.frame, player: av.player };
        this.drawnBy.set(av.id, d);
      }
      d.frame = this.frame;
      // (lying down: nothing in hand, the gun not drawn in it either)
      d.arm = av.pose.down ? undefined : av.pose.arm;
      d.down = av.pose.down;
      d.crouch = av.pose.crouch;
      easeAvatar(d, to, dt);
      const p = av.pose, q = av.prev, step = Math.hypot(p.x - q.x, p.z - q.z) / STEP;
      d.v += ((p.moving && step < V_MAX ? step : 0) - d.v) * (1 - Math.exp(-dt / V_S));
      d.ph += dt * (av.pose.swim ? (p.moving ? 5 : 2) : 2 * Math.PI * d.v / (2 * (STEP_M + STEP_V * d.v)));
      const look = p.enemy && ENEMY_LOOKS[p.enemy];
      d.crowd = look && look.crowd ? look : undefined;
      if (d.crowd) {
        d.swim = p.swim;
        d.warn = p.warn;
      } else {
        this.figureOf(av.player).pose(d, !!p.swim, d.arm !== undefined && !!weaponById(d.arm), !!p.down, t);
        here.add(av.player);
      }
    }
    this.blood.update(dt);
    for (const [id, d] of this.drawnBy) if (d.frame !== this.frame) this.drawnBy.delete(id);
    for (const [player, f] of this.figures) if (!here.has(player)) { this.group.remove(f.group); f.dispose(); this.figures.delete(player); }
  }

  // The camera is placed after the poses. Keep the poses for hits and collision, even when no instance is needed.
  drawCrowd(camera: THREE.Camera) {
    const C = this.crowd;
    if (!this.drawnBy.size && !C.group.parent) return;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const bounds = this.crowdBounds, V = camera.position, t = performance.now();
    C.begin();
    for (const d of this.drawnBy.values()) {
      const look = d.crowd;
      if (!look) continue;
      const shadow = (d.x - V.x) ** 2 + (d.z - V.z) ** 2 < SHADOW * SHADOW;
      if (!shadow) {
        // Bound the arms even in a windup, and the whole figure lying down or swimming.
        bounds.center.set(d.x, d.y, d.z);
        bounds.radius = (SHOULDER + ARM) * S * look.scale + 0.4;
        if (!this.frustum.intersectsSphere(bounds)) continue;
      }
      if (!C.group.parent) this.group.add(C.group);
      C.push(d, look, !!d.swim, !!d.down, !!d.warn, shadow, t);
    }
    C.end();
  }

  private figureOf(player: string) {
    let f = this.figures.get(player);
    if (!f) { f = new Figure(lookOf(player)); this.figures.set(player, f); this.group.add(f.group); }
    return f;
  }

  /** player's figure drawn this frame (its label: where a name hangs over it; its hand: where a gun is held), or
   * undefined */
  figure(player: string): Figure | undefined { return this.figures.get(player); }

  /** where the other players on foot are drawn this frame (by player; arm: the slot in their hand; hand: their figure's
   * grip) */
  drawn(): { player: string; pose: Readonly<Drawn>; arm?: WeaponId; hand?: THREE.Object3D; enemy?: boolean }[] {
    return [...this.drawnBy.values()].map((d) => ({ player: d.player, pose: d, arm: d.arm, hand: this.figures.get(d.player)?.hand, enemy: !!d.crowd }));
  }
}
