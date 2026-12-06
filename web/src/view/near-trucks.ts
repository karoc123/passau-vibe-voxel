import * as THREE from 'three';

import type { VehicleId } from '../sim/contract/ids';
import { mountOf, SEATS } from '../sim/seats';
import { PALETTE, VEHICLES, type Part } from '../sim/vehicles';
import { superellipsoid } from './kit';
import { parts as gunParts, type GunLook } from './crafts/craft-look';
import {
  AMBER, beacons, cabin, CHROME, ends, flare, GLASS, inside, mirror, MIRROR, PAINT, parts, PLATE, RIM, ROLES, RUBBER, seams, shell, SILVER, STEEL,
  TRIM, TYRE, wheel, type Look, type Parts, type Post, type Role,
} from './near-parts';

// The finer looks of the traffic's bigger and odder vehicles near the camera (near-cars.ts: when and how they are
// drawn): the van, the camper, the fire engine, the bus, the armoured car, the tractor, the Ape, the motorbike, the bicycle and the quad.

const lamp = (k: Parts, role: Role, w: number, h: number, x: number, y: number, z: number, c = 0xffffff) => {
  for (const sx of [-1, 1]) k.box(role, w, h, 0.016, sx * x, y, z, c);
};

/** the van (5.2 x 1.96 x 2.1 m): a high-roofed transporter, windows in the cab and the back doors, a sliding door */
function van(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.75, -1.7], WR = 0.33, BELT = 1.25, TOP = 1.9;
  shell(k, [[2.5, 0.32], [2.6, 0.42], [2.6, 0.86], [2.48, 0.98], [1.9, BELT], [-2.55, BELT], [-2.6, 1.2], [-2.6, 0.42], [-2.52, 0.32]],
    1.96, { wheels: WHEELS, r: WR, arch: 0.43, sill: 0.3 }, 0.05);
  cabin(k, { belt: BELT, top: TOP, side: 0.96, lean: 0.03, roof: 0.2, glass, posts: [
    // (behind the door's window the load space's wall)
    { front: [1.9, 1.38], back: [1.8, 1.3] }, { front: [0.95, 0.95], back: [-2.58, -2.56] }] });
  for (const sx of [-1, 1]) {
    mirror(k, sx, 0.96, BELT + 0.04, 1.62, 1.4, TRIM);
    // the rubbing strip, the sliding door's rail and handle, the side lamps
    k.box('dark', 0.03, 0.09, 4.9, sx * 0.975, 0.6, -0.05, RUBBER);
    k.box('dark', 0.012, 0.03, 2.2, sx * 0.963, TOP - 0.06, -0.7, TRIM);
    k.box('dark', 0.02, 0.03, 0.16, sx * 0.97, 1.08, 1.2, TRIM);
    k.box('dark', 0.016, 0.04, 0.1, sx * 0.966, 0.75, 1.9, AMBER);
    k.box('tail', 0.18, 0.5, 0.016, sx * 0.83, 0.95, -2.605, 0xffffff);
    for (const z of WHEELS) wheel(k, sx, 0.84, z, WR, 0.26, { rim: STEEL, face: 0x5a5e64, spokes: 0 });
  }
  seams(k, 0.98, [[1.85, 0.32, BELT], [0.88, 0.3, TOP], [-0.15, 0.3, TOP], [-2.4, 0.3, TOP]]);
  k.box('dark', 0.01, BELT - 0.35, 0.012, 0, (BELT + 0.35) / 2, -2.606, TRIM);
  lamp(k, 'head', 0.36, 0.18, 0.68, 0.84, 2.605);
  k.box('dark', 0.9, 0.22, 0.016, 0, 0.8, 2.605, TRIM);
  for (const z of [2.62, -2.62]) k.box('dark', 1.96, 0.2, 0.14, 0, 0.42, z, RUBBER, { bevel: 0.03 });
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.42, 2.7, PLATE);
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.62, -2.61, PLATE);
  if (open) inside(k, BELT, 0.9, -2.4, 1.78, SEATS.car.van);
  return k.build(ROLES, ends(2.2, -2.3, 0.4, 0.04));
}

/** the camper van (6.4 x 2.18 x 2.9 m): a cab in front of a living box, its bed over the cab, a window in its side and
 * back, its stripes */
