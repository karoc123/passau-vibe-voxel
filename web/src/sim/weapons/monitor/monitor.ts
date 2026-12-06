import { ballistic } from '../projectile';
import type { Weapon } from '../weapon';

/** m/s the water leaves the nozzle: at 45 degrees it comes down ~80 m off, on a bank from mid river */
const SPEED = 28;
/** s a load flies at most (from the boat's deck back down to the water at its farthest) */
const FLIGHT = 4.6;

/** The fire boat's water cannon: twelve loads of water a second, each lobbed in an arc onto where it is aimed (the
 * host raises its aim to the arc: lobs). Each does what a shot of the roof cannon's stream does: a twelfth of a
 * second of water on the fires where it comes down, an enemy on foot it meets knocked back unharmed */
export const monitor: Weapon = {
  id: 'monitor', name: 'Water cannon', rate: 12, range: 80, damage: null, wets: { knock: 0.3 }, lobs: SPEED,
  fire: (_world, from, dir) => ballistic(from, dir, SPEED, FLIGHT, { kind: 'direct' }),
};
