import * as THREE from 'three';

import type { SeatSpec } from '../sim/seat-spec';
import { PALETTE, type Lamp } from '../sim/vehicles';
import { Kit } from './kit';

// The parts the road vehicles' looks (near-cars.ts, near-trucks.ts) share: the body's side outline with its wheel
// arches, the cabin's pillars and panes, the wheels, the mirrors, the inside of an opened cabin, the beacons. In a
// vehicle's own frame (x left, y up from the ground, z ahead). Each look is built by one function at both levels: fine
// near the camera, coarse beyond (parts(false): view/kit.ts drops what is too small to see there; the helpers here
// draw their coarse shapes), so that the two look alike.

export type Role = 'body' | 'dark' | 'head' | 'tail' | 'pane';
export const ROLES: readonly Role[] = ['body', 'dark', 'head', 'tail', 'pane'];
export type Look = Record<Role, THREE.BufferGeometry>;
export type Parts = Kit<Role>;
/** a look's parts at its level (fine: near the camera), the lamps kept at either; open: its glass seen through, as one
 * a player sits in */
export const parts = (fine: boolean, open: boolean): Parts => new Kit<Role>(fine, ['head', 'tail'], undefined, open);

const hex = (c: string) => new THREE.Color(c).getHex();
/** the paint (white: coloured per instance), and the fixed colours */
export const PAINT = 0xffffff, TYRE = 0x1b1b1d, TRIM = 0x202124, GLASS = hex(PALETTE.glass), SILVER = 0xb9bec4, RIM = 0x34373c;
export const PLATE = 0xe9e7df, AMBER = 0xd9822b, MIRROR = 0x55606a, CHROME = 0xd3d7dc, STEEL = 0x7d8288;
export const SERVICE = hex(PALETTE.serviceBlue), RUBBER = 0x2c2d30;
const INSIDE = 0x2b2d31, BEACON = hex(PALETTE.beaconBlue);

export interface Arches { wheels: readonly number[]; r: number; arch: number; sill: number }

/** the body under the belt: its side's outline (z, y) from the front's foot round over the top to the rear's foot, the
 * bottom between them at the sill with an arch over each wheel, extruded w across, its edges bevelled; the arches'
 * insides and the floor dark */
export function shell(k: Parts, outline: readonly (readonly [number, number])[], w: number, a: Arches, bevel = 0.06, paint = PAINT) {
  const s = new THREE.Shape(), [z0, y0] = outline[outline.length - 1], round = k.fine ? 8 : 3;
  if (!k.fine) bevel = 0;
  // (an arch over a sill higher than the wheel's middle starts where its circle meets the sill)
  const a0 = Math.max(0, Math.asin(THREE.MathUtils.clamp((a.sill - a.r) / a.arch, -1, 1)));
  s.moveTo(z0, y0);
  for (const zc of [...a.wheels].sort((p, q) => p - q)) {
    s.lineTo(zc - a.arch * Math.cos(a0), a.sill);
    for (let i = 0; i <= round; i++) { const t = Math.PI - a0 - (i / round) * (Math.PI - 2 * a0); s.lineTo(zc + a.arch * Math.cos(t), a.r + a.arch * Math.sin(t)); }
    s.lineTo(zc + a.arch * Math.cos(a0), a.sill);
  }
  for (const [z, y] of outline.slice(0, -1)) s.lineTo(z, y);
  const B = bevel, g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * B, bevelEnabled: B > 0, bevelThickness: B, bevelSize: B, bevelOffset: -B, bevelSegments: 1, curveSegments: 1 });
  g.rotateY(-Math.PI / 2).translate((w - 2 * B) / 2, 0, 0);
  return k.sorted(g, (c, n) => (n.y < -0.9 || a.wheels.some((z) => Math.hypot(c.z - z, c.y - a.r) < a.arch + 0.02 && Math.abs(n.x) < 0.5)
    ? ['dark', TRIM] : ['body', paint]));
}

/** the ends narrowed in plan, from front and rear on over len (rounded corners): x by up to f */
export const ends = (front: number, rear: number, len: number, f: number) => (p: THREE.Vector3) => {
  const e = Math.max(0, p.z - front, rear - p.z) / len;
  p.x *= 1 - f * Math.min(1, e) ** 2;
};

