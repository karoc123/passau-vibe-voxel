import * as THREE from 'three';
import { BOLT_SECONDS } from '../../../sim/weapons/crossbow/crossbow';
import { ProjectileView } from '../projectile-view';
import { boxModel, type WeaponView } from '../weapon-view';

function crossbowModel() {
  const wood = 0x755541, steel = 0x363e43, limb = 0x425252, brass = 0xa28450;
  const g = boxModel([
    [wood, [0, -0.02, -0.11], [0.105, 0.15, 0.53]],
    [wood, [0, -0.105, -0.035], [0.077, 0.18, 0.098]],
    [steel, [0, 0.046, 0.29], [0.083, 0.067, 0.72]],
    [brass, [0, 0.075, 0.36], [0.031, 0.018, 0.56]],
    [steel, [0, -0.086, 0.1], [0.04, 0.021, 0.17]],
    [steel, [0, 0.111, 0.24], [0.05, 0.045, 0.08]],
  ]);
  const lay = (ax: number, az: number, bx: number, bz: number, colour: number, width: number, y: number) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(width, width, Math.hypot(ax - bx, az - bz)), new THREE.MeshLambertMaterial({ color: colour }));
    part.position.set((ax + bx) / 2, y, (az + bz) / 2);
    part.rotation.y = Math.atan2(bx - ax, bz - az);
    g.add(part);
  };
  for (const side of [-1, 1]) {
    const x = 0.49 * side;
    lay(0, 0.48, x * 0.58, 0.456, limb, 0.058, 0.055);
    lay(x * 0.58, 0.456, x, 0.30, limb, 0.037, 0.055);
    lay(x, 0.3, 0, 0.045, 0xc3b89f, 0.013, 0.078);
  }
  g.name = 'crossbow-stock-and-limbs';
  return g;
}

function boltModel() {
  const g = boxModel([
    [0x8c9183, [0, 0, -0.09], [0.033, 0.035, 0.72]],
    [0xd9e4e6, [0, 0, 0.28], [0.064, 0.059, 0.09]],
    [0xc9d798, [0, 0, -0.37], [0.146, 0.020, 0.138]],
    [0xb6c783, [0, 0, -0.37], [0.020, 0.122, 0.138]],
  ]);
  g.name = 'crossbow-bolt';
  return g;
}

export function crossbowView(): WeaponView {
  const group = new THREE.Group(), bolts = new ProjectileView(group, 20, boltModel, BOLT_SECONDS);
  return {
    id: 'crossbow', group, recoil: 0.42, model: crossbowModel, fire: { muzzle: [0, 0.075, 0.64], flash: 'puff' },
    event(e) {
      if (e.kind === 'launch') bolts.launch(e);
      else if (e.kind === 'projectileEnd') bolts.stop(e.projectile, e.at, e.hit === 'world' ? 0.35 : 0);
    },
    update(dt) { bolts.update(dt); },
  };
}
