import * as THREE from 'three';
import type { CraftView } from '../../../client/sim-client';
import { AIRSHIP_SIZE } from '../../../sim/craft/craft-motion';
import type { CoreOf } from '../../../sim/crafts';
import { mountOf, SEATS } from '../../../sim/seats';
import { parts, placeYXZ, Spin, type CraftFrame, type CraftLook, type CraftShow } from '../craft-look';
import type { GunLook } from '../../mount-guns';

const S = AIRSHIP_SIZE;
const AT = mountOf(SEATS.craft.airship, { role: 'passenger', index: 0 })!.at;
const TEAL = 0x2a766d, CREAM = 0xf0dec0, CANVAS = 0xe7d2ab, DARK = 0x282f33, METAL = 0x87938c;

class AirshipLook implements CraftLook<'airship'> {
  readonly group = new THREE.Group();
  private readonly propellers: THREE.Group[] = [];
  private readonly spin = new Spin();

  constructor() {
    const g = this.group, part = parts();
    const cloth = new THREE.SphereGeometry(1, 40, 24), p = cloth.attributes.position;
    const colours = new Float32Array(p.count * 3);
    const cream = new THREE.Color(CREAM), canvas = new THREE.Color(CANVAS), teal = new THREE.Color(TEAL);
    for (let i = 0; i < p.count; i++) {
      const band = Math.floor((Math.atan2(p.getY(i), p.getX(i)) + Math.PI) * 8 / Math.PI);
      const c = Math.abs(p.getZ(i)) > 0.84 ? teal : band % 2 ? cream : canvas;
      colours.set([c.r, c.g, c.b], i * 3);
    }
    cloth.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    const envelope = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    envelope.castShadow = envelope.receiveShadow = true;
    envelope.scale.set(S.envelopeRadius, S.envelopeRadius, S.envelopeHalfLength);
    envelope.position.y = S.envelopeCenter;
    g.add(envelope);

    for (const sign of [-1, 1]) {
      part(g, TEAL, [0.18, 1.65, 1.55], 0, S.envelopeCenter + sign * 2.38, -6.05).rotation.x = sign * 0.28;
      part(g, TEAL, [1.65, 0.18, 1.55], sign * 2.38, S.envelopeCenter, -6.05).rotation.y = -sign * 0.28;
    }

    part(g, TEAL, [2.4, 0.38, 5.32], 0, -0.75, 0);
    part(g, CREAM, [2.27, 0.18, 4.65], 0, 0.96, 0.14);
    part(g, TEAL, [2.24, 0.74, 0.55], 0, -0.18, -2.35);
    part(g, CREAM, [2.1, 0.72, 0.4], 0, -0.37, 2.48);
    const glass = new THREE.MeshStandardMaterial({ color: 0x8dbdc7, opacity: 0.32, transparent: true, depthWrite: false });
    part(g, DARK, [2.11, 0.84, 0.12], 0, 0.47, 2.35).material = glass;
    part(g, DARK, [0.12, 0.83, 1.12], 1.12, 0.47, 1.83).material = glass;
    part(g, DARK, [0.12, 0.83, 1.12], -1.12, 0.47, 1.83).material = glass;
    part(g, DARK, [0.52, 0.48, 0.34], 0, -0.34, 1.59);
    part(g, DARK, [0.73, 0.48, 0.52], 0.52, -0.35, -1.86);
    for (const side of [-1, 1]) {
      for (const z of [-1.95, 1.95]) {
        part(g, TEAL, [0.14, 1.58, 0.15], side * 0.82, 1.65, z).rotation.z = -side * 0.14;
        part(g, CREAM, [0.11, 1.65, 0.12], side * 1.06, 0.16, z);
      }
      part(g, METAL, [0.59, 0.28, 0.25], side * 1.42, -0.18, -1.40);
      part(g, TEAL, [0.53, 0.48, 0.66], side * 1.79, -0.16, -1.4);
      const fan = new THREE.Group();
      fan.position.set(side * 1.79, -0.16, -1.77);
      part(fan, DARK, [0.10, 1.17, 0.07], 0, 0, 0);
      part(fan, DARK, [1.17, 0.10, 0.07], 0, 0, 0);
      g.add(fan);
      this.propellers.push(fan);
      part(g, METAL, [0.14, 0.13, 3.9], side * 0.89, S.gondolaBottom + 0.065, 0);
    }

    // the launcher's ammunition box and its post (the launcher on it turns: LAUNCHER)
    part(g, DARK, [0.43, 0.49, 0.53], AT.x + 0.22, -0.20, AT.z - 0.18);
    part(g, METAL, [0.1, 0.74, 0.1], AT.x + 0.18, -0.13, AT.z);
    this.hide();
  }

  draw(c: CraftView<CoreOf<'airship'>>, { dt, alpha }: CraftFrame) {
    const d = c.core.drawn(alpha), motion = c.core.motion;
    placeYXZ(this.group, d);
    const a = this.spin.step(c.wreck || c.pilot === null ? 0 : 11 + 3.5 * (motion.speed + Math.abs(motion.velocity.y)), 2, dt);
    this.propellers[0].rotation.z = a;
    this.propellers[1].rotation.z = -a;
    this.group.visible = true;
  }

  hide() { this.group.visible = false; }
}

/** the launcher on its post, pointing out of the gondola's side (its mount's middle) before it is turned */
const LAUNCHER: GunLook = {
  seat: 0, pivot: { x: AT.x + 0.18, y: 0.24, z: AT.z }, trunnion: { x: 0, y: AT.y - 0.49, z: 0 }, muzzle: { x: 0, y: 0.02, z: 0.95 },
  build(part, _turn, lift) {
    part(lift, DARK, [0.23, 0.2, 0.54], 0, -0.02, 0.22);
    part(lift, DARK, [0.11, 0.11, 0.54], 0, 0.02, 0.68);
  },
};

export const show: CraftShow<'airship'> = {
  look: () => new AirshipLook(),
  guns: [LAUNCHER],
  name: 'Airship',
  icon: 'plane',
  chase: { back: 24, up: 6.5, look: 3.1, drop: 0 },
  help: ['W/S forward and back · A/D turn · {KeyZ}/{KeyV} sideways · Space climb · Shift descend · let go: it hovers · E get out',
    'Left stick: forward, back and turn. Right stick: climb, descend and slide.'],
};