/** a pillar of the cabin: its front and its back edge (z) at the belt and at the top */
export interface Post { front: readonly [number, number]; back: readonly [number, number]; hex?: number }
/** the cabin over the belt: its sides from side (half the width at the belt) leaning in by lean a metre up, its pillars
 * from the front back, the panes between them, the windscreen before the first and the rear window behind the last
 * (none: front or rear false), the roof roof thick over the top */
export interface Cabin {
  belt: number; top: number; side: number; lean: number; posts: readonly Post[]; roof: number; glass: Role; front?: boolean; rear?: boolean; roofHex?: number;
}

const sideAt = (c: Cabin, y: number) => c.side - (y - c.belt) * c.lean;
const lerpAt = (c: Cabin, [b, t]: readonly [number, number], y: number) => b + ((t - b) * (y - c.belt)) / (c.top - c.belt);

export function cabin(k: Parts, c: Cabin) {
  const Y0 = c.belt, Y1 = c.top, side = (y: number) => sideAt(c, y);
  const first = c.posts[0], last = c.posts[c.posts.length - 1];
  if (!k.fine) return coarseCabin(k, c);
  for (const sx of [-1, 1]) {
    const P = (x: number, y: number, z: number) => ({ x: sx * x, y, z });
    for (const p of c.posts) {
      k.hull(p.hex === undefined || p.hex === PAINT ? 'body' : 'dark', [Y0, Y1].flatMap((y) => [lerpAt(c, p.front, y), lerpAt(c, p.back, y)]
        .flatMap((z) => [P(side(y), y, z), P(side(y) - 0.07, y, z)])), p.hex ?? PAINT);
    }
    // the side panes a hair inside the pillars' faces, their ends in the pillars
    for (let i = 0; i + 1 < c.posts.length; i++) {
      const a = c.posts[i], b = c.posts[i + 1];
      k.hull(c.glass, [Y0 + 0.02, Y1 - 0.025].flatMap((y) => [lerpAt(c, a.back, y) + 0.01, lerpAt(c, b.front, y) - 0.01]
        .flatMap((z) => [P(side(y) - 0.015, y, z), P(side(y) - 0.025, y, z)])), GLASS);
    }
    // the window line's trim
    const z0 = lerpAt(c, last.back, Y0), z1 = lerpAt(c, first.front, Y0);
    k.box('dark', 0.012, 0.03, z1 - z0, sx * (side(Y0) + 0.006), Y0 + 0.015, (z0 + z1) / 2, TRIM);
  }
  // the roof, the windscreen and the rear window between the pillars
  roofOf(k, c);
  const screen = (edge: readonly [number, number], inset: number, x0: number) => k.hull(c.glass, [Y0 + 0.01, Y1 - 0.01].flatMap((y) =>
    [-1, 1].flatMap((sx) => [{ x: sx * (side(y) - x0), y, z: lerpAt(c, edge, y) - inset }, { x: sx * (side(y) - x0), y, z: lerpAt(c, edge, y) - inset * 2 }])), GLASS);
  if (c.front !== false) screen(first.front, 0.012, 0.04);
  if (c.rear !== false) screen(last.back, -0.012, 0.05);
}

// coarse: the glass one block a hair inside the pillars' sides, each painted pillar one block across the cabin standing
// out of it, the roof. The glass's ends stand a hair before the end pillars between their sides (cut back at the
// corners into them), as the windscreen and the rear window show between the pillars; a pillar across hid them.
function coarseCabin(k: Parts, c: Cabin) {
  const Y0 = c.belt, Y1 = c.top, first = c.posts[0], last = c.posts[c.posts.length - 1];
  const end = (edge: readonly [number, number], inner: readonly [number, number], out: number, shows: boolean, y: number) => {
    const z = lerpAt(c, edge, y), cut = Math.min(0.07, Math.abs(z - lerpAt(c, inner, y))), s = sideAt(c, y);
    return shows ? [[s - 0.07, z + out * 0.004], [s - 0.015, z - out * cut]] : [[s - 0.015, z - out * 0.012]];
  };
  k.hull(c.glass, [Y0 + 0.01, Y1 - 0.01].flatMap((y) => [...end(first.front, first.back, 1, c.front !== false, y), ...end(last.back, last.front, -1, c.rear !== false, y)]
    .flatMap(([x, z]) => [-1, 1].map((sx) => ({ x: sx * x, y, z })))), GLASS);
  // (seen through, as one a player sits in, a pillar across would hide them: one each side, as the fine look's)
  const across = !k.into;
  for (const p of c.posts) {
    if (p.hex !== undefined && p.hex !== PAINT) continue;
    for (const sides of across ? [[-1, 1]] : [[-1], [1]]) {
      k.hull('body', [Y0, Y1].flatMap((y) => [lerpAt(c, p.front, y), lerpAt(c, p.back, y)]
        .flatMap((z) => sides.flatMap((sx) => across ? [{ x: sx * sideAt(c, y), y, z }]
          : [{ x: sx * sideAt(c, y), y, z }, { x: sx * (sideAt(c, y) - 0.07), y, z }]))), PAINT);
    }
  }
  roofOf(k, c);
}

