import { pelletFan, volley } from '../volley';
import type { Weapon } from '../weapon';

/** s between its two barrels at most quick; its reach (m) */
const DOUBLE_GAP = 0.25;
export const DOUBLE_RANGE = 34;
// wider than the pump gun's and fading sooner: its two shots are for the room in front, harder than the pump's
const SPREAD = 0.07;

/** the pellets of a barrel, the same on the host and every page */
export const doubleDirections = pelletFan(SPREAD, 9);

/** the double-barrelled shotgun: both barrels in a quarter second, each harder than a pump's shot, then a reload */
export const doublebarrel: Weapon = {
  id: 'doublebarrel',
  kit: 'primary',
  magazine: { size: 2, reload: 2.2, carry: 24 },
  name: 'Double-barrel shotgun',
  rate: 1 / DOUBLE_GAP, kick: { pitch: 0.065, yaw: 0.015 },
  cycle: true,
  range: DOUBLE_RANGE,
  damage: { kind: 'bullet', points: 110 },
  fire: (world, from, dir) => volley(world, from, dir, doubleDirections, SPREAD, DOUBLE_RANGE, { near: 3, far: 22, kept: 0.15 }),
};
