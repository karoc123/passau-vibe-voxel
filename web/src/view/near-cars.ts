import * as THREE from 'three';

import type { VehicleId } from '../sim/contract/ids';
import { SEATS } from '../sim/seats';
import { VEHICLES } from '../sim/vehicles';
import {
  AMBER, beacons, cabin, CHROME, ends, flare, GLASS, inside, mirror, PAINT, parts, PLATE, RIM, ROLES, seams, SERVICE, shell, SILVER,
  STEEL, TRIM, TYRE, wheel, type Look, type Parts, type Role,
} from './near-parts';
import { NEAR_TRUCKS } from './near-trucks';

// The traffic's looks, each built fine (near the camera: within the distance view/near-far.ts gives its gap between
// the levels, the nearest NEAR_CARS of a type at once) and coarse (the rest) by one function. The size of the type's
// boxes (sim/vehicles.ts model: its roof as high, a walker stands on the boxes' top), its wheels where the physics has
// them. Opened (a player in it): the panes see-through and, fine, the cabin's inside drawn.

/** (on every device: a type's triangles grow with the cars near, not with the traffic) */
export const NEAR_CARS = 40;

const lamp = (k: Parts, role: Role, w: number, h: number, x: number, y: number, z: number, c = 0xffffff) => {
  for (const sx of [-1, 1]) k.box(role, w, h, 0.016, sx * x, y, z, c);
};
const round = (k: Parts, r: number, x: number, y: number, z: number, c = 0xffffff, bezel = CHROME) => {
  for (const sx of [-1, 1]) {
    k.rod('dark', { x: sx * x, y, z: z - 0.03 }, { x: sx * x, y, z: z + 0.012 }, r + 0.02, r + 0.02, 12, bezel);
    k.rod('head', { x: sx * x, y, z: z - 0.02 }, { x: sx * x, y, z: z + 0.02 }, r, r, 12, c);
  }
};

/** the traffic's car (4.4 x 1.8 x 1.67 m): a compact hatchback */
function car(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.35, -1.3], WR = 0.31, BELT = 1.0;
  shell(k, [[2.12, 0.3], [2.2, 0.42], [2.2, 0.72], [2.12, 0.84], [0.95, BELT], [-2.0, BELT], [-2.18, 0.96], [-2.2, 0.5], [-2.12, 0.3]],
    1.8, { wheels: WHEELS, r: WR, arch: 0.42, sill: 0.24 });
  cabin(k, { belt: BELT, top: 1.6, side: 0.84, lean: 0.2, roof: 0.06, glass, posts: [
    { front: [0.95, 0.12], back: [0.86, 0.03] }, { front: [-0.32, -0.32], back: [-0.42, -0.42], hex: TRIM },
    { front: [-1.45, -1.35], back: [-1.98, -1.5] }] });
  for (const sx of [-1, 1]) {
    mirror(k, sx, 0.84, 1.02, 0.72);
    for (const z of [0.35, -0.72]) k.box('dark', 0.02, 0.03, 0.14, sx * 0.905, 0.9, z, TRIM);
    k.box('dark', 0.012, 0.08, 1.8, sx * 0.905, 0.28, 0.025, TRIM);
    k.box('dark', 0.12, 0.05, 0.016, sx * 0.72, 0.47, 2.205, AMBER);
    k.box('tail', 0.016, 0.15, 0.12, sx * 0.905, 0.86, -2.1, 0xffffff);
    for (const z of WHEELS) wheel(k, sx, 0.8, z, WR, 0.22);
  }
  seams(k, 0.9, [[0.93, 0.3, BELT], [-0.37, 0.3, BELT], [-1.25, 0.75, BELT]]);
  lamp(k, 'head', 0.36, 0.12, 0.6, 0.665, 2.205);
  lamp(k, 'tail', 0.34, 0.15, 0.67, 0.86, -2.205);
  k.box('tail', 0.4, 0.03, 0.04, 0, 1.57, -1.51, 0xffffff);
  // the grille, the intake, the plates, the diffuser
  k.box('dark', 0.72, 0.15, 0.016, 0, 0.63, 2.205, TRIM);
  k.box('dark', 1.1, 0.12, 0.016, 0, 0.355, 2.168, TRIM, { rx: 0.59 });
  k.box('dark', 0.52, 0.11, 0.02, 0, 0.49, 2.21, PLATE);
  k.box('dark', 0.52, 0.11, 0.02, 0, 0.6, -2.21, PLATE);
  k.box('dark', 1.5, 0.2, 0.016, 0, 0.397, -2.167, TRIM, { rx: -0.38 });
  if (open) inside(k, BELT, 0.78, -1.93, 0.92, SEATS.car.car);
  return k.build(ROLES, ends(1.75, -1.75, 0.45, 0.07));
}