function roofOf(k: Parts, c: Cabin) {
  const Y1 = c.top, first = c.posts[0], last = c.posts[c.posts.length - 1], side = (y: number) => sideAt(c, y);
  const roof = [], zf = lerpAt(c, first.front, Y1), zr = lerpAt(c, last.back, Y1);
  for (const [y, inX] of [[Y1 - 0.02, 0], [Y1 + c.roof, Math.min(0.05, c.roof * 0.8)]] as const) {
    for (const sx of [-1, 1]) for (const z of [zf - 0.02 - inX, zr + inX]) roof.push({ x: sx * (side(Y1) - inX), y, z });
  }
  k.hull(c.roofHex === undefined || c.roofHex === PAINT ? 'body' : 'dark', roof, c.roofHex ?? PAINT);
}

/** a wheel on side sx (+1 left), x out to its middle, at z, of radius r and width w: the tyre, the rim's ring, its face,
 * its spokes (none: a plain disc) and the hub, on its outer side */
export function wheel(k: Parts, sx: number, x: number, z: number, r: number, w: number,
  o: { rim?: number; face?: number; spokes?: number; sides?: number; tyre?: boolean } = {}) {
  const out = x + w / 2, rim = o.rim ?? SILVER, spokes = o.spokes ?? 5;
  if (!k.fine) {
    // (coarse: one tyre across the axle, drawn with the left wheel; the rim's face)
    if (sx > 0 && o.tyre !== false) k.disc('dark', r, 2 * x + w, 0, r, z, o.sides ?? 14, TYRE);
    k.add('dark', new THREE.CircleGeometry(0.68 * r, k.sides(12)).rotateY(sx * Math.PI / 2).translate(sx * (out + 0.004), r, z), rim);
    return;
  }
  if (o.tyre !== false) k.disc('dark', r, w, sx * x, r, z, o.sides ?? 14, TYRE);
  const face = (rr: number, dx: number, sides: number, c: number) =>
    k.add('dark', new THREE.CircleGeometry(rr, sides).rotateY(sx * Math.PI / 2).translate(sx * (out + dx), r, z), c);
  face(0.68 * r, 0.004, 12, rim);
  face(0.55 * r, 0.008, 12, o.face ?? RIM);
  for (let i = 0; i < spokes; i++) {
    k.add('dark', new THREE.PlaneGeometry(0.145 * r, 0.55 * r).translate(0, 0.275 * r, 0).rotateZ((i / spokes) * 2 * Math.PI)
      .rotateY(sx * Math.PI / 2).translate(sx * (out + 0.012), r, z), rim);
  }
  face(0.18 * r, 0.016, 8, rim);
}

/** an outside mirror on side sx, its arm's foot at (x, y, z) on the body, s its size (1: a car's) */
export function mirror(k: Parts, sx: number, x: number, y: number, z: number, s = 1, c = PAINT) {
  const P = (dx: number, dy: number, dz: number) => ({ x: sx * (x + dx * s), y: y + dy * s, z: z + dz * s });
  k.hull(c === PAINT ? 'body' : 'dark', [P(0, 0, 0), P(0, 0.11, 0.02), P(0, 0, 0.14), P(0, 0.11, 0.14), P(0.2, 0.02, 0.02), P(0.2, 0.14, 0.03),
    P(0.19, 0.02, 0.12), P(0.19, 0.14, 0.12)], c);
  k.box('dark', 0.11 * s, 0.1 * s, 0.008, sx * (x + 0.12 * s), y + 0.08 * s, z - 0.008, MIRROR);
}