function camper(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [2.0, -1.83], WR = 0.36, CAB = 1.55, LIVE = 1.75, BOX = 1.27, TOP = 2.33;
  shell(k, [[3.08, 0.34], [3.2, 0.44], [3.2, 0.94], [3.06, 1.08], [2.82, CAB], [BOX, CAB], [BOX, LIVE], [-3.15, LIVE], [-3.2, 1.7],
    [-3.2, 0.44], [-3.14, 0.34]], 2.17, { wheels: WHEELS, r: WR, arch: 0.46, sill: 0.34 }, 0.05);
  cabin(k, { belt: CAB, top: 2.17, side: 1.03, lean: 0.06, roof: 0.28, glass, rear: false, posts: [
    { front: [2.82, 2.48], back: [2.72, 2.4] }, { front: [2.08, 2.08], back: [BOX, BOX] }] });
  // the living box: its walls round a window each side, the rear window; open to the cab
  cabin(k, { belt: LIVE, top: TOP, side: 1.08, lean: 0.0, roof: 0.57, glass, front: false, posts: [
    { front: [BOX, BOX], back: [-0.86, -0.86] }, { front: [-2.35, -2.35], back: [-3.18, -3.18] }] });
  // the bed over the cab, its little window ahead, the roof's vent
  k.box('body', 2.12, 0.44, 1.5, 0, 2.67, 1.85, PAINT, { bevel: 0.12 });
  k.box('dark', 1.0, 0.14, 0.02, 0, 2.7, 2.6, GLASS);
  k.box('dark', 0.74, 0.12, 0.64, 0, TOP + 0.57 + 0.05, -0.7, 0xd9d9d4, { bevel: 0.03 });
  for (const sx of [-1, 1]) {
    mirror(k, sx, 1.03, CAB + 0.04, 2.62, 1.4, TRIM);
    // the stripes along the box, the door, the side lamps
    k.box('dark', 0.012, 0.1, 6.2, sx * 1.087, 1.38, 0.0, 0x7a5a3a);
    k.box('dark', 0.012, 0.04, 6.2, sx * 1.087, 1.27, 0.0, 0xb08a5a);
    k.box('dark', 0.016, 0.04, 0.1, sx * 1.087, 0.8, 2.6, AMBER);
    k.box('tail', 0.016, 0.06, 0.08, sx * 1.087, 2.8, -3.0, 0xffffff);
    for (const z of WHEELS) wheel(k, sx, 0.94, z, WR, 0.28, { rim: STEEL, face: 0xc9ccd0, spokes: 0 });
  }
  seams(k, 1.085, [[2.75, 0.4, CAB]]);
  // the living box's door on the right, its window
  for (const z of [-0.1, -0.75]) k.box('dark', 0.008, TOP - 0.05 - 0.5, 0.012, -1.088, (TOP - 0.05 + 0.5) / 2, z, TRIM);
  k.box('dark', 0.012, 0.36, 0.4, -1.09, 2.0, -0.42, GLASS);
  lamp(k, 'head', 0.38, 0.18, 0.7, 0.82, 3.205);
  lamp(k, 'tail', 0.2, 0.4, 0.88, 1.0, -3.205);
  k.box('dark', 1.0, 0.24, 0.016, 0, 0.8, 3.205, TRIM);
  for (const z of [3.22, -3.22]) k.box('dark', 2.16, 0.18, 0.14, 0, 0.46, z, 0x3a3c40, { bevel: 0.03 });
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.47, 3.3, PLATE);
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.75, -3.205, PLATE);
  if (open) {
    inside(k, CAB, 0.95, BOX + 0.02, 2.7, SEATS.car.camper);
    inside(k, LIVE, 1.0, -3.1, BOX - 0.02, SEATS.car.camper, false);
  }
  return k.build(ROLES, ends(2.75, -2.85, 0.45, 0.03));
}

/** the fire engine (7.1 x 2.3 x 3.2 m): a crew cab, the body behind it with its lockers' shutters, the ladder and the
 * water cannon on its roof, the beacons on the cab */
function fireEngine(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [2.45, -2.04], WR = 0.47, BELT = 1.9, TOP = 2.5, ROOF = 0.2, BODY = 2.54, BACK = -3.5;
  shell(k, [[3.42, 0.42], [3.56, 0.56], [3.56, 1.3], [3.5, BELT], [1.0, BELT], [1.0, 1.2], [0.86, 1.2], [0.86, BODY], [-3.44, BODY], [BACK, 2.48],
    [BACK, 0.5], [-3.44, 0.42]], 2.28, { wheels: WHEELS, r: WR, arch: 0.58, sill: 0.42 }, 0.05);
  cabin(k, { belt: BELT, top: TOP, side: 1.12, lean: 0.04, roof: ROOF, glass, posts: [
    { front: [3.5, 3.42], back: [3.4, 3.33] }, { front: [2.12, 2.12], back: [2.0, 2.0] }, { front: [1.12, 1.12], back: [1.0, 1.0] }] });
  beacons(k, VEHICLES.fireEngine.signal!.lamps, TOP + ROOF - 0.01);
  for (const sx of [-1, 1]) {
    mirror(k, sx, 1.12, BELT + 0.04, 3.2, 1.7, TRIM);
    // the lockers' shutters (their slats), the rubbing rail, the steps under the doors, the handrails
    k.box('dark', 0.02, 1.25, 3.8, sx * 1.142, 1.775, -1.37, 0xb6babf);
    for (let i = 1; i < 9; i++) k.box('dark', 0.012, 0.012, 3.8, sx * 1.154, 1.15 + i * 0.139, -1.37, 0x8e9298);
    for (const z of [-0.08, -1.37, -2.66]) k.box('dark', 0.012, 1.25, 0.03, sx * 1.154, 1.775, z, 0x8e9298);
    k.box('dark', 0.03, 0.08, 4.3, sx * 1.15, 1.09, -1.33, 0xdedfe0);
    k.rod('dark', { x: sx * 1.16, y: 1.0, z: 1.08 }, { x: sx * 1.16, y: 1.75, z: 1.08 }, 0.02, 0.02, 6, SILVER);
    k.box('tail', 0.2, 0.4, 0.016, sx * 0.9, 0.96, BACK - 0.005, 0xffffff);
    for (const z of WHEELS) wheel(k, sx, 1.0, z, WR, 0.34, { rim: SILVER, face: 0x9a9ea4, spokes: 0, sides: 16 });
    // the ladder's rails
    k.box('dark', 0.06, 0.08, 4.0, 0.7 + sx * 0.25, BODY + 0.22, -1.4, SILVER);
    for (const z of [-0.2, -2.6]) k.box('dark', 0.08, 0.18, 0.08, 0.7 + sx * 0.25, BODY + 0.09, z, STEEL);
  }
  for (let i = 0; i < 12; i++) k.box('dark', 0.44, 0.03, 0.03, 0.7, BODY + 0.22, -3.3 + i * 0.35, SILVER);
  seams(k, 1.14, [[3.38, 0.6, BELT], [2.06, 0.6, BELT], [1.06, 0.6, BELT]]);
  // the water cannon's base on the roof (its monitor turns with the aim: FIRE_MONITOR)
  k.rod('dark', { x: 0, y: BODY, z: -0.86 }, { x: 0, y: BODY + 0.18, z: -0.86 }, 0.26, 0.24, 10, STEEL);
  lamp(k, 'head', 0.38, 0.2, 0.77, 0.9, 3.565);
  k.box('dark', 1.0, 0.44, 0.02, 0, 1.0, 3.565, TRIM);
  for (let i = 0; i < 5; i++) k.box('dark', 0.94, 0.02, 0.02, 0, 0.84 + i * 0.08, 3.58, SILVER);
  k.box('dark', 2.26, 0.26, 0.2, 0, 0.55, 3.6, 0xdedfe0, { bevel: 0.03 });
  k.box('dark', 0.6, 0.06, 0.02, 0, 2.55, 3.36, 0xdedfe0);
  k.box('dark', 2.2, 0.16, 0.18, 0, 0.58, BACK - 0.05, TRIM, { bevel: 0.03 });
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.9, BACK - 0.012, PLATE);
  if (open) inside(k, BELT, 1.05, 1.05, 3.3, SEATS.car.fireEngine);
  if (!fine) atRest(k, 'fireEngine', FIRE_MONITOR);
  return k.build(ROLES, ends(3.1, -3.2, 0.4, 0.03));
}

