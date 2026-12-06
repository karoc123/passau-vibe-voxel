// What a player carries on foot: three slots, the rounds of each weapon that fires, bandages. The host's alone: a page
// is told its player's kit in their reads and asks through commands. No three.js, no DOM (tools/core-deps.mjs).
import type { WeaponId } from './contract/ids';
import type { KitSlot, KitWire } from './contract/snapshot';
import { weaponById, weaponIn } from './weapons';
import type { Weapon } from './weapons/weapon';

// a weapon's rounds: in its magazine, carried besides, and when a reload under way is done (0: none)
interface Rounds { left: number; reserve: number; readyAt: number }

/** the rounds a weapon put down holds, in its magazine and carried with it: what it is taken up with again */
export interface Kept { left: number; reserve: number }
/** a weapon put down out of a kit: its id and, if it fires, its rounds (sim/loot.ts lays it down so) */
export interface PutDown { item: WeaponId; kept?: Kept }

/** the bandages one carries at most; what one gives back (points), how long it takes to put on (s), how far (m) its
 * player may shift meanwhile (a step, not a walk off) */
export const BANDAGE = { most: 5, points: 40, seconds: 3, drift: 0.6 } as const;
/** an enemy's blow leaving its player under this much health injures them: they run slower (RUN_INJURED of their
 * run, nav/foot.ts) till a bandage is put on */
export const INJURED = 50;

// the rounds found with a weapon or as rounds for it: two magazines
const found = (w: Weapon) => 2 * (w.magazine?.size ?? 0);

export class Kit {
  readonly held: Record<KitSlot, WeaponId | null> = { primary: null, secondary: null, utility: null };
  private readonly rounds = new Map<WeaponId, Rounds>();
  bandages = 0;
  /** hurt by a blow under INJURED: slower till a bandage is done */
  injured = false;
  // a bandage being put on: done at until, undone if its player moves off (x, z)
  private wrap: { until: number; x: number; z: number } | null = null;
  /** tried out from the orbit view: its reserve never runs out (a reload still takes its time) */
  endless = false;
  /** the car whose hose is in its player's hands (sim/hose.ts), or null: it stands in its utility slot's place, what
   * that slot holds kept under it */
  hose: number | null = null;

  // the weapons under keys 1..3: the hose in the hands in the utility slot's place
  private hands(): [WeaponId | null, WeaponId | null, WeaponId | null] {
    return [this.held.primary, this.held.secondary, this.hose !== null ? 'hose' : this.held.utility];
  }

  /** the weapon in key n's slot (1..3), or null: none */
  weapon(n: number): Weapon | null { return weaponIn(this.hands(), n); }

  /** w into its slot at now (s of the sim's clock) with the rounds it was put down with (none: one found fresh, its
   * magazine full); the weapon it replaces as it is put down (null: none). The one place a weapon leaving a kit is
   * given its state: its rounds go with it (a reload under way undone, its rounds still carried), so taking it up
   * again gives back no more than it held */
  take(w: Weapon, now: number, kept?: Kept): PutDown | null {
    if (!w.kit) return null;
    const was = this.held[w.kit], out = was ? this.putDown(was, now) : null;
    this.held[w.kit] = w.id;
    if (w.magazine) this.rounds.set(w.id, { left: kept?.left ?? w.magazine.size, reserve: kept?.reserve ?? 0, readyAt: 0 });
    return out;
  }

  // the weapon of id out of its slot, as it lies put down
  private putDown(id: WeaponId, now: number): PutDown {
    const w = weaponById(id), r = w && this.settle(w, now);
    this.rounds.delete(id);
    if (w?.kit) this.held[w.kit] = null;
    return r ? { item: id, kept: { left: r.left, reserve: r.reserve } } : { item: id };
  }

  /** n rounds for w carried, up to what it carries; how many were taken (none for a weapon not held) */
  ammo(w: Weapon, n: number): number {
    const r = this.rounds.get(w.id);
    if (!r || !w.magazine) return 0;
    const k = Math.max(0, Math.min(n, w.magazine.carry - r.reserve));
    r.reserve += k;
    return k;
  }