/** the doors' seams on both sides at x: each at z from y0 up to y1 */
export function seams(k: Parts, x: number, cuts: readonly (readonly [z: number, y0: number, y1: number])[]) {
  for (const sx of [-1, 1]) for (const [z, y0, y1] of cuts) k.box('dark', 0.008, y1 - y0, 0.012, sx * (x + 0.003), (y0 + y1) / 2, z, TRIM);
}

/** the inside of an opened cabin (seen only through its panes): the floor at the belt from z0 to z1 half wide, the
 * dashboard at z1 (dash), the wheel before the driver, a seat back behind each of seats that is under the cabin, its
 * top under the head (seen from behind through the rear window) */
export function inside(k: Parts, belt: number, half: number, z0: number, z1: number, seats: readonly SeatSpec[], dash = true) {
  if (!k.fine) return;
  k.box('dark', 2 * half, 0.006, z1 - z0, 0, belt + 0.003, (z0 + z1) / 2, INSIDE);
  if (dash) k.hull('dark', [-1, 1].flatMap((sx) => [{ x: sx * half, y: belt, z: z1 }, { x: sx * half, y: belt, z: z1 - 0.42 },
    { x: sx * half, y: belt + 0.14, z: z1 - 0.22 }, { x: sx * half, y: belt + 0.12, z: z1 - 0.37 }]), INSIDE);
  for (const s of seats) {
    const p = s.place;
    if (!p || s.mount || p.z - 0.35 < z0 || p.z > z1) continue;
    if (s.role === 'driver' && dash) k.box('dark', 0.34, 0.34, 0.03, p.x, Math.min(belt + 0.18, p.y + 0.22), z1 - 0.4, TRIM, { rx: -0.45 });
    // (none for a seat sunk under the floor: its back would stand at the head's height)
    const h = Math.min(p.y + 0.42 - belt, 0.42);
    if (h >= 0.1) k.box('dark', 0.46, h, 0.1, p.x, belt + h / 2, p.z - 0.35, INSIDE, { rx: -0.15, bevel: 0.03 });
  }
}

/** the beacons of a signal (sim/vehicles.ts: its lamps' boxes, the lit glass drawn over them while it is on), on a
 * base under them */
export function beacons(k: Parts, lamps: readonly Lamp[], floor: number) {
  for (const [w, h, l, x, y, z] of lamps) k.box('dark', w, h, l, x, y + h / 2, z, BEACON, { bevel: 0.02 });
  const xs = lamps.map((l) => Math.abs(l[3]) + l[0] / 2), [, , l, , y, z] = lamps[0];
  k.box('dark', 2 * Math.max(...xs) + 0.06, y + 0.02 - floor, l + 0.08, 0, (y + 0.02 + floor) / 2, z, TRIM, { bevel: 0.015 });
}

/** a fender's band round a wheel on side sx, x out to x + w: from angle a0 to a1 (rad: 0 ahead, pi/2 up) round
 * (zc, yc), r to r + t from its middle */
export function flare(k: Parts, sx: number, x: number, w: number, zc: number, yc: number, r: number, t: number, a0 = 0, a1 = Math.PI, c = TRIM) {
  const s = new THREE.Shape(), n = k.fine ? 8 : 3, at = (i: number, rr: number) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [zc + rr * Math.cos(a), yc + rr * Math.sin(a)] as const;
  };
  s.moveTo(...at(0, r + t));
  for (let i = 1; i <= n; i++) s.lineTo(...at(i, r + t));
  for (let i = n; i >= 0; i--) s.lineTo(...at(i, r));
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 1 }).rotateY(-Math.PI / 2).translate(sx > 0 ? x + w : -x, 0, 0);
  const role = c === PAINT ? 'body' : 'dark';
  if (k.fine) return k.add(role, g, c);
  // (coarse: its outer face and its top alone; the rest faces the body or the tyre)
  return k.sorted(g, (p, nrm) => nrm.x * sx > 0.5 || (Math.abs(nrm.x) < 0.5 && nrm.y * (p.y - yc) + nrm.z * (p.z - zc) > 0) ? [role, c] : null);
}
