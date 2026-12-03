// The transmitter: one object a control puts down (as the zone), started with E by a player on foot beside it. It
// sends only while a player is in its area (a circle as the zone's), so a round's objective is held, not just
// switched on; meanwhile it is loud, a decoy the zombies round it go to. Finished, it falls quiet and stays until the
// control clears it. No three.js, no DOM (tools/core-deps.mjs).
import type { Vec3 } from '../core/vec';
import { START_REACH, type Transmitter } from './contract/commands';

/** s of sending it takes to finish; m round it a player keeps it sending */
export const TRANSMIT_S = 120, TRANSMIT_R = 12;
/** m round it the zombies are drawn to it while it sends (past a car alarm's: a mast on full power), pulled every
 * PULL_S s (one come within reach meanwhile drawn too) */
export const TRANSMIT_LURE = 120, PULL_S = 1;

export class TransmitterSite {
  /** the transmitter (replaced, never changed in place: the wire sends it when it is another object), or null */
  t: Readonly<Transmitter> | null = null;
  // s sent so far (t.done is it rounded down, so the wire changes once a percent)
  private sent = 0;
  private pulled = -Infinity;

  /** a transmitter put down at `at`, not started, the one before gone (null: cleared) */
  put(at: Vec3 | null) {
    this.t = at && { x: at.x, y: at.y, z: at.z, r: TRANSMIT_R, started: false, sending: false, done: 0 };
    this.sent = 0;
    this.pulled = -Infinity;
  }

  /** started by one on foot at `at` (E); false: none there, started already, or out of reach */
  start(at: Vec3) {
    const T = this.t;
    if (!T || T.started || Math.hypot(at.x - T.x, at.z - T.z) > START_REACH || Math.abs(at.y - T.y) > START_REACH) return false;
    this.t = { ...T, started: true };
    return true;
  }

  /** a tick of dt s at clock: sending on while any of the players at their places (`at`) is in its area, the zombies
   * round it pulled there (lure) */
  update(clock: number, dt: number, at: Iterable<[unknown, Vec3]>, lure: (at: Vec3, r: number) => void) {
    const T = this.t;
    if (!T?.started || T.done >= 100) return;
    let near = false;
    for (const [, v] of at) if (Math.hypot(v.x - T.x, v.z - T.z) <= T.r) { near = true; break; }
    if (near) {
      this.sent = Math.min(TRANSMIT_S, this.sent + dt);
      if (clock - this.pulled >= PULL_S - 1e-9) { this.pulled = clock; lure(T, TRANSMIT_LURE); }
    }
    const done = Math.floor((100 * this.sent) / TRANSMIT_S + 1e-9), sending = near && done < 100;
    if (done !== T.done || sending !== T.sending) this.t = { ...T, done, sending };
  }
}