/** the bus (12 x 2.5 x 2.9 m): a low-floor city bus, its window band, its doors on the right, its destination sign */
function bus(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [3.6, -3.0], WR = 0.45, BELT = 1.2, TOP = 2.4, F = 6.0, R = -6.0;
  shell(k, [[F - 0.08, 0.3], [F, 0.38], [F, BELT], [R, BELT], [R, 0.38], [R + 0.08, 0.3]], 2.5, { wheels: WHEELS, r: WR, arch: 0.56, sill: 0.3 }, 0.05);
  // the window band's pillars, from the front back: the windscreen's frame, then a pane between each two
  const posts: Post[] = [{ front: [F, F], back: [F - 0.1, F - 0.1], hex: TRIM }];
  for (let z = 4.6; z > -5.0; z -= 1.48) posts.push({ front: [z, z], back: [z - 0.1, z - 0.1], hex: TRIM });
  posts.push({ front: [-5.45, -5.45], back: [R, R] });
  cabin(k, { belt: BELT, top: TOP, side: 1.24, lean: 0.02, roof: 0.5, glass, posts });
  // the windscreen down to the bumper, the destination sign over it
  k.box('dark', 2.3, 0.4, 0.02, 0, 0.98, F + 0.004, GLASS);
  k.box('dark', 1.9, 0.26, 0.02, 0, TOP + 0.2, F - 0.035, 0x18191b);
  k.box('dark', 1.6, 0.14, 0.02, 0, TOP + 0.2, F - 0.028, 0xffb02e);
  for (const sx of [-1, 1]) {
    // the mirrors on their arms, ahead of the corners
    k.rod('dark', { x: sx * 1.2, y: 2.3, z: F - 0.1 }, { x: sx * 1.35, y: 2.2, z: F + 0.25 }, 0.025, 0.025, 6, TRIM);
    k.box('dark', 0.16, 0.36, 0.08, sx * 1.35, 2.0, F + 0.25, TRIM, { bevel: 0.02 });
    k.box('tail', 0.24, 0.5, 0.016, sx * 0.98, 0.95, R - 0.005, 0xffffff);
    k.box('dark', 0.016, 0.05, 0.1, sx * 1.252, 0.5, 1.0, AMBER);
    for (const z of WHEELS) wheel(k, sx, 1.06, z, WR, 0.32, { rim: SILVER, face: 0xa8acb2, spokes: 0, sides: 16 });
  }
  // the doors on the right (x -): glass in a frame, ground to the band's top
  for (const z of [5.25, 0.7]) {
    k.box('dark', 0.02, TOP - 0.4, 1.16, -1.258, 0.4 + (TOP - 0.4) / 2, z, TRIM);
    k.box('dark', 0.02, TOP - 0.55, 0.5, -1.265, 0.5 + (TOP - 0.55) / 2, z + 0.28, GLASS);
    k.box('dark', 0.02, TOP - 0.55, 0.5, -1.265, 0.5 + (TOP - 0.55) / 2, z - 0.28, GLASS);
  }
  lamp(k, 'head', 0.34, 0.16, 0.86, 0.62, F + 0.005);
  k.box('dark', 2.5, 0.3, 0.16, 0, 0.45, F + 0.02, 0x2f3134, { bevel: 0.04 });
  k.box('dark', 1.6, 0.6, 0.02, 0, 1.5, R - 0.005, 0x2f3134);
  for (let i = 0; i < 6; i++) k.box('dark', 1.5, 0.03, 0.02, 0, 1.25 + i * 0.1, R - 0.012, 0x55585c);
  k.box('dark', 0.5, 0.11, 0.02, 0, 0.75, R - 0.008, PLATE);
  if (open) inside(k, BELT, 1.15, R + 0.6, F - 0.15, SEATS.car.bus);
  return k.build(ROLES, ends(5.7, -5.7, 0.3, 0.03));
}

// the armoured car's turret ring's middle on its roof: the turret and its gun, a part of their own about it
const RING = Object.freeze({ x: 0, y: 2.36, z: -0.82 });
/** the armoured car (5.6 x 2.36 x 2.9 m): an angled hull over a narrow belly, its wheels under the fenders, vision blocks
 * for windows, a turret ring on its roof (its turret, an MG behind a shield: TURRET) */
