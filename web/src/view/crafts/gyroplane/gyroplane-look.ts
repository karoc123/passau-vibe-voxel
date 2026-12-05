import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import { clamp } from '../../../core/num';
import { craftOf, type CoreOf } from '../../../sim/crafts';
import { Kit, Lamps, ROLES, SOLID, disc, leg, levels, loft, mesh, meshes, once, panel, propeller, superellipsoid, wheel,
  type Parts, type Sec, type Station } from '../air-kit';
import { orient, Spin, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// An open tandem gyroplane (as an MTOsport), nose +z, its wheels GEAR.height under the flight's point: a red and white
// pod open on top with the pilot ahead and the passenger behind and above, a low windscreen, the engine behind them
// with its pusher propeller, the mast up to the two-bladed rotor (WING_X its half span, WING_Y its height), the keel
// back to a tail with end plates and a fin. Near the camera (within NEAR m) with its seats, panel, springs and
// see-through screen, further out the same shape coarser, its screen painted on.

const LAW = craftOf('gyroplane').tuning.law, WHEELS = LAW.GEAR.height;
const NEAR = 60;
const RED = 0xcd352a, WHITE = 0xf2ece2, DARK = 0x30363c, METAL = 0xa2acb0, INSIDE = 0x3a3f45, GLASS = 0x2a4250, TYRE = 0x1c1c1c;
const PROP = { y: 0.3, z: -0.97, r: 0.68 };
const WHEEL_R = 0.23;
const WHEELS_AT = [[0, 1.62], [-0.73, -0.38], [0.73, -0.38]] as const;

// the pod: its nose, then the cockpit open over the COAMING back to the engine's firewall
const COAMING = 0.3;
const NOSE: Station[] = [
  { z: 2.08, y: -0.2, w: 0.08, h: 0.08 },
  { z: 1.85, y: -0.18, w: 0.3, h: 0.3, p: 2.4 },
  { z: 1.4, y: -0.12, w: 0.42, h: 0.4, p: 2.6 },
];
const TUB: Station[] = [
  { z: 1.4, y: -0.12, w: 0.42, h: 0.4, p: 2.6 },
  { z: 0.5, y: -0.1, w: 0.44, h: 0.43, p: 2.8 },
  { z: -0.3, y: -0.06, w: 0.42, h: 0.44, p: 2.8 },
  { z: -0.75, y: 0.02, w: 0.3, h: 0.38, p: 2.6 },
];
const STAB: [Sec, Sec] = [{ x: 0, y: -0.12, z: -2.28, chord: 0.42, t: 0.05 }, { x: 0.64, y: -0.12, z: -2.3, chord: 0.38, t: 0.04 }];
const FIN: [Sec, Sec] = [{ x: 0, y: -0.1, z: -2.2, chord: 0.62, t: 0.06 }, { x: 0, y: 0.78, z: -2.5, chord: 0.42, t: 0.04 }];

// red underneath, white over a line along the sides
const paint = (c: THREE.Vector3) => ['solid', c.y < -0.2 ? RED : WHITE] as const;

function build(fine: boolean) {
  const k: Parts = new Kit(), around = fine ? 18 : 8;
  loft(k, NOSE, around, paint);
  // (the tub's top: the seats' cushions and the floor seen from above, dark)
  loft(k, TUB, around, (c, n) => (n.y > 0.999 ? ['solid', INSIDE] : paint(c)), [-1, COAMING]);
  // the engine and its cowling behind the seats, the windscreen
  k.hull('solid', superellipsoid({ x: 0, y: 0.32, z: -0.55 }, { x: 0.3, y: 0.3, z: 0.42 }, 2.4, {}, fine ? 8 : 4, fine ? 14 : 8), RED);
  k.hull(fine ? 'glass' : 'solid', [-1, 1].flatMap((sx) => [
    { x: sx * 0.36, y: 0.24, z: 1.42 }, { x: sx * 0.38, y: 0.24, z: 1.3 }, { x: sx * 0.32, y: 0.74, z: 1.16 }, { x: sx * 0.32, y: 0.72, z: 1.12 }]), GLASS);
  // the keel under the propeller's disc and up to the tail, the mast up to the rotor's head
  const keel = { x: 0, y: -0.47, z: -1.25 };
  k.rod('solid', { x: 0, y: -0.47, z: -0.6 }, keel, 0.06, 0.06, fine ? 8 : 4, METAL);
  k.rod('solid', keel, { x: 0, y: -0.18, z: -2.45 }, 0.06, 0.05, fine ? 8 : 4, METAL);
  k.rod('solid', { x: 0, y: -0.1, z: -0.45 }, { x: 0, y: LAW.WING_Y - 0.12, z: -0.05 }, 0.07, 0.06, fine ? 8 : 4, METAL);
  k.box('solid', 0.2, 0.16, 0.26, 0, LAW.WING_Y - 0.12, -0.03, DARK, { bevel: fine ? 0.03 : 0 });
  // the tail: the stabiliser with its end plates, the fin
  for (const sx of [-1, 1]) {
    const s = sx > 0 ? STAB : STAB.map((q) => ({ ...q, x: -q.x })) as [Sec, Sec];
    panel(k, s[0], s[1], WHITE);
    panel(k, { x: sx * 0.66, y: -0.3, z: -2.22, chord: 0.5, t: 0.03 }, { x: sx * 0.66, y: 0.12, z: -2.3, chord: 0.42, t: 0.03 }, RED, true);
  }
  // (in two panels, so that the colours meet along a line)
  const band = { x: 0, y: 0.42, z: -2.38, chord: 0.5, t: 0.05 };
  panel(k, FIN[0], band, WHITE, true);
  panel(k, band, FIN[1], RED, true);
  // the gear: the main wheels on their spring, the nose wheel's fork (the wheels themselves turn: GyroplaneLook)
  for (const [x, z] of WHEELS_AT) {
    const axle = { x, y: WHEEL_R - WHEELS, z };
    if (x === 0) leg(k, { x: 0, y: -0.4, z: z - 0.15 }, axle, 0.04, METAL, 0xd8dde0);
    else k.rod('solid', { x: x * 0.4, y: -0.42, z }, { x: x * 0.92, y: axle.y, z }, 0.045, 0.035, fine ? 6 : 4, METAL);
  }
  if (fine) {
    // inside: the panel, the two seats one behind and over the other, the control stick
    k.box('solid', 0.62, 0.18, 0.12, 0, 0.28, 1.36, DARK, { rx: -0.35, bevel: 0.02 });
    for (const [y, z] of [[0.1, 0.86], [0.19, -0.02]]) {
      k.box('solid', 0.47, 0.16, 0.42, 0, y - 0.09, z + 0.04, DARK, { bevel: 0.03 });
      k.box('solid', 0.43, 0.63, 0.12, 0, y + 0.21, z - 0.21, DARK, { rx: 0.17, bevel: 0.03 });
    }
    k.rod('solid', { x: 0, y: -0.1, z: 1.26 }, { x: 0, y: 0.42, z: 1.12 }, 0.02, 0.02, 4, METAL);
    // the stripe along the sides, the engine's exhaust and radiator, the rotor's prerotator shaft
    for (const sx of [-1, 1]) {
      k.box('solid', 0.012, 0.05, 1.7, sx * 0.43, -0.18, 0.55, RED);
      k.rod('solid', { x: sx * 0.22, y: 0.18, z: -0.8 }, { x: sx * 0.3, y: 0.1, z: -1.0 }, 0.035, 0.035, 5, METAL);
    }
    k.box('solid', 0.36, 0.2, 0.04, 0, 0.42, -0.13, DARK);
    k.rod('solid', { x: 0.1, y: 0.55, z: -0.55 }, { x: 0.1, y: LAW.WING_Y - 0.2, z: -0.1 }, 0.02, 0.02, 4, DARK);
  }
  return k.build(ROLES);
}

const geometry = once(() => ({ near: build(true), far: build(false) }));
const parts = once(() => {
  const rotor = new Kit<'solid'>(), prop: Parts = new Kit(), tyre: Parts = new Kit();
  // the rotor: two blades, their tips white
  for (const sx of [-1, 1]) {
    rotor.box('solid', LAW.WING_X - 0.6, 0.05, 0.19, sx * (0.15 + (LAW.WING_X - 0.6) / 2), 0, 0, DARK);
    rotor.box('solid', 0.45, 0.052, 0.2, sx * (LAW.WING_X - 0.225), 0, 0, WHITE);
  }
  rotor.box('solid', 0.36, 0.08, 0.24, 0, 0, 0, METAL, { bevel: 0.02 });
  propeller(prop, { blades: 3, r: PROP.r, chord: 0.12, hex: DARK, spinner: METAL, hub: 0.11, nose: 0.22 });
  wheel(tyre, 0, 0, 0, WHEEL_R, 0.15, TYRE, METAL, 12);
  return { rotor: rotor.build(['solid']).solid, prop: prop.build(['solid']).solid, wheel: tyre.build(['solid']).solid };
});

class GyroplaneLook implements CraftLook<'gyroplane'> {
  readonly group = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly prop = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];
  private readonly rotorSpin = new Spin();
  private readonly propSpin = new Spin();
  private readonly lamps = new Lamps(this.group, 0.06);
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  constructor() {
    const g = geometry(), p = parts();
    this.group.add(levels(meshes(g.near), meshes(g.far), NEAR));
    this.rotor.position.set(0, LAW.WING_Y, 0);
    this.rotor.add(mesh(p.rotor, SOLID));
    // (a pusher: its spinner aft)
    this.prop.position.set(0, PROP.y, PROP.z);
    const blades = mesh(p.prop, SOLID);
    blades.rotation.y = Math.PI;
    this.prop.add(blades, disc(PROP.r));
    this.group.add(this.rotor, this.prop);
    for (const [x, z] of WHEELS_AT) {
      const w = new THREE.Group();
      w.position.set(x, WHEEL_R - WHEELS, z);
      w.add(mesh(p.wheel, SOLID));
      this.group.add(w);
      this.wheels.push(w);
    }
    // red on the left (+x: the nose is +z), green on the right, on the tail's end plates
    this.lamps.add(0xff2a1a, 0.68, 0.12, -2.3).add(0x22ff55, -0.68, 0.12, -2.3);
    this.hide();
  }

  draw(c: CraftView<CoreOf<'gyroplane'>>, { dt, alpha, night, now }: CraftFrame) {
    const f = c.core.flight, d = c.core.drawn(alpha);
    orient(this.group, d.p, this.fwd.copy(d.fwd), this.up.copy(d.up));
    const airspeed = c.wreck ? 0 : f.v;
    this.rotor.rotation.y = this.rotorSpin.step(Math.min(36, airspeed * 1.6), 1.9, dt);
    this.prop.rotation.z = this.propSpin.step(c.wreck ? 0 : f.engine * 100, 4, dt);
    for (const wheel of this.wheels) if (f.state === 'ground') wheel.rotation.x += (f.v * dt) / WHEEL_R;
    this.lamps.update(night, now);
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'gyroplane'> = {
  look: () => new GyroplaneLook(),
  name: 'Gyroplane',
  icon: 'plane',
  chase: { back: 9, up: 3, look: 14, lag: 4, rollLag: 3, fov: (v) => clamp(55 + (v - 12) * 0.35, 55, 66) },
  help: ['A/D steer · W/S nose down/up · Space/Shift throttle · S to lift off after rolling · nose down to brake on the ground · E out · T last safe point',
    'Left thumb: sideways to steer, up/down for the nose. Raise the throttle with the right slider and pull the nose up after rolling. Nose down brakes on the ground.'],
};