/** the city car (2.93 x 1.4 x 1.65 m): a tall three-door, short nose, upright tail */
function city(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.02, -0.99], WR = 0.3, BELT = 0.95;
  shell(k, [[1.42, 0.27], [1.48, 0.36], [1.48, 0.74], [1.38, 0.83], [0.72, BELT], [-1.36, BELT], [-1.45, 0.9], [-1.47, 0.42], [-1.41, 0.27]],
    1.4, { wheels: WHEELS, r: WR, arch: 0.39, sill: 0.25 }, 0.05);
  cabin(k, { belt: BELT, top: 1.58, side: 0.66, lean: 0.12, roof: 0.07, glass, posts: [
    { front: [0.72, 0.06], back: [0.64, -0.01] }, { front: [-0.5, -0.5], back: [-0.6, -0.58] },
    { front: [-1.0, -0.98], back: [-1.36, -1.25] }] });
  for (const sx of [-1, 1]) {
    mirror(k, sx, 0.66, BELT + 0.02, 0.5, 0.85);
    k.box('dark', 0.02, 0.03, 0.13, sx * 0.705, 0.86, -0.36, TRIM);
    k.box('dark', 0.012, 0.09, 1.2, sx * 0.703, 0.3, 0.0, TRIM);
    k.box('dark', 0.1, 0.045, 0.016, sx * 0.54, 0.45, 1.485, AMBER);
    for (const z of WHEELS) wheel(k, sx, 0.6, z, WR, 0.2, { spokes: 4 });
  }
  seams(k, 0.7, [[0.67, 0.3, BELT], [-0.55, 0.3, BELT]]);
  lamp(k, 'head', 0.3, 0.15, 0.47, 0.64, 1.485);
  lamp(k, 'tail', 0.14, 0.28, 0.56, 0.74, -1.475);
  k.box('dark', 0.5, 0.12, 0.016, 0, 0.63, 1.485, TRIM);
  k.box('dark', 1.3, 0.14, 0.12, 0, 0.36, 1.44, RIM, { bevel: 0.03 });
  k.box('dark', 1.3, 0.14, 0.12, 0, 0.36, -1.43, RIM, { bevel: 0.03 });
  k.box('dark', 0.44, 0.1, 0.02, 0, 0.5, 1.49, PLATE);
  k.box('dark', 0.44, 0.1, 0.02, 0, 0.58, -1.475, PLATE);
  if (open) inside(k, BELT, 0.58, -1.3, 0.62, SEATS.car.city);
  return k.build(ROLES, ends(1.15, -1.15, 0.33, 0.08));
}

