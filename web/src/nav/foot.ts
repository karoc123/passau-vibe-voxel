import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { clamp } from '../util';
import type { World } from '../core/world';
import type { Glide } from './glide';
import type { MoveKeys } from './move-keys';
import { EYE } from '../sim/figure';
import { backOff } from './spots';
import { roofUnder, type Solid } from '../sim/solids';
import { HEAD, stride } from '../sim/walk';
import { HOOK, hookAim, hookFeet, holdAt, type HookHold } from '../sim/hook';
import { Walker } from '../sim/walker';
import { WALK_BOUNDS } from '../sim/walk-bounds';

/** the field of view on foot (degrees), without a scope */
export const WALK_FOV = 65;
// the pace (m/s, the walker's own measure) walking and running; injured, the run at RUN_INJURED of it; crouching, either
// at CROUCHED of it and the eyes CROUCH_DOWN m lower; down, a crawl at the host's bound (WALK_BOUNDS.crawl.speed), the eyes
// CRAWL_EYES m over the ground
const WALK = 6, RUN = 20, RUN_INJURED = 0.85, CROUCHED = 0.55, CROUCH_DOWN = 0.35, CRAWL_EYES = 0.4;

/** the keys on foot: W/S forward and back, A/D a step sideways (right +1), the arrows left and right turn (the mouse
 * turns too, but a keyboard alone still can) */
export const footKeys = (K: MoveKeys) => ({ go: K.axis('f', 'b'), side: K.axis('sr', 'sl'), turn: K.axis('tr', 'tl') });

/** the left touch stick on foot: [forward, right] in -1..1 */
export type Stick = [number, number] | null;

// On foot (nav.ts mode walk): the player's walker (its body the host's NPCs have too) with the camera at the eyes,
// the keys and the stick turned into its stride. Nav feeds the input.
export class Foot extends Walker<THREE.Vector3> {
  pitch = 0;
  /** crouching (C toggles, Ctrl held, the touch button): slower, lower, seen by the crowd's enemies only near */
  crouching = false;
  /** where the hook holds while its line is out (Walker.hook is where the feet are reeled to) */
  anchor: { x: number; y: number; z: number } | null = null;
  // the vehicle the line holds and where on it (null: the voxels)
  private hold: HookHold | null = null;
  get hookHold() { return this.hold; }

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly controls: OrbitControls,
    private readonly keys: MoveKeys, private readonly glide: Glide, world: () => World | null,
    private readonly solids: (near: { x: number; z: number }, r?: number) => readonly Solid[]) {
    super(new THREE.Vector3(), world);
  }

  look(dyaw: number, dpitch: number) {
    this.yaw += dyaw;
    this.pitch = clamp(this.pitch + dpitch, -1.4, 1.45);
  }

  /** the grappling hook fired from the eyes at what is looked at: a voxel or a vehicle within its range holds it and
   * the walk reels there (a vehicle: onto its roof, following it). With the line out: onto a new point, or let go
   * (nothing aimed at, or the point held again). Fired at nothing with no line out: the way it flies out and comes
   * back (drawn only), else null */
  hookShot(w: World) {
    const c = Math.cos(this.pitch), dir = { x: Math.sin(this.yaw) * c, y: Math.sin(this.pitch), z: Math.cos(this.yaw) * c };
    const solids = this.solids(this.pos, HOOK.range), hit = hookAim(w, solids, this.pos, dir), A = this.hook && this.anchor;
    if (!hit || (A && Math.hypot(hit.at.x - A.x, hit.at.y - A.y, hit.at.z - A.z) < HOOK.min)) {
      const out = !!this.hook;
      this.unhook();
      return out || hit ? null : dir;
    }
    this.anchor = hit.at;
    this.hold = hit.hold;
    this.hookTo(hit.hold ? holdAt(solids, hit.hold)!.feet : hookFeet(w, hit.at, dir, HEAD));
    return null;
  }

  // the line on a vehicle: its hold and the place on its roof put where the vehicle is now (gone from sight: let
  // go). The vehicle, while the line holds it
  private followHold() {
    if (!this.hook || !this.hold) return null;
    const at = holdAt(this.solids(this.pos, HOOK.range + HOOK.slack), this.hold);
    if (!at) { this.unhook(); return null; }
    this.anchor = at.anchor;
    this.hookMoved(at.feet);
    return at.solid;
  }

  // down at t (exact: there; else the street spot, backed off a wall), facing f, the nose up by pitch
  setAt(w: World, t: THREE.Vector3, spot: [number, number], exact: boolean | undefined, f: THREE.Vector3, pitch: number) {
    this.yaw = Math.atan2(f.x, f.z);
    this.pitch = pitch;
    this.vy = 0;
    this.on = null;
    this.carry.x = this.carry.z = 0;
    this.hook = null;
    if (exact) {
      this.pos.set(t.x, 0, t.z);
      this.feet = w.support(t.x, t.z, t.y + 1.5);
    } else {
      this.feet = w.groundAt(spot[0], spot[1]);
      const b = backOff(w, this.pos.set(spot[0] + 0.5, 0, spot[1] + 0.5), this.feet, f);
      this.pos.set(b.x, 0, b.z);
      this.feet = b.feet;
    }
    this.pos.y = this.feet + EYE;
  }

  /** falling from the feet at (x, y, z) with velocity v, facing yaw (out of a craft in the air) */
  override fallAt(at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, yaw: number) {
    super.fallAt(at, v, yaw);
    this.pitch = -0.3;
  }

  // the arrows turn, W/S walk, A/D step sideways (Shift runs, not crouching), else the stick; injured: the
  // run slower; down: a crawl
  updateWalk(dt: number, stick: Stick, injured = false, down = false, fov = WALK_FOV) {
    const K = this.keys, { go, side, turn } = footKeys(K);
    if (turn) this.look(-turn * (K.shift ? 2.6 : 1.8) * dt, 0);
    const held = this.followHold(), run = K.shift && !this.crouching;
    const pace = down ? WALK_BOUNDS.crawl.speed : (run ? RUN * (injured ? RUN_INJURED : 1) : WALK) * (this.crouching ? CROUCHED : 1);
    this.move(dt, this.solids(this.pos), pace, (yaw, pace) => {
      if (go || side) return stride(yaw, go, side, pace);
      if (!stick) return null;
      const [f, r] = stick;
      return { x: (Math.sin(yaw) * f - Math.cos(yaw) * r) * pace, z: (Math.cos(yaw) * f + Math.sin(yaw) * r) * pace };
    });
    // (reeled onto its roof and let go there: on it from this frame, or the vehicle drives on from under the feet
    // before the walk has found what it stands on)
    if (held && !this.hook && roofUnder([held], this.pos.x, this.pos.z, this.feet + 0.02)) this.on = held;
    if (down && !this.swimming) this.pos.y = this.feet + CRAWL_EYES;
    else if (this.crouching) this.pos.y -= CROUCH_DOWN;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw + Math.PI, 0, 'YXZ'));
    this.glide.place(this.pos, q, fov, false, dt);
    const look = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    this.controls.target.copy(this.camera.position).addScaledVector(look, 10);
  }
}
