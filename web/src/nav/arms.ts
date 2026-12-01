import type * as THREE from 'three';
import type { SimClient } from '../client/sim-client';
import type { WeaponId } from '../sim/contract/ids';
import type { Vec3 } from '../core/vec';
import { FOOT_WEAPONS, weaponById, weaponIn } from '../sim/weapons';
import { aimDir } from '../sim/weapons/weapon';
import { STEP } from '../sim/road-net';
import type { WeaponsView } from '../view/weapons/weapons-view';

/** the player's weapons on foot: the slot in hand and the trigger (held: the weapon fires at its rate) */
export class Arms {
  slot = FOOT_WEAPONS[0].slot;
  trigger = false;
  /** the drawing of the shots (main.ts), which shows the page's own flash at once */
  view: WeaponsView | null = null;
  // s until the weapon in hand may fire again
  private wait = 0;
  // a tap asked for one shot: kept until the weapon may fire, so a tap during the wait still fires
  private once = false;

  select(slot: number) {
    if (weaponIn(slot)) this.slot = slot;
  }

  /** the next slot (step 1) or the one before (-1), round */
  cycle(step: number) {
    const at = FOOT_WEAPONS.findIndex((w) => w.slot === this.slot), n = FOOT_WEAPONS.length;
    this.slot = FOOT_WEAPONS[((at + step) % n + n) % n].slot;
  }

  rounds(sim: SimClient | null) {
    const w = weaponIn(this.slot);
    return w?.magazine ? sim?.rounds(w.id) ?? w.magazine.size : null;
  }

  /** one shot, as soon as the weapon may fire */
  pull() { this.once = true; }

  /** each frame on foot or at a mount: a held trigger (the mouse's, or held: the touch's) fires along h and pitch (the
   * host's ray: from the player's eyes as it has them), its flash drawn from the camera. At a mount the flash
   * starts at the gun, and the world point under the crosshair is asked for only when a shot goes. A mount may
   * draw its own flash when it is animated with the vehicle. */
  update(dt: number, sim: SimClient | null, h: number, pitch: number, camera: THREE.Camera, held = false, gun?: { weapon: WeaponId; from?: Vec3; to: () => Vec3; flash?: () => void }) {
    this.wait = Math.max(0, this.wait - dt);
    const w = gun ? weaponById(gun.weapon) : weaponIn(this.slot);
    if (!w || !sim) { this.once = false; return; }
    if (!(this.trigger || held || this.once) || this.wait > 0) return;
    if (w.magazine && sim.rounds(w.id) === 0) return;
    if (w.cycle) {
      // The next command can arrive when the full cycle is over. While waiting for the host, bound retries.
      const since = sim.tick - Math.ceil(1 / (w.rate * STEP)) + 1;
      if (sim.eventsSince(since).some((e) =>
        (e.kind === 'shot' || e.kind === 'launch' || e.kind === 'volley' || e.kind === 'swing') &&
        e.player === sim.player && e.weapon === w.id)) return;
    }
    this.once = false;
    this.wait += w.cycle ? 0.20 : 1 / w.rate;
    const slot = w.slot ?? 0;
    sim.send(gun ? { kind: 'fire', slot, h, pitch, to: gun.to() } : { kind: 'fire', slot, h, pitch });
    if (gun?.flash) gun.flash();
    else if (gun?.from) this.view?.firedFromMount(w.id, gun.from, aimDir(h, pitch));
    else if (!gun && !w.magazine && !w.cycle) this.view?.fired(w.id, camera);
  }
}
