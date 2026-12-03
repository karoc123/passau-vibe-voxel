import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { parts, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A twin MG on a pedestal, in field grey. Its shield stops under the mount's point (sim/crafts/aaGun), so the
// gunner's view over it stays clear.
class AaGunLook implements CraftLook<'aaGun'> {
  readonly group = new THREE.Group();

  constructor() {
    const part = parts(), g = this.group, GREY = 0x4f5649, DARK = 0x2c302a, GUN = 0x1c1f20;
    part(g, DARK, [2.0, 0.2, 2.0], 0, 0.1, 0);
    part(g, GREY, [0.45, 0.9, 0.45], 0, 0.65, 0);
    part(g, GREY, [0.5, 0.12, 0.5], 0, 0.9, -0.55);
    part(g, GREY, [0.12, 0.6, 0.12], 0, 0.6, -0.55);
    part(g, GREY, [0.75, 0.35, 0.9], 0, 1.25, 0.2);
    part(g, GREY, [1.3, 0.5, 0.06], 0, 1.15, 0.7);
    for (const x of [-0.18, 0.18]) {
      const barrel = new THREE.Group();
      barrel.position.set(x, 1.35, 0.5);
      barrel.rotation.x = -0.35;
      part(barrel, GUN, [0.09, 0.09, 1.8], 0, 0, 0.9);
      g.add(barrel);
    }
    this.hide();
  }

  draw(c: CraftView<CoreOf<'aaGun'>>, { alpha }: CraftFrame) {
    const d = c.core.drawn(alpha);
    this.group.position.set(d.x, d.y, d.z);
    this.group.rotation.set(0, d.h, 0);
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'aaGun'> = {
  look: () => new AaGunLook(),
  name: 'Anti-aircraft gun',
  icon: 'gun',
};