function armouredCar(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const WHEELS = [1.75, -1.75], WR = 0.56, ROOF = 2.36;
  const H = (pts: [number, number, number][]) => k.hull('body', pts.flatMap(([x, y, z]) => [{ x, y, z }, { x: -x, y, z }]), PAINT);
  // the belly, the fenders' deck, the glacis, the crew's box with its sloped sides
  H([[0.72, 0.44, 2.2], [0.72, 0.44, -2.3], [0.9, 1.18, 2.62], [0.9, 1.18, -2.6]]);
  H([[1.16, 1.16, 2.5], [1.16, 1.16, -2.62], [1.18, 1.6, 2.4], [1.18, 1.6, -2.68], [1.1, 1.7, 2.1], [1.1, 1.7, -2.66], [0.9, 1.16, 2.7]]);
  H([[1.06, 1.68, 2.2], [1.06, 1.68, -2.35], [0.92, ROOF, 1.12], [0.92, ROOF, -2.3]]);
  // the vision blocks, a hair proud of the slopes
  const side = (y: number) => 1.06 - (y - 1.68) * (0.14 / 0.68), nose = (y: number) => 2.2 - (y - 1.68) * (1.08 / 0.68);
  for (const sx of [-1, 1]) for (const [z0, z1] of [[0.85, 0.1], [-0.3, -1.05], [-1.4, -2.1]]) {
    k.hull(glass, [1.98, 2.18].flatMap((y) => [z0, z1].flatMap((z) => [{ x: sx * (side(y) + 0.012), y, z }, { x: sx * (side(y) - 0.02), y, z }])), GLASS);
  }
  k.hull(glass, [1.86, 2.06].flatMap((y) => [-0.75, 0.75].flatMap((x) => [{ x, y, z: nose(y) + 0.012 }, { x, y, z: nose(y) - 0.03 }])), GLASS);
  for (const sx of [-1, 1]) {
    for (const z of WHEELS) wheel(k, sx, 0.97, z, WR, 0.38, { rim: 0x3b3f2c, face: 0x2c2f22, spokes: 0, sides: 16 });
    // the hatches, the smoke dischargers, the tool boxes, the lamps behind their guards
    k.box('dark', 0.06, 0.012, 0.5, sx * 0.55, ROOF + 0.006, 0.6, TRIM);
    for (let i = 0; i < 3; i++) {
      k.rod('dark', { x: sx * 0.92, y: 2.0, z: 1.2 - i * 0.12 }, { x: sx * 1.12, y: 2.14, z: 1.32 - i * 0.12 }, 0.04, 0.04, 6, 0x3b3f2c);
    }
    k.box('dark', 0.1, 0.3, 1.2, sx * 1.22, 1.38, 0.0, 0x4a5035, { bevel: 0.02 });
    k.box('head', 0.18, 0.12, 0.016, sx * 0.82, 1.44, 2.6, 0xffffff);
    k.box('dark', 0.24, 0.02, 0.1, sx * 0.82, 1.52, 2.62, TRIM);
    k.box('tail', 0.12, 0.16, 0.016, sx * 0.95, 1.4, -2.69, 0xffffff);
    k.rod('dark', { x: sx * 0.5, y: 0.82, z: 2.64 }, { x: sx * 0.5, y: 0.82, z: 2.86 }, 0.05, 0.05, 6, TRIM);
  }
  k.box('dark', 0.5, 0.012, 0.5, 0, ROOF + 0.006, -1.8, TRIM);
  k.rod('dark', { x: 0.9, y: 2.0, z: -2.3 }, { x: 0.9, y: 2.86, z: -2.3 }, 0.015, 0.008, 5, TRIM);
  // the spare wheel on the back
  k.rod('dark', { x: 0, y: 1.3, z: -2.62 }, { x: 0, y: 1.3, z: -2.94 }, 0.43, 0.43, 16, TYRE);
  k.add('dark', new THREE.CircleGeometry(0.22, 10).rotateY(Math.PI).translate(0, 1.3, -2.945), 0x3b3f2c);
  // the turret's ring in the roof (the turret on it turns with the aim: TURRET)
  k.rod('dark', { x: RING.x, y: ROOF - 0.02, z: RING.z }, { x: RING.x, y: ROOF + 0.03, z: RING.z }, 0.72, 0.72, 14, TRIM);
  if (!fine) atRest(k, 'armouredCar', TURRET);
  return k.build(ROLES);
}

const OLIVE = 0x59613f, GUNMETAL = 0x2a2c2e;
/** the armoured car's turret, turned round RING: its wall, the hatch, the shield and its wings; lifted, the MG, its
 * ammunition box and its barrel */
const TURRET: GunLook = {
  seat: 0, pivot: RING, trunnion: { x: 0, y: 0.45, z: 0.3 }, muzzle: { x: 0, y: 0, z: 1.56 },
  build(part, turn, lift, rod) {
    const wall = rod(turn, OLIVE, 0.66, 0, 0.13, 0, 0.26);
    wall.rotation.x = -Math.PI / 2;
    wall.position.set(0, 0.13, 0);
    part(turn, GUNMETAL, [0.72, 0.04, 0.72], 0, 0.28, -0.15);
    part(turn, OLIVE, [1.04, 0.36, 0.06], 0, 0.44, 0.62).rotation.x = -0.2;
    for (const sx of [-1, 1]) part(turn, OLIVE, [0.06, 0.3, 0.36], sx * 0.5, 0.42, 0.46).rotation.y = sx * 0.35;
    part(turn, GUNMETAL, [0.08, 0.2, 0.06], 0, 0.3, 0.2);
    part(lift, GUNMETAL, [0.13, 0.15, 0.62], 0, -0.03, 0.1);
    part(lift, 0x4a5035, [0.16, 0.14, 0.2], -0.15, -0.07, 0.05);
    rod(lift, GUNMETAL, 0.03, 0, 0, 0.4, 1.45);
    rod(lift, GUNMETAL, 0.045, 0, 0, 1.45, 1.56);
  },
};

const TRACTOR_RIM = 0xd8b02a;
/** the tractor (4.1 x 1.9 x 2.7 m): its bonnet and grille, big lugged rear wheels under their fenders, the seat under a
 * roof on four posts, the exhaust */
