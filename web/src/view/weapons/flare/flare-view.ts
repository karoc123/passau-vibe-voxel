import * as THREE from 'three';
import { FLARE_BURN, FLARE_SECONDS } from '../../../sim/weapons/flare/flare';
import { setCount } from '../../meshes';
import { ProjectileView } from '../projectile-view';
import { Sparks } from '../sparks';
import { boxModel, type WeaponView } from '../weapon-view';

// A flare is seen from afar by its glow, its embers and its smoke: a cartridge tumbling on its arc with a trail, then a
// beacon where it came down, flickering, throwing embers up, a red-tinted plume rising off it, fading out at its end.
// (glows of their own, no lights: every light added or taken away makes three.js build its shaders again)
const FLARES = 8, FADE_S = 1.5, PUFF_S = 0.14, SPARKS = 512, SPARK_S = 0.55, SMOKE = 192, GRAVITY = 9.5;
// a puff and an ember every so many s, flying and burning
const FLY_EMIT = 0.028, BURN_EMIT = 0.032;

const glow = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false,
  blending: THREE.AdditiveBlending, toneMapped: false, opacity });
const BALL = new THREE.IcosahedronGeometry(1, 1), TUBE = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2);
const WASH = new THREE.CylinderGeometry(1, 1, 0.04, 14);
const BODY = new THREE.MeshLambertMaterial({ color: 0xc4281b }), CAP = new THREE.MeshLambertMaterial({ color: 0x7d838e });

/** one flare's parts and what it carries from frame to frame */
interface Flare {
  cartridge: THREE.Group; tip: THREE.Mesh; trail: THREE.Mesh; core: THREE.Mesh; halo: THREE.Mesh; wash: THREE.Mesh;
  t: number; emit: number; phase: number; landed: boolean;
}

