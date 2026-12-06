import { solid, W, weaponModel } from '../weapon-model';

// a hand grenade: an olive segmented body, its fuse head on top, the spoon down its side, the pin and its ring
export const grenadeModel = weaponModel('grenade', solid('grenade-body', (p) => {
  const { olive, oliveDark, steel, steelLight, bright, brass } = W;
  const Z = 0.04;
  // the body (rounded: narrower caps over and under its belly) and its grooves round and down it
  p.rod(olive, [0, -0.05, Z], [0, -0.035, Z], 0.026, 0.038, 10);
  p.rod(olive, [0, -0.035, Z], [0, 0.02, Z], 0.04, 0.04, 10);
  p.rod(olive, [0, 0.02, Z], [0, 0.038, Z], 0.038, 0.026, 10);
  for (const y of [-0.02, 0.0]) p.rod(oliveDark, [0, y, Z], [0, y + 0.005, Z], 0.042, 0.042, 10);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    p.box(oliveDark, [Math.cos(a) * 0.04, -0.008, Z + Math.sin(a) * 0.04], [0.006, 0.06, 0.006], { ry: -a });
  }
  // the fuse head, the spoon along the side, the pin through the head and its ring
  p.rod(steel, [0, 0.038, Z], [0, 0.062, Z], 0.016, 0.016, 8);
  p.box(steelLight, [0.02, 0.064, Z], [0.04, 0.006, 0.018]);
  p.box(steelLight, [0.045, 0.02, Z], [0.006, 0.09, 0.018], { rz: 0.12 });
  p.rod(bright, [-0.02, 0.052, Z], [0.02, 0.052, Z], 0.003, 0.003, 4);
  const R = 0.016, cx = -0.036, cy = 0.052;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, b = ((i + 1) * Math.PI) / 4;
    p.rod(brass, [cx, cy + Math.sin(a) * R, Z + Math.cos(a) * R], [cx, cy + Math.sin(b) * R, Z + Math.cos(b) * R], 0.003, 0.003, 4);
  }
}));
