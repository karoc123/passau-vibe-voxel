import { DEG } from '../../../core/num';
import { StandCore } from '../../craft/stand-core';
import { gunOnly, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// The anti-aircraft gun: an MG on a mount that turns all round and up to nearly straight overhead, and down a little: on
// the Oberhaus a helicopter 60 m over the old town 200 m off is ~12 degrees under it, the slope at its foot out of its
// reach. Its gunner sits behind it in the open, the eyes at the mount.
const GUN: Mount = Object.freeze({ weapon: 'autocannon', at: Object.freeze({ x: 0, y: 1.55, z: -0.2 }), yaw: 0, arc: Math.PI,
  pitch: Object.freeze([-20 * DEG, 85 * DEG]) as readonly [number, number] });

export const aaGun = craft({
  type: 'aaGun',
  family: 'stand',
  tuning: { law: null, tank: null },
  core: () => new StandCore({ radius: 1.2 }),
  // (steel that takes a hundred MG hits; its gunner sits in the open and takes each in full: ten clear the gun, as they
  // would a guard, and a player who takes it over is as exposed. It never moves, so no crash: its deck blown away
  // under it, it comes down on what is under that unharmed)
  health: tough(1000, 1, 1, 0, 1, 10),
  // its base and the gun over it
  solid: { body: { hx: 1.1, hz: 1.1, top: 1.9 } },
  seats: gunOnly(GUN, 1.2),
  air: false,
});
