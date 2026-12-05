import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash, lerp, wrapAngle } from '../util';
import { MAX_CRUISE } from '../sim/boat-traffic';
import { CRUISE_L, CRUISE_B, TOUR_L, TOUR_B } from '../sim/solids';
import type { BoatView } from '../sim/contract/agents';
import { Kit, hullLoft, strake, type Frame, type Parts } from './crafts/air-kit';
import { gapOf, nearMetres } from './near-far';

const MAX_TOUR = 6;
// cruise lines' accent colours (hull band, funnel, awnings)
const ACCENTS = [0x1d3557, 0xb3202a, 0x0f5c63, 0x7a5a2c, 0x26314a, 0x5b6770];
const TOUR_ACCENTS = [0x1f4f9a, 0x1f4f9a, 0x2a6db3];

function box(w: number, h: number, l: number, x: number, y: number, z: number, hex: number) {
  const g = new THREE.BoxGeometry(w, h, l).translate(x, y + h / 2, z).toNonIndexed();
  const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs);

const WHITE = 0xf2f1ec, OFF = 0xdcdad3, SKIRT = 0x1b2330, DECK = 0x7f97a3, TURF = 0x4f7d48, GLASS = 0x22303b;

// a stepped (voxel) bow: the hull narrows over its last metres; over: m each step stands out of its ends (a band round
// the hull: its ends in the hull's own would flicker)
function bow(B: number, y0: number, h: number, z0: number, len: number, hex: number, steps = 3, over = 0) {
  const gs: THREE.BufferGeometry[] = [];
  for (let k = 0; k < steps; k++) {
    const w = B * (1 - (k + 1) / (steps + 1)), l = len / steps;
    gs.push(box(w, h, l + 2 * over, 0, y0, z0 + l * (k + 0.5), hex));
  }
  return gs;
}
// m a band stands out of the hull it is round, at its sides and its ends alike
const BAND = 0.03;

// local frame: x across (beam), y up from the waterline, z along, +z the bow
function cruiseShip() {
  const L = CRUISE_L, B = CRUISE_B, nose = 7, zc = -nose / 2, hl = L - nose;
  const body = [
    box(B, 1.6, hl, 0, -1.4, zc, SKIRT), box(B, 2.0, hl, 0, 0.2, zc, WHITE), ...bow(B, -1.4, 1.6, L / 2 - nose, nose, SKIRT),
    ...bow(B, 0.2, 2.0, L / 2 - nose, nose, WHITE),
    box(B, 2.6, L - 14, 0, 2.2, -4, WHITE), // main deck
    box(B - 0.6, 2.4, L - 22, 0, 4.8, -7, WHITE), // upper deck
    box(B - 0.6, 0.2, L - 22, 0, 7.2, -7, DECK), // sun deck
    box(5, 0.06, 14, 0, 7.4, -30, TURF), box(4, 0.06, 8, 0, 7.4, 14, TURF), box(3.2, 0.5, 5, 0, 7.4, -48, 0x3d8fb8), // putting green, whirlpool
    // railings round the sun deck, the open bow and the stern
    box(0.12, 0.9, L - 22, (B - 0.6) / 2 - 0.06, 7.4, -7, OFF), box(0.12, 0.9, L - 22, -(B - 0.6) / 2 + 0.06, 7.4, -7, OFF),
    box(B - 0.6, 0.9, 0.12, 0, 7.4, -7 - (L - 22) / 2, OFF),
    box(0.12, 0.9, 6, B / 2 - 0.06, 4.8, L / 2 - 14, OFF), box(0.12, 0.9, 6, -B / 2 + 0.06, 4.8, L / 2 - 14, OFF),
    // loungers
    ...Array.from({ length: 10 }, (_, k) => box(0.7, 0.35, 1.9, (k % 2 ? 1 : -1) * 3.6, 7.4, -58 + (k >> 1) * 3, 0xe9e5da)),
    ...Array.from({ length: 6 }, (_, k) => box(0.7, 0.35, 1.9, (k % 2 ? 1 : -1) * 3.6, 7.4, 22 + (k >> 1) * 3, 0xe9e5da)),
    box(6.4, 2.3, 4.2, 0, 7.4, L / 2 - 22, WHITE), // wheelhouse (it can be lowered for the bridges)
  ];
  const accent = [
    box(B + 2 * BAND, 0.3, hl + 2 * BAND, 0, 1.75, zc, 0xffffff), ...bow(B + 2 * BAND, 1.75, 0.3, L / 2 - nose, nose, 0xffffff, 3, BAND),
    box(6.6, 0.25, 4.4, 0, 9.7, L / 2 - 22, 0xffffff), // wheelhouse roof
    box(8.4, 0.15, 16, 0, 9.6, -12, 0xffffff), // awning over the sun deck bar
    box(0.15, 2.2, 0.15, 3.9, 7.4, -19.5, 0xffffff), box(0.15, 2.2, 0.15, -3.9, 7.4, -19.5, 0xffffff),
    box(0.15, 2.2, 0.15, 3.9, 7.4, -4.5, 0xffffff), box(0.15, 2.2, 0.15, -3.9, 7.4, -4.5, 0xffffff),
  ];
  const win: THREE.BufferGeometry[] = [];
  for (let z = -L / 2 + 4; z < L / 2 - 9; z += 3.8) win.push(box(B + 0.08, 0.45, 1.0, 0, 0.75, z, GLASS)); // portholes
  for (let z = -L / 2 + 6; z < L / 2 - 13; z += 4.2) win.push(box(B + 0.08, 1.7, 3.4, 0, 2.65, z, GLASS)); // French balconies
  for (let z = -L / 2 + 9; z < L / 2 - 20; z += 4.2) win.push(box(B - 0.52, 1.6, 3.4, 0, 5.2, z, GLASS));
  win.push(box(B - 1.4, 1.8, 0.1, 0, 2.6, L / 2 - 11 + 0.02, GLASS), box(B - 2, 1.7, 0.1, 0, 5.1, L / 2 - 18 + 0.02, GLASS)); // panorama lounges
  // a third of the cabins dark at night (the guests ashore or asleep); lounges and wheelhouse always lit
  const cabins = win.length;
  win.push(box(6.5, 0.9, 4.0, 0, 8.7, L / 2 - 22, GLASS), box(6.0, 0.9, 4.3, 0, 8.7, L / 2 - 22, GLASS));
  const off = win.filter((_, i) => i < cabins - 2 && hash(i * 1.37 + 0.2) < 0.33);
  return { body: merge([...body, ...off]), accent: merge(accent), win: merge(win.filter((g) => !off.includes(g))) };
}

