// A vehicle's power (its fuel tank, a wreck's cut) lives in the state the vehicle saves and loads, so a page's copy run
// ahead loses its power when the host's does instead of predicting thrust on a dead vehicle.
import { frozen } from '../core/frozen';
import type { PowerState } from './contract/crafts';
import type { CraftType } from './contract/ids';

/** full: s a full tank lasts under full load; idle: the share of full load an engine running burns at rest */
export interface TankTuning { readonly full: number; readonly idle: number }

/** the vehicles a player drives with a tank, by type: the cars (one for every kind) and the crafts but the paraglider and
 * the drone */
export type FuelTuning = Readonly<Record<Exclude<CraftType, 'paraglider' | 'drone'> | 'car', TankTuning>>;

// The owner's starting points under load (halved again after play): a helicopter ~2 min, a boat ~3, a car ~5. A
// hovercraft between boat and car; a floatplane flies far, a jet burns fast; the
// military helicopter's bigger tanks hold out a little longer over a fight than the light one's.
export const FUEL: FuelTuning = frozen({
  car: frozen({ full: 300, idle: 0.1 }),
  boat: frozen({ full: 180, idle: 0.1 }),
  jetski: frozen({ full: 140, idle: 0.1 }),
  hovercraft: frozen({ full: 210, idle: 0.1 }),
  helicopter: frozen({ full: 120, idle: 0.1 }),
  floatplane: frozen({ full: 240, idle: 0.1 }),
  gyroplane: frozen({ full: 215, idle: 0.1 }),
  jet: frozen({ full: 150, idle: 0.1 }),
  fighter: frozen({ full: 240, idle: 0.1 }),
  gunship: frozen({ full: 150, idle: 0.1 }),
  airship: frozen({ full: 300, idle: 0.06 }),
});

/** the tank's steps from empty to full: only a whole step crosses the wire (fuel goes down slowly; 0.5 % is finer than
 * a gauge is read) */
export const LEVELS = 200;

export class Tank {
  /** what is left, in steps of a full tank (LEVELS) */
  level = LEVELS;
  /** the fraction of a step used or recovered (the host's and each copy's own: a copy starts from 0 at
   * each word of the host's, so stepping again never burns twice) */
  burnt = 0;
  /** cut by a wreck (the host's word) */
  wrecked = false;

  /** cfg: none, no tank (it never runs dry) */
  constructor(readonly cfg: TankTuning | null = null) {}

  /** its engine drives it */
  get power() { return !this.wrecked && this.level > 0; }
  /** full 1 .. empty 0, or null: no tank */
  get share() { return this.cfg ? this.level / LEVELS : null; }

  /** dt s of running at load (0 idling .. 1 full) */
  burn(load: number, dt: number) {
    const c = this.cfg;
    if (!c || this.level <= 0) return;
    this.spend(dt * LEVELS * (c.idle + (1 - c.idle) * Math.min(1, Math.max(0, load))) / c.full);
  }

  /** Return power from the wheels, up to a full battery. */
  recover(load: number, dt: number) {
    if (this.cfg && !this.wrecked) this.spend(-dt * LEVELS * load / this.cfg.full);
  }

  private spend(steps: number) {
    this.burnt += steps;
    const whole = Math.trunc(this.burnt);
    this.level = Math.max(0, Math.min(LEVELS, this.level - whole));
    this.burnt -= whole;
    if ((this.level === 0 && this.burnt > 0) || (this.level === LEVELS && this.burnt < 0)) this.burnt = 0;
  }

  save(): PowerState {
    const s: PowerState = {};
    if (this.cfg) s.fuel = this.level;
    if (this.wrecked) s.dead = true;
    return s;
  }

  load(s: PowerState) {
    this.level = s.fuel ?? LEVELS;
    this.wrecked = !!s.dead;
    this.burnt = 0;
  }
}
