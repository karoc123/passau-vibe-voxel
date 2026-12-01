import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { parts, placeYXZ, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

class JetskiLook implements CraftLook<'jetski'> {
  readonly group = new THREE.Group();

  constructor() {
    const part = parts(), g = this.group;
    const dark = 0x222b32, orange = 0xff7328, trim = 0xf1eddf;
    part(g, dark, [1.03, 0.27, 2.45], 0, -0.08, -0.3);
    part(g, orange, [1.23, 0.22, 2.58], 0, 0.11, -0.23);
    part(g, orange, [0.83, 0.25, 0.82], 0, 0.15, 0.99);
    part(g, orange, [0.42, 0.22, 0.56], 0, 0.20, 1.30).rotation.x = -0.18;
    part(g, trim, [0.77, 0.25, 0.95], 0, 0.30, 0.70).rotation.x = 0.10;
    part(g, orange, [0.30, 0.42, 0.60], 0, 0.58, 0.50).rotation.x = -0.20;
    part(g, dark, [0.68, 0.08, 0.12], 0, 0.97, 0.28);
    part(g, dark, [0.34, 0.21, 0.82], 0, 0.43, -0.46);
    part(g, dark, [0.28, 0.32, 0.73], 0, 0.68, -0.54);
    for (const x of [-0.43, 0.43]) part(g, dark, [0.29, 0.05, 0.95], x, 0.25, -0.49);
    this.hide();
  }

  draw(c: CraftView<CoreOf<'jetski'>>, { alpha }: CraftFrame) {
    const d = c.core.drawn(alpha);
    placeYXZ(this.group, { ...d, bank: d.roll });
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'jetski'> = {
  look: () => new JetskiLook(),
  name: 'Jet ski',
  icon: 'boat',
};
