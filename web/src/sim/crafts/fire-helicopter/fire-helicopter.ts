import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import type { BucketTuning } from '../../craft/bucket';
import { CRAFT_SCALE, type HoverLaw } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { at, scaled, seats, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

const S = CRAFT_SCALE.helicopter;

// The helicopter's airframe with a bucket under it on a long line: a little slower to gather speed and to turn than
// the light helicopter (the load swinging under it), a lower top speed (44 m/s, 158 km/h)
const LAW: HoverLaw = frozen({
  yaw: 1.0, yawResponse: 2.6,
  accel: 7, backAccel: 3.5, sideAccel: 5,
  drag: 0.16,
  hoverBrake: 0.9,
  sideDamp: 0.6,
  climb: 7, sink: 6, liftResponse: 1.5,
  tilt: 0.5, maxTilt: 0.42,
});

// A bucket of ~900 l (1.3 m across, 1.2 m deep) its bottom 10 m under the craft's middle: full after 5 s dipped, its
// bottom 0.6 m under (hovered low over the river, not landed in it); set down beside the skids on the ground
const BUCKET: BucketTuning = frozen({ line: 10, fill: 5, dip: 0.6, height: 1.2, side: 4 });

// The pilot lets the water go (sim/weapons/bucket/): straight down from the bucket wherever it hangs, so the mount's
// place and swing do not matter
const RELEASE: Mount = frozen({ weapon: 'bucket', at: frozen({ x: 0, y: -BUCKET.line, z: 0 }), yaw: 0, arc: 180 * DEG,
  pitch: frozen([-90 * DEG, 90 * DEG]) as readonly [number, number] });

export const fireHelicopter = craft({
  type: 'fireHelicopter',
  family: 'special',
  tuning: { law: LAW, tank: frozen({ full: 120, idle: 0.1 }) },
  core: (t) => new SpecialCore('fireHelicopter', t.law, t.tank, BUCKET),
  health: tough(150, 0.5, 1, 1, 0.3, 10),
  solid: { body: { hx: 1.09 * S, hz: 4.22 * S, fwd: -2.12 * S, y0: -1.09 * S, top: 1.6 * S } },
  // the pilot front right behind the glass, the release under the hand; a crewman beside
  seats: seats('pilot', scaled(S, at(-0.4, 0.03, 1.4)), [scaled(S, at(0.45, 0.05, 0.3))], RELEASE),
  air: true,
  aloft: (c) => !c.motion.grounded,
});
