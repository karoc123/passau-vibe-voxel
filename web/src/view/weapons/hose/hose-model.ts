import { solid, W, weaponModel } from '../weapon-model';

/** where the nozzle opens (the hand's frame) */
export const NOZZLE: readonly [number, number, number] = [0, 0, 0.25];
/** where the hose comes into it (the hand's frame): the end of the line drawn from the vehicle */
export const TAIL: readonly [number, number, number] = [0, -0.07, -0.24];

// a branch pipe: the hose coming in at its back to the coupling, the barrel with its pistol grip under and the bale
// over it, the black bumper round its tip
export const hoseModel = weaponModel('hose', solid('hose-nozzle', (p) => {
  const { red, black, steel, steelLight, bright } = W;
  p.rod(red, TAIL, [0, -0.01, -0.12], 0.032, 0.032, 10);
  p.rod(red, [0, -0.01, -0.12], [0, 0, -0.08], 0.032, 0.032, 10);
  p.rod(steel, [0, 0, -0.085], [0, 0, -0.035], 0.038, 0.038, 12);
  for (const a of [0, 1, 2]) p.box(steelLight, [0.039 * Math.cos(a * 2.1), 0.039 * Math.sin(a * 2.1), -0.06], [0.012, 0.012, 0.03]);
  p.rod(steelLight, [0, 0, -0.035], [0, 0, 0.18], 0.03, 0.026, 12);
  p.rod(bright, [0, 0, 0.05], [0, 0, 0.065], 0.032, 0.032, 12);
  p.box(black, [0, -0.07, -0.005], [0.034, 0.11, 0.042], { rx: 0.25 });
  p.box(black, [0, -0.03, 0.01], [0.03, 0.03, 0.03]);
  // the bale over the barrel: two arms and its bar
  for (const x of [-1, 1]) p.box(black, [0.034 * x, 0.025, 0.03], [0.008, 0.008, 0.1], { rx: -0.35 });
  p.box(black, [0, 0.042, -0.012], [0.076, 0.012, 0.014]);
  p.rod(black, [0, 0, 0.18], [0, 0, 0.245], 0.036, 0.04, 12);
  p.rod(steel, [0, 0, 0.245], NOZZLE, 0.022, 0.022, 10);
}));
