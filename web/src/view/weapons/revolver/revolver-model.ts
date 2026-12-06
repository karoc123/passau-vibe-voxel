import { solid, W, weaponModel } from '../weapon-model';

/** where its bullets leave (the hand's frame) */
export const REVOLVER_MUZZLE = [0, 0.075, 0.48] as const;

// a six-shot revolver: a steel frame, a fluted drum with its chambers, a long barrel with an underlug and a top rib, a
// hammer, a wooden grip slanting back
export const revolverModel = weaponModel('revolver', solid('revolver-body', (p) => {
  const { black, gunmetal, steel, steelLight, wood, woodDark } = W;
  // frame and top strap
  p.box(steel, [0, 0.03, 0.02], [0.07, 0.11, 0.22]);
  p.box(steel, [0, 0.115, 0.07], [0.05, 0.03, 0.18]);
  // the drum, its flutes and the chambers in its front face
  p.rod(gunmetal, [0, 0.06, -0.005], [0, 0.06, 0.155], 0.068, 0.068, 12);
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) * Math.PI / 3, r = 0.066, c = (i * Math.PI) / 3;
    p.box(black, [Math.cos(a) * r, 0.06 + Math.sin(a) * r, 0.075], [0.016, 0.016, 0.11], { rz: a });
    p.rod(black, [Math.cos(c) * 0.04, 0.06 + Math.sin(c) * 0.04, 0.15], [Math.cos(c) * 0.04, 0.06 + Math.sin(c) * 0.04, 0.158], 0.014, 0.014, 6);
  }
  // barrel, underlug, ventilated top rib and front sight, the bore
  p.rod(steel, [0, 0.075, 0.15], [0, 0.075, 0.475], 0.026, 0.026, 8);
  p.box(steel, [0, 0.035, 0.31], [0.042, 0.045, 0.32]);
  p.box(steelLight, [0, 0.107, 0.31], [0.022, 0.014, 0.33]);
  for (const z of [0.2, 0.26, 0.32, 0.38]) p.box(black, [0, 0.107, z], [0.024, 0.008, 0.02]);
  p.box(black, [0, 0.125, 0.455], [0.012, 0.03, 0.025]);
  p.rod(black, [0, 0.075, 0.47], [0, 0.075, 0.481], 0.013, 0.013, 6);
  // rear sight, hammer with its spur
  p.box(black, [0, 0.135, -0.06], [0.03, 0.012, 0.02]);
  p.box(gunmetal, [0, 0.11, -0.1], [0.022, 0.05, 0.03], { rx: -0.4 });
  p.box(gunmetal, [0, 0.135, -0.125], [0.03, 0.012, 0.03], { rx: -0.2 });
  // trigger guard and trigger
  p.box(steel, [0, -0.04, 0.05], [0.02, 0.014, 0.1]);
  p.box(steel, [0, -0.01, 0.1], [0.02, 0.05, 0.014]);
  p.box(steelLight, [0, -0.005, 0.04], [0.01, 0.05, 0.012], { rx: 0.3 });
  // the grip: steel backstrap, wooden panels with a darker inlay, the butt
  p.box(steel, [0, -0.08, -0.1], [0.05, 0.2, 0.03], { rx: 0.3 });
  p.box(wood, [0, -0.09, -0.05], [0.074, 0.2, 0.08], { rx: 0.3 });
  for (const x of [-1, 1]) p.box(woodDark, [0.038 * x, -0.09, -0.05], [0.004, 0.13, 0.04], { rx: 0.3 });
  p.box(steel, [0, -0.19, -0.1], [0.07, 0.025, 0.1], { rx: 0.3 });
}));
