import { DEG } from '../../../core/num';
import { frozen } from '../../../core/frozen';
import { AIRSHIP_SIZE as A, type HoverLaw } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { at, seats, type Mount } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

const LAUNCHER: Mount = Object.freeze({ weapon: 'launcher',
  at: Object.freeze({ x: -A.gondolaHalfWidth, y: 0.62, z: -0.22 }), yaw: -90 * DEG, arc: 54 * DEG,
  pitch: Object.freeze([-72 * DEG, 13 * DEG]) as readonly [number, number] });

const LAW: HoverLaw = frozen({
  yaw: 0.42, yawResponse: 1.35,
  accel: 2.0, backAccel: 1.1, sideAccel: 1.15,
  drag: 0.17, hoverBrake: 0.36, sideDamp: 0.35,
  climb: 2.7, sink: 2.2, liftResponse: 1.0,
  tilt: 0, maxTilt: 0,
});

export const airship = craft({
  type: 'airship',
  family: 'special',
  tuning: { law: LAW, tank: frozen({ full: 300, idle: 0.06 }) },
  core: (t) => new SpecialCore('airship', t.law, t.tank),
  health: tough(180, 0.62, 1, 1, 0.55, 10),
  // the gondola, and the envelope over it as its wings
  solid: {
    body: { hx: A.gondolaHalfWidth, hz: A.gondolaHalfLength, y0: A.gondolaBottom, top: A.gondolaTop },
    wings: { hx: A.envelopeRadius, hz: A.envelopeHalfLength - 1, y0: A.envelopeCenter - A.envelopeRadius, top: A.envelopeCenter + A.envelopeRadius },
  },
  seats: seats('pilot', at(0, -0.25, 1.78), [{ mount: LAUNCHER, legs: 1.0 }, at(0.52, -0.20, -1.74)]),
  air: true,
  aloft: (c) => !c.motion.grounded,
});
