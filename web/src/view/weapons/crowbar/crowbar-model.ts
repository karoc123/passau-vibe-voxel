import { solid, W, weaponModel } from '../weapon-model';

// a red-painted crowbar: a flat chisel end below the hand, a black grip, the long bar bending into its hook with a split
// claw at the tip
export const crowbarModel = weaponModel('crowbar', solid('crowbar-body', (p) => {
  const { black, gunmetal, red, steelLight, bright } = W;
  // the chisel end, bent a little
  p.box(steelLight, [0, -0.012, -0.21], [0.034, 0.012, 0.06], { rx: -0.25 });
  // the grip, its ridges
  p.box(black, [0, 0, -0.04], [0.036, 0.036, 0.28]);
  for (const z of [-0.14, -0.08, -0.02, 0.04]) p.box(gunmetal, [0, 0, z], [0.04, 0.04, 0.012]);
  // the bar (six-sided)
  p.rod(red, [0, 0, -0.18], [0, 0, 0.62], 0.016, 0.016, 6);
  // the hook: the bar bending up and back in steps
  const bend: [number, number][] = [[0.62, 0], [0.67, 0.012], [0.71, 0.04], [0.735, 0.08], [0.74, 0.12], [0.725, 0.16], [0.695, 0.185]];
  for (let i = 1; i < bend.length; i++) p.rod(red, [0, bend[i - 1][1], bend[i - 1][0]], [0, bend[i][1], bend[i][0]], 0.016, 0.016, 6);
  // the claw: two prongs with a slot between them, bare steel
  for (const x of [-1, 1]) p.box(bright, [0.008 * x, 0.19, 0.67], [0.012, 0.02, 0.06], { rx: 0.4 });
}));