/** the coupé (4.5 x 1.86 x 1.25 m): low, a long bonnet, a fastback, a wing on the boot */
function coupe(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.42, -1.38], WR = 0.31, BELT = 0.8;
  shell(k, [[2.18, 0.2], [2.26, 0.3], [2.26, 0.58], [2.14, 0.66], [1.2, 0.76], [0.62, BELT], [-1.95, BELT + 0.03], [-2.22, 0.78], [-2.26, 0.5],
    [-2.2, 0.2]], 1.86, { wheels: WHEELS, r: WR, arch: 0.4, sill: 0.2 });
  cabin(k, { belt: BELT, top: 1.19, side: 0.88, lean: 0.36, roof: 0.06, glass, posts: [
    { front: [0.62, -0.12], back: [0.54, -0.18] }, { front: [-0.52, -0.5], back: [-0.6, -0.56], hex: TRIM },
    { front: [-1.0, -0.72], back: [-1.92, -1.02] }] });
  for (const sx of [-1, 1]) {
    mirror(k, sx, 0.87, BELT + 0.02, 0.42, 0.85);
    // the intake behind the door, the side skirt
    k.box('dark', 0.012, 0.16, 0.42, sx * 0.933, 0.5, -0.82, TRIM);
    k.box('dark', 0.03, 0.06, 2.0, sx * 0.92, 0.22, 0.02, TRIM);
    k.box('dark', 0.05, 0.18, 0.05, sx * 0.6, BELT + 0.12, -2.0, TRIM);
    for (const z of WHEELS) wheel(k, sx, 0.8, z, WR, 0.26, { face: 0x1c1d20, spokes: 6 });
  }
  seams(k, 0.93, [[0.6, 0.24, BELT], [-0.62, 0.24, BELT]]);
  k.box('body', 1.74, 0.05, 0.36, 0, BELT + 0.24, -2.0, PAINT, { bevel: 0.015 });
  lamp(k, 'head', 0.44, 0.08, 0.62, 0.52, 2.265);
  lamp(k, 'tail', 0.5, 0.08, 0.6, 0.68, -2.265);
  k.box('tail', 1.5, 0.025, 0.016, 0, 0.66, -2.267, 0xffffff);
  k.box('dark', 0.9, 0.16, 0.016, 0, 0.34, 2.265, TRIM);
  k.box('dark', 1.3, 0.16, 0.016, 0, 0.3, -2.265, TRIM);
  for (const sx of [-1, 1]) k.rod('dark', { x: sx * 0.35, y: 0.27, z: -2.2 }, { x: sx * 0.35, y: 0.27, z: -2.29 }, 0.045, 0.045, 8, STEEL);
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.47, -2.27, PLATE);
  if (open) inside(k, BELT, 0.8, -1.6, 0.5, SEATS.car.coupe);
  return k.build(ROLES, ends(1.85, -1.85, 0.4, 0.08));
}

/** the classic (4.5 x 1.84 x 1.5 m): a three-box saloon, chrome bumpers, round lamps, hubcaps */
function classic(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.56, -1.32], WR = 0.345, BELT = 0.93;
  shell(k, [[2.2, 0.34], [2.26, 0.42], [2.26, 0.84], [2.2, 0.9], [0.95, BELT], [-1.55, BELT], [-2.18, 0.91], [-2.24, 0.84], [-2.24, 0.42],
    [-2.18, 0.34]], 1.84, { wheels: WHEELS, r: WR, arch: 0.42, sill: 0.3 }, 0.04);
  cabin(k, { belt: BELT, top: 1.42, side: 0.88, lean: 0.14, roof: 0.08, glass, posts: [
    { front: [0.9, 0.36], back: [0.82, 0.29] }, { front: [-0.42, -0.42], back: [-0.5, -0.5] },
    { front: [-1.0, -0.95], back: [-1.52, -1.14] }] });
  for (const sx of [-1, 1]) {
    mirror(k, sx, 0.9, 0.95, 1.1, 0.7, CHROME);
    k.box('dark', 0.015, 0.02, 3.9, sx * 0.922, 0.72, 0.0, CHROME);
    for (const z of [0.3, -0.92]) k.box('dark', 0.025, 0.025, 0.14, sx * 0.925, 0.86, z, CHROME);
    for (const z of WHEELS) wheel(k, sx, 0.8, z, WR, 0.24, { rim: 0x9ea4aa, face: CHROME, spokes: 0 });
  }
  seams(k, 0.92, [[0.92, 0.34, BELT], [-0.46, 0.34, BELT], [-0.98, 0.34, BELT]]);
  round(k, 0.085, 0.62, 0.7, 2.26);
  round(k, 0.07, 0.8, 0.7, 2.26);
  lamp(k, 'tail', 0.32, 0.17, 0.66, 0.72, -2.245);
  // the grille, the bumpers, the plates
  k.box('dark', 0.86, 0.22, 0.02, 0, 0.66, 2.262, CHROME);
  k.box('dark', 0.8, 0.17, 0.02, 0, 0.66, 2.268, TRIM);
  for (const z of [2.3, -2.29]) k.box('dark', 1.82, 0.13, 0.16, 0, 0.45, z, CHROME, { bevel: 0.03 });
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.6, -2.248, PLATE);
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.32, 2.3, PLATE);
  if (open) inside(k, BELT, 0.8, -1.5, 0.86, SEATS.car.classic);
  return k.build(ROLES, ends(1.95, -1.9, 0.35, 0.05));
}

