import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SimClient } from '../client/sim-client';
import { dropAt } from '../sim/supply-drop';
import { box } from './crafts/craft-look';
import { wreckSmoke } from './wreck-smoke';

const OLIVE = 0x4f5a3a, DARK = 0x2b2f26, GLASS = 0x1c2630, CANOPY = 0xe8742a, STRAP = 0x9a8a5a;
// the crate's size (m); the canopy's radius and its rim's height over the crate's underside (m)
const CRATE = 1.1, CHUTE_R = 3.2, CHUTE_UP = 6;

// a four-engined high-wing transport, 24 m long, 30 m span, nose +z, its middle at the origin
const planeGeometry = () => mergeGeometries([
  box(3.4, 3.4, 18, 0, 0, 0, OLIVE),
  box(2.6, 2.6, 3, 0, -0.2, 10.4, OLIVE),
  box(2.2, 0.9, 1.2, 0, 0.9, 11.2, GLASS),
  box(1.6, 2.2, 6, 0, 0.7, -12, OLIVE),
  box(30, 0.5, 3.6, 0, 1.75, 1.5, OLIVE),
  ...[-9.5, -5, 5, 9.5].map((x) => box(1.1, 1.1, 3.4, x, 1.1, 3, DARK)),
  box(11, 0.35, 2.6, 0, 1.4, -13.5, OLIVE),
  box(0.4, 4.6, 3, 0, 4, -13.6, OLIVE),
]);

/** the supply drops (the host's, sim/supply-drop.ts): the plane on its run, the crate under its canopy, then lying
 * with smoke rising off it */
export class SupplyDropView {
  readonly group = new THREE.Group();
  /** where its smoke goes: the page's one column of every wreck's */
  readonly smoke = wreckSmoke;
  private readonly shown = new Map<number, { plane: THREE.Mesh; crate: THREE.Group; chute: THREE.Object3D }>();
  private readonly planeGeo = planeGeometry();
  private readonly mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  private readonly crateGeo = mergeGeometries([
    box(CRATE, CRATE, CRATE, 0, CRATE / 2, 0, OLIVE),
    box(CRATE + 0.02, 0.12, CRATE + 0.02, 0, CRATE * 0.3, 0, STRAP),
    box(CRATE + 0.02, 0.12, CRATE + 0.02, 0, CRATE * 0.7, 0, STRAP),
  ]);
  private readonly chuteGeo = new THREE.SphereGeometry(CHUTE_R, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2.4);
  private readonly chuteMat = new THREE.MeshStandardMaterial({ color: CANOPY, roughness: 0.9, side: THREE.DoubleSide });
  // its lines: from each corner of the crate's top to the canopy's rim
  private readonly linesGeo = (() => {
    const rim = CHUTE_R * Math.sin(Math.PI / 2.4), up = CHUTE_UP, h = CRATE / 2, p: number[] = [];
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) p.push(x * h, CRATE, z * h, x * rim * Math.SQRT1_2, up, z * rim * Math.SQRT1_2);
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  })();
  private readonly linesMat = new THREE.LineBasicMaterial({ color: DARK });

  constructor(scene: THREE.Scene, private readonly client: SimClient) {
    scene.add(this.group);
  }

  update() {
    const all = this.client.held('drops'), T = this.client.time, ticks = T.tick - 1 + T.alpha;
    for (const [id, s] of this.shown) if (!all.some((d) => d.id === id)) { this.group.remove(s.plane, s.crate); this.shown.delete(id); }
    for (const d of all) {
      let s = this.shown.get(d.id);
      if (!s) {
        const plane = new THREE.Mesh(this.planeGeo, this.mat), crate = new THREE.Group(), chute = new THREE.Group();
        plane.rotation.y = d.h;
        plane.name = 'supply-plane';
        crate.name = 'supply-crate';
        const canopy = new THREE.Mesh(this.chuteGeo, this.chuteMat);
        // (the dome's rim at CHUTE_UP: the sphere's centre under it by its cut)
        canopy.position.y = CHUTE_UP - CHUTE_R * Math.cos(Math.PI / 2.4);
        chute.add(canopy, new THREE.LineSegments(this.linesGeo, this.linesMat));
        chute.name = 'supply-chute';
        crate.add(new THREE.Mesh(this.crateGeo, this.mat), chute);
        crate.rotation.y = d.h;
        this.group.add(plane, crate);
        this.shown.set(d.id, s = { plane, crate, chute });
      }
      const p = dropAt(d, ticks);
      s.plane.visible = !!p.plane;
      if (p.plane) s.plane.position.set(p.plane.x, p.plane.y, p.plane.z);
      s.crate.visible = !!p.crate;
      if (p.crate) s.crate.position.set(p.crate.x, p.crate.y, p.crate.z);
      s.chute.visible = p.hanging;
      if (p.smoke && p.crate) this.smoke.at(`drop:${d.id}`, p.crate.x, p.crate.y + CRATE, p.crate.z, 1.4);
    }
  }
}
