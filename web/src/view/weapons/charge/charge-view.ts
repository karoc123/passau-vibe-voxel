import * as THREE from 'three';
import type { EntityRef } from '../../../sim/contract/ids';
import { CHARGE_SECONDS } from '../../../sim/weapons/charge/charge';
import { Blasts } from '../blast-view';
import { ProjectileView } from '../projectile-view';
import { Throws } from '../throw-view';
import { boxModel, type PoseOf, type WeaponEvent, type WeaponView } from '../weapon-view';

const SET = 8, BLASTS = 4, BLINK_HZ = 2;

// a block of explosive in olive wrap, taped, a detonator with a red lamp
const chargeModel = () => boxModel([
  [0x5d6440, [0, 0, 0.06], [0.16, 0.1, 0.22]],
  [0x2b2d33, [0, 0, 0.02], [0.17, 0.105, 0.025]],
  [0x2b2d33, [0, 0, 0.12], [0.17, 0.105, 0.025]],
  [0x3a3d45, [0, 0.065, 0.06], [0.05, 0.03, 0.06]],
  [0xff2a1a, [0, 0.085, 0.06], [0.015, 0.012, 0.015]],
]);
// the remote in the hand while a charge is out: a grey box, its aerial and red button
const remoteModel = () => boxModel([
  [0x3a3d45, [0, 0, 0.04], [0.06, 0.03, 0.11]],
  [0x16171a, [0.02, 0.01, 0.13], [0.008, 0.008, 0.09]],
  [0xd0201a, [0, 0.02, 0.03], [0.025, 0.012, 0.025]],
]);

/** the demolition charge's look: thrown under arm (the hand's throw), flying along the host's arc, stuck where it came
 * down (on a vehicle riding with it as the page draws the vehicle), its lamp blinking, until it goes off (a fireball
 * and smoke as big as its crater) or is taken off. In the hand meanwhile its remote */
export function chargeView(): WeaponView {
  const group = new THREE.Group();
  const set = Array.from({ length: SET }, () => {
    const mesh = chargeModel(), lamp = mesh.children[4] as THREE.Mesh;
    lamp.material = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
    mesh.name = 'charge-set';
    mesh.visible = false;
    group.add(mesh);
    return { mesh, lamp, id: 0, on: null as EntityRef | null, local: new THREE.Vector3() };
  });
  const flying = new ProjectileView(group, SET, () => { const m = chargeModel(); m.name = 'charge-thrown'; return m; }, CHARGE_SECONDS);
  const blasts = new Blasts(group, BLASTS);
  // the throws; by player, the charge they have out (thrown, not yet gone off)
  const throws = new Throws(), out = new Map<string, number>();
  let next = 0, time = 0;
  const off = (id: number) => {
    for (const s of set) if (s.id === id) { s.mesh.visible = false; s.id = 0; s.on = null; }
    flying.stop(id);
    for (const [p, q] of out) if (q === id) out.delete(p);
  };
  const view = {
    id: 'charge' as const, group, fire: { by: 'throw' } as const, poseOf: null as PoseOf | null,
    ride(f: PoseOf) { view.poseOf = f; },
    model: () => {
      const g = new THREE.Group(), pivot = chargeModel(), remote = remoteModel();
      pivot.name = 'charge-pivot';
      remote.name = 'charge-remote';
      remote.visible = false;
      g.add(pivot, remote);
      return g;
    },
    event(e: WeaponEvent, _own: boolean, muzzle?: THREE.Vector3) {
      if (e.kind === 'launch') {
        if (!e.bounce) {
          flying.launch(e, muzzle);
          throws.start(e.player);
          out.set(e.player, e.projectile);
          return;
        }
        flying.stop(e.projectile);
        // (dropping off a figure: flying on)
        if (e.v.x || e.v.y || e.v.z) { flying.launch(e); return; }
        const s = set.find((q) => q.id === e.projectile) ?? set[next++ % SET];
        s.id = e.projectile;
        s.mesh.position.set(e.at.x, e.at.y, e.at.z);
        s.mesh.visible = true;
        s.on = null;
        const p = e.on && view.poseOf?.(e.on);
        if (e.on && p) {
          // (where on the vehicle as drawn: along its heading, across, up)
          const sn = Math.sin(p.h), c = Math.cos(p.h), px = e.at.x - p.x, pz = e.at.z - p.z;
          s.on = e.on;
          s.local.set(px * sn + pz * c, e.at.y - p.y, px * c - pz * sn);
        }
      } else if (e.kind === 'blast') {
        off(e.projectile);
        blasts.burst(e.at, e.r);
      } else if (e.kind === 'projectileEnd') off(e.projectile);
    },
    update(dt: number) {
      time += dt;
      const on = (time * BLINK_HZ) % 1 < 0.5;
      for (const s of set) {
        s.lamp.visible = on;
        const p = s.on && s.mesh.visible ? view.poseOf?.(s.on) : null;
        if (p) {
          const sn = Math.sin(p.h), c = Math.cos(p.h), L = s.local;
          s.mesh.position.set(p.x + L.x * sn + L.z * c, p.y + L.y, p.z + L.x * c - L.z * sn);
          s.mesh.rotation.y = p.h;
        }
      }
      throws.update(dt);
      flying.update(dt);
      blasts.update(dt);
    },
    // the throw: drawn back and down, swung forward and up, let go; then the remote in the hand
    pose(player: string, model: THREE.Object3D) {
      const pivot = model.getObjectByName('charge-pivot'), remote = model.getObjectByName('charge-remote');
      if (!pivot || !remote) return;
      const go = throws.pose(player, pivot), thrown = out.has(player) && go;
      pivot.visible = !thrown;
      remote.visible = thrown && !throws.empty(player);
    },
  };
  return view;
}