  /** whether w may fire now (s of the sim's clock): a weapon without a magazine always, one with a round in it */
  ready(w: Weapon, now: number): boolean {
    const r = this.settle(w, now);
    return !r || (r.readyAt === 0 && r.left > 0);
  }

  /** a round of w spent (after ready); an empty magazine starts its reload */
  spend(w: Weapon, now: number) {
    const r = this.settle(w, now);
    if (!r || r.left === 0) return;
    if (--r.left > 0 || this.reload(w, now) || w.magazine?.carry !== 0 || !w.kit) return;
    // (one of its own, used: its slot empty for the next find)
    this.held[w.kit] = null;
    this.rounds.delete(w.id);
  }

  /** w's magazine refilled from its reserve after its reload time; false: full, empty-handed or already at it */
  reload(w: Weapon, now: number): boolean {
    const r = this.settle(w, now);
    if (!r || !w.magazine || r.readyAt > 0 || r.left >= w.magazine.size || (!this.endless && r.reserve === 0)) return false;
    // (a reload of no time is done at the next shot: the crossbow's bolt is laid on as it is spanned)
    r.readyAt = now + w.magazine.reload;
    return true;
  }

  /** item found at now (sim/loot.ts Item; kept: the rounds of a weapon put down): true, taken because it is of use (a
   * weapon into its empty slot or rounds for the same one, rounds for a weapon held, a bandage short of the most); a
   * weapon whose slot holds another is swapped for it only when asked (take). Walked over beside the same one held, a
   * weapon put down gives the rounds it holds, one found fresh two magazines */
  find(item: string, now: number, kept?: Kept): boolean {
    if (item === 'bandage') {
      if (this.bandages >= BANDAGE.most) return false;
      this.bandages++;
      return true;
    }
    const ammo = item.startsWith('ammo:'), w = weaponById(ammo ? item.slice(5) : item);
    if (!w?.kit) return false;
    if (ammo || this.held[w.kit] === w.id) return this.held[w.kit] === w.id && !this.endless && this.ammo(w, kept ? kept.left + kept.reserve : found(w)) > 0;
    if (this.held[w.kit]) return false;
    this.take(w, now, kept);
    return true;
  }

  /** a bandage begun at now by a player standing at at; false: none carried, or one under way */
  bandage(now: number, at: { x: number; z: number }): boolean {
    if (this.wrap || this.bandages === 0) return false;
    this.wrap = { until: now + BANDAGE.seconds, x: at.x, z: at.z };
    return true;
  }

  /** the points a bandage done by now gives back (0: none); one walked off from (at: none, not on foot) is undone,
   * the bandage kept */
  mend(now: number, at: { x: number; z: number } | null): number {
    const w = this.wrap;
    if (!w) return 0;
    if (!at || Math.hypot(at.x - w.x, at.z - w.z) > BANDAGE.drift) { this.wrap = null; return 0; }
    if (now + 1e-9 < w.until) return 0;
    this.wrap = null;
    this.bandages--;
    this.injured = false;
    return BANDAGE.points;
  }

  /** a bandage under way undone (its player hurt), the bandage kept */
  unwrap() { this.wrap = null; }

  /** the kit as its player's page is told it (a reload as a flag: its time left would change the reads every tick) */
  wire(now: number): KitWire {
    const out: KitWire = { held: this.hands(), rounds: [] };
    for (const id of Object.values(this.held)) {
      const w = id && weaponById(id), r = w && this.settle(w, now);
      if (r) out.rounds.push([id!, r.left, this.endless ? -1 : r.reserve, ...(r.readyAt > 0 ? [1] : [])] as KitWire['rounds'][number]);
    }
    if (this.bandages) out.bandages = this.bandages;
    if (this.wrap) out.bandaging = BANDAGE.seconds;
    if (this.injured) out.injured = 1;
    return out;
  }

  // w's rounds with a reload whose time is up done (undefined: w has no magazine or is not held)
  private settle(w: Weapon, now: number) {
    const r = this.rounds.get(w.id);
    if (!r || !w.magazine || r.readyAt === 0 || now + 1e-9 < r.readyAt) return r;
    const n = this.endless ? w.magazine.size - r.left : Math.min(w.magazine.size - r.left, r.reserve);
    r.left += n;
    if (!this.endless) r.reserve -= n;
    r.readyAt = 0;
    return r;
  }
}
