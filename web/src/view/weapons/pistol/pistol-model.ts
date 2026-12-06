import { solid, W, weaponModel } from '../weapon-model';

/** where its bullets leave (the hand's frame) */
export const PISTOL_MUZZLE = [0, 0.07, 0.235] as const;

// a semi-automatic pistol: a squared steel slide with its serrations, ejection port and sights over a black polymer
// frame with an accessory rail, the barrel's crown, a trigger guard, a slanting grip with its stippled panels, a
// magazine base and a slide stop
export const pistolModel = weaponModel('pistol', solid('pistol-body', (p) => {
  const { black, gunmetal, steel, steelLight, oliveDark, brass } = W;
  // the slide, its top flat, the ejection port and the brass of a round in it, the rear serrations
  p.box(steel, [0, 0.07, 0.085], [0.034, 0.038, 0.3]);
  p.box(steelLight, [0, 0.09, 0.085], [0.022, 0.004, 0.28]);
  p.box(black, [0.0172, 0.075, 0.07], [0.002, 0.018, 0.06]);
  p.box(brass, [0.012, 0.078, 0.07], [0.008, 0.01, 0.02]);
  for (let i = 0; i < 6; i++) for (const x of [-1, 1]) p.box(gunmetal, [0.0175 * x, 0.07, -0.045 + 0.009 * i], [0.002, 0.03, 0.004]);
  // the front serrations, the crown of the barrel and its bore
  for (let i = 0; i < 3; i++) for (const x of [-1, 1]) p.box(gunmetal, [0.0175 * x, 0.07, 0.19 + 0.01 * i], [0.002, 0.026, 0.004]);
  p.rod(gunmetal, [0, 0.07, 0.228], [0, 0.07, 0.236], 0.012, 0.012, 8);
  p.rod(black, [0, 0.07, 0.233], [0, 0.07, 0.2365], 0.006, 0.006, 6);
  // the sights: a notch at the rear, a post with a white dot in front
  p.box(black, [-0.008, 0.096, -0.05], [0.008, 0.01, 0.012]);
  p.box(black, [0.008, 0.096, -0.05], [0.008, 0.01, 0.012]);
  p.box(black, [0, 0.096, 0.215], [0.006, 0.01, 0.01]);
  p.box(W.blade, [0, 0.1, 0.209], [0.004, 0.004, 0.002]);
  // the frame under the slide, the dust cover with its rail and its slots
  p.box(black, [0, 0.038, 0.1], [0.03, 0.026, 0.25]);
  p.box(black, [0, 0.022, 0.17], [0.026, 0.012, 0.09]);
  for (const z of [0.14, 0.16, 0.18, 0.2]) p.box(gunmetal, [0, 0.015, z], [0.028, 0.004, 0.008]);
  // slide stop and take-down lever
  p.box(gunmetal, [0.017, 0.045, 0.06], [0.004, 0.008, 0.04]);
  p.box(gunmetal, [0.016, 0.045, 0.11], [0.004, 0.01, 0.012]);
  // trigger guard (squared at its front) and trigger
  p.box(black, [0, -0.008, 0.065], [0.016, 0.008, 0.09]);
  p.box(black, [0, 0.008, 0.107], [0.016, 0.03, 0.008]);
  p.box(steelLight, [0, 0.008, 0.055], [0.007, 0.028, 0.008], { rx: 0.25 });
  // the grip: slanting back, a beavertail, stippled panels, the magazine's base below
  p.box(black, [0, -0.045, -0.02], [0.032, 0.13, 0.055], { rx: 0.28 });
  p.box(black, [0, 0.04, -0.06], [0.03, 0.012, 0.03], { rx: -0.3 });
  for (const x of [-1, 1]) p.box(oliveDark, [0.0165 * x, -0.05, -0.022], [0.002, 0.085, 0.04], { rx: 0.28 });
  p.box(gunmetal, [0, -0.113, -0.04], [0.034, 0.012, 0.06], { rx: 0.28 });
  p.box(gunmetal, [0, -0.005, 0.0], [0.034, 0.012, 0.01]);
}));
