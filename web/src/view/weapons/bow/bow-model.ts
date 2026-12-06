import { solid, W, weaponModel } from '../weapon-model';

/** where its arrow leaves (the hand's frame): the arrow's head */
export const BOW_MUZZLE = [0, 0.0, 0.69] as const;

// a recurve bow seen drawn: the hand at the string's nock (the origin), a wooden riser ahead with its leather grip and
// arrow rest, laminated limbs curving back towards the archer and their tips flicking forward again, the string from
// each tip to the nock, an arrow laid on with its fletching and a steel head
export const bowModel = weaponModel('bow', solid('bow-body', (p) => {
  const { black, steelLight, wood, woodDark, woodLight, wrap, cord, red, blade, amber } = W;
  const RISER = 0.5;
  // the riser: its body thickening at the grip, the leather grip, the shelf and rest
  p.box(woodDark, [0, 0, RISER], [0.03, 0.34, 0.045]);
  p.box(wood, [0, 0.0, RISER + 0.01], [0.034, 0.12, 0.05]);
  p.box(wrap, [0, -0.06, RISER + 0.005], [0.038, 0.09, 0.054]);
  p.box(black, [0.02, 0.025, RISER - 0.01], [0.008, 0.012, 0.03]);
  // the limbs: laid in segments bending back from the riser, the tips recurved forward, a light lamination face
  const pts: [number, number][] = [[0.17, RISER], [0.3, RISER - 0.04], [0.42, RISER - 0.1], [0.52, RISER - 0.17], [0.57, RISER - 0.2], [0.61, RISER - 0.18]];
  for (const s of [-1, 1]) {
    for (let i = 1; i < pts.length; i++) {
      const [ay, az] = pts[i - 1], [by, bz] = pts[i], t = 0.026 - 0.003 * i;
      p.box(i < pts.length - 1 ? wood : woodDark, [0, s * (ay + by) / 2, (az + bz) / 2], [0.034 - 0.003 * i, Math.hypot(by - ay, bz - az) + 0.01, t],
        { rx: s * Math.atan2(bz - az, by - ay) });
      if (i < pts.length - 1) p.box(woodLight, [0, s * (ay + by) / 2, (az + bz) / 2 + 0.003], [0.02, Math.hypot(by - ay, bz - az), 0.004],
        { rx: s * Math.atan2(bz - az, by - ay) });
    }
    // the string from the tip back to the nock
    const [ty, tz] = pts[pts.length - 1];
    p.rod(cord, [0, s * ty, tz - 0.01], [0, 0, 0.0], 0.003, 0.003, 4);
  }
  // the arrow: its shaft, the nock, the fletching (a cock feather red), the steel head
  p.rod(woodLight, [0, 0, -0.01], [0, 0, 0.64], 0.0045, 0.0045, 6);
  p.box(amber, [0, 0, -0.005], [0.012, 0.012, 0.02]);
  p.box(red, [0, 0.012, 0.06], [0.002, 0.016, 0.08]);
  for (const s of [-1, 1]) p.box(blade, [0.01 * s, -0.006, 0.06], [0.016, 0.002, 0.08], { rz: s * 0.5 });
  p.hull(steelLight, [[0, 0, 0.69], [-0.008, 0, 0.64], [0.008, 0, 0.64], [0, 0.008, 0.64], [0, -0.008, 0.64]]);
}));
