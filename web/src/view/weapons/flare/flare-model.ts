import { solid, W, weaponModel } from '../weapon-model';

/** where its flare leaves (the hand's frame) */
export const FLARE_MUZZLE = [0, 0.034, 0.234] as const;

// a break-action flare pistol in signal orange: a ribbed grip, trigger guard and hinge, a short fat barrel with a brass
// rim, a hammer and sights
export const flarePistolModel = weaponModel('flare', solid('flare-body', (p) => {
  const { black, gunmetal, steel, steelLight, orange, amber, brass } = W;
  // grip, its ribs and butt
  p.box(orange, [0, -0.068, -0.025], [0.04, 0.115, 0.054], { rx: 0.15 });
  for (const y of [-0.04, -0.07, -0.1]) p.box(black, [0, y, -0.026], [0.044, 0.008, 0.04], { rx: 0.15 });
  p.box(gunmetal, [0, -0.128, -0.035], [0.044, 0.014, 0.06], { rx: 0.15 });
  // frame, hinge
  p.box(orange, [0, 0.005, 0.035], [0.046, 0.04, 0.13]);
  p.rod(steel, [-0.026, 0.0, 0.09], [0.026, 0.0, 0.09], 0.01, 0.01, 6);
  // trigger guard, trigger
  p.box(orange, [0, -0.038, 0.035], [0.016, 0.01, 0.056]);
  p.box(orange, [0, -0.024, 0.06], [0.016, 0.034, 0.01]);
  p.box(steelLight, [0, -0.02, 0.026], [0.01, 0.026, 0.01], { rx: 0.3 });
  // the barrel, its band, rim and bore
  p.rod(orange, [0, 0.034, 0.02], [0, 0.034, 0.21], 0.032, 0.032, 10);
  p.rod(amber, [0, 0.034, 0.11], [0, 0.034, 0.13], 0.035, 0.035, 10);
  p.rod(brass, [0, 0.034, 0.205], [0, 0.034, 0.232], 0.038, 0.038, 10);
  p.rod(black, [0, 0.034, 0.228], [0, 0.034, 0.235], 0.022, 0.022, 8);
  // hammer, rear and front sight
  p.box(gunmetal, [0, 0.045, -0.032], [0.018, 0.034, 0.022], { rx: -0.3 });
  p.box(black, [0, 0.07, 0.03], [0.026, 0.012, 0.016]);
  p.box(black, [0, 0.072, 0.2], [0.012, 0.014, 0.018]);
}));
