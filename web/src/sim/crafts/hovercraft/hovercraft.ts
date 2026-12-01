import { frozen } from '../../../core/frozen';
import { HOVER_HEIGHT, type HovercraftLaw } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { at, rows, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

const LAW: HovercraftLaw = frozen({
  yaw: 1.1, yawResponse: 2.5,
  thrust: 5.5, reverse: 4,
  drag: 0.22, landDrag: 0.3, // 25 m/s (90 km/h) on water, 18 m/s on land
  grip: 0.8, // (it barely holds: it drifts through turns)
});

export const hovercraft = craft({
  type: 'hovercraft',
  family: 'special',
  tuning: { law: LAW, tank: frozen({ full: 210, idle: 0.1 }) },
  core: (t) => new SpecialCore('hovercraft', t.law, t.tank),
  health: tough(150, 0.5, 1, 1, 0.3, 11),
  // the skirt (its collision's probes)
  solid: { body: { hx: 2.9, hz: 6.4, y0: -HOVER_HEIGHT, top: 3.1 } },
  // the pilot in the wheelhouse on the cabin's roof, the legs bent level so that the shoes stay over the cabin's
  // ceiling; the passengers five rows of four between the window pillars
  seats: seats('pilot', at(-0.5, 2.3, 3.0, 1.45), rows(20, [1.55, 0.85, -0.85, -1.55], 1.0, 3.55, 0.82)),
  air: false,
});
