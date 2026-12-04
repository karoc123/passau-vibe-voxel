import * as THREE from 'three';
import type { SwingStyle } from '../../sim/contract/events';
import type { WeaponId } from '../../sim/contract/ids';
import { weaponById } from '../../sim/weapons';
import { Sparks } from './sparks';
import type { WeaponView } from './weapon-view';

type V3 = readonly [number, number, number];
/** where the weapon is in the hand: its offset (m) and turn (rad, x y z) */
interface At { readonly pos: V3; readonly rot: V3 }

/** how a close weapon is swung, drawn back (as long as the sim's windup, so the blow is seen to land when it does),
 * slashed through (s), held there and brought back; at rest it sways. A hit stops the swing an instant and jolts it. */
export interface SwingLook {
  readonly idle: At & { readonly swayPos?: V3; readonly swayRot?: V3; readonly swaySpeed?: number };
  readonly windup: At;
  /** arc: added on the way through, most at its middle: the slash bends, not a straight line */
  readonly slash: At & { readonly duration: number; readonly arcPos?: V3; readonly arcRot?: V3 };
  readonly hold: number;
  readonly recover: number;
  readonly impact: At & { readonly hitStop: number };
  /** the trail the page's own slash leaves before the eyes: radius, width (m), angle (rad), tilt (rad x, z), sweep
   * (rad from, span), how long (s) */
  readonly trail?: { radius: number; width: number; angle: number; tiltX: number; tiltZ: number; from: number; span: number; seconds: number; color?: number };
  /** what a hit throws off (none: no sparks, a bare hand) */
  readonly sparks?: number;
  /** how far (m) the page's own hit shakes the eyes */
  readonly punch: number;
}

// a lunge (sim: the dash, a sprint into the blow): thrust ahead from rest instead of cut across
const LUNGE: V3 = [-0.15, 0.02, 0.36];
const ZERO: V3 = [0, 0, 0];
const SPARKS = 96, SPARKS_PER_HIT = 16, SPARK_S = 0.28, SPARK_V = 4.6, GRAVITY = 11;
// a hit: the swing slowed to this share while it stops; the jolt gone at JOLT per s
const STOPPED = 0.08, JOLT = 26;
// the own slash's trail and sparks ahead of the muzzle (m)
const TRAIL_AHEAD = 0.54, HIT_AHEAD = 0.9;

interface Swing { t: number; style: SwingStyle; stop: number; jolt: number }

const snap = (u: number, p: number) => 1 - Math.pow(1 - u, p);
const smooth = (u: number) => u * u * (3 - 2 * u);

/** a close weapon's drawing: its model swung as L says, by the page's player at once when they pull, by the others
 * when their blow lands; ownOnly: drawn only in the page's own hand (bare fists: a figure has its own) */
