import * as THREE from 'three';
import type { Vec3 } from '../../core/vec';

const BLAST_S = 0.6;

interface Blast { fire: THREE.Mesh; smoke: THREE.Mesh; r: number; t: number }

/** a weapon's blasts as drawn: a fireball and smoke as big as its crater, rising and fading out (the crater is the
 * world's edit) */
export class Blasts {
  private readonly all: Blast[] = [];
  private next = 0;

  constructor(group: THREE.Group, size: number) {
    const ball = new THREE.IcosahedronGeometry(1, 2);
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xffb050, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const smokeMat = new THREE.MeshLambertMaterial({ color: 0x55504a, transparent: true, depthWrite: false });
    for (let i = 0; i < size; i++) {
      const fire = new THREE.Mesh(ball, fireMat.clone()), smoke = new THREE.Mesh(ball, smokeMat.clone());
      fire.visible = smoke.visible = false;
      group.add(fire, smoke);
      this.all.push({ fire, smoke, r: 0, t: Infinity });
    }
  }

  /** one of radius r (m) at at */
  burst(at: Vec3, r: number) {
    const b = this.all[this.next++ % this.all.length];
    b.r = r; b.t = 0;
    b.fire.position.set(at.x, at.y, at.z);
    b.smoke.position.set(at.x, at.y, at.z);
    b.fire.visible = b.smoke.visible = true;
  }

  update(dt: number) {
    for (const b of this.all) {
      if (b.t === Infinity) continue;
      b.t += dt;
      const k = b.t / BLAST_S;
      if (k >= 1) { b.t = Infinity; b.fire.visible = b.smoke.visible = false; continue; }
      b.fire.scale.setScalar(b.r * (0.4 + 0.8 * Math.sqrt(k)));
      (b.fire.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - 1.6 * k);
      b.smoke.scale.setScalar(b.r * (0.6 + 0.9 * k));
      b.smoke.position.y += dt * 1.5;
      (b.smoke.material as THREE.MeshLambertMaterial).opacity = 0.7 * (1 - k);
    }
  }
}