export function flareView(): WeaponView {
  const group = new THREE.Group(), parts = new Map<THREE.Object3D, Flare>();
  let made = 0;
  // a cartridge (its glowing tip ahead, +z) with a halo while it flies; lying where it came down, a core, a halo and a
  // wash on the ground at its tip
  const flareModel = () => {
    const g = new THREE.Group(), cartridge = new THREE.Group();
    const body = new THREE.Mesh(TUBE, BODY), cap = new THREE.Mesh(TUBE, CAP), tip = new THREE.Mesh(BALL, glow(0xfff1cc));
    body.scale.set(0.035, 0.035, 0.2);
    cap.scale.set(0.038, 0.038, 0.032);
    cap.position.z = -0.11;
    tip.scale.setScalar(0.06);
    tip.position.z = 0.11;
    cartridge.add(body, cap, tip);
    const trail = new THREE.Mesh(BALL, glow(0xff3b1f, 0.55)), core = new THREE.Mesh(BALL, glow(0xff5522, 0.95));
    const halo = new THREE.Mesh(BALL, glow(0xff2a0e, 0.62)), wash = new THREE.Mesh(WASH, glow(0xff280c, 0.42));
    trail.scale.setScalar(0.28);
    for (const m of [core, halo, wash]) { m.position.z = 0.11; m.visible = false; }
    wash.position.y = -0.045;
    g.add(cartridge, trail, core, halo, wash);
    g.name = 'flare-burning';
    parts.set(g, { cartridge, tip, trail, core, halo, wash, t: 0, emit: 0, phase: made++ * 2.17, landed: false });
    return g;
  };
  const flares = new ProjectileView(group, FLARES, flareModel, FLARE_SECONDS);
  const sparks = new Sparks(SPARKS, SPARK_S, GRAVITY, 'cooling', 3.5);
  sparks.points.name = 'flare-embers';
  group.add(sparks.points);
  const smoke = new Smoke(group);
  const puffMat = glow(0xff7744, 0.75), puff = new THREE.Mesh(BALL, puffMat);
  puff.visible = false;
  group.add(puff);
  let puffT = Infinity;
  const r = (k: number) => (Math.random() - 0.5) * k;

  return {
    id: 'flare', group, recoil: 0.6, model: pistolModel,
    event(e) {
      if (e.kind === 'launch') {
        // (a slot taken again: flying from the start)
        const f = parts.get(flares.launch(e))!;
        Object.assign(f, { t: 0, emit: 0, landed: false });
        f.trail.visible = true;
        for (const g of [f.core, f.halo, f.wash]) g.visible = false;
        f.tip.scale.setScalar(0.06);
        (f.tip.material as THREE.MeshBasicMaterial).opacity = 1;
      } else if (e.kind === 'projectileEnd') flares.stop(e.projectile, e.at, e.hit ? FLARE_BURN : 0);
    },
    fired(muzzle, dir) {
      puff.position.copy(muzzle).addScaledVector(dir, 0.12);
      puff.scale.setScalar(0.08);
      puff.visible = true;
      puffT = 0;
      for (let k = 0; k < 6; k++) {
        const v = 3 + Math.random() * 3;
        sparks.spawn(puff.position.x, puff.position.y, puff.position.z, dir.x * v + r(1.5), dir.y * v + r(1.5), dir.z * v + r(1.5));
      }
      smoke.spawn(muzzle.x + dir.x * 0.14, muzzle.y + dir.y * 0.14, muzzle.z + dir.z * 0.14, dir.x * 1.2 + r(0.3), dir.y * 1.2 + 0.4, dir.z * 1.2 + r(0.3), 0.1, 0.9);
    },
    update(dt) {
      if (puff.visible) {
        puffT += dt;
        puff.scale.setScalar(0.08 + puffT * 1.4);
        puffMat.opacity = 0.75 * Math.max(0, 1 - puffT / PUFF_S);
        if (puffT >= PUFF_S) puff.visible = false;
      }
      flares.update(dt);
      flares.each((m, rest) => {
        const f = parts.get(m)!, p = m.position;
        f.t += dt;
        f.emit += dt;
        if (!rest) {
          f.cartridge.rotation.set(f.t * 13 + f.phase, f.t * 7 + f.phase * 1.7, f.t * 19);
          f.trail.scale.setScalar(0.25 + 0.05 * Math.sin(f.t * 31 + f.phase));
          for (; f.emit >= FLY_EMIT; f.emit -= FLY_EMIT) {
            smoke.spawn(p.x + r(0.06), p.y + r(0.06), p.z + r(0.06), r(0.35), 0.55 + Math.random() * 0.4, r(0.35), 0.09 + Math.random() * 0.04, 1 + Math.random() * 0.4);
            sparks.spawn(p.x, p.y, p.z, r(1.8), (Math.random() - 0.3) * 1.6, r(1.8));
          }
          return;
        }
        const tip = TIP.set(0, 0.02, 0.11).applyQuaternion(m.quaternion).add(p);
        if (!f.landed) {
          // (down: lying on the ground, its tip a little up, turned anyhow; a burst of embers and smoke as it catches)
          f.landed = true;
          m.rotation.set(-0.16, f.phase, 0);
          p.y += 0.05;
          f.cartridge.rotation.set(0, 0, 0);
          f.trail.visible = false;
          for (const g of [f.core, f.halo, f.wash]) g.visible = true;
          tip.set(0, 0.02, 0.11).applyQuaternion(m.quaternion).add(p);
          for (let k = 0; k < 10; k++) sparks.spawn(tip.x, tip.y, tip.z, r(3.4), 1.5 + Math.random() * 3.2, r(3.4));
          for (let k = 0; k < 3; k++) smoke.spawn(tip.x + r(0.08), tip.y, tip.z + r(0.08), r(0.6), 0.9 + Math.random() * 0.6, r(0.6), 0.14 + Math.random() * 0.06, 1.2 + Math.random() * 0.5);
          f.emit = 0;
        }
        // (a flicker with a sputter now and then, fading out over its last FADE_S)
        const fade = Math.min(1, rest / FADE_S), w = f.t * 14 + f.phase;
        const pulse = (0.82 + 0.14 * Math.sin(w) + 0.08 * Math.sin(w * 2.7 + 1.1)) * (Math.sin(w * 2.9) * Math.sin(w * 5.3) > 0.65 ? 0.55 : 1);
        f.tip.scale.setScalar(0.065 * (0.65 + 0.35 * pulse) * Math.sqrt(fade));
        f.core.scale.setScalar(0.15 * pulse * (0.45 + 0.55 * fade));
        f.halo.scale.setScalar(0.75 * (0.85 + 0.2 * pulse) * (0.35 + 0.65 * fade));
        f.wash.scale.set(1.25 * (0.8 + 0.2 * fade), 1, 1.25 * (0.8 + 0.2 * fade));
        (f.tip.material as THREE.MeshBasicMaterial).opacity = fade;
        (f.core.material as THREE.MeshBasicMaterial).opacity = 0.95 * fade;
        (f.halo.material as THREE.MeshBasicMaterial).opacity = 0.52 * pulse * fade;
        (f.wash.material as THREE.MeshBasicMaterial).opacity = 0.28 * pulse * fade;
        for (; f.emit >= BURN_EMIT; f.emit -= BURN_EMIT) {
          if (Math.random() >= fade) continue;
          sparks.spawn(tip.x, tip.y, tip.z, r(1.8), 2.4 + Math.random() * 2.6, r(1.8));
          if (Math.random() < 0.75) smoke.spawn(tip.x + r(0.08), tip.y + 0.04, tip.z + r(0.08), 0.28 + r(0.3), 1.15 + Math.random() * 0.65, 0.12 + r(0.3), 0.13 + Math.random() * 0.06, 1.3 + Math.random() * 0.6);
        }
      });
      sparks.update(dt);
      smoke.update(dt);
    },
  };
}
const TIP = new THREE.Vector3();