function tractor(open: boolean, fine: boolean): Look {
  const k = parts(fine, open);
  const t = VEHICLES.tractor.build.wheels, RF = t[0].radius!, RR = t[2].radius!, ZF = t[0].z, ZR = t[2].z, X = t[0].x;
  // the frame and the engine under the bonnet
  k.box('dark', 0.8, 0.5, 3.7, 0, 0.9, -0.02, 0x2a2b2d, { bevel: 0.04 });
  k.box('dark', 0.9, 0.3, 2.0, 0, 1.0, 0.9, 0x3a3c3f, { bevel: 0.05 });
  k.box('body', 1.14, 0.52, 2.2, 0, 1.36, 0.88, PAINT, { bevel: 0.09 });
  k.box('dark', 1.0, 0.44, 0.04, 0, 1.33, 1.99, 0x1f2022);
  for (let i = 0; i < 6; i++) k.box('dark', 0.94, 0.02, 0.02, 0, 1.17 + i * 0.065, 2.012, SILVER);
  lamp(k, 'head', 0.18, 0.14, 0.4, 1.38, 2.016);
  k.box('dark', 0.5, 0.1, 0.4, 0, 0.6, 1.85, 0x2a2b2d);
  // the exhaust and its cap
  k.rod('dark', { x: 0.42, y: 1.6, z: 1.14 }, { x: 0.42, y: 2.25, z: 1.14 }, 0.05, 0.05, 8, 0x3a3a3a);
  k.rod('dark', { x: 0.42, y: 2.25, z: 1.14 }, { x: 0.42, y: 2.3, z: 1.12 }, 0.07, 0.07, 8, SILVER);
  // the seat, the wheel on its column, the floor
  k.box('dark', 0.46, 0.12, 0.46, 0, 1.49, -1.05, 0x1c1c1e, { bevel: 0.03 });
  k.box('dark', 0.43, 0.34, 0.1, 0, 1.68, -1.27, 0x1c1c1e, { rx: -0.15, bevel: 0.03 });
  k.rod('dark', { x: 0, y: 1.5, z: -0.15 }, { x: 0, y: 1.9, z: -0.5 }, 0.03, 0.03, 6, TRIM);
  // (the wheel's rim is 4 cm thick, wide as it is: coarse, under a pixel)
  if (fine) k.add('dark', new THREE.TorusGeometry(0.19, 0.022, 4, 12).rotateX(Math.PI / 2 - 0.85).translate(0, 1.92, -0.52), TRIM);
  k.box('dark', 1.3, 0.04, 1.3, 0, 1.18, -0.75, 0x55585c);
  // the cab's roof on its posts
  k.box('body', 1.62, 0.1, 1.3, 0, 2.67, -0.77, PAINT, { bevel: 0.03 });
  for (const sx of [-1, 1]) for (const z of [-1.21, -0.26]) k.rod('dark', { x: sx * 0.6, y: 1.2, z }, { x: sx * 0.6, y: 2.62, z }, 0.035, 0.035, 6, TRIM);
  lamp(k, 'tail', 0.1, 0.14, 0.6, 2.4, -1.255);
  k.box('dark', 0.5, 0.16, 0.2, 0, 0.88, -1.92, STEEL);
  for (const sx of [-1, 1]) {
    // the wheels: the rear's lugs across its tread, a fender over each
    wheel(k, sx, X, ZF, RF, 0.25, { rim: TRACTOR_RIM, face: TRACTOR_RIM, spokes: 0 });
    wheel(k, sx, X, ZR, RR, 0.46, { rim: TRACTOR_RIM, face: TRACTOR_RIM, spokes: 0, sides: 18 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * Math.PI;
      k.box('dark', 0.22, 0.05, 0.12, sx * (X + (i % 2 ? 0.1 : -0.1)), RR + (RR + 0.02) * Math.sin(a), ZR + (RR + 0.02) * Math.cos(a), TYRE, { rx: Math.PI / 2 - a });
    }
    flare(k, sx, X - 0.27, 0.54, ZR, RR, RR + 0.05, 0.05, 0.25, Math.PI - 0.1, PAINT);
    flare(k, sx, X - 0.15, 0.3, ZF, RF, RF + 0.05, 0.04, 0.2, Math.PI - 0.2, PAINT);
    k.box('dark', 0.3, 0.06, 0.42, sx * 0.5, 1.2, -0.55, 0x55585c);
  }
  return k.build(ROLES);
}

/** the Ape (3.2 x 1.3 x 1.76 m): a three-wheeler, its cab round the one front wheel, a low load bed behind */
function ape(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), glass: Role = open ? 'pane' : 'dark';
  const BELT = 1.06, TOP = 1.6, FRONT = 1.38;
  shell(k, [[FRONT, 0.58], [1.5, 0.66], [1.53, 0.86], [FRONT, BELT], [0.09, BELT], [0.09, 0.58]], 1.01, { wheels: [], r: 0, arch: 1, sill: 0.58 }, 0.05);
  cabin(k, { belt: BELT, top: TOP, side: 0.5, lean: 0.06, roof: 0.15, glass, posts: [
    { front: [FRONT, 1.22], back: [FRONT - 0.08, 1.15] }, { front: [0.32, 0.32], back: [0.09, 0.12] }] });
  // the front wheel under its mudguard, the rear ones under theirs, the frame
  wheel(k, 1, 0.0, 1.04, 0.28, 0.17, { spokes: 0, rim: SILVER, face: RIM });
  wheel(k, -1, 0.0, 1.04, 0.28, 0.17, { spokes: 0, rim: SILVER, face: RIM, tyre: false });
  flare(k, -1, -0.12, 0.24, 1.04, 0.28, 0.31, 0.04, 0.1, Math.PI - 0.3, PAINT);
  k.box('dark', 0.5, 0.22, 1.9, 0, 0.42, -0.4, 0x2a2b2d);
  // the bed: its floor, its sides and tailgate, the sill under it
  k.box('body', 1.31, 0.19, 1.66, 0, 0.715, -0.74, PAINT, { bevel: 0.02 });
  k.box('dark', 1.18, 0.01, 1.51, 0, 0.815, -0.75, STEEL);
  for (const sx of [-1, 1]) {
    k.box('body', 0.06, 0.31, 1.62, sx * 0.625, 0.965, -0.74, PAINT, { bevel: 0.015 });
    wheel(k, sx, 0.53, -0.88, 0.31, 0.2, { spokes: 0, rim: SILVER, face: RIM });
    mirror(k, sx, 0.5, BELT + 0.02, 1.2, 0.7, TRIM);
    k.box('dark', 0.012, 0.03, 0.12, sx * 0.508, 0.95, 0.6, TRIM);
    k.box('tail', 0.14, 0.1, 0.016, sx * 0.48, 0.74, -1.585, 0xffffff);
  }
  k.box('body', 1.31, 0.31, 0.06, 0, 0.965, -1.55, PAINT, { bevel: 0.015 });
  seams(k, 0.505, [[1.2, 0.6, BELT], [0.35, 0.6, BELT]]);
  k.rod('head', { x: 0, y: 0.84, z: 1.5 }, { x: 0, y: 0.84, z: 1.56 }, 0.09, 0.09, 12, 0xffffff);
  k.rod('dark', { x: 0, y: 0.84, z: 1.48 }, { x: 0, y: 0.84, z: 1.545 }, 0.11, 0.11, 12, CHROME);
  k.box('dark', 0.36, 0.08, 0.02, 0, 0.66, 1.515, PLATE);
  if (open) inside(k, BELT, 0.42, 0.12, 1.3, SEATS.car.ape);
  return k.build(ROLES);
}

