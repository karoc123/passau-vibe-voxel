// What a player craft is to the sim, all of it in its package: a new craft is its folder (and its look's) and a line in
// the registry. The host and every page read each part here, so no table elsewhere lists the crafts again.
import type { CraftFamilies, CraftType } from '../contract/ids';
import type { CraftCore } from '../craft/craft-core';
import type { SeatSpec } from '../seat-spec';
import type { Shape } from '../shape';
import type { TankTuning } from '../tank';
import type { Toughness } from '../toughness';

/** a craft's tuning: its motion law's numbers and its tank (null: none, it never runs dry) */
export interface CraftTuning<L> { readonly law: L; readonly tank: TankTuning | null }

export interface CraftPackage<K extends CraftType = CraftType, L = unknown, C extends CraftCore = CraftCore> {
  readonly type: K;
  /** the core it runs, so its events and its wire state */
  readonly family: CraftFamilies[K];
  /** its tuning's defaults (the host may send others in its hello) */
  readonly tuning: CraftTuning<L>;
  /** its core, made with the host's tuning of it */
  readonly core: (t: CraftTuning<L>) => C;
  readonly health: Toughness;
  /** how the walker, the cars, the vessels and the shots meet it: its body (what a walker boards and a shot hits) and
   * its wings; or, light, the boxes it meets them with, itself none (what meets it pushes it aside) */
  readonly solid: { readonly body: Shape; readonly wings?: Shape } | { readonly light: readonly Shape[] };
  /** its seats, in the order the seat switch goes round them */
  readonly seats: readonly SeatSpec[];
  /** it flies: the cars under one piloted are sent from further, so the street is not cut short beneath it */
  readonly air: boolean;
  /** whether a seat in it is in the air now (X there opens a paraglider over its player); absent: none ever is (on the
   * water or the ground, flown from afar, the canopy itself) */
  readonly aloft?: (core: C) => boolean;
  /** worn, not sat in (put on and taken off): a pack is left where it is taken off, flying on out of the air (the
   * jetpack); a suit in the air is stowed as the paraglider opens out of it over its wearer, flying on as they flew
   * (the wingsuit); a board is stood on, stepped on and off (the skateboard). Absent: sat in */
  readonly worn?: 'pack' | 'suit' | 'board';
}

/** p as declared (its law and core inferred from it) */
export const craft = <K extends CraftType, L, C extends CraftCore>(p: CraftPackage<K, L, C>) => Object.freeze({ ...p, tuning: Object.freeze(p.tuning) });
