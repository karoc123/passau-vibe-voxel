import * as THREE from 'three';
import type { Vec3 } from '../../core/vec';
import { flight } from '../../sim/weapons/projectile';
import type { WeaponEvent } from './weapon-view';

type Launch = Extract<WeaponEvent, { kind: 'launch' }>;
interface Slot { mesh: THREE.Object3D; id: number; at: Vec3; v: Vec3; t: number; rest: number }

/** Draw the shared ballistic path until the host's matching impact or its flight limit. */
export class ProjectileView {
  private readonly slots: Slot[];
  private next = 0;
  private readonly ahead = new THREE.Vector3();

  constructor(group: THREE.Group, size: number, model: () => THREE.Object3D, private readonly seconds: number) {
    this.slots = Array.from({ length: size }, () => {
      const mesh = model();
      group.add(mesh);
      mesh.visible = false;
      return { mesh, id: 0, at: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, t: 0, rest: 0 };
    });
  }

  launch(e: Launch, at: Vec3 = e.at) {
    const s = this.slots[this.next++ % this.slots.length];
    s.id = e.projectile;
    s.at = { ...at };
    s.v = { ...e.v };
    s.t = s.rest = 0;
    s.mesh.visible = true;
    this.place(s);
  }

  stop(id: number, at?: Vec3, rest = 0) {
    const s = this.slots.find((q) => q.id === id && q.mesh.visible);
    if (!s) return;
    if (at && rest > 0) {
      s.mesh.position.copy(at);
      s.rest = rest;
    } else s.mesh.visible = false;
  }

  update(dt: number) {
    for (const s of this.slots) {
      if (!s.mesh.visible) continue;
      if (s.rest > 0) {
        s.rest -= dt;
        if (s.rest <= 0) s.mesh.visible = false;
      } else {
        s.t += dt;
        if (s.t >= this.seconds) s.mesh.visible = false;
        else this.place(s);
      }
    }
  }

  private place(s: Slot) {
    flight(s.at, s.v, s.t, s.mesh.position);
    flight(s.at, s.v, s.t + 0.02, this.ahead);
    s.mesh.lookAt(this.ahead);
  }
}