/** the motorbike (2.2 x 0.72 x 1.1 m): its wheels with their spokes, forks, the tank and seat, the engine and exhaust,
 * the headlamp and bars; its rider of the traffic's on it (gone when opened: a player rides it) */
function moto(open: boolean, fine: boolean): Look {
  const k = parts(fine, open), R = 0.32;
  const WHEEL_Z = [0.72, -0.72];
  for (const z of WHEEL_Z) {
    wheel(k, 1, 0, z, R, 0.13, { rim: SILVER, face: 0x26282b, spokes: 6 });
    wheel(k, -1, 0, z, R, 0.13, { rim: SILVER, face: 0x26282b, spokes: 6, tyre: false });
  }
  // the frame, the forks, the swingarm
  k.rod('dark', { x: 0, y: 0.92, z: 0.6 }, { x: 0, y: 0.48, z: -0.3 }, 0.035, 0.035, 6, 0x2a2b2d);
  for (const sx of [-1, 1]) {
    k.rod('dark', { x: sx * 0.09, y: R, z: 0.72 }, { x: sx * 0.09, y: 0.98, z: 0.55 }, 0.026, 0.03, 6, SILVER);
    k.rod('dark', { x: sx * 0.1, y: 0.42, z: -0.2 }, { x: sx * 0.1, y: R, z: -0.72 }, 0.025, 0.025, 6, 0x2a2b2d);
    k.box('dark', 0.1, 0.04, 0.3, sx * 0.22, 0.32, 0.0, 0x2a2b2d);
  }
  // the engine, its fins, the exhaust
  k.box('dark', 0.3, 0.3, 0.5, 0, 0.42, 0.04, 0x3c3e42, { bevel: 0.04 });
  for (let i = 0; i < 4; i++) k.box('dark', 0.34, 0.015, 0.2, 0, 0.6 + i * 0.04, 0.18, SILVER);
  k.rod('dark', { x: -0.14, y: 0.36, z: 0.15 }, { x: -0.18, y: 0.32, z: -0.3 }, 0.035, 0.035, 6, CHROME);
  k.rod('dark', { x: -0.18, y: 0.32, z: -0.3 }, { x: -0.18, y: 0.48, z: -0.88 }, 0.05, 0.06, 8, CHROME);
  // the tank, the seat, the tail, the front mudguard and the fairing round the headlamp
  k.hull('body', superellipsoid({ x: 0, y: 0.76, z: 0.2 }, { x: 0.19, y: 0.14, z: 0.32 }, 2.5, { y: [0.66, 1] }, fine ? 6 : 3, fine ? 10 : 6), PAINT);
  k.box('dark', 0.28, 0.08, 0.66, 0, 0.78, -0.36, 0x1c1c1e, { bevel: 0.03 });
  k.hull('body', [-1, 1].flatMap((sx) => [{ x: sx * 0.12, y: 0.62, z: -0.5 }, { x: sx * 0.13, y: 0.74, z: -0.55 }, { x: sx * 0.07, y: 0.78, z: -0.95 },
    { x: sx * 0.06, y: 0.66, z: -0.92 }]), PAINT);
  flare(k, 1, -0.07, 0.14, 0.72, R, R + 0.04, 0.025, 0.4, 2.2, PAINT);
  k.hull('body', [-1, 1].flatMap((sx) => [{ x: sx * 0.2, y: 0.8, z: 0.55 }, { x: sx * 0.2, y: 1.06, z: 0.5 }, { x: sx * 0.12, y: 1.12, z: 0.62 },
    { x: sx * 0.14, y: 0.78, z: 0.7 }]), PAINT);
  k.rod('dark', { x: 0, y: 0.88, z: 0.66 }, { x: 0, y: 0.88, z: 0.74 }, 0.085, 0.085, 10, CHROME);
  k.rod('head', { x: 0, y: 0.88, z: 0.7 }, { x: 0, y: 0.88, z: 0.75 }, 0.07, 0.07, 10, 0xffffff);
  k.rod('dark', { x: -0.36, y: 1.0, z: 0.46 }, { x: 0.36, y: 1.0, z: 0.46 }, 0.016, 0.016, 6, TRIM);
  for (const sx of [-1, 1]) {
    k.rod('dark', { x: sx * 0.36, y: 1.0, z: 0.46 }, { x: sx * 0.26, y: 1.0, z: 0.46 }, 0.022, 0.022, 6, RUBBER);
    k.rod('dark', { x: sx * 0.24, y: 1.0, z: 0.48 }, { x: sx * 0.28, y: 1.14, z: 0.5 }, 0.008, 0.008, 4, TRIM);
    k.box('dark', 0.08, 0.05, 0.012, sx * 0.29, 1.16, 0.5, MIRROR);
    k.box('dark', 0.05, 0.03, 0.02, sx * 0.1, 0.62, -0.96, AMBER);
  }
  k.box('tail', 0.14, 0.06, 0.016, 0, 0.72, -0.955, 0xffffff);
  k.box('dark', 0.18, 0.1, 0.012, 0, 0.6, -0.94, PLATE, { rx: 0.3 });
  if (!open) for (const p of VEHICLES.moto.rider ?? []) riderPart(k, p);
  return k.build(ROLES);
}
/** the bicycle (1.75 x 0.56 x 1 m): thin wheels with many spokes, the diamond frame in its paint, the fork, the
 * saddle, the bars, the cranks and chainring, a lamp front and back */
