import * as THREE from 'three';
import type { SimClient } from '../client/sim-client';
import type { World } from '../core/world';
import type { Transmitter, Zone } from '../sim/contract/commands';
import { ZoneView } from './zone-view';

// its area's wall: amber, an objective, apart from the zone's green way out
const AREA_COLOR = 0xffb020;
// its lamp: dark before it is started, amber while it waits for a player, blinking red while it sends, green once sent
const LAMP = { idle: 0x222222, waiting: 0xffb020, sending: 0xff2a1a, sent: 0x30e060 };
const BLINK_HZ = 2;
const MAST_H = 3; // m: seen over a parked car

/** the transmitter (the host's, sim/transmitter.ts): a case with a mast on its floor, its lamp telling how it stands,
 * and its area as the zone's wall in its own colour */
export class TransmitterView {
  readonly group = new THREE.Group();
  readonly lamp: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  readonly area: ZoneView;
  private drawn: Transmitter | null = null;
  // (another object only when it moved: the wall is built again on a new one)
  private ring: Zone | null = null;

  constructor(scene: THREE.Scene, private readonly client: SimClient, world: () => World | null) {
    const metal = new THREE.MeshLambertMaterial({ color: 0x4a5a3a });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.5), metal);
    box.position.y = 0.3;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, MAST_H, 6), new THREE.MeshLambertMaterial({ color: 0x9a9a9a }));
    mast.position.set(0.25, 0.6 + MAST_H / 2, 0);
    // (unlit: a lamp shows in the dark)
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: LAMP.idle }));
    this.lamp.position.set(0.25, 0.6 + MAST_H, 0);
    this.group.add(box, mast, this.lamp);
    this.group.visible = false;
    scene.add(this.group);
    this.area = new ZoneView(scene, () => this.ring, world);
  }

  /** the frame at time (s): put where the transmitter is, its lamp as it stands */
  update(time: number) {
    const t = this.client.held('transmitter');
    if (t !== this.drawn) {
      this.drawn = t;
      this.group.visible = !!t;
      if (t) this.group.position.set(t.x, t.y, t.z);
      const R = this.ring;
      if (!t) this.ring = null;
      else if (!R || R.x !== t.x || R.z !== t.z || R.r !== t.r) this.ring = { x: t.x, z: t.z, r: t.r, color: AREA_COLOR };
    }
    if (t) {
      const on = (time * BLINK_HZ) % 1 < 0.5;
      this.lamp.material.color.setHex(t.done >= 100 ? LAMP.sent : t.sending ? (on ? LAMP.sending : LAMP.idle) : t.started ? LAMP.waiting : LAMP.idle);
    }
    this.area.update();
  }
}
