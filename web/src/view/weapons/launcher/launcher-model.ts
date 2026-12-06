import { solid, W, weaponModel } from '../weapon-model';

/** where its grenade leaves (the hand's frame) */
export const LAUNCHER_MUZZLE = [0, 0.0, 0.38] as const;

// a revolving grenade launcher, olive: a fat short barrel with bands and a front grip, a big drum of four chambers, a
// frame with a sight over it, a pistol grip and a folding wire stock
export const launcherModel = weaponModel('launcher', solid('launcher-body', (p) => {
  const { black, gunmetal, steel, olive, oliveDark, oliveLight, glass, amber } = W;
  // the barrel, its bands, rim and bore
  p.rod(olive, [0, 0.0, 0.06], [0, 0.0, 0.37], 0.055, 0.055, 12);
  for (const z of [0.14, 0.24]) p.rod(oliveDark, [0, 0.0, z], [0, 0.0, z + 0.025], 0.059, 0.059, 12);
  p.rod(black, [0, 0.0, 0.36], [0, 0.0, 0.385], 0.062, 0.062, 12);
  p.rod(gunmetal, [0, 0.0, 0.38], [0, 0.0, 0.386], 0.042, 0.042, 12);
  // the front grip under it
  p.box(oliveDark, [0, -0.06, 0.22], [0.05, 0.03, 0.08]);
  p.box(black, [0, -0.13, 0.22], [0.042, 0.12, 0.045], { rx: 0.1 });
  // the drum: its chambers' bulges round it and their rims behind
  p.rod(oliveLight, [0, -0.02, -0.12], [0, -0.02, 0.06], 0.07, 0.07, 12);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, x = Math.cos(a) * 0.055, y = -0.02 + Math.sin(a) * 0.055;
    p.rod(olive, [x, y, -0.11], [x, y, 0.05], 0.036, 0.036, 8);
    p.rod(amber, [x, y, -0.125], [x, y, -0.11], 0.026, 0.026, 8);
  }
  p.rod(steel, [0, -0.02, 0.06], [0, -0.02, 0.07], 0.03, 0.03, 8);
  // the frame over the drum and its sight with a lens
  p.box(gunmetal, [0, 0.07, -0.04], [0.05, 0.03, 0.34]);
  p.box(black, [0, 0.07, -0.18], [0.07, 0.07, 0.04]);
  p.box(black, [0, 0.105, 0.06], [0.05, 0.04, 0.07]);
  p.box(glass, [0, 0.11, 0.096], [0.036, 0.024, 0.004]);
  // the pistol grip, trigger guard and trigger
  p.box(black, [0, -0.13, -0.18], [0.046, 0.13, 0.06], { rx: 0.3 });
  p.box(gunmetal, [0, -0.09, -0.12], [0.02, 0.012, 0.08]);
  p.box(steel, [0, -0.08, -0.125], [0.01, 0.03, 0.01], { rx: 0.3 });
  // the wire stock and its pad
  for (const x of [-1, 1]) p.rod(gunmetal, [0.022 * x, 0.06, -0.2], [0.022 * x, 0.02, -0.4], 0.008, 0.008, 6);
  p.rod(gunmetal, [0, -0.04, -0.2], [0, -0.02, -0.4], 0.008, 0.008, 6);
  p.box(black, [0, 0.0, -0.41], [0.06, 0.12, 0.025]);
}));
