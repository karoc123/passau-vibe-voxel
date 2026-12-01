import { frozen } from '../../../core/frozen';
import { CRAFT } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { at, DEG, seats, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The door guns, one in each open door: each covers its own side wide and far down (a target is circled or passed
// alongside, the pilot giving it to one side), neither the nose, the tail nor the other side. The eyes just outside
// the hull's side, so a steep shot down clears its floor and skids
const doorGun = (side: 1 | -1): Mount => Object.freeze({ weapon: 'mg', at: Object.freeze({ x: 1.2 * side, y: 0.55, z: -0.3 }), yaw: 90 * DEG * side,
  arc: 60 * DEG, pitch: Object.freeze([-70 * DEG, 10 * DEG]) as readonly [number, number] });

export const gunship = craft({
  type: 'gunship',
  family: 'special',
  // (its bigger tanks hold out a little longer over a fight than the light helicopter's)
  tuning: { law: CRAFT.gunship, tank: frozen({ full: 150, idle: 0.1 }) },
  core: (t) => new SpecialCore('gunship', t.law, t.tank),
  health: tough(200, 0.4, 1, 1, 0.3, 10),
  solid: { body: { hx: 1.3, hz: 6.1, fwd: -2.6, y0: -1.3, top: 1.8 } },
  // the gunners in its doors (the left door's first: the first to board takes a gun), a passenger on the bench at the
  // back
  seats: seats('pilot', at(-0.5, -0.15, 2.3), [{ mount: doorGun(1), legs: 1.1 }, { mount: doorGun(-1), legs: 1.1 }, at(0, -0.15, -1.35)]),
  air: true,
  aloft: (c) => !c.motion.grounded,
});