// the first of the tour boat's seven bench rows: the top deck runs z -16 to 10 and the wheelhouse starts at 7
const BENCH0 = -14.5;

function tourBoat() {
  const L = TOUR_L, B = TOUR_B, nose = 4, zc = -nose / 2, hl = L - nose;
  const body = [
    box(B, 1.0, hl, 0, 0.4, zc, WHITE), ...bow(B, 0.4, 1.0, L / 2 - nose, nose, WHITE),
    box(B - 0.6, 2.3, L - 12, 0, 1.4, -3, WHITE), // saloon
    box(B - 0.6, 0.15, L - 12, 0, 3.7, -3, 0xb9bcbc), // open top deck
    box(0.1, 0.9, L - 12, (B - 0.6) / 2 - 0.05, 3.85, -3, OFF), box(0.1, 0.9, L - 12, -(B - 0.6) / 2 + 0.05, 3.85, -3, OFF),
    box(B - 0.6, 0.9, 0.1, 0, 3.85, -3 - (L - 12) / 2, OFF),
    box(3.4, 1.7, 3.0, 0, 3.85, L / 2 - 10.5, WHITE), // wheelhouse
    box(0.1, 0.8, 7, B / 2 - 0.05, 1.4, L / 2 - 6, OFF), box(0.1, 0.8, 7, -B / 2 + 0.05, 1.4, L / 2 - 6, OFF), // bow rails
  ];
  // benches on the top deck: passengers in summer clothes as specks of colour
  const people = [0xc8553d, 0x3d6fa8, 0xe8e3d6, 0xd9a441, 0x7a9a5b, 0x2f2f33, 0xb03a48];
  for (let k = 0; k < 7; k++) {
    body.push(box(B - 2.4, 0.45, 0.6, 0, 3.85, BENCH0 + k * 2.6, 0x6d5a45));
    for (let j = 0; j < 3; j++) if (hash(k * 7 + j) < 0.6) body.push(box(0.45, 0.8, 0.4, -2 + j * 2, 4.3, BENCH0 + k * 2.6 - 0.2, people[(k * 3 + j) % people.length]));
  }
  const accent = [
    box(B + 0.02, 1.4, hl, 0, -1.0, zc, 0xffffff), ...bow(B + 0.02, -1.0, 1.4, L / 2 - nose, nose, 0xffffff),
    box(B + 2 * BAND, 0.22, hl + 2 * BAND, 0, 1.15, zc, 0xffffff), box(3.6, 0.2, 3.2, 0, 5.55, L / 2 - 10.5, 0xffffff),
  ];
  const win: THREE.BufferGeometry[] = [];
  for (let z = -L / 2 + 7; z < L / 2 - 9; z += 2.5) win.push(box(B - 0.52, 1.3, 2.0, 0, 2.0, z, GLASS));
  win.push(box(3.5, 0.7, 2.6, 0, 4.7, L / 2 - 10.5, GLASS));
  return { body: merge(body), accent: merge(accent), win: merge(win) };
}