export function meleeView(id: WeaponId, L: SwingLook, model: () => THREE.Object3D, ownOnly = false): WeaponView {
  const windup = weaponById(id)?.swing?.windup;
  if (windup === undefined) throw new Error(`${id}: no swing`);
  const slash = L.slash.duration;
  // (a lunge is not held: it springs back, sooner than a cut)
  const hold = (s?: Swing) => s?.style === 'dash' ? 0 : L.hold, recover = (s?: Swing) => s?.style === 'dash' ? L.recover / 2 : L.recover;
  const total = (s?: Swing) => windup + slash + hold(s) + recover(s);
  const group = new THREE.Group(), sparks = L.sparks === undefined ? null : new Sparks(SPARKS, SPARK_S, GRAVITY, L.sparks, 3.5);
  if (sparks) group.add(sparks.points);
  const T = L.trail, trailMat = new THREE.MeshBasicMaterial({ color: T?.color ?? 0xd8ecff, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide, opacity: 0 });
  const trail = T ? new THREE.Mesh(crescent(T.radius, T.width, T.angle), trailMat) : null;
  if (trail) { trail.visible = false; group.add(trail); }
  const trailBase = new THREE.Quaternion(), sweep = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
  const hitAt = new THREE.Vector3(), back = new THREE.Vector3();
  let trailT = Infinity, idleT = 0, punch = 0;
  // the page's player's swing (from their pull), the others' (from their blow landing)
  const mine: Swing = { t: Infinity, style: 'sweep', stop: 0, jolt: 0 };
  const theirs = new Map<string, Swing>();
  const pos = [0, 0, 0], rot = [0, 0, 0];

  // where s puts the weapon now (into pos, rot); sway: rest's sway
  const place = (s: Swing | undefined, sway: boolean) => {
    const I = L.idle, k = sway ? 1 : 0, a = Math.sin(idleT * (I.swaySpeed ?? 2.2)), b = Math.cos(idleT * (I.swaySpeed ?? 2.2) * 0.5);
    const sp = I.swayPos ?? ZERO, sr = I.swayRot ?? ZERO, t = s?.t ?? Infinity;
    const swayed = (w: number) => {
      pos[0] += sp[0] * a * w; pos[1] += sp[1] * b * w; pos[2] += sp[2] * a * w;
      rot[0] += sr[0] * b * w; rot[1] += sr[1] * a * w; rot[2] += sr[2] * a * w;
    };
    const lunge = s?.style === 'dash';
    const to = (i: number, r: boolean) => lunge ? (r ? (i === 0 ? 0.1 * I.rot[0] : i === 2 ? 0.18 : 0) : I.pos[i] + LUNGE[i]) : (r ? L.slash.rot[i] : L.slash.pos[i]);
    const lerp = (from: (i: number, r: boolean) => number, dest: (i: number, r: boolean) => number, u: number) => {
      for (let i = 0; i < 3; i++) { pos[i] = from(i, false) + (dest(i, false) - from(i, false)) * u; rot[i] = from(i, true) + (dest(i, true) - from(i, true)) * u; }
    };
    const idle = (i: number, r: boolean) => r ? I.rot[i] : I.pos[i];
    const drawn = (i: number, r: boolean) => r ? L.windup.rot[i] : L.windup.pos[i];
    if (t >= total(s)) { lerp(idle, idle, 0); swayed(k); }
    else if (t < windup) lerp(idle, drawn, snap(t / windup, 2));
    else if (t < windup + slash) {
      const u = snap((t - windup) / slash, 2.8), w = lunge ? 0 : Math.sin(Math.PI * u), ap = L.slash.arcPos ?? ZERO, ar = L.slash.arcRot ?? ZERO;
      lerp(drawn, to, u);
      for (let i = 0; i < 3; i++) { pos[i] += ap[i] * w; rot[i] += ar[i] * w; }
    } else if (t < windup + slash + hold(s)) lerp(to, to, 0);
    else { const u = smooth(Math.min(1, (t - windup - slash - hold(s)) / recover(s))); lerp(to, idle, u); swayed(k * u); }
    // (the jolt is the swing's: over with it)
    if (s?.jolt && t < total(s)) for (let i = 0; i < 3; i++) { pos[i] += L.impact.pos[i] * s.jolt; rot[i] += L.impact.rot[i] * s.jolt; }
  };
  const run = (s: Swing, dt: number) => {
    if (s.jolt) { s.jolt *= Math.exp(-JOLT * dt); if (s.jolt < 1e-3) s.jolt = 0; }
    // (a frame longer than the stop: only its share is slowed)
    const stopped = Math.min(s.stop, dt);
    s.stop -= stopped;
    s.t += stopped * STOPPED + dt - stopped;
  };
  const hit = (s: Swing) => { s.stop = L.impact.hitStop; s.jolt = 1; };

  return {
    id, group, fire: { by: 'swing' },
    get punch() { return punch; },
    // (the model under a pivot of its own: the swing turns that, the hand's grip stays as the avatar holds it)
    model: () => { const g = new THREE.Group(), m = model(); m.name = `${id}-pivot`; g.add(m); return g; },
    fired(muzzle, dir) {
      Object.assign(mine, { t: 0, style: 'sweep', stop: 0, jolt: 0 });
      hitAt.copy(muzzle).addScaledVector(dir, HIT_AHEAD);
      back.copy(dir).negate();
      if (!trail || !T) return;
      trail.position.copy(muzzle).addScaledVector(dir, TRAIL_AHEAD);
      trail.quaternion.setFromUnitVectors(Z, dir);
      trail.rotateX(T.tiltX);
      trail.rotateZ(T.tiltZ);
      trailBase.copy(trail.quaternion);
      // (drawn once the windup is over: the trail is the blow, not the pull)
      trailT = -windup;
    },
    event(e, own) {
      if (e.kind !== 'swing') return;
      const struck = e.hits.length > 0;
      if (own) {
        // (the page drew the pull already, unless it was not this page's pull; the host says whether it was a lunge
        // and whether it struck)
        if (mine.t >= total(mine)) mine.t = windup;
        mine.style = e.style;
        if (!struck) return;
        hit(mine);
        punch = L.punch;
        sparks?.burst(hitAt, back, SPARKS_PER_HIT, SPARK_V);
        return;
      }
      const s = { t: windup, style: e.style, stop: 0, jolt: 0 };
      if (struck) hit(s);
      theirs.set(e.player, s);
    },
    update(dt) {
      idleT += dt;
      punch *= Math.exp(-15 * dt);
      if (punch < 1e-4) punch = 0;
      if (mine.t < total(mine)) run(mine, dt);
      for (const [p, s] of theirs) { run(s, dt); if (s.t >= total(s)) theirs.delete(p); }
      sparks?.update(dt);
      if (!trail || !T || trailT === Infinity) return;
      trailT += dt;
      const u = trailT / T.seconds;
      if (u >= 1) { trail.visible = false; trailT = Infinity; return; }
      trail.visible = u >= 0;
      sweep.setFromAxisAngle(Z, T.from + T.span * Math.max(0, u));
      trail.quaternion.copy(trailBase).multiply(sweep);
      trail.scale.setScalar(1 + 0.25 * Math.max(0, u));
      trailMat.opacity = 0.55 * (1 - u) * (1 - u);
    },
    pose(player, model, held) {
      const blade = model.children[0];
      blade.visible = held || !ownOnly;
      place(held ? mine : theirs.get(player), held);
      blade.position.set(pos[0], pos[1], pos[2]);
      blade.rotation.set(rot[0], rot[1], rot[2]);
    },
  };
}

// a crescent in the xy plane, widest in its middle, tapering to its ends: the trail of a slash
function crescent(radius: number, width: number, angle: number, segments = 18) {
  const p = new Float32Array((segments + 1) * 6), index: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments, a = (u - 0.5) * angle, w = width * Math.sin(Math.PI * Math.pow(u, 0.65));
    const c = Math.cos(a), s = Math.sin(a), inner = radius - w / 2, outer = radius + w / 2;
    p.set([inner * c, inner * s, 0, outer * c, outer * s, 0], 6 * i);
    if (i < segments) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(index);
  return g;
}
