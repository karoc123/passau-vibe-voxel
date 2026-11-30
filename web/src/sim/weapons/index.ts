// The one list of the weapon packages, so adding or removing a weapon is its folder (and its view's) and one line
// here (and in view/weapons/index.ts).
import { launcher } from './launcher/launcher';
import { mg } from './mg/mg';
import { water } from './water/water';
import type { Weapon } from './weapon';

const WEAPONS: readonly Weapon[] = [mg, launcher, water];

/** how far (m) round a shooter the host keeps the voxels loaded: a ray into a node not loaded meets nothing, so the
 * longest any weapon's shot gets */
export const REACH = Math.max(...WEAPONS.map((w) => w.range));

/** the weapon in slot (1..SLOTS), or null: an empty slot */
export const weaponIn = (slot: number): Weapon | null => WEAPONS.find((w) => w.slot !== undefined && w.slot === slot) ?? null;

/** the weapon of id, or null */
export const weaponById = (id: string): Weapon | null => WEAPONS.find((w) => w.id === id) ?? null;
