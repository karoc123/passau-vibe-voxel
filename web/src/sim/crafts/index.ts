// The one list of the craft packages, so adding or removing a craft is its folder (and its look's) and one line here
// (and in view/crafts/index.ts; its family in contract/ids.ts). Every table by craft type is made from it.
import type { CraftEvents, CraftStates } from '../contract/crafts';
import type { CraftFamilies, CraftType } from '../contract/ids';
import type { PilotInput } from '../contract/inputs';
import type { CraftCore } from '../craft/craft-core';
import type { CraftTuning } from './craft';
import { aaGun } from './aaGun/aaGun';
import { airship } from './airship/airship';
import { boat } from './boat/boat';
import { bomberPlane } from './bomber-plane/bomber-plane';
import { drone } from './drone/drone';
import { fighter } from './fighter/fighter';
import { fireBoat } from './fire-boat/fire-boat';
import { fireHelicopter } from './fire-helicopter/fire-helicopter';
import { floatplane } from './floatplane/floatplane';
import { glider } from './glider/glider';
import { gunship } from './gunship/gunship';
import { gyroplane } from './gyroplane/gyroplane';
import { helicopter } from './helicopter/helicopter';
import { hovercraft } from './hovercraft/hovercraft';
import { jet } from './jet/jet';
import { jetpack } from './jetpack/jetpack';
import { jetski } from './jetski/jetski';
import { kayak } from './kayak/kayak';
import { paraglider } from './paraglider/paraglider';
import { wingsuit } from './wingsuit/wingsuit';
import { skateboard } from './skateboard/skateboard';
import { zille } from './zille/zille';

const CRAFTS = {
  // (in the panels' order)
  boat, jetski, fireBoat, zille, kayak, floatplane, jet, fighter, bomberPlane, gyroplane, glider, hovercraft, helicopter, fireHelicopter, gunship, airship, paraglider, jetpack, wingsuit, skateboard, drone, aaGun,
} satisfies { readonly [K in CraftType]: { readonly type: K; readonly family: CraftFamilies[K] } };
type Crafts = typeof CRAFTS;

/** every craft type, in the registry's order */
export const CRAFT_TYPES = Object.keys(CRAFTS) as CraftType[];
/** the package of a craft of type */
export const craftOf = <K extends CraftType>(type: K): Crafts[K] => CRAFTS[type];
/** a table by craft type of what each package says */
export const byCraft = <T>(f: (c: Crafts[CraftType]) => T): Readonly<Record<CraftType, T>> =>
  Object.freeze(Object.fromEntries(CRAFT_TYPES.map((t) => [t, f(CRAFTS[t])])) as Record<CraftType, T>);

/** the core of a craft of type K */
export type CoreOf<K extends CraftType> = ReturnType<Crafts[K]['core']>;
/** each craft's tuning, by type (Tuning.crafts) */
export type CraftTunings = { readonly [K in CraftType]: CraftTuning<Crafts[K]['tuning']['law']> };
export const CRAFT_TUNING = byCraft((c) => c.tuning) as CraftTunings;

/** a new core of a craft of type, with the host's tuning of the crafts */
export function makeCore<K extends CraftType>(type: K, t: CraftTunings): CoreOf<K> {
  return (CRAFTS[type].core as (t: CraftTuning<unknown>) => CraftCore)(t[type]) as CoreOf<K>;
}

// the contract's PilotInput, craft events and wire states (contract/) are the cores', all of them and no other
type InputOf<C> = C extends CraftCore<infer I> ? I : never;
type EventOf<C> = C extends CraftCore<unknown, infer E> ? E : never;
type StateOf<C> = C extends CraftCore<unknown, unknown, unknown, infer S> ? S : never;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
export type PilotInputIsTheCores = Assert<Same<PilotInput, InputOf<CoreOf<CraftType>>>>;
export type CraftEventsAreTheCores = Assert<Same<CraftEvents, { [K in CraftType]: EventOf<CoreOf<K>> }>>;
export type CraftStatesAreTheCores = Assert<Same<CraftStates, { [K in CraftType]: StateOf<CoreOf<K>> }>>;
