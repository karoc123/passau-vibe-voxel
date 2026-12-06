import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import type { HoverLaw } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { at, seats, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The door guns, one in each open door: each covers its own side wide and far down (a target is circled or passed
// alongside, the pilot giving it to one side), neither the nose, the tail nor the other side. The eyes just outside
// the hull's side, so a steep shot down clears its floor and skids
const doorGun = (side: 1 | -1): Mount => Object.freeze({ weapon: 'hmg', at: Object.freeze({ x: 1.2 * side, y: 0.55, z: -0.3 }), yaw: 90 * DEG * side,
  arc: 60 * DEG, pitch: Object.freeze([-70 * DEG, 10 * DEG]) as readonly [number, number] });

// A medium twin, 15 m rotor, written in metres: heavier than the helicopter, so slower to gather speed and to turn, a
// lower top speed (38 m/s, 137 km/h); its door guns want a steady platform more than a quick one
const LAW: HoverLaw = frozen({
  yaw: 0.9, yawResponse: 2.5,
  accel: 6.5, backAccel: 3.5, sideAccel: 5,
  drag: 0.17,
  hoverBrake: 0.8,
  sideDamp: 0.6,
  climb: 7, sink: 6, liftResponse: 1.3,
  tilt: 0.5, maxTilt: 0.4,
});

export const gunship = craft({
  type: 'gunship',
  family: 'special',
  // (its bigger tanks hold out a little longer over a fight than the light helicopter's)
  tuning: { law: LAW, tank: frozen({ full: 150, idle: 0.1 }) },
  core: (t) => new SpecialCore('gunship', t.law, t.tank),
  health: tough(200, 0.4, 1, 1, 0.3, 10),
  solid: { body: { hx: 1.3, hz: 6.1, fwd: -2.6, y0: -1.3, top: 1.8 } },
  // the gunners in its doors (the left door's first: the first to board takes a gun), a passenger on the bench at the
  // back
  seats: seats('pilot', at(-0.5, -0.15, 2.3), [{ mount: doorGun(1), legs: 1.1 }, { mount: doorGun(-1), legs: 1.1 }, at(0, -0.15, -1.35)]),
  air: true,
  aloft: (c) => !c.motion.grounded,
});
