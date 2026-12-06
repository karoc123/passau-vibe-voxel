// The one list of the craft looks: one line a package.
import type { CraftType } from '../../sim/contract/ids';
import { show as aaGun } from './aaGun/aaGun-look';
import { show as airship } from './airship/airship-look';
import { show as boat } from './boat/boat-look';
import { show as bomberPlane } from './bomber-plane/bomber-plane-look';
import type { CraftLook, CraftShow } from './craft-look';
import { show as drone } from './drone/drone-look';
import { show as fireBoat } from './fire-boat/fire-boat-look';
import { show as fireHelicopter } from './fire-helicopter/fire-helicopter-look';
import { show as fighter } from './fighter/fighter-look';
import { show as floatplane } from './floatplane/floatplane-look';
import { show as glider } from './glider/glider-look';
import { show as gunship } from './gunship/gunship-look';
import { show as gyroplane } from './gyroplane/gyroplane-look';
import { show as helicopter } from './helicopter/helicopter-look';
import { show as hovercraft } from './hovercraft/hovercraft-look';
import { show as jet } from './jet/jet-look';
import { show as jetpack } from './jetpack/jetpack-look';
import { show as wingsuit } from './wingsuit/wingsuit-look';
import { show as jetski } from './jetski/jetski-look';
import { show as kayak } from './kayak/kayak-look';
import { show as paraglider } from './paraglider/paraglider-look';
import { show as skateboard } from './skateboard/skateboard-look';
import { show as zille } from './zille/zille-look';
import { wrecked } from './wreck';

const SHOWS: { readonly [K in CraftType]: CraftShow<K> } = {
  boat, jetski, fireBoat, zille, kayak, hovercraft, helicopter, fireHelicopter, paraglider, jetpack, wingsuit, skateboard, drone, floatplane, gyroplane, glider, jet, fighter, bomberPlane, gunship, airship, aaGun,
};

/** every craft type with a look */
export const CRAFT_TYPES = Object.keys(SHOWS) as CraftType[];
/** what a craft of type is to the page */
export const craftShow = <K extends CraftType>(type: K): CraftShow<K> => SHOWS[type] as CraftShow<K>;
/** a new look of a craft of type */
export const craftLook = <K extends CraftType>(type: K): CraftLook<K> => wrecked(type, SHOWS[type].look() as CraftLook<K>);
/** every look made once and dropped: a model's geometry is built at its first look, so this builds them all at boot
 * rather than in the frame a craft first comes into view */
export function prepareLooks() {
  for (const show of Object.values(SHOWS)) show.look();
}
