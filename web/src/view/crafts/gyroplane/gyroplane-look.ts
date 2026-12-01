import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import { clamp } from '../../../core/num';
import type { CoreOf } from '../../../sim/crafts';
import { craftOf } from '../../../sim/crafts';

const LAW = craftOf('gyroplane').tuning.law;
import { orient, parts, Spin, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

class GyroplaneLook implements CraftLook<'gyroplane'> {
  readonly group = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly prop = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];
  private readonly rotorSpin = new Spin();
  private readonly propSpin = new Spin();
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  constructor() {
    const g = this.group, part = parts();
    const red = 0xcd352a, white = 0xffeee0, dark = 0x30363c, metal = 0xa2acb0;
    part(g, red, [0.82, 0.25, 2.45], 0, -0.38, 0.5);
    part(g, white, [0.68, 0.37, 0.8], 0, -0.19, 1.57).rotation.x = 0.22;
    part(g, metal, [0.15, 0.13, 1.95], 0, -0.27, -1.65);
    part(g, red, [0.16, 0.86, 0.57], 0, 0.06, -2.54).rotation.x = -0.23;
    part(g, white, [1.32, 0.07, 0.41], 0, -0.1, -2.49);
    for (const [y, z] of [[0.10, 0.86], [0.19, -0.02]]) {
      part(g, dark, [0.47, 0.18, 0.42], 0, y - 0.09, z + 0.04);
      part(g, dark, [0.43, 0.63, 0.14], 0, y + 0.21, z - 0.21).rotation.x = 0.17;
    }
    part(g, metal, [0.12, 0.60, 0.10], 0, -0.04, 1.26).rotation.x = -0.24;
    part(g, dark, [0.6, 0.39, 0.45], 0, 0.24, -0.62);
    part(g, metal, [0.15, 2.05, 0.15], 0, 0.88, -0.43).rotation.x = -0.20;
    this.rotor.position.set(0, LAW.WING_Y, 0);
    part(this.rotor, dark, [LAW.WING_X * 2, 0.048, 0.19], 0, 0, 0);
    for (const x of [-3.02, 3.02]) part(this.rotor, white, [0.41, 0.052, 0.20], x, 0, 0);
    this.prop.position.set(0, 0.30, -0.97);
    part(this.prop, dark, [0.105, 1.36, 0.046], 0, 0, 0);
    part(this.prop, metal, [0.23, 0.23, 0.19], 0, 0, 0.02);
    g.add(this.rotor, this.prop);
    const tyre = new THREE.MeshStandardMaterial({ color: dark, roughness: 0.9 });
    const radius = 0.23;
    const ring = new THREE.CylinderGeometry(radius, radius, 0.15, 12).rotateZ(Math.PI / 2);
    for (const [x, z] of [[0, 1.62], [-0.73, -0.38], [0.73, -0.38]]) {
      const wheel = new THREE.Group();
      wheel.position.set(x, radius - LAW.GEAR.height, z);
      const mesh = new THREE.Mesh(ring, tyre);
      mesh.castShadow = true;
      wheel.add(mesh);
      part(wheel, metal, [0.17, 0.12, 0.17], 0, 0, 0);
      g.add(wheel);
      this.wheels.push(wheel);
      part(g, metal, [0.11, 0.39, 0.10], x * 0.62, -0.53, z).rotation.z = x * 0.8;
    }
    this.hide();
  }

  draw(c: CraftView<CoreOf<'gyroplane'>>, { dt, alpha }: CraftFrame) {
    const f = c.core.flight, d = c.core.drawn(alpha);
    orient(this.group, d.p, this.fwd.copy(d.fwd), this.up.copy(d.up));
    const airspeed = c.wreck ? 0 : f.v;
    this.rotor.rotation.y = this.rotorSpin.step(Math.min(36, airspeed * 1.6), 1.9, dt);
    this.prop.rotation.z = this.propSpin.step(c.wreck ? 0 : f.engine * 100, 4, dt);
    for (const wheel of this.wheels) if (f.state === 'ground') wheel.rotation.x += (f.v * dt) / 0.23;
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'gyroplane'> = {
  look: () => new GyroplaneLook(),
  name: 'Gyroplane',
  icon: 'plane',
  chase: { back: 9, up: 3, look: 14, lag: 4, rollLag: 3, fov: (v) => clamp(55 + (v - 12) * 0.35, 55, 66) },
  help: ['A/D steer · W/S nose down/up · Space/Shift throttle · S to lift off after rolling · nose down to brake on the ground · X out · T last safe point',
    'Left thumb: sideways to steer, up/down for the nose. Raise the throttle with the right slider and pull the nose up after rolling. Nose down brakes on the ground.'],
};
