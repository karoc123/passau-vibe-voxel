// The one list of the weapon packages, so adding or removing a weapon is its folder (and its view's) and one line
// here (and in view/weapons/index.ts).
import { crossbow } from './crossbow/crossbow';
import { katana } from './katana/katana';
import { launcher } from './launcher/launcher';
import { pumpgun } from './pumpgun/pumpgun';
import { revolver } from './revolver/revolver';
import { mg } from './mg/mg';
import { water } from './water/water';
import type { Weapon } from './weapon';

const WEAPONS: readonly Weapon[] = [mg, launcher, revolver, katana, pumpgun, crossbow, water];

/** how far (m) round a shooter the host keeps the voxels loaded: a ray into a node not loaded meets nothing, so the
 * longest any weapon's shot gets */
export const REACH = Math.max(...WEAPONS.map((w) => w.range));

/** The weapons a player can select on foot, in slot order. */
export const FOOT_WEAPONS: readonly (Weapon & { slot: number })[] = WEAPONS
  .filter((w): w is Weapon & { slot: number } => w.slot !== undefined)
  .sort((a, b) => a.slot - b.slot);

/** the weapon in slot, or null: an empty slot */
export const weaponIn = (slot: number): Weapon | null => FOOT_WEAPONS.find((w) => w.slot === slot) ?? null;

/** the weapon of id, or null */
export const weaponById = (id: string): Weapon | null => WEAPONS.find((w) => w.id === id) ?? null;