/** the police estate (4.76 x 1.9 x 1.89 m): an estate in the service's white and blue, the beacons on the roof */
function police(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.48, -1.52], WR = 0.34, BELT = 1.0, TOP = 1.62, ROOF = 0.07;
  shell(k, [[2.3, 0.3], [2.38, 0.42], [2.38, 0.74], [2.28, 0.86], [1.0, BELT], [-2.28, BELT], [-2.38, 0.94], [-2.38, 0.45], [-2.3, 0.3]],
    1.9, { wheels: WHEELS, r: WR, arch: 0.44, sill: 0.26 });
  cabin(k, { belt: BELT, top: TOP, side: 0.93, lean: 0.14, roof: ROOF, glass, posts: [
    { front: [1.0, 0.24], back: [0.91, 0.16] }, { front: [-0.36, -0.36], back: [-0.44, -0.44], hex: TRIM },
    { front: [-1.32, -1.32], back: [-1.42, -1.42], hex: TRIM }, { front: [-1.98, -1.94], back: [-2.28, -2.18] }] });
  for (const sx of [-1, 1]) {
    mirror(k, sx, 0.93, 1.02, 0.78);
    // the service's blue along the side, the roof rails
    k.box('dark', 0.014, 0.24, 4.1, sx * 0.953, 0.76, -0.1, SERVICE);
    k.box('dark', 0.05, 0.04, 2.6, sx * 0.72, TOP + ROOF + 0.02, -0.95, TRIM);
    k.box('dark', 0.12, 0.05, 0.016, sx * 0.74, 0.5, 2.385, AMBER);
    for (const z of WHEELS) wheel(k, sx, 0.82, z, WR, 0.26, { rim: 0xa9aeb4, spokes: 10 });
  }
  seams(k, 0.958, [[0.98, 0.3, BELT], [-0.4, 0.3, BELT], [-1.36, 0.3, BELT]]);
  beacons(k, VEHICLES.police.signal!.lamps, TOP + ROOF - 0.01);
  lamp(k, 'head', 0.38, 0.13, 0.62, 0.72, 2.385);
  lamp(k, 'tail', 0.28, 0.2, 0.7, 0.78, -2.385);
  k.box('dark', 0.7, 0.13, 0.016, 0, 0.7, 2.385, TRIM);
  k.box('dark', 1.6, 0.16, 0.13, 0, 0.42, 2.34, SERVICE, { bevel: 0.03 });
  k.box('dark', 1.6, 0.16, 0.13, 0, 0.42, -2.34, SERVICE, { bevel: 0.03 });
  k.box('dark', 0.52, 0.11, 0.02, 0, 0.6, -2.39, PLATE);
  if (open) inside(k, BELT, 0.84, -2.2, 0.95, SEATS.car.police);
  return k.build(ROLES, ends(1.95, -2.05, 0.43, 0.06));
}