// ---- near the camera: the same ships with lofted hulls, framed windows, rails on stanchions and their deck gear; the
// boxes above beyond (a ship's windows lit or dark as the far one's: the same cabins dark at night)
const RUB = 0x2b3036, STEEL = 0xb8bfc4, GREY = 0x8d969b, WOOD = 0x8a6a48, ORANGE = 0xe8742a, SKIN = 0xd9a77f;
interface Look { body: THREE.BufferGeometry; accent: THREE.BufferGeometry; win: THREE.BufferGeometry }

/** a rail along pts at height h over each (stanchions every gap m), a second rail half way */
function rail(k: Parts, pts: readonly THREE.Vector3Like[], h: number, gap: number, hex: number) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], up = (p: THREE.Vector3Like, f: number) => ({ x: p.x, y: p.y + h * f, z: p.z });
    k.rod('solid', up(a, 1), up(b, 1), 0.035, 0.035, 4, hex).rod('solid', up(a, 0.5), up(b, 0.5), 0.02, 0.02, 4, hex);
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / gap));
    for (let j = i === 1 ? 0 : 1; j <= n; j++) {
      const p = { x: a.x + (b.x - a.x) * j / n, y: a.y + (b.y - a.y) * j / n, z: a.z + (b.z - a.z) * j / n };
      k.rod('solid', p, up(p, 1), 0.025, 0.025, 4, hex);
    }
  }
}
/** a ship's frames' sheer at z, its half width and height (between the frames) */
function sheerAt(frames: readonly Frame[], z: number): [number, number] {
  const i = Math.min(frames.length - 2, Math.max(0, frames.findIndex((f) => f.z >= z) - 1)), a = frames[i], b = frames[i + 1];
  const t = Math.max(0, Math.min(1, (z - a.z) / (b.z - a.z)));
  return [a.sheer[0] + (b.sheer[0] - a.sheer[0]) * t, a.sheer[1] + (b.sheer[1] - a.sheer[1]) * t];
}
/** the hull: lofted through frames, its faces between band lo and hi (and below under) left to the accent (tinted by
 * the line), the rest white over dark below skirt, its deck grey */
function hullOf(body: Parts, accent: Parts, frames: readonly Frame[], bands: number[], band: [number, number], under: number, skirt: number) {
  const tinted = (y: number) => (y > band[0] && y < band[1]) || y < under;
  hullLoft(body, frames, (c, n) => (tinted(c.y) ? null : n.y > 0.9 && c.y > band[1] ? ['solid', GREY] : ['solid', c.y < skirt ? SKIRT : WHITE]), bands);
  hullLoft(accent, frames, (c) => (tinted(c.y) ? ['solid', 0xffffff] : null), bands);
}

const CRUISE_FRAMES: Frame[] = [
  { z: -CRUISE_L / 2, keel: -0.9, chine: [4.3, -0.7], sheer: [5.15, 2.2] },
  { z: -CRUISE_L / 2 + 1.6, keel: -1.4, chine: [5.45, -1.3], sheer: [5.7, 2.2] },
  { z: CRUISE_L / 2 - 12, keel: -1.4, chine: [5.5, -1.3], sheer: [5.7, 2.2] },
  { z: CRUISE_L / 2 - 6.5, keel: -1.4, chine: [4.5, -1.25], sheer: [5.1, 2.3], flare: 0.15 },
  { z: CRUISE_L / 2 - 2.5, keel: -1.2, chine: [2.2, -1.0], sheer: [3.0, 2.45], flare: 0.2 },
  { z: CRUISE_L / 2, keel: -0.2, chine: [0.2, 0.0], sheer: [0.6, 2.6] },
];

