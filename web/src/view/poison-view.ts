import * as THREE from 'three';
import type { SimClient } from '../client/sim-client';
import { CLOUD_H } from '../sim/contract/commands';
import type { SentWhenChanged } from '../sim/contract/snapshot';

const COLOR = 0x8fbf3a; // a sickly yellow-green
// its thickness at the floor and at its top (it thins upwards, so its edge against the sky is no hard line)
const FOOT = 0.5, TOP = 0.08;
// its brightness at night (unlit: by day's strength it would glow in the dark)
const NIGHT = 0.25;

/** the poison cloud (the host's, sim/poison.ts) as one see-through dome over its floor, as wide and high as it harms */
export class PoisonView {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.MeshBasicMaterial;
  private drawn: SentWhenChanged['poison'] = null;

  constructor(scene: THREE.Scene, private readonly client: SimClient) {
    // (a unit sphere's upper half, its alpha by height; scaled to the cloud. No depth written: what is in it shows
    // through, seen from inside too)
    const geo = new THREE.SphereGeometry(1, 32, 12, 0, 2 * Math.PI, 0, Math.PI / 2), pos = geo.getAttribute('position');
    const c = new THREE.Color(COLOR), rgba = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) rgba.set([c.r, c.g, c.b, FOOT + (TOP - FOOT) * pos.getY(i)], i * 4);
    geo.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** the frame: the dome put where the cloud is (night 0..1) */
  update(night: number) {
    const c = this.client.held('poison');
    this.mat.color.setScalar(1 - (1 - NIGHT) * night);
    if (c === this.drawn) return;
    this.drawn = c;
    this.mesh.visible = !!c;
    if (!c) return;
    this.mesh.position.set(c.x, c.y, c.z);
    this.mesh.scale.set(c.r, CLOUD_H, c.r);
  }
}