/** the electric sedan (4.8 x 1.92 x 1.49 m): smooth, a glass roof, a lamp bar across its tail */
function electric(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.52, -1.5], WR = 0.36, BELT = 0.95;
  shell(k, [[2.28, 0.26], [2.4, 0.36], [2.4, 0.6], [2.24, 0.72], [1.0, 0.92], [0.76, BELT], [-1.85, BELT], [-2.3, BELT - 0.01], [-2.4, 0.88],
    [-2.4, 0.5], [-2.3, 0.26]], 1.92, { wheels: WHEELS, r: WR, arch: 0.44, sill: 0.24 }, 0.07);
  cabin(k, { belt: BELT, top: 1.42, side: 0.92, lean: 0.28, roof: 0.07, glass, roofHex: GLASS, posts: [
    { front: [0.76, -0.02], back: [0.68, -0.09] }, { front: [-0.5, -0.5], back: [-0.58, -0.58], hex: TRIM },
    { front: [-1.25, -0.95], back: [-1.85, -1.2] }] });
  for (const sx of [-1, 1]) {
    mirror(k, sx, 0.91, BELT + 0.02, 0.56, 0.85);
    for (const z of [0.25, -0.85]) k.box('dark', 0.012, 0.025, 0.16, sx * 0.963, 0.86, z, CHROME);
    k.box('dark', 0.012, 0.07, 2.2, sx * 0.962, 0.27, 0.0, TRIM);
    for (const z of WHEELS) wheel(k, sx, 0.84, z, WR, 0.26, { rim: 0x9aa0a8, face: 0x2a2c30, spokes: 5 });
  }
  seams(k, 0.96, [[0.78, 0.3, BELT], [-0.54, 0.3, BELT], [-1.6, 0.32, BELT]]);
  lamp(k, 'head', 0.42, 0.07, 0.64, 0.55, 2.405);
  k.box('tail', 1.66, 0.06, 0.016, 0, 0.8, -2.405, 0xffffff);
  k.box('dark', 0.9, 0.12, 0.016, 0, 0.38, 2.405, TRIM);
  k.box('dark', 1.7, 0.16, 0.016, 0, 0.36, -2.405, TRIM);
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.63, -2.41, PLATE);
  if (open) inside(k, BELT, 0.84, -1.8, 0.7, SEATS.car.electric);
  return k.build(ROLES, ends(1.95, -1.95, 0.45, 0.07));
}

/** the pickup (5.3 x 1.9 x 1.9 m): a cab with a little room behind its seats, an open load bed behind it */
function pickup(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.7, -1.6], WR = 0.35, BELT = 1.2, BED = 1.0, RIM_Y = 1.57;
  shell(k, [[2.56, 0.42], [2.65, 0.52], [2.65, 1.0], [2.56, 1.12], [1.5, BELT], [-0.38, BELT], [-0.38, BED], [-2.6, BED], [-2.65, 0.94],
    [-2.65, 0.52], [-2.58, 0.42]], 1.9, { wheels: WHEELS, r: WR, arch: 0.46, sill: 0.38 });
  cabin(k, { belt: BELT, top: 1.82, side: 0.92, lean: 0.1, roof: 0.08, glass, posts: [
    { front: [1.5, 0.95], back: [1.42, 0.87] }, { front: [0.36, 0.36], back: [0.26, 0.28], hex: TRIM },
    { front: [-0.05, -0.05], back: [-0.38, -0.36] }] });
  // the bed: its sides, the tailgate, the liner, the caps on its walls
  for (const sx of [-1, 1]) {
    k.box('body', 0.08, RIM_Y - BED + 0.04, 2.18, sx * 0.91, (RIM_Y + BED - 0.04) / 2, -1.5, PAINT, { bevel: 0.02 });
    k.box('dark', 0.1, 0.025, 2.2, sx * 0.91, RIM_Y + 0.01, -1.5, TRIM);
    mirror(k, sx, 0.92, BELT + 0.02, 1.25, 1.15, TRIM);
    k.box('dark', 0.02, 0.03, 0.16, sx * 0.955, 1.08, 0.75, TRIM);
    for (const [z, a0, a1] of [[WHEELS[0], 0, Math.PI], [WHEELS[1], 0, Math.PI]] as const) flare(k, sx, 0.9, 0.08, z, WR, 0.47, 0.06, a0, a1);
    for (const z of WHEELS) wheel(k, sx, 0.8, z, WR, 0.28, { rim: 0x9aa0a6, spokes: 6 });
    k.box('tail', 0.016, 0.36, 0.14, sx * 0.952, 1.24, -2.515, 0xffffff);
  }
  k.box('body', 1.74, RIM_Y - BED, 0.08, 0, (RIM_Y + BED) / 2, -2.56, PAINT, { bevel: 0.02 });
  k.box('dark', 1.72, 0.006, 2.1, 0, BED + 0.003, -1.5, 0x3a3b3e);
  seams(k, 0.95, [[1.48, 0.42, BELT], [0.3, 0.42, BELT], [-0.4, 0.42, BED]]);
  lamp(k, 'head', 0.36, 0.16, 0.66, 0.92, 2.655);
  k.box('dark', 0.9, 0.3, 0.02, 0, 0.9, 2.658, CHROME);
  k.box('dark', 0.84, 0.24, 0.02, 0, 0.9, 2.664, TRIM);
  for (const z of [2.68, -2.66]) k.box('dark', 1.9, 0.18, 0.18, 0, 0.5, z, RIM, { bevel: 0.03 });
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.75, -2.605, PLATE);
  if (open) inside(k, BELT, 0.82, -0.32, 1.42, SEATS.car.pickup);
  return k.build(ROLES, ends(2.2, -2.3, 0.45, 0.04));
}

