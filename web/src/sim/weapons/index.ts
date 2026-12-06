// The one list of the weapon packages, so adding or removing a weapon is its folder (and its view's) and one line
// here (and in view/weapons/index.ts).
import { assault } from './assault/assault';
import { axe } from './axe/axe';
import { bat } from './bat/bat';
import { bomb } from './bomb/bomb';
import { bow } from './bow/bow';
import { bucket } from './bucket/bucket';
import { charge } from './charge/charge';
import { crossbow } from './crossbow/crossbow';
import { crowbar } from './crowbar/crowbar';
import { doublebarrel } from './doublebarrel/doublebarrel';
import { extinguisher } from './extinguisher/extinguisher';
import { fists } from './fists/fists';
import { flare } from './flare/flare';
import { fuel } from './fuel/fuel';
import { grenade } from './grenade/grenade';
import { hose } from './hose/hose';
import { katana } from './katana/katana';
import { knife } from './knife/knife';
import { launcher } from './launcher/launcher';
import { pistol } from './pistol/pistol';
import { pumpgun } from './pumpgun/pumpgun';
import { revolver } from './revolver/revolver';
import { semiauto } from './semiauto/semiauto';
import { sledgehammer } from './sledgehammer/sledgehammer';
import { sniper } from './sniper/sniper';
import { mg } from './mg/mg';
import { monitor } from './monitor/monitor';
import { autocannon, heavyMg } from './mounted/mounted';
import { water } from './water/water';
import { KIT_SLOTS } from '../contract/snapshot';
import type { WeaponId } from '../contract/ids';
import type { Weapon } from './weapon';

const WEAPONS: readonly Weapon[] = [mg, assault, launcher, revolver, pumpgun, doublebarrel, crossbow, bow, semiauto, sniper, pistol, katana, knife, crowbar, bat, axe, sledgehammer, fists, flare, grenade, charge, fuel, extinguisher, water, hose, monitor, bucket, bomb, heavyMg, autocannon];

/** how far (m) round a shooter the host keeps the voxels loaded: a ray into a node not loaded meets nothing, so the
 * longest any weapon's shot gets */
export const REACH = Math.max(...WEAPONS.map((w) => w.range));

/** the weapons a player can find or choose, in the order the orbit menu lists them (bare hands are no find) */
export const CARRIED: readonly (Weapon & { kit: NonNullable<Weapon['kit']> })[] = WEAPONS
  .filter((w): w is Weapon & { kit: NonNullable<Weapon['kit']> } => w.kit !== undefined && w !== fists);

/** the weapon in key n's slot (1..3) of a kit's held weapons (KIT_SLOTS' order), or null: none. Empty hands are fists */
export function weaponIn(held: readonly (WeaponId | null)[], n: number): Weapon | null {
  const slot = KIT_SLOTS[n - 1], id = held[n - 1];
  if (!slot) return null;
  return (id ? weaponById(id) : null) ?? (slot === 'secondary' ? fists : null);
}

/** the weapon of id, or null */
export const weaponById = (id: string): Weapon | null => WEAPONS.find((w) => w.id === id) ?? null;