function cruiseNear(): Look {
  const L = CRUISE_L, B = CRUISE_B, k: Parts = new Kit(), a: Parts = new Kit(), F = CRUISE_FRAMES;
  hullOf(k, a, F, [0.2, 1.75, 2.05], [1.75, 2.05], -Infinity, 0.2);
  strake(k, F, (f) => f.sheer[1] - 0.08, 0.07, 6, RUB, 0.02);
  // the decks: the main deck's house a little in from the hull's sides, the upper deck's further, the sun deck's
  // floor standing out of it (the decks' heights the solids', sim/solids.ts)
  k.box('solid', B - 0.2, 2.6, L - 14, 0, 3.5, -4, WHITE, { bevel: 0.12 });
  k.box('solid', B - 0.6, 2.4, L - 22, 0, 6.0, -7, WHITE, { bevel: 0.1 });
  k.box('solid', B - 0.4, 0.2, L - 22, 0, 7.3, -7, DECK);
  // the windows: portholes in the hull, French balconies on the main deck, the upper deck's; a third of the cabins dark
  // at night as the far ship's (the same count, the same hash)
  let i = 0;
  const cabin = (pane: (role: 'solid' | 'glass', hex: number) => void) => { const off = hash(i++ * 1.37 + 0.2) < 0.33; pane(off ? 'solid' : 'glass', GLASS); };
  for (let z = -L / 2 + 4; z < L / 2 - 9; z += 3.8) cabin((r, h) => { for (const sx of [-1, 1]) k.disc(r, 0.22, 0.08, sx * 5.63, 0.98, z, 8, h); });
  for (let z = -L / 2 + 6; z < L / 2 - 13; z += 4.2) cabin((r, h) => {
    for (const sx of [-1, 1]) {
      k.box(r, 0.06, 1.7, 3.4, sx * 5.62, 3.5, z, h).box('solid', 0.05, 0.05, 3.5, sx * 5.73, 3.25, z, STEEL);
      k.box('solid', 0.08, 1.9, 0.12, sx * 5.63, 3.5, z + 1.76, OFF);
    }
  });
  for (let z = -L / 2 + 9; z < L / 2 - 20; z += 4.2) cabin((r, h) => {
    for (const sx of [-1, 1]) k.box(r, 0.06, 1.6, 3.4, sx * 5.42, 6.0, z, h).box('solid', 0.08, 1.8, 0.12, sx * 5.43, 6.0, z + 1.76, OFF);
  });
  k.box('glass', B - 1.4, 1.8, 0.1, 0, 3.5, L / 2 - 11 + 0.02, GLASS).box('glass', B - 2, 1.7, 0.1, 0, 5.95, L / 2 - 18 + 0.02, GLASS);
  // the promenade round the upper deck, the sun deck's rails, its lawn, whirlpool, loungers and parasols, the bar's
  // awning on posts
  const sun = (L - 22) / 2 - 0.2;
  for (const sx of [-1, 1]) {
    rail(k, [{ x: sx * 5.55, y: 4.8, z: -L / 2 + 2.5 }, { x: sx * 5.55, y: 4.8, z: L / 2 - 11.5 }], 1.0, 3, OFF);
    rail(k, [{ x: sx * 5.35, y: 7.4, z: -7 - sun }, { x: sx * 5.35, y: 7.4, z: -7 + sun }], 0.95, 2.5, OFF);
  }
  rail(k, [{ x: -5.35, y: 7.4, z: -7 - sun }, { x: 5.35, y: 7.4, z: -7 - sun }], 0.95, 2.5, OFF);
  k.box('solid', 5, 0.06, 14, 0, 7.43, -30, TURF).box('solid', 4, 0.06, 8, 0, 7.43, 14, TURF);
  k.box('solid', 3.4, 0.5, 5.2, 0, 7.65, -48, WHITE, { bevel: 0.15 }).box('solid', 2.8, 0.05, 4.6, 0, 7.88, -48, 0x3d8fb8);
  const lounger = (x: number, z: number) => {
    k.box('solid', 0.7, 0.12, 1.4, x, 7.7, z - 0.25, 0xe9e5da, { bevel: 0.04 }).box('solid', 0.7, 0.1, 0.7, x, 7.95, z + 0.68, 0xe9e5da, { rx: -0.9 });
    for (const dz of [-0.85, 0.35]) k.box('solid', 0.62, 0.3, 0.05, x, 7.55, z + dz, STEEL);
  };
  for (let j = 0; j < 10; j++) lounger((j % 2 ? 1 : -1) * 3.6, -58 + (j >> 1) * 3);
  for (let j = 0; j < 6; j++) lounger((j % 2 ? 1 : -1) * 3.6, 22 + (j >> 1) * 3);
  for (const z of [-55, -49.5, 25.5]) for (const sx of [-1, 1]) {
    k.rod('solid', { x: sx * 2.2, y: 7.4, z }, { x: sx * 2.2, y: 9.6, z }, 0.03, 0.03, 4, STEEL);
    k.rod('solid', { x: sx * 2.2, y: 9.2, z }, { x: sx * 2.2, y: 9.75, z }, 1.3, 0.05, 8, sx > 0 ? 0xe9e5da : 0x3a6f9e);
  }
  for (const [x, z] of [[3.9, -19.5], [-3.9, -19.5], [3.9, -4.5], [-3.9, -4.5]]) a.rod('solid', { x, y: 7.4, z }, { x, y: 9.55, z }, 0.08, 0.08, 6, 0xffffff);
  a.box('solid', 8.4, 0.15, 16, 0, 9.6, -12, 0xffffff);
  k.box('solid', 5, 1.1, 1.2, 0, 7.95, -12, WOOD, { bevel: 0.05 });
  // the wheelhouse (it can be lowered for the bridges): its glass all round, the roof in the line's colour, the radar
  // mast, side lights; the foredeck's winches, bollards, rails and mast, the flag at the stern
  const W = L / 2 - 22;
  k.box('solid', 6.4, 1.25, 4.2, 0, 8.025, W, WHITE, { bevel: 0.08 }).box('glass', 6.5, 0.9, 4.0, 0, 9.1, W, GLASS).box('glass', 6.0, 0.9, 4.3, 0, 9.1, W, GLASS);
  k.box('solid', 6.3, 0.15, 4.1, 0, 9.625, W, WHITE);
  for (const [x, z] of [[3.05, 1.95], [-3.05, 1.95], [3.05, -1.95], [-3.05, -1.95]]) k.box('solid', 0.22, 0.95, 0.22, x, 9.1, W + z, WHITE);
  a.box('solid', 6.6, 0.25, 4.4, 0, 9.825, W, 0xffffff);
  k.rod('solid', { x: 0, y: 9.95, z: W - 1 }, { x: 0, y: 11.2, z: W - 1 }, 0.06, 0.05, 6, STEEL).box('solid', 1.6, 0.08, 0.2, 0, 11.25, W - 1, RUB);
  k.box('solid', 0.25, 0.2, 0.3, 3.35, 9.3, W + 1.2, 0xd8261c).box('solid', 0.25, 0.2, 0.3, -3.35, 9.3, W + 1.2, 0x1fae4a);
  const fore = L / 2 - 4.5, [fx, fy] = sheerAt(F, fore);
  for (const sx of [-1, 1]) {
    k.disc('solid', 0.35, 0.8, sx * 1.3, fy + 0.45, fore - 3, 12, RUB).box('solid', 0.5, 0.45, 0.8, sx * 1.3, fy + 0.2, fore - 3, GREY);
    for (const dz of [-6, 0]) k.rod('solid', { x: sx * (fx - 0.6), y: fy - 0.1, z: fore + dz }, { x: sx * (fx - 0.6), y: fy + 0.5, z: fore + dz }, 0.16, 0.16, 8, RUB);
    rail(k, [-8, -4, 0, 2.5].map((dz) => { const [x, y] = sheerAt(F, fore + dz); return { x: sx * (x - 0.15), y, z: fore + dz }; }), 1.0, 2, OFF);
  }
  k.rod('solid', { x: 0, y: sheerAt(F, fore + 1.5)[1], z: fore + 1.5 }, { x: 0, y: 7.5, z: fore + 1.5 }, 0.07, 0.05, 6, STEEL).box('solid', 0.2, 0.2, 0.2, 0, 7.55, fore + 1.5, 0xfff4d8);
  k.rod('solid', { x: 0, y: 2.2, z: -L / 2 + 0.6 }, { x: 0, y: 5.4, z: -L / 2 + 0.6 }, 0.05, 0.04, 6, STEEL);
  for (const [j, hex] of [0xc8102e, 0xffffff, 0xc8102e].entries()) k.box('solid', 0.03, 0.25, 1.2, 0, 5.2 - j * 0.25, -L / 2, hex);
  const b = k.build(['solid', 'glass']);
  return { body: b.solid, accent: a.build(['solid']).solid, win: b.glass };
}