/** the off-roader (4.4 x 2.0 x 2.14 m): upright, boxy, high on big tyres under flared arches, its spare on the back */
function offroad(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.46, -1.42], WR = 0.53, BELT = 1.3, TOP = 1.95;
  shell(k, [[2.18, 0.58], [2.24, 0.66], [2.24, 1.16], [2.18, 1.22], [1.15, BELT], [-1.98, BELT], [-2.05, 1.25], [-2.05, 0.62], [-1.99, 0.58]],
    1.96, { wheels: WHEELS, r: WR, arch: 0.6, sill: 0.58 }, 0.04);
  cabin(k, { belt: BELT, top: TOP, side: 0.96, lean: 0.05, roof: 0.18, glass, posts: [
    { front: [1.15, 1.02], back: [1.06, 0.94] }, { front: [-0.18, -0.18], back: [-0.28, -0.28] },
    { front: [-1.08, -1.08], back: [-1.18, -1.18] }, { front: [-1.86, -1.86], back: [-2.04, -2.02] }] });
  for (const sx of [-1, 1]) {
    mirror(k, sx, 0.96, BELT + 0.02, 0.98, 1.1, TRIM);
    k.box('dark', 0.02, 0.03, 0.16, sx * 0.985, 1.18, 0.25, TRIM);
    for (const z of WHEELS) {
      flare(k, sx, 0.94, 0.14, z, WR, 0.6, 0.1, -0.15, Math.PI + 0.15);
      wheel(k, sx, 0.9, z, WR, 0.36, { rim: 0x9a9fa5, face: 0x45484d, spokes: 5, sides: 16 });
    }
    k.box('dark', 0.1, 0.06, 1.7, sx * 0.94, 0.56, 0.02, TRIM);
    k.box('dark', 0.06, 0.04, 2.6, sx * 0.8, TOP + 0.2, -0.5, TRIM);
  }
  seams(k, 0.98, [[1.12, 0.6, BELT], [-0.23, 0.6, BELT], [-1.13, 0.6, BELT]]);
  round(k, 0.1, 0.72, 1.0, 2.24, 0xffffff, TRIM);
  for (let i = 0; i < 5; i++) k.box('dark', 0.05, 0.3, 0.02, -0.3 + i * 0.15, 0.98, 2.245, TRIM);
  lamp(k, 'tail', 0.14, 0.3, 0.84, 0.9, -2.055);
  for (const [z, d] of [[2.26, 1], [-2.08, -1]] as const) k.box('dark', 2.02, 0.17, 0.22, 0, 0.62, z + d * 0.03, RIM, { bevel: 0.03 });
  // the spare wheel on the tailgate
  k.rod('dark', { x: 0, y: 1.13, z: -2.05 }, { x: 0, y: 1.13, z: -2.27 }, 0.37, 0.37, 16, TYRE);
  k.add('dark', new THREE.CircleGeometry(0.18, 10).rotateY(Math.PI).translate(0, 1.13, -2.275), SILVER);
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.82, -2.06, PLATE);
  if (open) inside(k, BELT, 0.9, -1.95, 1.0, SEATS.car.offroad);
  return k.build(ROLES, ends(1.95, -1.75, 0.3, 0.03));
}

/** every type's look, opened or closed, fine or coarse */
export const LOOKS: Record<VehicleId, (open: boolean, fine: boolean) => Look> = {
  car, city, coupe, classic, police, electric, pickup, offroad, ...NEAR_TRUCKS,
};
