import * as THREE from 'three';
import type { SimClient } from '../../client/sim-client';
import type { Pose } from '../../sim/contract/pose';
import type { WeaponId } from '../../sim/contract/ids';
import { weaponById } from '../../sim/weapons';
import { WEAPON_VIEWS } from './index';
import type { FireSign, PoseOf, WeaponEvent, WeaponView } from './weapon-view';
import { MuzzleFlashes } from './muzzle-flash';
import { aimDir } from '../../sim/weapons/weapon';
import { sound } from '../sound';

// The gun in the page's player's hand is drawn low and right of the eyes, small, so its flash and tracers neither
// blind nor hide the crosshair; a weapon without a muzzle is seen to fire from AHEAD before the hand.
const RIGHT = 0.22, DOWN = 0.2, AHEAD = 0.6;
const HELD_SCALE = 0.55, HAND_AHEAD = 0.25;
// the kick of a shot (m back, rad up), gone at RECOIL_BACK per s
const KICK_BACK = 0.05, KICK_UP = 0.12, RECOIL_BACK = 14;
// swimming on (m/s across, faster than the float's drift): the gun dips and sways with the strokes (STROKE per s),
// eased in and out at STROKE_EASE per s
const SWIM_MOVING = 0.5, STROKE = 0.9, STROKE_EASE = 4;
// the gun in a figure's hand (view/avatars.ts Figure hand), set back so its pistol grip, not its middle, is in the fist
const GRIP = new THREE.Vector3(0, 0.1, -0.1);
// where a player's hands are held without a gun in them: m below the eyes, above the feet
const HAND_BELOW_EYE = 0.5, HAND_ABOVE_FEET = 1.1;

/** another player on foot as drawn (view/life.ts avatarsDrawn): arm, the slot in their hand; hand, their figure's
 * grip (none: not drawn as a figure, no gun) */
export interface ArmedAvatar { player: string; pose: Readonly<Pose>; arm?: WeaponId; hand?: THREE.Object3D }

/** the weapons' events drawn by their packages' views, the page's own trigger at once, the gun in the page's player's
 * hand and in the others' */