const TOUR_FRAMES: Frame[] = [
  { z: -TOUR_L / 2, keel: -0.6, chine: [3.2, -0.4], sheer: [3.7, 1.4] },
  { z: -TOUR_L / 2 + 1.2, keel: -1.0, chine: [3.8, -0.9], sheer: [4.0, 1.4] },
  { z: TOUR_L / 2 - 7, keel: -1.0, chine: [3.8, -0.9], sheer: [4.0, 1.4] },
  { z: TOUR_L / 2 - 3, keel: -0.9, chine: [2.8, -0.8], sheer: [3.4, 1.5], flare: 0.15 },
  { z: TOUR_L / 2, keel: -0.2, chine: [0.2, 0.0], sheer: [0.5, 1.7] },
];

function tourNear(): Look {
  const L = TOUR_L, B = TOUR_B, k: Parts = new Kit(), a: Parts = new Kit(), F = TOUR_FRAMES;
  hullOf(k, a, F, [0.4, 1.15, 1.37], [1.15, 1.37], 0.4, -Infinity);
  strake(k, F, (f) => f.sheer[1] - 0.02, 0.06, 6, RUB, 0.02);
  // the saloon with a window to every bench, the open top deck over it (its floor the solids' top), its rails
  k.box('solid', B - 0.6, 2.3, L - 12, 0, 2.55, -3, WHITE, { bevel: 0.1 });
  k.box('solid', B - 0.4, 0.15, L - 12, 0, 3.775, -3, 0xb9bcbc);
  for (let z = -L / 2 + 7; z < L / 2 - 9; z += 2.5) for (const sx of [-1, 1]) {
    k.box('glass', 0.06, 1.3, 2.0, sx * 3.72, 2.65, z, GLASS).box('solid', 0.08, 1.45, 0.14, sx * 3.73, 2.65, z + 1.25, OFF);
  }
  k.box('glass', B - 1.4, 1.1, 0.06, 0, 2.6, 10.03, GLASS);
  const top = (L - 12) / 2 - 0.15, tz = -3;
  for (const sx of [-1, 1]) rail(k, [{ x: sx * 3.7, y: 3.85, z: tz - top }, { x: sx * 3.7, y: 3.85, z: tz + top }], 0.9, 2, OFF);
  rail(k, [{ x: -3.7, y: 3.85, z: tz - top }, { x: 3.7, y: 3.85, z: tz - top }], 0.9, 2, OFF);
  // the benches with their passengers (in summer clothes), the wheelhouse, its mast and flag, life rings
  const people = [0xc8553d, 0x3d6fa8, 0xe8e3d6, 0xd9a441, 0x7a9a5b, 0x2f2f33, 0xb03a48];
  for (let j = 0; j < 7; j++) {
    const z = BENCH0 + j * 2.6;
    k.box('solid', B - 2.4, 0.08, 0.5, 0, 4.29, z, WOOD).box('solid', B - 2.4, 0.4, 0.06, 0, 4.55, z - 0.27, WOOD);
    for (const x of [-2.4, 2.4]) k.box('solid', 0.06, 0.44, 0.45, x, 4.07, z, STEEL);
    for (let p = 0; p < 3; p++) if (hash(j * 7 + p) < 0.6) {
      k.box('solid', 0.42, 0.62, 0.3, -2 + p * 2, 4.66, z - 0.12, people[(j * 3 + p) % people.length], { bevel: 0.06 });
      k.box('solid', 0.2, 0.24, 0.22, -2 + p * 2, 5.1, z - 0.1, SKIN, { bevel: 0.05 });
    }
  }
  const W = L / 2 - 10.5;
  k.box('solid', 3.4, 0.85, 3.0, 0, 4.275, W, WHITE, { bevel: 0.08 }).box('glass', 3.5, 0.7, 2.6, 0, 5.05, W, GLASS);
  for (const [x, z] of [[1.6, 1.4], [-1.6, 1.4], [1.6, -1.4], [-1.6, -1.4]]) k.box('solid', 0.18, 0.75, 0.18, x, 5.05, W + z, WHITE);
  k.box('solid', 3.3, 0.15, 2.9, 0, 5.475, W, WHITE);
  a.box('solid', 3.6, 0.2, 3.2, 0, 5.65, W, 0xffffff);
  k.rod('solid', { x: 0, y: 5.75, z: W - 0.8 }, { x: 0, y: 7.2, z: W - 0.8 }, 0.05, 0.04, 6, STEEL);
  for (const [j, hex] of [0xc8102e, 0xffffff, 0xc8102e].entries()) k.box('solid', 0.03, 0.2, 0.9, 0, 7.0 - j * 0.2, W - 1.3, hex);
  k.box('solid', 0.2, 0.15, 0.25, 1.78, 5.0, W + 1.0, 0xd8261c).box('solid', 0.2, 0.15, 0.25, -1.78, 5.0, W + 1.0, 0x1fae4a);
  for (const sx of [-1, 1]) {
    k.disc('solid', 0.32, 0.08, sx * 3.73, 2.55, -14.6, 14, ORANGE).disc('solid', 0.18, 0.09, sx * 3.73, 2.55, -14.6, 10, WHITE);
    rail(k, [10.3, 13, 16, 18.4].map((z) => { const [x, y] = sheerAt(F, z); return { x: sx * (x - 0.12), y, z }; }), 0.85, 1.5, OFF);
    k.rod('solid', { x: sx * 2.6, y: 1.35, z: 12.5 }, { x: sx * 2.6, y: 1.75, z: 12.5 }, 0.12, 0.12, 8, RUB);
  }
  const b = k.build(['solid', 'glass']);
  return { body: b.solid, accent: a.build(['solid']).solid, win: b.glass };
}

