import type * as THREE from 'three';
import type { SimClient } from '../client/sim-client';
import type { WeaponId } from '../sim/contract/ids';
import { KIT_SLOTS, type KitWire } from '../sim/contract/snapshot';
import type { Vec3 } from '../core/vec';
import { weaponById, weaponIn } from '../sim/weapons';
import { aimDir, type Weapon } from '../sim/weapons/weapon';
import { STEP } from '../sim/road-net';
import type { WeaponsView } from '../view/weapons/weapons-view';

const NOTHING: KitWire['held'] = [null, null, null];
// (the host's reach for a swap, a little short of it: what is offered is in reach there)
const SWAP = 1.8;

/** a weapon's rounds as the page's player's kit has them: in the magazine, carried besides (-1: no end), reloading */
export interface Rounds { left: number; reserve: number; reloading: boolean }

/** the player's weapons on foot: the slot in hand (keys 1..3) and the trigger (held: the weapon fires at its rate) */
export class Arms {
  slot = 2;
  trigger = false;
  /** the drawing of the shots (main.ts), which shows the page's own flash at once */
  view: WeaponsView | null = null;
  /** a shot on foot throwing the aim (rad up, aside) */
  kick: ((pitch: number, yaw: number) => void) | null = null;
  // s until the weapon in hand may fire again
  private wait = 0;
  // a tap asked for one shot: kept until the weapon may fire, so a tap during the wait still fires
  private once = false;
  private sim: SimClient | null = null;
  // a weapon expected in the kit, to take into the hand when it is there
  private wanted: { slot: number; id: WeaponId } | null = null;
  // the scope's step looked through (1..: Weapon.scope's) and the weapon it is on: another in hand looks without it
  private scoped: { slot: number; id: WeaponId; step: number } | null = null;

  private get held() { return this.sim?.kit()?.held ?? NOTHING; }

  /** the weapon in hand, or null: an empty slot, or the player down (crawling: nothing in hand, none drawn) */
  get weapon(): Weapon | null { return this.sim?.kit()?.down ? null : weaponIn(this.held, this.slot); }

  select(slot: number) {
    if (weaponIn(this.held, slot)) this.to(slot);
  }

  // (another slot in hand: its scope, if any, not looked through)
  private to(slot: number) {
    if (slot !== this.slot) this.scoped = null;
    this.slot = slot;
  }

  /** the weapon asked for (the orbit menu's; the hose, under key slot) into the hand as soon as the host has put it in
   * the kit */
  expect(weapon: Weapon, slot = weapon.kit && KIT_SLOTS.indexOf(weapon.kit) + 1) {
    if (slot) this.wanted = { slot, id: weapon.id };
  }

  /** the next slot with a weapon in it (step 1) or the one before (-1), round */
  cycle(step: number) {
    const n = KIT_SLOTS.length;
    for (let k = 1; k <= n; k++) {
      const s = ((this.slot - 1 + step * k) % n + n) % n + 1;
      if (weaponIn(this.held, s)) { this.to(s); return; }
    }
  }

  /** the scope of the weapon in hand to its next magnification, after the last off again (the right button) */
  scope() {
    const w = this.weapon, n = w?.scope?.length ?? 0;
    if (!w || !n) return;
    const step = this.magnification > 1 && this.scoped ? this.scoped.step + 1 : 1;
    this.scoped = step <= n ? { slot: this.slot, id: w.id, step } : null;
  }

  /** the scope off (the walk left, the player down) */
  unscope() { this.scoped = null; }

  /** how much the scope looked through magnifies (1: none) */
  get magnification() {
    const z = this.scoped, w = this.weapon;
    return z && w?.scope && z.slot === this.slot && z.id === w.id ? w.scope[z.step - 1] ?? 1 : 1;
  }

  /** the field of view (degrees) of eyes that see base without the scope */
  fov(base: number) {
    const m = this.magnification;
    return m === 1 ? base : 2 * Math.atan(Math.tan(base * Math.PI / 360) / m) * 180 / Math.PI;
  }

  /** the rounds of the weapon in hand, or null: one without a magazine */
  rounds(): Rounds | null {
    const w = this.weapon, r = w?.magazine && this.sim?.kit()?.rounds.find(([id]) => id === w.id);
    return r ? { left: r[1], reserve: r[2], reloading: r[3] === 1 } : null;
  }

