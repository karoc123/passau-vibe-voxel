import * as THREE from 'three';
import { FIGURE_SCALE as S } from '../sim/figure';

// A figure's frame, shared by the players' figures and the enemies': the parts' sizes and its gait.

// the gait: a stride (both legs, one cycle) of 2 (STEP_M + STEP_V * v) m, the legs swinging up to WALK_SWING rad at a
// walk (WALK m/s) and RUN_SWING at a run (RUN m/s and on), leaning LEAN rad forward at a run; the speed eased over V_S s
// (the stride as long as the figure's legs: at the walk's speed shorter legs step faster, the feet not sliding)
export const STEP_M = 0.55 * S, STEP_V = 0.12 * S, WALK = 2.2, RUN = 6.5, LEAN = 0.15, V_S = 0.2;
const WALK_SWING = 0.5, RUN_SWING = 0.9;
// a speed past this (m/s) between two ticks is a jump of the walk (put down elsewhere), not a gait
export const V_MAX = 12;
// the figure's frame as a grown-up's, drawn at S of it (sim/figure.ts): its feet at 0, +z ahead; the hips, shoulders,
// the arm's length; a name hangs LABEL_UP over the top of its head
export const HIP = 0.85, SHOULDER = 1.42, LABEL_UP = 0.35, ARM = 0.6;
/** a wingsuit's wearer with its wings spread: the arms out from hanging, the legs apart (rad), the wings drawn so */
export const WING_ARMS = 1.1, WING_LEGS = 0.22;

const box = (w: number, h: number, l: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, l).translate(x, y + h / 2, z);
// shared by every figure (a limb hangs from its pivot: its geometry below 0). No two parts share a face's plane: two
// colours in one plane flicker against each other (tools/looks.mjs); the leg ends inside the shoe, its heel behind it.
const SOLE = 0.05;
export const GEO = {
  leg: box(0.17, HIP - SOLE, 0.2, 0, -HIP + SOLE, 0), shoe: box(0.18, 0.1, 0.3, 0, -HIP, 0.03), torso: box(0.44, 0.6, 0.26, 0, HIP, 0),
  arm: box(0.12, ARM, 0.14, 0, -ARM, 0), head: box(0.28, 0.28, 0.28, 0, SHOULDER + 0.04, 0),
  hair: box(0.3, 0.08, 0.3, 0, SHOULDER + 0.32, 0), cap: box(0.31, 0.1, 0.31, 0, SHOULDER + 0.32, 0), peak: box(0.26, 0.03, 0.16, 0, SHOULDER + 0.32, 0.22),
};
/** how far (rad) the legs swing either way at v m/s: none standing, WALK_SWING at a walk, RUN_SWING at a run */
export function swingAt(v: number) {
  return v <= WALK ? WALK_SWING * Math.min(1, v / WALK) : WALK_SWING + (RUN_SWING - WALK_SWING) * Math.min(1, (v - WALK) / (RUN - WALK));
}

// a body hit: flashing towards HIT_RED for HIT_MS ms; jolted FLINCH rad away from the blow within JOLT_MS and eased
// back upright by FLINCH_MS. (The lean outlasts the flash: at 100 ms it was gone in six frames, too quick to read.)
const FLINCH = 0.38, JOLT_MS = 45;
export const HIT_MS = 100, FLINCH_MS = 220, HIT_RED = new THREE.Color('#ff5544');
/** what a figure was hit by: when (ms, performance.now), the way the blow went (unit, on the map) */
export interface Struck { hitAt?: number; hx?: number; hz?: number }
/** how much a figure at heading h shows its hit at t (ms): k, its flash (0..1), and its lean (rad, x forward, z
 * sideways) into out */
export function flinch(d: Struck, h: number, t: number, out: { k: number; x: number; z: number }) {
  const e = d.hitAt === undefined ? Infinity : t - d.hitAt;
  out.k = e < 0 ? 0 : Math.max(0, 1 - e / HIT_MS);
  const u = (e - JOLT_MS) / (FLINCH_MS - JOLT_MS), j = e < 0 || e >= FLINCH_MS ? 0 : e < JOLT_MS ? e / JOLT_MS : (1 - u) * (1 - u);
  const f = FLINCH * j, s = Math.sin(h), c = Math.cos(h), x = d.hx ?? 0, z = d.hz ?? 0;
  out.x = (x * s + z * c) * f;
  out.z = -(x * c - z * s) * f;
  return out;
}
