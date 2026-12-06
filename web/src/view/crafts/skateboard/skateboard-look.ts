import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { SKATE_HEIGHT } from '../../../sim/craft/craft-motion';
import { Kit, SOLID, mesh, once } from '../air-kit';
import { placeYXZ, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A board of street size, in metres: a deck 0.8 m long with both ends kicked up, two trucks and four wheels. The
// model's origin is at the wheels' contact, the motion's point SKATE_HEIGHT over it; its rider is their own figure,
// standing across it. On a rail the trucks throw sparks.

const GRIP = 0x1d1f22, PLY = 0xc98f4a, TRUCK = 0x9aa0a6, WHEEL = 0xf1ead2;
const LEN = 0.56, WIDE = 0.2, DECK_Y = 0.09, KICK = 0.12, KICK_UP = 0.28;
const AXLE_Z = 0.25, AXLE_Y = 0.028, WHEEL_X = 0.085, WHEEL_R = 0.028;

const geometry = once(() => {
  const k = new Kit<'solid'>();
  // the flat middle, then each end's kick turned up off it
  k.box('solid', WIDE, 0.012, LEN, 0, DECK_Y, 0, PLY, { bevel: 0.004 });
  k.box('solid', WIDE - 0.004, 0.003, LEN, 0, DECK_Y + 0.007, 0, GRIP);
  for (const e of [1, -1]) {
    const z = e * (LEN / 2 + KICK / 2 * Math.cos(KICK_UP)), y = DECK_Y + KICK / 2 * Math.sin(KICK_UP);
    k.box('solid', WIDE, 0.012, KICK, 0, y, z, PLY, { rx: -e * KICK_UP, bevel: 0.004 });
    k.box('solid', WIDE - 0.004, 0.003, KICK, 0, y + 0.007 * Math.cos(KICK_UP), z, GRIP, { rx: -e * KICK_UP });
    // a truck: its baseplate and hanger, the axle through the wheels
    k.box('solid', 0.06, 0.03, 0.05, 0, DECK_Y - 0.022, e * AXLE_Z, TRUCK);
    k.rod('solid', { x: -WHEEL_X, y: AXLE_Y, z: e * AXLE_Z }, { x: WHEEL_X, y: AXLE_Y, z: e * AXLE_Z }, 0.008, 0.008, 6, TRUCK);
    k.box('solid', 0.13, 0.022, 0.03, 0, AXLE_Y + 0.012, e * AXLE_Z, TRUCK);
    for (const s of [1, -1]) {
      k.rod('solid', { x: s * (WHEEL_X - 0.018), y: AXLE_Y, z: e * AXLE_Z }, { x: s * (WHEEL_X + 0.018), y: AXLE_Y, z: e * AXLE_Z }, WHEEL_R, WHEEL_R, 10, WHEEL);
    }
  }
  return k.build(['solid']).solid;
});

const SPARKS = 14;

class SkateboardLook implements CraftLook<'skateboard'> {
  readonly group = new THREE.Group();
  private readonly board = new THREE.Group();
  private readonly sparks: THREE.Points;
  private readonly at = new Float32Array(SPARKS * 3);

  constructor() {
    this.group.visible = false;
    this.board.add(mesh(geometry(), SOLID));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3));
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffc46b, size: 0.05, transparent: true, opacity: 0.95,
      depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sparks.frustumCulled = false;
    this.sparks.visible = false;
    this.board.add(this.sparks);
    this.group.add(this.board);
  }

  draw(c: CraftView<CoreOf<'skateboard'>>, { alpha, now }: CraftFrame) {
    const m = c.core.motion;
    placeYXZ(this.group, c.core.drawn(alpha), SKATE_HEIGHT);
    // sparks off the trucks on a rail, thrown back along the way it goes
    const on = (m.trick === 1 || m.trick === 2) && !c.wreck;
    this.sparks.visible = on;
    if (on) {
      const back = m.trick === 1 ? -1 : 0, side = m.trick === 2 ? 1 : 0;
      for (let i = 0; i < SPARKS; i++) {
        const r = Math.sin(now * 0.013 + i * 12.9898) * 43758.5453, f = r - Math.floor(r), g = (f * 7.31) % 1, h = (f * 3.77) % 1;
        const e = i % 2 ? 1 : -1;
        this.at[3 * i] = (g - 0.5) * 0.1 + side * (h - 0.5) * 0.6;
        this.at[3 * i + 1] = 0.01 + h * 0.12;
        this.at[3 * i + 2] = e * AXLE_Z * (1 - side) + back * f * 0.6;
      }
      this.sparks.geometry.attributes.position.needsUpdate = true;
    }
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'skateboard'> = {
  look: () => new SkateboardLook(),
  name: 'Skateboard',
  icon: 'board',
  group: 'Road',
  chase: { back: 4.5, up: 1.8, look: 1, drop: SKATE_HEIGHT },
  help: ['W push · S brake · A/D carve (in the air: spin) · Space ollie (onto a kerb, a rail or a low wall: grind it; Space again to hop off, A/D for a side) · Shift hold a manual · E step off',
    'Left stick: up to push, down to brake, sideways to carve. Right stick: flick up to ollie (and off a rail), hold down for a manual.'],
};
