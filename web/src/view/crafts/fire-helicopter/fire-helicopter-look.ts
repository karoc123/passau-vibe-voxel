import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { CRAFT_SCALE } from '../../../sim/craft/craft-motion';
import { splash } from '../../splash';
import type { CraftFrame, CraftLook, CraftShow } from '../craft-look';
import { HelicopterLook } from '../helicopter-airframe';

const S = CRAFT_SCALE.helicopter;
// The light helicopter's airframe in a fire service's yellow over red, its bucket on the line under it: where the
// host has it hang (sim/craft/bucket.ts), swung about there as a pendulum of the line's length (the page's alone: the
// water still falls from where the host has it), dripping while full, spraying where it is dipped.

const LIVERY = { paint: 0xe2a91e, belly: 0xb8262a };
const ORANGE = 0xe0581c, RIM = 0x2a2c2e, LINE = 0x202224, WATER = 0x4c7f9a;
// the bucket (sim's height; m across at its mouth and its foot), the hook under the belly (the look's frame, m drawn)
const MOUTH = 0.65, FOOT = 0.5, HOOK_Y = -0.75 * S;
// the swing: /s² per m off (g over the line's length) and /s it dies away; m off at most
const PULL = 1, DAMP = 0.5, OFF = 4;
// full over this a drop falls from it now and then (drops a second)
const DRIPPING = 0.9, DRIPS = 14, SPRAYS = 30;

class FireHelicopterLook implements CraftLook<'fireHelicopter'> {
  readonly group = new THREE.Group();
  private readonly heli = new HelicopterLook('fireHelicopter', LIVERY);
  private readonly bucket = new THREE.Group();
  private readonly water: THREE.Mesh;
  private readonly line: THREE.Mesh;
  // the bucket's bottom as drawn, its speed across (the swing), the host's place for it this frame
  private readonly at = new THREE.Vector3();
  private readonly v = new THREE.Vector2();
  private readonly rest = { x: 0, y: 0, z: 0 };
  private readonly hook = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private placed = false;
  private dripT = 0;
  private sprayT = 0;

  constructor() {
    this.group.visible = false;
    const lit = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide });
    const height = 1.2;
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(MOUTH, FOOT, height, 16, 1, true), lit(ORANGE));
    shell.position.y = height / 2;
    const foot = new THREE.Mesh(new THREE.CircleGeometry(FOOT, 16), lit(RIM));
    foot.rotation.x = Math.PI / 2;
    foot.position.y = 0.01;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(MOUTH, 0.04, 6, 16), lit(RIM));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = height;
    this.water = new THREE.Mesh(new THREE.CircleGeometry(1, 16), new THREE.MeshStandardMaterial({ color: WATER, roughness: 0.15 }));
    this.water.rotation.x = -Math.PI / 2;
    // the bridles from the rim up to the line's end
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, r = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1, 4), lit(LINE));
      const x = Math.cos(a) * MOUTH, z = Math.sin(a) * MOUTH, l = Math.hypot(MOUTH, 1.1);
      r.scale.y = l;
      r.position.set(x / 2, height + 0.55, z / 2);
      r.rotation.set(Math.atan2(z, 1.1), 0, -Math.atan2(x, 1.1));
      this.bucket.add(r);
    }
    for (const m of [shell, foot, rim]) { m.castShadow = true; this.bucket.add(m); }
    this.bucket.add(this.water);
    this.line = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 4), lit(LINE));
    this.group.add(this.heli.group, this.bucket, this.line);
  }

  get anchor() { return this.heli.group; }

  draw(c: CraftView<CoreOf<'fireHelicopter'>>, f: CraftFrame) {
    this.heli.draw(c, f);
    this.group.visible = true;
    const core = c.core, b = core.bucket, dt = Math.min(f.dt, 0.1);
    if (!b) return;
    const d = core.drawn(f.alpha), m = core.motion, rest = this.rest, resting = b.where(d, m.velocity, d.h, rest), at = this.at;
    // (a craft first seen, put somewhere else, or its bucket set down or in the water: the bucket where the host has it)
    if (!this.placed || resting || Math.hypot(at.x - rest.x, at.z - rest.z) > 3 * OFF) {
      at.set(rest.x, rest.y, rest.z);
      this.v.set(0, 0);
      this.placed = true;
    } else {
      this.v.x += ((rest.x - at.x) * PULL - this.v.x * DAMP) * dt;
      this.v.y += ((rest.z - at.z) * PULL - this.v.y * DAMP) * dt;
      at.x += this.v.x * dt; at.z += this.v.y * dt;
      const ox = at.x - rest.x, oz = at.z - rest.z, o = Math.hypot(ox, oz);
      if (o > OFF) { at.x = rest.x + ox * OFF / o; at.z = rest.z + oz * OFF / o; }
      // (swung out it rises on its line)
      const k = Math.min(o, OFF) / b.t.line;
      at.y = rest.y + b.t.line * (1 - Math.sqrt(1 - k * k));
    }
    this.bucket.position.copy(at);
    this.bucket.rotation.set(0, d.h, 0);
    const load = c.wreck ? 0 : b.load;
    this.water.visible = load > 0.02;
    const level = 0.05 + 1.1 * load, r = FOOT + (MOUTH - FOOT) * level / 1.2;
    this.water.position.y = level;
    this.water.scale.setScalar(r);
    // the line from the hook to the bridles' meeting
    this.hook.set(0, HOOK_Y / S, 0);
    this.heli.group.updateMatrixWorld();
    this.heli.group.localToWorld(this.hook);
    const dir = this.dir.copy(at).setY(at.y + 2.3).sub(this.hook), len = dir.length();
    this.line.position.copy(this.hook).addScaledVector(dir, 0.5);
    this.line.scale.set(1, Math.max(0.01, len), 1);
    this.line.quaternion.setFromUnitVectors(UP, dir.normalize());
    // full: drops off its foot; dipped: spray round it
    const v = m.velocity;
    if (load > DRIPPING && !b.dipped(rest)) for (this.dripT += dt * DRIPS; this.dripT >= 1; this.dripT--) {
      const a = Math.random() * 2 * Math.PI;
      splash.drop(at.x + Math.cos(a) * FOOT * 0.8, at.y, at.z + Math.sin(a) * FOOT * 0.8, v.x, v.y - 0.5, v.z);
    }
    if (b.dipped(rest) && !c.wreck) for (this.sprayT += dt * SPRAYS; this.sprayT >= 1; this.sprayT--) {
      const a = Math.random() * 2 * Math.PI;
      splash.spray(at.x + Math.cos(a) * MOUTH, b.floor, at.z + Math.sin(a) * MOUTH, 1, 3);
    }
  }

  hide() {
    this.heli.hide();
    this.group.visible = false;
    this.placed = false;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

export const show: CraftShow<'fireHelicopter'> = {
  look: () => new FireHelicopterLook(),
  name: 'Fire helicopter',
  icon: 'helicopter',
  chase: { back: 20 * S, up: 7 * S, look: -2 * S, drop: 0 },
  // (the bucket's two among the first five: the key strip shows those only)
  help: ['W/S nose down and up · A/D turn · Space climb · dip the bucket into the river to fill it · left mouse or {KeyG} drop the water on a fire · Shift descend · {KeyZ}/{KeyV} sideways · E get out',
    'Left stick: forward, back and turn. Right stick: climb, descend, slide. Hover low over the river to fill the bucket, then Drop over a fire.'],
};
