import { solid, W, weaponModel } from '../weapon-model';

// a demolition charge: four sticks of explosive in olive wrap, bound by black tape, a detonator box on top with its
// wires running into the sticks and a red lamp (a solid of its own: it blinks once set)
const block = solid('charge-block', (p) => {
  const { black, gunmetal, olive, oliveDark, tan, red, amber, steelLight } = W;
  for (const [x, y] of [[-0.04, -0.025], [0.04, -0.025], [-0.04, 0.025], [0.04, 0.025]]) {
    p.box(x < 0 === y < 0 ? olive : oliveDark, [x, y, 0.06], [0.078, 0.048, 0.22]);
    p.box(tan, [x, y, 0.172], [0.06, 0.03, 0.004]);
  }
  for (const z of [0.0, 0.12]) p.box(black, [0, 0, z], [0.17, 0.106, 0.026]);
  // the detonator, its switch, its wires
  p.box(gunmetal, [0, 0.07, 0.06], [0.06, 0.035, 0.07]);
  p.box(steelLight, [0.018, 0.09, 0.08], [0.012, 0.008, 0.016]);
  p.rod(red, [-0.02, 0.07, 0.025], [-0.04, 0.05, -0.02], 0.004, 0.004, 4);
  p.rod(amber, [0.02, 0.07, 0.025], [0.04, 0.05, -0.02], 0.004, 0.004, 4);
  p.rod(red, [-0.04, 0.05, -0.02], [-0.04, 0.05, 0.0], 0.004, 0.004, 4);
  p.rod(amber, [0.04, 0.05, -0.02], [0.04, 0.05, 0.0], 0.004, 0.004, 4);
});
const lamp = solid('charge-lamp', (p) => {
  p.box(W.signal, [-0.012, 0.092, 0.06], [0.016, 0.012, 0.016]);
});

/** the charge as thrown, set and in the hand */
export const chargeModel = weaponModel('charge', block, lamp);

// the remote in the hand while a charge is out: a grey box, a small screen, its aerial and red button
export const remoteModel = weaponModel('charge-remote', solid('charge-remote-body', (p) => {
  const { black, gunmetal, steel, signal, glass } = W;
  p.box(steel, [0, 0, 0.04], [0.06, 0.03, 0.11]);
  p.box(gunmetal, [0, -0.002, -0.005], [0.062, 0.032, 0.03]);
  p.box(glass, [0, 0.016, 0.065], [0.036, 0.004, 0.03]);
  p.rod(signal, [0, 0.015, 0.025], [0, 0.024, 0.025], 0.011, 0.011, 8);
  p.rod(black, [0.02, 0.01, 0.09], [0.02, 0.01, 0.2], 0.004, 0.003, 4);
  p.rod(black, [0.02, 0.01, 0.2], [0.02, 0.01, 0.208], 0.007, 0.007, 6);
}));
