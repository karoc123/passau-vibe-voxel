import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import type { CoreOf } from '../../../sim/crafts';
import { JET_HEIGHT } from '../../../sim/craft/craft-motion';
import { Kit, SOLID, mesh, once } from '../air-kit';
import { placeYXZ, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';

// A suit's wings: one from each arm down to the hip, one between the legs; written in metres at the figure's size with
// its limbs spread all the way (view/figure-frame.ts: the wrists at about 0.6 m out, 0.86 m up). The wearer is their
// own figure (sim/seats.ts), lying in the air and standing on their feet as the craft is drawn; the wings fold to
// their sides as the limbs do. Left standing, the suit hangs spread on a stand.

const SKIN = 0xf06a1e, EDGE = 0x22262a, POLE = 0x55585c;
// the arms' wings' root at the body's side, from where they unfold
const SIDE = 0.19, T = 0.012;
const slab = (k: Kit<'solid'>, pts: readonly [number, number][], hex: number) =>
  k.hull('solid', pts.flatMap(([x, y]) => [{ x, y, z: -T }, { x, y, z: T }]), hex);

// an arm's wing, x from its root at SIDE outward on side (1 left, -1 right; built mirrored, not scaled so: a mirror
// turns its faces inside out)
const wingOn = (side: number) => {
  const k = new Kit<'solid'>();
  slab(k, ([[0.01, 1.05], [0.41, 0.86], [0.38, 0.8], [-0.02, 0.32]] as const).map(([x, y]) => [side * x, y]), SKIN);
  k.rod('solid', { x: side * 0.01, y: 1.05, z: 0 }, { x: side * 0.41, y: 0.86, z: 0 }, 0.02, 0.02, 6, EDGE);
  return k.build(['solid']).solid;
};
const armWings = once(() => [wingOn(1), wingOn(-1)]);
const legWing = once(() => {
  const k = new Kit<'solid'>();
  slab(k, [[0, 0.6], [0.2, 0.07], [-0.2, 0.07]], SKIN);
  return k.build(['solid']).solid;
});
// the stand an unworn suit hangs on: a pole on a foot, a bar at the shoulders
const stand = once(() => {
  const k = new Kit<'solid'>();
  k.box('solid', 0.5, 0.04, 0.5, 0, 0.02, -0.12, POLE);
  k.rod('solid', { x: 0, y: 0, z: -0.12 }, { x: 0, y: 1.12, z: -0.12 }, 0.025, 0.025, 8, POLE);
  k.box('solid', 1.3, 0.035, 0.035, 0, 1.08, -0.06, POLE);
  return k.build(['solid']).solid;
});

class WingsuitLook implements CraftLook<'wingsuit'> {
  // (placed at the motion's point and turned about it as the wearer's figure is; the model's soles JET_HEIGHT under)
  readonly group = new THREE.Group();
  private readonly model = new THREE.Group();
  private readonly arms: THREE.Object3D[] = [];
  private readonly legs: THREE.Object3D;
  private readonly stand: THREE.Object3D;

  constructor() {
    this.group.visible = false;
    for (const side of [1, -1]) {
      const m = mesh(armWings()[side > 0 ? 0 : 1], SOLID);
      m.position.x = side * SIDE;
      this.arms.push(m);
      this.model.add(m);
    }
    this.legs = mesh(legWing(), SOLID);
    this.stand = mesh(stand(), SOLID);
    this.model.add(this.legs, this.stand);
    this.model.position.y = -JET_HEIGHT;
    this.group.add(this.model);
  }

  draw(c: CraftView<CoreOf<'wingsuit'>>, { alpha }: CraftFrame) {
    placeYXZ(this.group, c.core.drawn(alpha));
    // (worn: as far spread as the wearer's limbs, the motion's throttle; on its stand all the way)
    const worn = c.pilot !== null, w = worn ? c.core.motion.throttle : 1;
    this.stand.visible = !worn;
    for (const m of this.arms) { m.visible = w > 0.1; m.scale.x = Math.max(w, 0.01); }
    this.legs.visible = w > 0.1;
    this.legs.scale.x = Math.max(w, 0.01);
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

export const show: CraftShow<'wingsuit'> = {
  look: () => new WingsuitLook(),
  name: 'Wingsuit',
  icon: 'wing',
  chase: { back: 5.5, up: 1.6, look: 0.8, drop: JET_HEIGHT },
  help: ['W/S walk · A/D turn · Space jump (off an edge: fly) · in the air W dive, S flare, A/D turn · X or E open the paraglider · on your feet E take it off',
    'Left stick: walk and turn; in the air up to dive, down to flare, sideways to turn. Jump: off an edge to fly. The paraglider button opens the canopy in the air.'],
};