// n: boats placed this frame; lit, dark: of those, how many with their windows lit or dark (each in its own mesh)
interface Kind { body: THREE.InstancedMesh; accent: THREE.InstancedMesh; win: THREE.InstancedMesh; dark: THREE.InstancedMesh; n: number; lit: number; dark_: number }
// a ship type's kinds near the camera and further out, and where near ends (m to its middle)
// gap: the levels' gap (view/near-far.ts), what the distance to a ship's middle within which it is drawn near comes of
interface Pair { near: Kind; far: Kind; gap: number }
/** where a ship is seen from (its height left out where unknown) */
export interface Eye { x: number; y?: number; z: number }

const PAINT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
const DARK_PANES = new THREE.MeshStandardMaterial({ color: GLASS, roughness: 0.12, metalness: 0.5 });

/** a ship standing alone (?showroom): near or far, in its line's first colour, its windows dark */
export function shipLook(kind: 'ship' | 'boat', near: boolean) {
  const g = kind === 'ship' ? (near ? cruiseNear() : cruiseShip()) : near ? tourNear() : tourBoat(), out = new THREE.Group();
  const line = PAINT.clone();
  line.color.setHex((kind === 'ship' ? ACCENTS : TOUR_ACCENTS)[0]);
  for (const [geo, mat] of [[g.body, PAINT], [g.accent, line], [g.win, DARK_PANES]] as const) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = mat !== DARK_PANES;
    out.add(m);
  }
  return out;
}

