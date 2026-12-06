import { solid, W, weaponModel } from '../weapon-model';

// m the bottle is held up by: the hand round its shoulder, not its carry handle, so the bottle shows in the first
// person view, not below the screen
const LIFT = 0.2;
// where its horn opens, by its carry handle
const MOUTH: readonly [number, number, number] = [0.06, -0.08, 0.22];
/** where its horn opens (the hand's frame): the muzzle its powder leaves */
export const HORN: readonly [number, number, number] = [MOUTH[0], MOUTH[1] + LIFT, MOUTH[2]];

// a red cylinder with its carry handle, the squeeze lever over it, the valve with its gauge and pin, a label on its
// front, the black hose down its side and up to the horn pointing ahead
const body = solid('extinguisher-body', (p) => {
  const { red, signal, black, steel, steelLight, bright, blade } = W;
  p.rod(red, [0, -0.38, 0], [0, -0.04, 0], 0.07, 0.07, 16);
  p.rod(black, [0, -0.392, 0], [0, -0.36, 0], 0.073, 0.073, 16);
  p.rod(signal, [0, -0.09, 0], [0, -0.075, 0], 0.0715, 0.0715, 16);
  p.rod(red, [0, -0.04, 0], [0, 0, 0], 0.07, 0.03, 16);
  p.rod(steel, [0, 0, 0], [0, 0.045, 0], 0.022, 0.02, 10);
  // the carry handle in the hand, the lever squeezed down onto it, the pin through both
  p.box(black, [0, 0.035, 0.03], [0.03, 0.012, 0.13]);
  p.box(black, [0, 0.062, 0.025], [0.03, 0.01, 0.12], { rx: -0.15 });
  p.rod(steelLight, [-0.022, 0.048, -0.025], [0.022, 0.048, -0.025], 0.005, 0.005, 6);
  // the gauge on the valve's side
  p.rod(steelLight, [-0.018, 0.02, 0], [-0.034, 0.02, 0], 0.014, 0.014, 10);
  p.rod(bright, [-0.034, 0.02, 0], [-0.036, 0.02, 0], 0.011, 0.011, 10);
  p.box(blade, [0, -0.21, 0.068], [0.08, 0.12, 0.006]);
  // the hose: off the valve, down the body's side under a clip, up to the horn
  p.rod(black, [0.02, 0.02, 0.01], [0.075, -0.16, 0.04], 0.009, 0.009, 6);
  p.box(black, [0.072, -0.16, 0.03], [0.012, 0.02, 0.03]);
  p.rod(black, [0.075, -0.16, 0.04], [0.06, -0.1, 0.08], 0.009, 0.009, 6);
  p.rod(black, [0.06, -0.1, 0.08], MOUTH, 0.012, 0.035, 10);
});
export const extinguisherModel = weaponModel('extinguisher', () => { const b = body(); b.position.y = LIFT; return b; });