export class WeaponsView {
  private readonly views = new Map<WeaponId, WeaponView>();
  // every weapon's flash: the one place a muzzle flash is drawn
  private readonly flashes = new MuzzleFlashes();
  private seen: number;
  // where the page's player last fired from (null: not yet, in this view)
  private muzzle: { weapon: WeaponId; point: THREE.Vector3 } | null = null;
  // the gun in the hand: drawn over the frame with a camera of its own (never in the walls, nor smeared by the TAA)
  private readonly heldScene = new THREE.Scene();
  private readonly heldCamera = new THREE.PerspectiveCamera(65, 1, 0.01, 10);
  private readonly hand = new THREE.Group();
  private readonly held = new Map<WeaponId, THREE.Object3D>();
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.6);
  private readonly sky = new THREE.HemisphereLight(0xdde8ff, 0x605848, 1.2);
  private kick = 0;
  // how far into the swimming strokes (0 none, 1 full), where in a stroke (rad); the eye's last place (its speed)
  private stroke = 0;
  private strokeAt = 0;
  private readonly lastEye = new THREE.Vector3(NaN, 0, 0);
  // the others' guns, by player, each in its figure's hand
  private readonly carried = new Map<string, { weapon: WeaponId; obj: THREE.Object3D }>();

  constructor(scene: THREE.Scene, private readonly client: SimClient) {
    scene.add(this.flashes.group);
    for (const make of WEAPON_VIEWS) { const v = make(); this.views.set(v.id, v); scene.add(v.group); }
    this.seen = client.tick;
    this.hand.position.set(RIGHT, -DOWN, -HAND_AHEAD);
    this.hand.rotation.y = Math.PI;
    this.hand.scale.setScalar(HELD_SCALE);
    this.sun.position.set(0.4, 1, 0.6);
    this.heldScene.add(this.hand, this.sun, this.sky);
  }

  /** where the vehicles are drawn (main.ts): what rides on one (a charge stuck to it) is drawn with it */
  set poseOf(f: PoseOf) { for (const v of this.views.values()) v.ride?.(f); }

  /** how far (m) the page's own last hit shakes the eyes now */
  get punch() {
    let p = 0;
    for (const v of this.views.values()) p = Math.max(p, v.punch ?? 0);
    return p;
  }

  /** the page's player fired weapon, looking as camera does */
  fired(weapon: WeaponId, camera: THREE.Camera) {
    const v = this.views.get(weapon), sign = v?.fire;
    if (!v || !sign || (!v.fired && v.recoil === undefined && !('muzzle' in sign))) return;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const point = this.ownMuzzle('muzzle' in sign && v.model ? sign.muzzle : [0, 0, (AHEAD - HAND_AHEAD) / HELD_SCALE], camera);
    this.muzzle = { weapon, point };
    v.fired?.(point.clone(), dir);
    if ('muzzle' in sign) this.flashes.flash(weapon, sign.flash, point, dir, true);
    this.kick = v.recoil ?? 1;
  }

  // where point m of the model in the page's player's hand (the hand's frame) is seen: the point of the world camera
  // looks at on the screen where the held gun's camera draws it, as far from the eyes
  private ownMuzzle(m: readonly [number, number, number], camera: THREE.Camera) {
    const p = new THREE.Vector3(RIGHT - HELD_SCALE * m[0], -DOWN + HELD_SCALE * m[1], -HAND_AHEAD - HELD_SCALE * m[2]);
    const fov = (camera as THREE.PerspectiveCamera).fov;
    if (fov) p.multiply(new THREE.Vector3(1, 1, 0).multiplyScalar(Math.tan(fov * Math.PI / 360) / Math.tan(this.heldCamera.fov * Math.PI / 360)).setZ(1));
    return camera.localToWorld(p);
  }

  /** the gunners' guns as drawn (view/mount-guns.ts): a mount's flash at the muzzle of its gun, along its barrel */
  guns: { muzzleOf(player: string, at: THREE.Vector3, dir: THREE.Vector3): boolean } | null = null;

  /** Flash from the mount as drawn while its shot is on the way to the host: at the muzzle of its gun as drawn, else
   * at the mount (at) along dir */
  firedFromMount(weapon: WeaponId, at: THREE.Vector3Like, dir: THREE.Vector3Like) {
    const v = this.views.get(weapon), a = new THREE.Vector3().copy(at), d = new THREE.Vector3().copy(dir), me = this.client.player;
    if (me !== null) this.guns?.muzzleOf(me, a, d);
    v?.fired?.(a.clone(), d.clone(), true);
    if (v && 'muzzle' in v.fire) this.flashes.flash(weapon, v.fire.flash, a, d, true, true);
  }

  // another's fire seen: its flash at the muzzle of the gun in their figure's hand (none drawn: before their eyes), a
  // mount's at the muzzle of its gun as drawn, along its barrel (none drawn: at the mount); where their shot is drawn
  // from (undefined: as the host has it)
  private theirFire(e: WeaponEvent, sign: FireSign) {
    if (!('muzzle' in sign)) return undefined;
    const dir = new THREE.Vector3();
    if (e.kind === 'shot') dir.set(e.to.x - e.at.x, e.to.y - e.at.y, e.to.z - e.at.z);
    else if (e.kind === 'volley') dir.copy(aimDir(e.h, e.pitch));
    else if (e.kind === 'launch') dir.copy(e.v);
    else return undefined;
    if (dir.lengthSq() < 1e-12) dir.set(0, 0, 1);
    dir.normalize();
    const mounted = 'mounted' in e && !!e.mounted, c = this.carried.get(e.player);
    const inHand = !mounted && c?.weapon === e.weapon && !!c.obj.parent;
    let at = new THREE.Vector3();
    const onGun = mounted && !!this.guns?.muzzleOf(e.player, at, dir);
    if (inHand) { c.obj.updateWorldMatrix(true, false); at = c.obj.localToWorld(new THREE.Vector3(...sign.muzzle)); }
    else if (!onGun) at.copy(e.at).addScaledVector(dir, mounted ? 0 : AHEAD);
    this.flashes.flash(e.weapon, sign.flash, at, dir, false, mounted);
    return inHand || onGun ? at : undefined;
  }

  /** the frame's events and effects; avatars: the others on foot as drawn, each given the gun in their hand; eye:
   * where the frame is seen from */
  update(dt: number, avatars: readonly ArmedAvatar[], eye: THREE.Vector3, swimming: boolean, held?: { weapon: WeaponId | null; camera: THREE.Camera }) {
    const C = this.client;
    for (const e of C.eventsSince(this.seen)) {
      if (!('weapon' in e)) continue;
      sound.weapon(e);
      let own = e.player === C.player;
      const footFire = e.kind === 'volley' || ((e.kind === 'shot' || e.kind === 'launch') && !e.mounted);
      const w = own && footFire ? weaponById(e.weapon) : null;
      if (own && w?.cycle) {
        // Show recoil only for an accepted shot of a weapon cycling between shots (its command may come early).
        if (held?.weapon === e.weapon) this.fired(e.weapon, held.camera);
        else own = false;
      }
      const v = this.views.get(e.weapon), firing = e.kind === 'shot' || e.kind === 'volley' || (e.kind === 'launch' && !e.bounce);
      const muzzle = own ? (footFire && this.muzzle?.weapon === e.weapon ? this.muzzle.point : undefined) : v && firing ? this.theirFire(e, v.fire) : undefined;
      // Projectiles and volleys reconstruct their path from the authoritative origin.
      const drawn = muzzle && e.kind === 'shot' ? { ...e, at: muzzle.clone() } as WeaponEvent : e;
      v?.event(drawn, own, muzzle);
    }
    this.seen = C.tick;
    this.flashes.update(dt, eye);
    for (const v of this.views.values()) v.update(dt, eye);
    this.kick *= Math.exp(-RECOIL_BACK * dt);
    const across = dt > 0 ? Math.hypot(eye.x - this.lastEye.x, eye.z - this.lastEye.z) / dt : 0;
    this.lastEye.copy(eye);
    this.stroke += ((swimming && across > SWIM_MOVING ? 1 : 0) - this.stroke) * (1 - Math.exp(-STROKE_EASE * dt));
    this.strokeAt = (this.strokeAt + 2 * Math.PI * STROKE * dt) % (2 * Math.PI);
    this.carry(avatars);
    // (the page's own hands: the gun before the eyes, else below them)
    const handOf = (player: string, m: readonly [number, number, number]) => {
      if (player === C.player) return held?.weapon && held.weapon === this.handing ? this.ownMuzzle(m, held.camera) : eye.clone().setY(eye.y - HAND_BELOW_EYE);
      const c = this.carried.get(player), a = avatars.find((x) => x.player === player);
      if (c?.weapon === this.handing && c.obj.parent) { c.obj.updateWorldMatrix(true, false); return c.obj.localToWorld(new THREE.Vector3(...m)); }
      return a ? new THREE.Vector3(a.pose.x, a.pose.y + HAND_ABOVE_FEET, a.pose.z) : null;
    };
    for (const v of this.views.values()) if (v.hands) { this.handing = v.id; v.hands(C, handOf); }
  }
  // the weapon whose hands are asked for
  private handing: WeaponId | null = null;

  private carry(avatars: readonly ArmedAvatar[]) {
    const here = new Set<string>();
    for (const a of avatars) {
      const v = a.arm === undefined ? undefined : this.views.get(a.arm);
      if (!v?.model || !a.hand) continue;
      here.add(a.player);
      let c = this.carried.get(a.player);
      if (c?.weapon !== v.id) {
        c?.obj.removeFromParent();
        const obj = v.model();
        obj.position.copy(GRIP);
        this.carried.set(a.player, c = { weapon: v.id, obj });
      }
      if (c.obj.parent !== a.hand) a.hand.add(c.obj);
      v.pose?.(a.player, c.obj, false);
    }
    for (const [p, c] of this.carried) if (!here.has(p)) { c.obj.removeFromParent(); this.carried.delete(p); }
  }

  /** after the frame is drawn: the weapon in the page's player's hand over it (null: none); mounted: the weapon of the
   * mount they look from, drawn only if it is held there */
  drawHeld(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, weapon: WeaponId | null, night: number, mounted = false) {
    const v = weapon ? this.views.get(weapon) : undefined;
    if (!v?.model || (mounted && !v.handAtMount)) return;
    let m = this.held.get(v.id);
    if (!m) this.held.set(v.id, m = v.model());
    for (const o of this.hand.children) if (o !== m) this.hand.remove(o);
    if (m.parent !== this.hand) this.hand.add(m);
    const st = this.stroke, w = Math.sin(this.strokeAt);
    m.position.set(0.06 * st * w, -st * (0.1 + 0.04 * Math.cos(2 * this.strokeAt)), -KICK_BACK * this.kick);
    m.rotation.set(0.3 * st - KICK_UP * this.kick, 0, 0.3 * st * w);
    if (this.client.player) v.pose?.(this.client.player, m, true);
    const light = 1 - 0.75 * night;
    this.sun.intensity = 1.6 * light; this.sky.intensity = 1.2 * light;
    const H = this.heldCamera;
    // (its own field of view: aiming narrows the world's, not the gun's size)
    if (H.aspect !== camera.aspect) { H.aspect = camera.aspect; H.updateProjectionMatrix(); }
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.clearDepth();
    renderer.render(this.heldScene, H);
    renderer.autoClear = auto;
  }
}
