import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { Kit, SOLID, levels, mesh, once } from '../air-kit';
import type { CraftFrame, CraftLook, CraftShow } from '../craft-look';

// A 5-inch FPV quad, 0.25 m motor to motor; the origin its middle, nose -z (as its camera looks). Its own pilot sees
// through its camera, so only others see this: a carbon X frame, the battery strapped on top, the camera in its cage
// ahead, four motors with their props (orange ahead, grey behind, so that others can tell where it looks), the
// antenna aft. Near the camera (within NEAR m) in its parts, further out a few boxes.

const NEAR = 12;
const CARBON = 0x26292b, ORANGE = 0xd4562c, GREY = 0x9aa3a8, METAL = 0x8a9095, BATTERY = 0xd8c040, LENS = 0x101418;
const MOTORS = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const, ARM = 0.088;

function build(fine: boolean) {
  const k = new Kit<'solid'>(), sides = fine ? 10 : 6;
  // the plates and the arms in an X
  k.box('solid', 0.05, 0.004, 0.1, 0, -0.008, 0, CARBON);
  if (fine) k.box('solid', 0.046, 0.003, 0.09, 0, 0.012, 0, CARBON);
  for (const [x, z] of MOTORS) k.box('solid', 0.016, 0.005, 0.13, (x * ARM) / 2, -0.006, (z * ARM) / 2, CARBON, { ry: Math.atan2(x, z) });
  // the battery on top, its strap; the camera in its cage at the nose, its lens; the antenna aft
  k.box('solid', 0.034, 0.026, 0.072, 0, 0.028, 0.005, BATTERY, { bevel: fine ? 0.003 : 0 });
  k.box('solid', 0.026, 0.022, 0.026, 0, 0.006, -0.05, ORANGE, { bevel: fine ? 0.002 : 0 });
  if (fine) {
    k.box('solid', 0.036, 0.003, 0.012, 0, 0.042, 0.005, CARBON);
    k.rod('solid', { x: 0, y: 0.006, z: -0.062 }, { x: 0, y: 0.006, z: -0.07 }, 0.008, 0.007, 8, LENS);
    k.rod('solid', { x: 0, y: 0.01, z: 0.045 }, { x: 0, y: 0.05, z: 0.065 }, 0.002, 0.002, 4, CARBON);
  }
  // the motors and their props: two blades crossed (near), a flat disc further out
  for (const [x, z] of MOTORS) {
    const mx = x * ARM, mz = z * ARM, hex = z < 0 ? ORANGE : GREY;
    k.rod('solid', { x: mx, y: -0.004, z: mz }, { x: mx, y: 0.016, z: mz }, 0.011, 0.011, sides, METAL);
    if (fine) for (const a of [0.4, 0.4 + Math.PI / 1.5, 0.4 + (2 * Math.PI) / 1.5]) {
      k.box('solid', 0.012, 0.003, 0.062, mx + Math.sin(a) * 0.031, 0.02, mz + Math.cos(a) * 0.031, hex, { ry: a, rz: 0.15 });
    } else k.rod('solid', { x: mx, y: 0.019, z: mz }, { x: mx, y: 0.021, z: mz }, 0.06, 0.06, 8, hex);
  }
  return k.build(['solid']).solid;
}

const geometry = once(() => ({ near: build(true), far: build(false) }));

class DroneLook implements CraftLook<'drone'> {
  readonly group = new THREE.Group();

  constructor() {
    this.group.visible = false;
    const g = geometry();
    this.group.add(levels(mesh(g.near, SOLID), mesh(g.far, SOLID), NEAR));
  }

  draw(c: CraftView<CoreOf<'drone'>>, { alpha }: CraftFrame) {
    const d = c.core.drawn(alpha);
    this.group.position.set(d.position.x, d.position.y, d.position.z);
    this.group.quaternion.set(d.attitude.x, d.attitude.y, d.attitude.z, d.attitude.w);
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'drone'> = {
  look: () => new DroneLook(),
  name: 'Drone',
  icon: 'plane',
};
