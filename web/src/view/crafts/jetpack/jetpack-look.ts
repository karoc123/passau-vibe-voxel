import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { JET_HEIGHT } from '../../../sim/craft/craft-motion';
import { Kit, SOLID, mesh, once } from '../air-kit';
import { placeYXZ, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A pack worn on the back: two tanks either side of a spine, a nozzle under each, shoulder straps and a belt; written
// in metres at the figure's size (sim/figure.ts: the back at about 0.1 m behind the hips' line, the shoulders 1.07 m
// up). The model's origin is at the soles, the motion's point JET_HEIGHT over them. Its wearer is their own figure
// (sim/seats.ts); left standing, the pack is set down on its nozzles' feet.

const SHELL = 0xc8ccd0, SPINE = 0x2f3337, STRAP = 0x22262a, NOZZLE = 0x55585c, BAND = 0xd0402c;
// the nozzles' mouths: x either side, how high over the soles, how far behind the hips' line
const NOZZLES = [-0.1, 0.1], MOUTH_Y = 0.6, BACK_Z = -0.24;
// how far the pack is set down when no one wears it (its nozzles' mouths just over the ground)
const SET_DOWN = MOUTH_Y - 0.03;

function pack(k: Kit<'solid'>) {
  k.box('solid', 0.08, 0.42, 0.1, 0, 0.88, -0.17, SPINE, { bevel: 0.015 });
  for (const x of NOZZLES) {
    k.rod('solid', { x, y: 0.7, z: BACK_Z }, { x, y: 1.06, z: BACK_Z }, 0.075, 0.075, 10, SHELL);
    k.rod('solid', { x, y: 1.06, z: BACK_Z }, { x, y: 1.11, z: BACK_Z }, 0.075, 0.035, 10, SHELL);
    k.rod('solid', { x, y: 0.94, z: BACK_Z }, { x, y: 0.97, z: BACK_Z }, 0.079, 0.079, 10, BAND);
    // the nozzle: a bell flaring down from the tank's foot
    k.rod('solid', { x, y: 0.7, z: BACK_Z }, { x, y: MOUTH_Y, z: BACK_Z }, 0.04, 0.06, 10, NOZZLE);
    // a shoulder strap over the top and down the chest
    const sx = x * 1.2;
    k.box('solid', 0.045, 0.02, 0.24, sx, 1.08, -0.04, STRAP);
    k.box('solid', 0.045, 0.34, 0.02, sx, 0.9, 0.105, STRAP);
  }
  k.box('solid', 0.36, 0.05, 0.25, 0, 0.7, -0.03, STRAP, { bevel: 0.01 });
}

const geometry = once(() => {
  const k = new Kit<'solid'>();
  pack(k);
  return k.build(['solid']).solid;
});

// the flame: an outer and a core cone under each nozzle, their tips down, scaled by length
const add = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
const cone = (r: number) => new THREE.ConeGeometry(r, 1, 10, 1, true).rotateX(Math.PI).translate(0, -0.5, 0);
const flameGeometry = once(() => ({ outer: cone(0.075), core: cone(0.04) }));

class JetpackLook implements CraftLook<'jetpack'> {
  readonly group = new THREE.Group();
  private readonly pack = new THREE.Group();
  private readonly flames: THREE.Group[] = [];
  private readonly outer = add(0xff7a26, 0.6);
  private readonly core = add(0xbfe0ff, 0.85);

  constructor() {
    this.group.visible = false;
    this.pack.add(mesh(geometry(), SOLID));
    const g = flameGeometry();
    for (const x of NOZZLES) {
      const f = new THREE.Group();
      f.add(new THREE.Mesh(g.outer, this.outer), new THREE.Mesh(g.core, this.core));
      f.position.set(x, MOUTH_Y, BACK_Z);
      f.visible = false;
      this.flames.push(f);
      this.pack.add(f);
    }
    this.group.add(this.pack);
  }

  draw(c: CraftView<CoreOf<'jetpack'>>, { alpha, now }: CraftFrame) {
    placeYXZ(this.group, c.core.drawn(alpha), JET_HEIGHT);
    this.pack.position.y = c.pilot === null ? -SET_DOWN : 0;
    // (a wreck's dead: no flame; the length flickers, the thrust's share of the full climb's)
    const work = c.wreck ? 0 : c.core.motion.throttle, flicker = 0.85 + 0.15 * Math.sin(now * 0.09) * Math.sin(now * 0.037);
    const len = (0.25 + 0.75 * work) * flicker;
    for (const f of this.flames) {
      f.visible = work > 0.05;
      f.scale.set(1, Math.max(0.01, len), 1);
    }
    this.outer.opacity = 0.35 + 0.35 * work;
    this.core.opacity = 0.5 + 0.4 * work;
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'jetpack'> = {
  look: () => new JetpackLook(),
  name: 'Jetpack',
  icon: 'pack',
  chase: { back: 6, up: 2, look: 1.2, drop: JET_HEIGHT },
  help: ['W/S walk or fly ahead and back · A/D turn · Space thrust up (let go: it holds the height while the charge lasts) · Shift down · Z/V sideways · charge: 8 s of thrust, back after 4 s on your feet · E take it off (high up: under a paraglider)',
    'Left stick: ahead, back and turn. Right stick: up for thrust, down to let yourself down, sideways to step aside. The charge comes back on your feet.'],
};
