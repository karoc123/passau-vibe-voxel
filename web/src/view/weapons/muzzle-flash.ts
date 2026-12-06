import * as THREE from 'three';
import type { WeaponId } from '../../sim/contract/ids';

/** what shows at a muzzle when its weapon fires: fire (a powder flash: the guns), blast (a big flash and a puff of
 * smoke: the launcher), flare (a red flash and smoke: the flare gun), puff (a little dust: the crossbow's string), spray
 * (a burst of mist: a water jet) */
export type FlashKind = 'fire' | 'blast' | 'flare' | 'puff' | 'spray';

// per kind: its glow's colour (none: no glow) and radius (m), its puff's colour, start and growth (m, m/s), how long
// each shows (s; another's held longer: the own would blind)
interface Look { glow?: number; r: number; puff?: number; puffR: number; grow: number; puffS: number }
const LOOKS: Record<FlashKind, Look> = {
  fire: { glow: 0xffe8a0, r: 0.14, puffR: 0, grow: 0, puffS: 0 },
  blast: { glow: 0xffb050, r: 0.24, puff: 0xd8d0c0, puffR: 0.1, grow: 2, puffS: 0.22 },
  flare: { glow: 0xff6a30, r: 0.16, puff: 0xffb090, puffR: 0.08, grow: 1.4, puffS: 0.2 },
  puff: { r: 0, puff: 0xcfc6b4, puffR: 0.04, grow: 0.6, puffS: 0.18 },
  spray: { r: 0, puff: 0xe4f6ff, puffR: 0.08, grow: 1.6, puffS: 0.25 },
};
// the own puff's size and drift: its muzzle is drawn a hand's width from the eyes, not at arm's length (a spray's puff
// at full size there hides half the screen)
const OWN_PUFF = 0.3;
const OWN_S = 0.05, THEIR_S = 0.12, MOUNT_S = 0.08, MOUNT_L = 0.52, MOUNT_R = 0.12;
// a flash from afar is never thinner than FAR_W of its distance from the eye (a few pixels): fire is traced to its gun
const FAR_W = 0.0025;
const FLASHES = 24, FORWARD = new THREE.Vector3(0, 0, 1);

interface Flash { glow: THREE.Mesh; puff: THREE.Mesh; look: Look; t: number; age: number; r: number; mounted: boolean; dir: THREE.Vector3; k: number }

/** every weapon's muzzle flash: one pool, drawn where WeaponsView says a muzzle is (the own in the hand, another's in
 * its figure's hand, a mount's on its vehicle). Each mesh is named `<weapon>-muzzle-flash` while it shows */
export class MuzzleFlashes {
  readonly group = new THREE.Group();
  private readonly flashes: Flash[] = [];
  private next = 0;
  private readonly ball = new THREE.IcosahedronGeometry(1, 1);
  // (the base of a mount's flare at the origin: it stays on the barrel as a chase camera moves)
  private readonly flare = new THREE.ConeGeometry(1, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5);

  constructor() {
    const ball = this.ball;
    this.group.name = 'muzzle-flashes';
    for (let i = 0; i < FLASHES; i++) {
      const glow = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      const puff = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.6 }));
      glow.visible = puff.visible = false;
      this.group.add(glow, puff);
      this.flashes.push({ glow, puff, look: LOOKS.fire, t: 0, age: 0, r: 0, mounted: false, dir: new THREE.Vector3(), k: 1 });
    }
  }

  /** weapon's flash of kind at its muzzle at, firing along unit dir; own: the page's player's (short); mounted: a
   * vehicle's gun (stretched along the shot) */
  flash(weapon: WeaponId, kind: FlashKind, at: THREE.Vector3, dir: THREE.Vector3, own: boolean, mounted = false) {
    const f = this.flashes[this.next++ % FLASHES], L = LOOKS[kind];
    f.look = L;
    f.mounted = mounted && !!L.glow;
    f.age = 0;
    f.k = own ? OWN_PUFF : 1;
    f.t = own ? OWN_S : mounted ? MOUNT_S : THEIR_S;
    f.dir.copy(dir);
    f.r = f.mounted ? MOUNT_R : L.r * (0.85 + Math.random() * 0.3);
    f.glow.name = f.puff.name = `${weapon}-muzzle-flash`;
    // (on foot the glow a little ahead of the muzzle, round; at a mount from it, along the shot)
    f.glow.position.copy(at);
    if (f.mounted) {
      f.glow.geometry = this.flare;
      f.glow.quaternion.setFromUnitVectors(FORWARD, dir);
    } else {
      f.glow.geometry = this.ball;
      f.glow.quaternion.identity();
      if (!own) f.glow.position.addScaledVector(dir, Math.min(0.1, f.r * 0.6));
    }
    if (L.glow) (f.glow.material as THREE.MeshBasicMaterial).color.setHex(L.glow);
    f.glow.visible = !!L.glow;
    f.puff.visible = !!L.puff;
    if (L.puff) {
      (f.puff.material as THREE.MeshBasicMaterial).color.setHex(L.puff);
      // (the own from the muzzle: a puff ahead of it a hand's width from the eyes is seen far off it on the screen)
      f.puff.position.copy(at).addScaledVector(dir, own ? 0 : L.puffR * 1.5);
      f.puff.scale.setScalar(L.puffR * f.k);
    }
    this.size(f, 0);
  }

  /** eye: where the frame is seen from */
  update(dt: number, eye: THREE.Vector3) {
    for (const f of this.flashes) {
      if (!f.glow.visible && !f.puff.visible) continue;
      f.age += dt;
      if (f.glow.visible && f.age >= f.t) f.glow.visible = false;
      if (f.puff.visible) {
        const L = f.look, k = f.age / L.puffS;
        if (k >= 1) f.puff.visible = false;
        else {
          f.puff.scale.setScalar((L.puffR + L.grow * f.age) * f.k);
          f.puff.position.addScaledVector(f.dir, dt * 0.8 * f.k);
          (f.puff.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k);
        }
      }
      if (f.glow.visible) this.size(f, f.glow.position.distanceTo(eye));
    }
  }

  private size(f: Flash, away: number) {
    if (f.mounted) {
      const r = Math.min(0.18, Math.max(f.r, away * FAR_W));
      f.glow.scale.set(1.35 * r, 0.72 * r, MOUNT_L);
    } else f.glow.scale.setScalar(Math.max(f.r, away * FAR_W));
  }
}
