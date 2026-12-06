import { trace, type Weapon } from '../weapon';

const RANGE = 90;

/** the semi-automatic pistol: the sidearm in the secondary slot, beside a blade's place. Quicker than the revolver,
 * a shot weaker: four body hits fell a player */
export const pistol: Weapon = {
  id: 'pistol',
  kit: 'secondary',
  name: 'Pistol',
  rate: 5, kick: { pitch: 0.022, yaw: 0.006 },
  magazine: { size: 12, reload: 1.3, carry: 48 },
  range: RANGE,
  damage: { kind: 'bullet', points: 26 },
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