export class Boats {
  readonly group = new THREE.Group();
  private readonly cruise: Pair;
  private readonly boat: Pair;
  private readonly winMat = new THREE.MeshStandardMaterial({ color: GLASS, roughness: 0.12, metalness: 0.5, emissive: new THREE.Color(1.0, 0.8, 0.52), emissiveIntensity: 0 });
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3(1, 1, 1);
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly c = new THREE.Color();
  private readonly box = new THREE.Box3();

  constructor() {
    const kind = (g: Look, n: number): Kind => {
      const inst = (geo: THREE.BufferGeometry, m: THREE.Material, colour: boolean, shadow: boolean) => {
        const mesh = new THREE.InstancedMesh(geo, m, n);
        mesh.castShadow = mesh.receiveShadow = shadow;
        // culled by the bounds of where the boats are now (update): off screen -- in the town's lanes, up on the
        // hills -- their ~3000 triangles a ship aren't drawn, nor shadowed
        mesh.boundingSphere = new THREE.Sphere();
        if (colour) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        mesh.count = 0;
        this.group.add(mesh);
        return mesh;
      };
      return { body: inst(g.body, PAINT, false, true), accent: inst(g.accent, PAINT, true, true), win: inst(g.win, this.winMat, false, false), dark: inst(g.win, DARK_PANES, false, false), n: 0, lit: 0, dark_: 0 };
    };
    this.cruise = { far: kind(cruiseShip(), MAX_CRUISE), near: kind(cruiseNear(), MAX_CRUISE), gap: gapOf('cruiseShip') };
    this.boat = { far: kind(tourBoat(), MAX_TOUR), near: kind(tourNear(), MAX_TOUR), gap: gapOf('excursionBoat') };
  }

