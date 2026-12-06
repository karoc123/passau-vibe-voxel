import { frozen } from '../../../core/frozen';
import { JET_HEIGHT, type JetpackLaw } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { HIPS_UP } from '../../figure';
import { seats, standing } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

const LAW: JetpackLaw = frozen({
  yaw: 2.6, yawResponse: 10,
  // on its feet a walk (the walker's own pace is 6 m/s) and the walker's step (sim/solids.ts WALKER_STEP: not
  // imported, solids reads every package)
  walk: 4.5, walkResponse: 10, step: 1.05,
  accel: 9, drag: 0.9, // top speed 10 m/s across in the air
  // up a five-storey tower in about 3 s of its 8; down at a pace the legs take (under the safe 9 m/s)
  climb: 7, sink: 4, liftResponse: 3.5,
  gravity: 16, terminal: 55, // the walker's (sim/walker.ts)
});

export const jetpack = craft({
  type: 'jetpack',
  family: 'special',
  // its charge: 8 s of full thrust, full again after 4 s on its feet with the thrust off (no fuel: owner 2026-12-06)
  tuning: { law: LAW, tank: frozen({ full: 8, idle: 0, refill: 4 }) },
  core: (t) => new SpecialCore('jetpack', t.law, t.tank),
  // worn: a crash is its wearer's whole (through 1) at the player's safe speed, so a landing harms as one on foot does
  health: tough(100, 1, 1, 1, 1, 9),
  // its wearer and the pack, light (what meets it pushes it aside, as a walker is)
  solid: { light: [{ hx: 0.25, hz: 0.3, fwd: -0.05, y0: -JET_HEIGHT, top: 1.4 }] },
  // its wearer stands (legs hanging straight), the hips as on foot over the soles
  seats: seats('pilot', standing(HIPS_UP - JET_HEIGHT)),
  air: true,
  aloft: (c) => !c.motion.grounded,
  worn: 'pack',
});
