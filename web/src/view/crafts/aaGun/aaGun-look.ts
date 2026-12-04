import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { parts, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';
import type { GunLook } from '../../mount-guns';

// A twin MG on a pedestal, in field grey, turned and lifted with its gunner's aim (TWIN). Its shield stops under the mount's point (sim/crafts/aaGun), so the
// gunner's view over it stays clear.
class AaGunLook implements CraftLook<'aaGun'> {
  readonly group = new THREE.Group();

  constructor() {
    const part = parts(), g = this.group;
    part(g, DARK, [2.0, 0.2, 2.0], 0, 0.1, 0);
    part(g, GREY, [0.45, 0.9, 0.45], 0, 0.65, 0);
    part(g, GREY, [0.5, 0.12, 0.5], 0, 0.9, -0.55);
    part(g, GREY, [0.12, 0.6, 0.12], 0, 0.6, -0.55);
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

const GREY = 0x4f5649, DARK = 0x2c302a, GUN = 0x1c1f20;
/** its cradle and shield turned on the pedestal, the twin barrels lifted (the gunner's seat behind stays put) */
const TWIN: GunLook = {
  seat: 0, pivot: { x: 0, y: 1.1, z: 0 }, trunnion: { x: 0, y: 0.25, z: 0.3 }, muzzle: { x: 0, y: 0, z: 2.0 },
  build(part, turn, lift) {
    part(turn, GREY, [0.75, 0.35, 0.9], 0, 0.15, 0.2);
    part(turn, GREY, [1.3, 0.5, 0.06], 0, 0.05, 0.7);
    for (const x of [-0.18, 0.18]) part(lift, GUN, [0.09, 0.09, 1.8], x, 0, 1.1);
  },
};

export const show: CraftShow<'aaGun'> = {
  look: () => new AaGunLook(),
  guns: [TWIN],
  name: 'Anti-aircraft gun',
  icon: 'gun',
};