  private kinds() { return [this.cruise.far, this.cruise.near, this.boat.far, this.boat.near]; }

  private put(p: Pair, eye: Eye, fov: number, x: number, y: number, z: number, heading: number, len: number, lit: boolean, accent: number) {
    const r = nearMetres(p.gap, fov), k = (x - eye.x) ** 2 + (eye.y === undefined ? 0 : (y - eye.y) ** 2) + (z - eye.z) ** 2 < r * r ? p.near : p.far;
    this.q.setFromAxisAngle(this.up, heading);
    this.scl.set(1, 1, len);
    this.m.compose(this.pos.set(x, y, z), this.q, this.scl);
    const i = k.n++;
    k.body.setMatrixAt(i, this.m);
    k.accent.setMatrixAt(i, this.m);
    k.accent.setColorAt(i, this.c.setHex(accent));
    // the windows lit or dark: one mesh each, drawn only for the boats they belong to (a folded-away copy in the other
    // still cost its vertices)
    if (lit) k.win.setMatrixAt(k.lit++, this.m);
    else k.dark.setMatrixAt(k.dark_++, this.m);
  }

  // the sphere round the boats placed: each one's centre, out by half a cruise ship (three's own InstancedMesh bounds
  // would go over every vertex of every instance)
  private bound(mesh: THREE.InstancedMesh) {
    const s = mesh.boundingSphere!, box = this.box.makeEmpty(), p = this.pos;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, this.m);
      box.expandByPoint(p.setFromMatrixPosition(this.m));
    }
    box.getBoundingSphere(s);
    s.radius += CRUISE_L * 0.55;
  }

  /** eye: where the ships are seen from (near it their finer look), fov: at what field of view (degrees) */
  render(boats: BoatView, back: number, night: number, eye: Eye, fov: number) {
    for (const k of this.kinds()) k.n = k.lit = k.dark_ = 0;
    for (const pose of boats.poses) {
      const { id, kind, underway, len, lit } = pose;
      const prev = boats.previous.find((p) => p.kind === kind && p.id === id) ?? pose;
      const x = lerp(pose.x, prev.x, back), z = lerp(pose.z, prev.z, back), y = lerp(pose.y, prev.y, back);
      const heading = pose.heading + wrapAngle(prev.heading - pose.heading) * back;
      if (kind === 'boat') {
        const bob = underway ? 0.06 * Math.sin(boats.elapsed * 1.7 + id) : 0;
        this.put(this.boat, eye, fov, x, y + bob, z, heading, len / TOUR_L, lit, TOUR_ACCENTS[id % TOUR_ACCENTS.length]);
      } else {
        const berth = id >> 1, slot = id % 2;
        const accent = ACCENTS[(hash(boats.day * 11 + berth * 5 + slot * 3) * ACCENTS.length) | 0];
        this.put(this.cruise, eye, fov, x, y, z, heading, len / CRUISE_L, lit, accent);
      }
    }

    for (const k of this.kinds())
      for (const mesh of [k.body, k.accent, k.win, k.dark]) {
        mesh.count = mesh === k.win ? k.lit : mesh === k.dark ? k.dark_ : k.n;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        if (mesh.count) this.bound(mesh);
      }
    this.winMat.emissiveIntensity = night * 1.3;
  }
}