function bicycle(_open: boolean, fine: boolean): Look {
  const k = parts(fine, false), R = 0.34, F = 0.55, B = -0.55;
  for (const z of [F, B]) {
    wheel(k, 1, 0, z, R, 0.04, { rim: RIM, face: 0x2a2b2d, spokes: 12, sides: 18 });
    wheel(k, -1, 0, z, R, 0.04, { rim: RIM, face: 0x2a2b2d, spokes: 12, sides: 18, tyre: false });
  }
  const P = (y: number, z: number) => ({ x: 0, y, z }), hub = 0.3;
  const crank = P(hub, 0.02), seat = P(0.86, -0.16), head = P(0.84, 0.44), headLow = P(0.7, 0.47);
  const tube = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, r = 0.02) => k.rod('body', a, b, r, r, 6, PAINT);
  tube(seat, head); tube(crank, headLow, 0.024); tube(crank, seat);
  for (const sx of [-1, 1]) {
    tube({ x: sx * 0.04, y: R, z: B }, { x: sx * 0.02, y: 0.84, z: -0.15 }, 0.012);
    tube({ x: sx * 0.04, y: R, z: B }, { x: sx * 0.02, y: hub, z: 0.0 }, 0.012);
    k.rod('dark', { x: sx * 0.035, y: R, z: F }, { x: sx * 0.02, y: 0.72, z: 0.47 }, 0.012, 0.014, 6, STEEL);
  }
  k.rod('dark', P(0.7, 0.47), P(0.98, 0.43), 0.018, 0.018, 6, STEEL);
  k.rod('dark', P(0.84, -0.16), P(1.0, -0.19), 0.013, 0.013, 6, STEEL);
  k.box('dark', 0.13, 0.05, 0.26, 0, 1.03, -0.17, 0x1c1c1e, { bevel: 0.02 });
  k.rod('dark', { x: -0.28, y: 0.99, z: 0.45 }, { x: 0.28, y: 0.99, z: 0.45 }, 0.012, 0.012, 6, TRIM);
  for (const sx of [-1, 1]) k.rod('dark', { x: sx * 0.28, y: 0.99, z: 0.45 }, { x: sx * 0.2, y: 0.99, z: 0.45 }, 0.017, 0.017, 6, RUBBER);
  k.disc('dark', 0.1, 0.012, 0.06, hub, 0.02, 14, STEEL);
  for (const sx of [-1, 1]) {
    k.box('dark', 0.012, 0.17, 0.025, sx * 0.08, hub - 0.085 * sx, 0.02, STEEL);
    k.box('dark', 0.09, 0.02, 0.05, sx * 0.135, hub - 0.17 * sx, 0.02, TRIM);
  }
  // the mudguards
  for (const z of [F, B]) k.rod('dark', { x: 0, y: R + 0.37 * Math.SQRT1_2 * 1.2, z: z - Math.sign(z) * 0.26 }, { x: 0, y: R + 0.37, z }, 0.03, 0.03, 6, TRIM);
  k.rod('head', P(0.8, 0.6), P(0.8, 0.64), 0.04, 0.04, 8, 0xffffff);
  k.box('tail', 0.07, 0.04, 0.016, 0, 0.66, -0.86, 0xffffff);
  return k.build(ROLES);
}

/** the quad (2 x 1.2 x 1.05 m): four fat knobbly wheels close together, the body over the engine, mudguards over the
 * wheels with racks on them, the seat, the bars, the footboards, the lamps */
