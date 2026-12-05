import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { GLIDER_HEIGHT } from '../../../sim/craft/craft-motion';
import { FIGURE_SCALE } from '../../../sim/figure';
import { Kit, SOLID, levels, mesh, once } from '../air-kit';
import { placeYXZ, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A pilot seated in the harness under a 10 m arc of wing, its lines 6-7 m long. The model's origin is at the feet, the
// motion's point GLIDER_HEIGHT over them (the pilot's middle): drawn that much lower. Near the camera (within NEAR m)
// the wing in narrow cells with an airfoil's section, open mouths and many lines; further out in wider cells, few lines.

const NEAR = 70;
const SUIT = 0x2c4a63, HARNESS = 0x2b2f33, SKIN = 0xd9a27c, HELMET = 0xf0f0ea, VISOR = 0x1d2a33, BOOT = 0x3b3027;
const LINE = 0x4d5e63, RISER = 0x22262a, MOUTH = 0x5a3a1c;
const ORANGE = 0xe0a030, YELLOW = 0xf3cf6a, WHITE = 0xf4efe4;

// the wing: an arc round the pilot (radius R, its middle CY over the feet), out to EDGE radians either side; the chord
// 2.6 m in the middle tapering to 1.5 at the tips, the leading edge ahead of the pilot
const R = 6, CY = 1.6, EDGE = 1.08, Z = 0.15;
const chordAt = (a: number) => 2.6 - (1.1 * Math.abs(a)) / EDGE;
// the section from the leading edge back: how far along the chord, the top over and the bottom under the arc (by chord)
const SECTION = [[0, 0.01, -0.01], [0.06, 0.06, -0.035], [0.25, 0.08, -0.04], [0.55, 0.055, -0.025], [1, 0.006, -0.004]] as const;
const COARSE = [SECTION[0], SECTION[2], SECTION[4]] as const;

/** a point of the wing at angle a: s along the chord from the leading edge, h over the arc (by chord) */
function at(a: number, s: number, h: number) {
  const c = chordAt(a), r = R + h * c;
  return new THREE.Vector3(r * Math.sin(a), CY + r * Math.cos(a), Z + c * (0.42 - s));
}

const RISERS = [-1, 1].map((sx) => new THREE.Vector3(sx * 0.24, 1.42, -0.05));

function wing(k: Kit<'solid'>, fine: boolean) {
  const cells = fine ? 27 : 9, section = fine ? SECTION : COARSE;
  for (let i = 0; i < cells; i++) {
    const a0 = -EDGE + (2 * EDGE * i) / cells, a1 = a0 + (2 * EDGE) / cells, mid = (a0 + a1) / 2;
    // (orange and yellow by threes; the outermost cells white, so that its span reads from below)
    const band = Math.floor(i / (fine ? 3 : 1));
    const hex = Math.abs(mid) > EDGE - (fine ? 0.17 : 0.25) ? WHITE : band % 2 ? ORANGE : YELLOW;
    k.hull('solid', [a0, a1].flatMap((a) => section.flatMap(([s, top, bottom]) => [at(a, s, top), at(a, s, bottom)])), hex);
    // the cell's mouth: a dark slot under the leading edge (the cells' middle ones only, the tips closed)
    if (fine && Math.abs(mid) < EDGE - 0.2) {
      const m0 = a0 + 0.012, m1 = a1 - 0.012;
      k.hull('solid', [m0, m1].flatMap((a) => [at(a, 0.015, -0.012), at(a, 0.05, -0.038), at(a, 0.02, -0.045)]), MOUTH);
    }
  }
  // the lines: from the cells' undersides (ahead, middle and behind on every few ribs) down to the risers at the
  // shoulders, and the brake lines from the trailing edge
  const ribs = fine ? 13 : 5;
  for (let i = 0; i < ribs; i++) {
    const a = -EDGE * 0.92 + (2 * EDGE * 0.92 * i) / (ribs - 1);
    const riser = RISERS[a < 0 ? 0 : 1], chord = fine ? [0.12, 0.4, 0.7, 0.97] : [0.15, 0.7];
    for (const s of chord) k.rod('solid', riser, at(a, s, -0.03), 0.006, 0.006, 3, s > 0.9 ? 0xd8dde0 : LINE);
  }
}

function harness(k: Kit<'solid'>, fine: boolean) {
  // the seat, the back with its protector and reserve, the risers up to the shoulders' carabiners
  k.box('solid', 0.5, 0.2, 0.62, 0, 0.66, 0.0, HARNESS, { bevel: fine ? 0.04 : 0 });
  k.box('solid', 0.46, 0.6, 0.2, 0, 1.0, -0.36, HARNESS, { rx: -0.15, bevel: fine ? 0.04 : 0 });
  if (fine) {
    k.box('solid', 0.36, 0.3, 0.34, 0, 0.58, -0.2, 0x3f4a55, { bevel: 0.05 });
    k.box('solid', 0.3, 0.14, 0.18, 0, 0.66, 0.42, 0xc8502c, { bevel: 0.03 });
    for (const sx of [-1, 1]) {
      k.box('solid', 0.06, 0.5, 0.06, sx * 0.24, 0.95, -0.1, 0x31373d);
      k.rod('solid', { x: sx * 0.24, y: 1.17, z: -0.05 }, RISERS[sx < 0 ? 0 : 1], 0.02, 0.02, 4, RISER);
    }
  }
}

// a pilot seated in the harness: legs hanging forward, hands up on the brakes; written at a grown-up's size and drawn
// at the figure's (sim/figure.ts) like every other one, the hips kept on the harness's seat
function pilot(k: Kit<'solid'>) {
  k.box('solid', 0.42, 0.55, 0.28, 0, 1.14, -0.12, SUIT, { rx: -0.2, bevel: 0.04 });
  k.box('solid', 0.22, 0.24, 0.22, 0, 1.55, -0.08, SKIN, { bevel: 0.03 });
  k.box('solid', 0.28, 0.17, 0.3, 0, 1.68, -0.08, HELMET, { bevel: 0.05 });
  k.box('solid', 0.24, 0.07, 0.03, 0, 1.57, 0.06, VISOR);
  for (const sx of [-1, 1]) {
    k.box('solid', 0.17, 0.5, 0.19, sx * 0.12, 0.66, 0.38, SUIT, { rx: 1.25, bevel: 0.03 });
    k.box('solid', 0.16, 0.48, 0.17, sx * 0.12, 0.32, 0.66, SUIT, { rx: 0.1, bevel: 0.03 });
    k.box('solid', 0.17, 0.1, 0.27, sx * 0.12, 0.06, 0.72, BOOT, { bevel: 0.02 });
    k.box('solid', 0.12, 0.55, 0.13, sx * 0.3, 1.5, -0.08, SUIT, { rz: -sx * 0.25, bevel: 0.02 });
    k.box('solid', 0.1, 0.1, 0.1, sx * 0.36, 1.72, -0.08, 0x1f2326);
  }
}

const geometry = once(() => {
  const build = (fine: boolean) => {
    const k = new Kit<'solid'>();
    wing(k, fine);
    harness(k, fine);
    return k.build(['solid']).solid;
  };
  const figure = new Kit<'solid'>();
  pilot(figure);
  return { near: build(true), far: build(false), pilot: figure.build(['solid']).solid };
});

class ParagliderLook implements CraftLook<'paraglider'> {
  readonly group = new THREE.Group();
  private readonly pilot = new THREE.Group();

  constructor() {
    this.group.visible = false;
    const g = geometry(), HIPS = new THREE.Vector3(0, 0.88, -0.05);
    this.group.add(levels(mesh(g.near, SOLID), mesh(g.far, SOLID), NEAR));
    this.pilot.name = 'figure'; // (tools/looks.mjs measures it)
    this.pilot.scale.setScalar(FIGURE_SCALE);
    this.pilot.position.copy(HIPS).multiplyScalar(1 - FIGURE_SCALE);
    this.pilot.add(mesh(g.pilot, SOLID));
    this.group.add(this.pilot);
  }

  // (a player flying it is drawn in the harness as their own figure: sim/seats.ts; the harness's own pilot only
  // while it is flown by no one)
  draw(c: CraftView<CoreOf<'paraglider'>>, { alpha }: CraftFrame) {
    placeYXZ(this.group, c.core.drawn(alpha), GLIDER_HEIGHT);
    this.pilot.visible = c.pilot === null;
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'paraglider'> = {
  look: () => new ParagliderLook(),
  name: 'Paraglider',
  icon: 'plane',
  chase: { back: 13, up: 3.5, look: 3, drop: GLIDER_HEIGHT },
  help: ['A/D steer · W dive · S brake (flare to land) · Q grappling hook at the middle of the view (again: let go) · E fold it away (falling: X opens it again)',
    'Left stick: turn, dive and brake. The hook buttons over the thumbs: grappling hook at the middle of the view (again: let go). Fold paraglider: a free fall; falling, Open paraglider.'],
};
