import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CraftView } from '../../../client/sim-client';
import { clamp } from '../../../core/num';
import { craftOf, type CoreOf } from '../../../sim/crafts';
import { box, orient, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A twin-engined bomber, ~12 m long, 17 m span, nose +z, its wheels GEAR.height under the flight's point (the
// fuselage's middle). Sand with brown patches over a pale blue belly, a glazed nose for the bomb aimer, a canopy on
// top, two engines on a shoulder wing, twin fins on the tailplane's ends, the gear down: told apart from the olive
// fighter, the white floatplane and the red and white jet by its size and outline as much as by its colours.

const SAND = 0xc9a86b, BROWN = 0x6e4c2c, BELLY = 0xa3bccb, GLASS = 0x1c2630, DARK = 0x26282b, METAL = 0x4a4d52, RED = 0xa8281f;

const LAW = craftOf('bomberPlane').tuning.law, WHEELS = LAW.GEAR!.height;
// the engines' nacelles across, the wing's height and middle along
const ENGINE_X = 3.0, WY = LAW.WING_Y, WZ = LAW.WING_Z;

class BomberPlaneLook implements CraftLook<'bomberPlane'> {
  readonly group = new THREE.Group();
  private readonly props: THREE.Group[] = [];
  private readonly lamps: { mesh: THREE.Mesh; base: THREE.Color; strobe?: boolean }[] = [];
  private readonly nose: THREE.Mesh;
  private spin = 0;
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  constructor() {
    const half = (x: number, f: (s: number) => THREE.BufferGeometry[]) => [...f(x), ...f(-x)];
    const parts = [
      // fuselage: the middle, the rear tapering in two boxes, a pale belly under all of it, the nose's frame
      box(1.7, 1.8, 6.4, 0, 0, 1.0, SAND),
      box(1.4, 1.5, 2.6, 0, 0.1, -3.4, SAND),
      box(0.9, 1.0, 1.8, 0, 0.3, -5.5, SAND),
      box(1.72, 0.35, 6.42, 0, -0.75, 1.0, BELLY),
      box(1.42, 0.3, 2.62, 0, -0.55, -3.4, BELLY),
      box(1.74, 1.82, 0.12, 0, 0, 4.2, DARK),
      // the brown patches on top
      box(1.74, 0.62, 1.6, 0, 0.6, 0.0, BROWN),
      box(1.44, 0.5, 1.2, 0, 0.61, -3.0, BROWN),
      // the canopy's frame on top and its back; the passengers' blister's frame behind the wing
      box(1.04, 0.08, 1.54, 0, 1.52, 2.9, DARK),
      box(1.0, 0.55, 0.5, 0, 1.15, 1.9, SAND),
      box(1.16, 0.06, 1.66, 0, 1.4, -1.0, DARK),
      // the shoulder wing (two halves, a little dihedral), pale under, brown patches, red tips
      ...half(1, (s) => [
        box(7.4, 0.24, 2.3, s * 4.55, WY, WZ, SAND, 0, s * 0.04),
        box(7.4, 0.04, 2.3, s * 4.55, WY - 0.14, WZ, BELLY, 0, s * 0.04),
        // (each a little over the wing's faces, raised with its dihedral where it lies)
        box(2.4, 0.28, 1.4, s * 6.0, WY + 0.06, WZ - 0.3, BROWN, 0, s * 0.04),
        box(0.5, 0.28, 2.32, s * 8.05, WY + 0.14, WZ, RED, 0, s * 0.04),
      ]),
      // the engines: a nacelle under each wing, its cowling dark, its exhaust behind
      ...half(ENGINE_X, (x) => [
        box(1.1, 1.1, 3.8, x, WY - 0.2, WZ + 0.6, SAND),
        box(1.16, 1.16, 0.9, x, WY - 0.2, WZ + 2.4, DARK),
        box(0.9, 0.35, 0.5, x, WY - 0.85, WZ - 1.1, BELLY),
      ]),
      // the tailplane and its two fins at its ends, red tips
      box(5.8, 0.14, 1.3, 0, 0.6, -5.7, SAND),
      ...half(2.9, (x) => [
        box(0.14, 2.1, 1.4, x, 1.3, -5.9, SAND, 0.15),
        box(0.16, 0.4, 1.0, x, 2.3, -6.1, RED, 0.15),
        box(0.18, 0.5, 0.8, x, 1.3, -5.7, BROWN, 0.15),
      ]),
      // the gear down: a leg and a wheel under each engine, the nose wheel under the cockpit
      ...half(ENGINE_X, (x) => [
        box(0.16, WHEELS - 0.4, 0.16, x, -0.25 - (WHEELS - 0.4) / 2 + 0.2, WZ + 0.6, METAL),
        box(0.35, 0.8, 0.8, x, -WHEELS + 0.4, WZ + 0.6, DARK),
      ]),
      box(0.12, WHEELS - 0.9, 0.12, 0, -0.9 - (WHEELS - 0.9) / 2 + 0.25, 3.6, METAL),
      box(0.25, 0.55, 0.55, 0, -WHEELS + 0.275, 3.6, DARK),
    ];
    const body = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 }));
    body.castShadow = body.receiveShadow = true;
    // the glazed nose, the canopy and the blister seen through, onto the bomb aimer, the pilot and the passengers
    // (sim/crafts/bomber-plane/). The nose's own, left out for the page's bomb aimer: its faces a hand's breadth from
    // the eye would cross the sight's view
    const clear = new THREE.MeshStandardMaterial({ color: GLASS, roughness: 0.15, transparent: true, opacity: 0.35, depthWrite: false });
    this.nose = new THREE.Mesh(mergeGeometries([box(1.5, 1.5, 1.2, 0, -0.05, 4.85, GLASS), box(1.0, 1.0, 0.6, 0, -0.15, 5.7, GLASS)]), clear);
    const glass = new THREE.Mesh(mergeGeometries([box(0.96, 0.6, 1.46, 0, 1.2, 2.9, GLASS), box(1.1, 0.5, 1.6, 0, 1.12, -1.0, GLASS)]), clear);
    this.group.add(body, glass, this.nose);
    // the propellers: three blades and a spinner each, a faint disc so that they read as spinning at any frame rate
    for (const x of [ENGINE_X, -ENGINE_X]) {
      const prop = new THREE.Group(), blade = (a: number) => box(0.16, 1.3, 0.05, 0, 0.65, 0, DARK).rotateZ(a);
      prop.add(new THREE.Mesh(mergeGeometries([blade(0), blade(2.094), blade(-2.094), box(0.36, 0.36, 0.5, 0, 0, 0.15, RED)]),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })),
      new THREE.Mesh(new THREE.CircleGeometry(1.3, 24), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide })));
      prop.position.set(x, WY - 0.2, WZ + 2.9);
      this.props.push(prop);
      this.group.add(prop);
    }
    // lights: red at the left tip (+x: the nose is +z), green at the right, white at the tail, a strobe on a fin
    const lamp = (hex: number, x: number, y: number, z: number, strobe = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.16), new THREE.MeshBasicMaterial({ color: hex }));
      m.position.set(x, y, z);
      this.group.add(m);
      this.lamps.push({ mesh: m, base: new THREE.Color(hex), strobe });
    };
    lamp(0xff2a1a, 8.38, WY + 0.3, WZ);
    lamp(0x22ff55, -8.38, WY + 0.3, WZ);
    lamp(0xffffff, 0, 0.3, -6.45);
    lamp(0xffffff, 2.9, 2.6, -6.4, true);
    this.group.visible = false;
  }

  draw(c: CraftView<CoreOf<'bomberPlane'>>, { dt, alpha, night, now, mount }: CraftFrame) {
    const f = c.core.flight, d = c.core.drawn(alpha);
    this.group.visible = true;
    this.nose.visible = !mount;
    orient(this.group, d.p, this.fwd.copy(d.fwd), this.up.copy(d.up));
    // the propellers by the engines (0..1; a wreck's stand), turning opposite ways; the lamps by the night
    if (!c.wreck) this.spin += (12 + 36 * f.engine) * dt;
    this.props[0].rotation.z = this.spin;
    this.props[1].rotation.z = -this.spin;
    const k = 1 + 3 * night;
    for (const l of this.lamps) {
      const on = !l.strobe || now % 1000 < 80;
      (l.mesh.material as THREE.MeshBasicMaterial).color.copy(l.base).multiplyScalar(on ? k : 0.15);
    }
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'bomberPlane'> = {
  look: () => new BomberPlaneLook(),
  name: 'Bomber plane',
  icon: 'plane',
  chase: { back: 22, up: 6, look: 40, lag: 3, rollLag: 2.5, fov: (v) => clamp(58 + (v - 30) * 0.3, 58, 72) },
  help: ['A/D turn · W/S nose down/up · Space/Shift throttle up and down · C to the bomb sight (another player can take it) · E out (high up: under a paraglider) · T last safe point',
    'Left thumb: sideways to turn, up/down for the nose. Right slider: throttle. The bomb sight is the second seat.'],
};