function quad(_open: boolean, fine: boolean): Look {
  const k = parts(fine, false), R = 0.3, X = 0.47, F = 0.62, B = -0.62, FRAME = 0x2a2b2d;
  for (const z of [F, B]) for (const sx of [-1, 1]) wheel(k, sx, X, z, R, 0.26, { spokes: 0, rim: SILVER, face: SILVER, tyre: sx > 0 || fine });
  // the frame, the axles' arms, the footboards
  k.box('dark', 0.42, 0.18, 1.5, 0, 0.36, 0, FRAME);
  for (const sx of [-1, 1]) {
    for (const z of [F, B]) k.rod('dark', { x: sx * 0.12, y: 0.36, z: z * 0.9 }, { x: sx * (X - 0.1), y: R, z }, 0.03, 0.03, 6, FRAME);
    k.box('dark', 0.24, 0.035, 0.5, sx * 0.4, 0.37, 0, TRIM, { bevel: 0.01 });
  }
  // the body over the engine and its tank, the mudguards front and back (wider than the wheels), the racks on them in
  // the body's paint (as the far look, which has them in the mudguards)
  k.hull('body', [-1, 1].flatMap((sx) => [{ x: sx * 0.22, y: 0.42, z: 0.5 }, { x: sx * 0.22, y: 0.42, z: -0.1 }, { x: sx * 0.2, y: 0.7, z: 0.36 },
    { x: sx * 0.17, y: 0.66, z: -0.08 }]), PAINT);
  for (const [z, l] of [[0.64, 0.66], [-0.62, 0.66]] as const) {
    k.box('body', 1.12, 0.07, l, 0, 0.66, z, PAINT, { bevel: 0.025 });
    for (const sx of [-1, 1]) k.box('body', 0.26, 0.16, 0.06, sx * X, 0.58, z + Math.sign(z) * (l / 2 - 0.03), PAINT, { bevel: 0.015 });
  }
  for (const [z, w, l] of [[0.72, 0.84, 0.32], [-0.72, 0.9, 0.44]] as const) {
    for (const dz of [-l / 2, 0, l / 2]) k.rod('body', { x: -w / 2, y: 0.74, z: z + dz }, { x: w / 2, y: 0.74, z: z + dz }, 0.012, 0.012, 4, PAINT);
    for (const sx of [-1, 1]) k.rod('body', { x: sx * w / 2, y: 0.74, z: z - l / 2 }, { x: sx * w / 2, y: 0.74, z: z + l / 2 }, 0.012, 0.012, 4, PAINT);
  }
  // the seat, the steering column and bars with their grips, the lamps in the front mudguard's nose and at the back
  k.box('dark', 0.34, 0.12, 0.66, 0, 0.76, -0.28, 0x1c1c1e, { bevel: 0.04 });
  k.rod('dark', { x: 0, y: 0.56, z: 0.4 }, { x: 0, y: 0.98, z: 0.32 }, 0.025, 0.025, 6, STEEL);
  k.rod('dark', { x: -0.36, y: 1.0, z: 0.34 }, { x: 0.36, y: 1.0, z: 0.34 }, 0.016, 0.016, 6, TRIM);
  for (const sx of [-1, 1]) k.rod('dark', { x: sx * 0.36, y: 1.0, z: 0.34 }, { x: sx * 0.26, y: 1.0, z: 0.34 }, 0.022, 0.022, 6, RUBBER);
  lamp(k, 'head', 0.14, 0.08, 0.11, 0.6, 0.98);
  lamp(k, 'tail', 0.12, 0.06, 0.15, 0.66, -0.97);
  return k.build(ROLES);
}

// a part of the traffic's rider (sim/vehicles.ts), as the far look draws it
function riderPart(k: Parts, [w, h, l, x, y, z, c]: Part) {
  if (c === 'paint') k.box('body', w, h, l, x, y + h / 2, z, PAINT);
  else k.box('dark', w, h, l, x, y + h / 2, z, new THREE.Color(PALETTE[c as keyof typeof PALETTE]).getHex());
}

/** the fire engine's monitor on its base on the roof, turned and lifted with the aim: its column, its nozzle */
const FIRE_MONITOR: GunLook = {
  seat: 0, pivot: { x: 0, y: 2.72, z: -0.86 }, trunnion: { x: 0, y: 0.36, z: -0.03 }, muzzle: { x: 0, y: 0, z: 0.62 },
  build(_part, turn, lift, rod) {
    const column = rod(turn, SILVER, 0.09, 0, 0.16, 0, 0.32);
    column.rotation.x = -Math.PI / 2;
    column.position.set(0, 0.16, 0);
    rod(lift, SILVER, 0.06, 0, 0, -0.03, 0.5);
    rod(lift, STEEL, 0.045, 0, 0, 0.5, 0.62);
  },
};

// Coarse, a gun is part of the look, straight along its mount's middle: the turning one (view/mount-guns.ts) is
// drawn on the fine look alone.
function atRest(k: Parts, type: VehicleId, look: GunLook) {
  const root = new THREE.Group(), turn = new THREE.Group(), lift = new THREE.Group();
  turn.position.set(look.pivot.x, look.pivot.y, look.pivot.z);
  turn.rotation.y = mountOf(SEATS.car[type], { role: 'passenger', index: look.seat })?.yaw ?? 0;
  lift.position.set(look.trunnion.x, look.trunnion.y, look.trunnion.z);
  root.add(turn);
  turn.add(lift);
  const unit = new THREE.CylinderGeometry(1, 1, 1, k.sides(10)).rotateX(Math.PI / 2);
  look.build(gunParts(), turn, lift, (parent, hex, r, x, y, z0, z1) => {
    const mesh = new THREE.Mesh(unit, new THREE.MeshBasicMaterial({ color: hex }));
    mesh.position.set(x, y, (z0 + z1) / 2);
    mesh.scale.set(r, r, Math.abs(z1 - z0));
    parent.add(mesh);
    return mesh;
  });
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) k.add('dark', o.geometry.clone().applyMatrix4(o.matrixWorld), (o.material as THREE.MeshBasicMaterial).color.getHex());
  });
}

/** the cars' guns that turn with their gunners' aim (view/mount-guns.ts), by type */
export const TRUCK_GUNS: Partial<Record<VehicleId, readonly GunLook[]>> = { armouredCar: [TURRET], fireEngine: [FIRE_MONITOR] };

export const NEAR_TRUCKS = { van, camper, fireEngine, bus, armouredCar, tractor, ape, moto, bicycle, quad };