  /** the weapon in hand reloaded (R) */
  reload() { this.sim?.send({ kind: 'reload', slot: this.slot }); }

  /** the nearest weapon lying within reach (pos: the player's feet on the map) that walking over it does not take,
   * its slot holding another, and how far (m): E swaps them; rounds: those it holds, if it fires (a fresh one's
   * magazine full) */
  offer(pos: { x: number; z: number }): { weapon: Weapon; dist: number; rounds?: { left: number; reserve: number } } | null {
    const held = this.held;
    let best: { weapon: Weapon; dist: number; rounds?: { left: number; reserve: number } } | null = null;
    for (const [, item, x, , z, kept] of this.sim?.pickups() ?? []) {
      const w = weaponById(item), slot = w?.kit && KIT_SLOTS.indexOf(w.kit);
      if (!w || slot === undefined || slot < 0 || !held[slot] || held[slot] === w.id) continue;
      const dist = Math.hypot(x / 100 - pos.x, z / 100 - pos.z), M = w.magazine;
      if (dist < SWAP && dist < (best?.dist ?? Infinity)) best = { weapon: w, dist, ...(M && { rounds: kept ? { left: kept[0], reserve: kept[1] } : { left: M.size, reserve: 0 } }) };
    }
    return best;
  }

  /** the weapon offered taken, the one in its slot put down (E) */
  take() { this.sim?.send({ kind: 'take' }); }

  /** a bandage put on (B) */
  bandage() { this.sim?.send({ kind: 'bandage' }); }

  /** one shot, as soon as the weapon may fire */
  pull() { this.once = true; }

  /** each frame on foot or at a mount: a held trigger (the mouse's, or held: the touch's) fires along h and pitch (the
   * host's ray: from the player's eyes as it has them), its flash drawn from the camera. At a mount the flash
   * starts at the gun, and the world point under the crosshair is asked for only when a shot goes. A mount may
   * draw its own flash when it is animated with the vehicle. */
  update(dt: number, sim: SimClient | null, h: number, pitch: number, camera: THREE.Camera, held = false, gun?: { weapon: WeaponId; from?: Vec3; to: () => Vec3; flash?: () => void }) {
    this.sim = sim;
    this.wait = Math.max(0, this.wait - dt);
    if (this.wanted && this.held[this.wanted.slot - 1] === this.wanted.id) { this.to(this.wanted.slot); this.wanted = null; }
    // (an emptied slot: the hand goes to what is still carried, bare hands at the least)
    if (!gun && !this.weapon) this.cycle(1);
    const w = gun ? weaponById(gun.weapon) : this.weapon;
    if (!w || !sim) { this.once = false; return; }
    if (!(this.trigger || held || this.once) || this.wait > 0) return;
    // (a mount's gun stopped by its heat, as the host last told: no shot sent, no flash drawn until it has cooled)
    if (gun && sim.gunHeat()?.[1]) { this.once = false; return; }
    // (an empty magazine: the shot is sent all the same, and the host reloads it if anything is carried)
    const r = gun ? null : this.rounds(), loaded = !r || (r.left > 0 && !r.reloading);
    if (r?.reloading) return;
    if (w.cycle) {
      // The next command can arrive when the full cycle is over. While waiting for the host, bound retries.
      const since = sim.tick - Math.ceil(1 / (w.rate * STEP)) + 1;
      if (sim.eventsSince(since).some((e) =>
        (e.kind === 'shot' || e.kind === 'launch' || e.kind === 'volley' || e.kind === 'swing') &&
        e.player === sim.player && e.weapon === w.id)) return;
    }
    this.once = false;
    this.wait += w.cycle ? 0.20 : 1 / w.rate;
    sim.send(gun ? { kind: 'fire', slot: 0, h, pitch, to: gun.to() } : { kind: 'fire', slot: this.slot, h, pitch });
    if (gun?.flash) gun.flash();
    else if (gun?.from) this.view?.firedFromMount(w.id, gun.from, aimDir(h, pitch));
    else if (!gun && loaded && !w.cycle) this.view?.fired(w.id, camera);
    if (!gun && loaded && w.kick) this.kick?.(w.kick.pitch, (Math.random() * 2 - 1) * w.kick.yaw);
  }
}