// smoke puffs, one instanced mesh: each rising, slowing across, growing and thinning out, warm red near the flare and
// cooling to grey
class Smoke {
  private readonly mesh = new THREE.InstancedMesh(BALL, new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false }), SMOKE);
  private readonly pos = new Float32Array(SMOKE * 3);
  private readonly vel = new Float32Array(SMOKE * 3);
  private readonly age = new Float32Array(SMOKE).fill(Infinity);
  private readonly life = new Float32Array(SMOKE).fill(1);
  private readonly size = new Float32Array(SMOKE);
  private readonly spin = new Float32Array(SMOKE);
  private next = 0;
  private readonly M = { m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler(), s: new THREE.Vector3(), c: new THREE.Color() };

  constructor(group: THREE.Group) {
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SMOKE * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'flare-smoke';
    group.add(this.mesh);
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number) {
    const i = this.next++ % SMOKE, j = 3 * i;
    this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
    this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.size[i] = size; this.spin[i] = (i * 1.618) % 6.283;
  }

  update(dt: number) {
    const { pos, vel, age, life, size, spin, M } = this, drag = Math.max(0, 1 - 1.5 * dt);
    let n = 0;
    for (let i = 0; i < SMOKE; i++) {
      if (age[i] >= life[i]) continue;
      if ((age[i] += dt) >= life[i]) continue;
      const a = 3 * i, b = 3 * n;
      vel[a] *= drag; vel[a + 1] += 0.35 * dt; vel[a + 2] *= drag;
      pos[b] = pos[a] + vel[a] * dt; pos[b + 1] = pos[a + 1] + vel[a + 1] * dt; pos[b + 2] = pos[a + 2] + vel[a + 2] * dt;
      const k = age[i] / life[i], s = Math.max(0.01, (0.55 + 2.6 * k) * Math.min(1, k * 5) * Math.min(1, (1 - k) * 2.4) * size[i]);
      M.q.setFromEuler(M.e.set(spin[i] + k * 1.4, spin[i] * 1.7 + k, 0));
      this.mesh.setMatrixAt(n, M.m.compose(M.p.set(pos[b], pos[b + 1], pos[b + 2]), M.q, M.s.setScalar(s)));
      const warm = Math.max(0, 1 - k * 1.6);
      this.mesh.setColorAt(n, M.c.setRGB(0.28 + 0.34 * warm, 0.25 + 0.04 * warm, 0.26 - 0.08 * warm));
      if (n !== i) {
        vel.copyWithin(b, a, a + 3);
        age[n] = age[i]; life[n] = life[i]; size[n] = size[i]; spin[n] = spin[i];
        age[i] = Infinity;
      }
      n++;
    }
    this.next = n;
    setCount(n, this.mesh);
    this.mesh.visible = n > 0;
  }
}

// a break-action flare pistol: a dark grip, trigger guard and frame, a short fat barrel with a signal-orange muzzle
// band, hammer and sight
const pistolModel = () => boxModel([
  [0x232529, [0, -0.068, -0.025], [0.036, 0.115, 0.052]],
  [0x1a1c20, [0, -0.128, -0.03], [0.04, 0.014, 0.058]],
  [0x2c2f35, [0, 0.005, 0.035], [0.044, 0.036, 0.13]],
  [0x232529, [0, -0.038, 0.032], [0.016, 0.01, 0.052]],
  [0x232529, [0, -0.024, 0.056], [0.016, 0.034, 0.01]],
  [0x8a8d94, [0, -0.02, 0.024], [0.01, 0.024, 0.012]],
  [0x3a3d45, [0, 0.008, 0.095], [0.052, 0.026, 0.028]],
  [0xd94218, [0, 0.034, 0.115], [0.058, 0.062, 0.19]],
  [0xff6b2b, [0, 0.034, 0.215], [0.072, 0.074, 0.032]],
  [0x141518, [0, 0.034, 0.232], [0.034, 0.034, 0.004]],
  [0x3a3d45, [0, 0.038, -0.032], [0.018, 0.032, 0.022]],
  [0xff6b2b, [0, 0.056, -0.04], [0.016, 0.012, 0.02]],
  [0x232529, [0, 0.069, 0.028], [0.028, 0.012, 0.016]],
  [0xff6b2b, [0, 0.073, 0.205], [0.014, 0.016, 0.022]],
]);
