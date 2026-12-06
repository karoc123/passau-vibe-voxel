import { frozen } from '../../../core/frozen';
import { JET_HEIGHT, type WingsuitLaw } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { HIPS_UP } from '../../figure';
import { seats, standing } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// Fast and low over the roofs before it is real (owner 2026-12-06): about 108 km/h at 6:1 hands off (a real suit's
// 2.5:1 sank too fast to cross the old town from the Veste), near 170 km/h diving at about 3:1, a flare out of a dive
// a swoop of twenty metres or so. A jump off the cathedral's nave (36 m) flies about 115 m, off a roof 14 m up about
// 50; off the Veste (110 m) about half a kilometre, over the Danube.
const LAW: WingsuitLaw = frozen({
  // on its feet: the jetpack's
  yaw: 2.6, yawResponse: 10, walk: 4.5, walkResponse: 10, step: 1.05,
  jump: 4.5, leap: 3,
  airYaw: 1.3,
  lift: 0.0108, drag: 0.0018,
  dive: 0.6, diveDrag: 0.15, flare: 0.7, flareDrag: 1.5, turnDrag: 0.3,
  // (from 30 m/s a slide of 30 m over 2 s: a tick's loss far under the safe speed)
  skid: 15, terminal: 55,
  // (slower than its glide's speed it is held on a path of about 3:1, gaining speed: off a roof 14 m up it flies)
  pull: 1.5, path: 0.32, pullFrom: 6,
});

export const wingsuit = craft({
  type: 'wingsuit',
  family: 'special',
  // (no tank: what keeps it up is the height it was jumped from)
  tuning: { law: LAW, tank: null },
  core: (t) => new SpecialCore('wingsuit', t.law, t.tank),
  // worn: a crash is its wearer's whole; a skid down onto a roof is no crash, a wall met at speed is
  health: tough(100, 1, 1, 1, 1, 12),
  solid: { light: [{ hx: 0.25, hz: 0.3, fwd: 0, y0: -JET_HEIGHT, top: 1.4 }] },
  // its wearer in it (legs straight), the hips as on foot over the soles; lying on its wings they lie with it
  seats: seats('pilot', standing(HIPS_UP - JET_HEIGHT)),
  air: true,
  aloft: (c) => !c.motion.grounded,
  worn: 'suit',
});
