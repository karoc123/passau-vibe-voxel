import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lampColour } from './lamplight';

// The street lamps placed along the streets (streetlamps.ts) stand as lamps: a slim post at the street's side, an arm
// over the street, a flat housing whose glass underside is lit at night (the light on the ground is lamplight.ts's
// pool). The placing knows the ways, not the houses, so a lamp is sited where it is drawn, against the voxels then
// loaded: its post by the nearer wall within reach on either side of the way (a town's lamps stand by the houses), in
// the open at the kerb, never in a wall or over a drop. Within POST_RANGE of the eyes they are drawn, three instanced
// meshes for any number; beyond it only their far dot (lamps.ts LampHeads, faded in where the posts end).

/** how far (m) from the eyes the lamps are drawn whole; beyond it a post is under a pixel */
export const POST_RANGE = 400;
/** the housing's height (m) over the way, as the far dot's (lamps.ts streetHeads) */
export const LAMP_TOP = 4.6;
// the arm's reach from the post (m); a post at most KERB m off the way, and SPARE m clear of a wall; the sides probed
// to REACH m in STEP m steps, a drop of more than DROP m beside the way (a bank, a bridge's edge) as good as a wall
const ARM = 1.3, KERB = 3.6, SPARE = 0.45, REACH = 6, STEP = 0.5, DROP = 1.5;
// the camera moved this far (m) since the lamps were last gathered: gathered again
const MOVE = 30;

/** what of the voxel world siting a lamp reads (core/world.ts World): x east, r the map's row, z up */
export interface LampWorld {
  hasColumn(x: number, r: number): boolean;
  blocked(x: number, r: number, z0: number, z1: number): boolean;
  support(x: number, r: number, top: number): number;
}

/** a lamp sited: its post's foot (map x, row r, height y), the unit way its arm reaches (the post's top to the
 * housing), the height of its top */
export interface Sited { x: number; r: number; y: number; ax: number; ar: number; top: number }

/** lamp (map x, row r, the way's height g) sited beside the way along unit (dx, dr): its post by the nearer wall, else
 * at the kerb; null: its columns are not loaded, or it stands in a wall */
export function siteLamp(w: LampWorld, x: number, r: number, g: number, dx: number, dr: number): Sited | null {
  if (!w.hasColumn(x, r)) return null;
  if (w.blocked(x, r, g + 0.3, g + LAMP_TOP)) return null;
  const nx = dr, nr = -dx;
  // (how far each side is free: to a wall, or to a drop)
  const free = (s: number) => {
    for (let d = STEP; d <= REACH; d += STEP) {
      const px = x + nx * s * d, pr = r + nr * s * d;
      if (!w.hasColumn(px, pr) || w.blocked(px, pr, g + 0.3, g + LAMP_TOP) || w.support(px, pr, g + 1) < g - DROP) return d;
    }
    return Infinity;
  };
  const right = free(1), left = free(-1), s = left < right ? -1 : 1;
  // (the probe's steps are coarser than the voxels: back towards the way till the post's own column is clear)
  for (let off = Math.max(0, Math.min(KERB, Math.min(right, left) - SPARE)); off >= 0; off -= STEP / 2) {
    const px = x + nx * s * off, pr = r + nr * s * off, y = Math.min(g, w.support(px, pr, g + 1));
    if (!w.blocked(px, pr, Math.ceil(y), g + LAMP_TOP)) return { x: px, r: pr, y, ax: -nx * s, ar: -nr * s, top: g + LAMP_TOP };
  }
  return null;
}

/** the unit way of lamp i of the placed list: towards its neighbour placed along the same way (the list follows the
 * ways), else east */
export function lampWay(placed: readonly (readonly [number, number, number])[], i: number): [number, number] {
  const [x, y] = placed[i];
  for (const j of [i + 1, i - 1]) {
    const o = placed[j];
    if (!o) continue;
    const dx = o[0] - x, dy = o[1] - y, d = Math.hypot(dx, dy);
    if (d > 1 && d < 40) return j > i ? [dx / d, dy / d] : [-dx / d, -dy / d];
  }
  return [1, 0];
}

// the parts, in a lamp's frame: the post's foot at the origin, up +y, the arm along +x
function partGeometries() {
  const post = new THREE.CylinderGeometry(0.055, 0.08, 1, 6, 1, true).translate(0, 0.5, 0);
  // the arm from the post's top, a little up at its end; the housing hung under its end
  const arm = new THREE.BoxGeometry(ARM, 0.05, 0.05).translate(ARM / 2, 0, 0);
  arm.applyMatrix4(new THREE.Matrix4().makeRotationZ(0.05));
  const housing = new THREE.BoxGeometry(0.6, 0.1, 0.3).translate(ARM, 0.02, 0);
  // (the glass a shallow box under the housing: seen lit from the side too, not only from below)
  const lens = new THREE.BoxGeometry(0.5, 0.04, 0.24).translate(ARM, -0.05, 0);
  return { post, head: mergeGeometries([arm, housing]), lens };
}

/** the street lamps near the eyes, drawn (update each frame) */
export class LampPosts {
  readonly group = new THREE.Group();
  private readonly posts: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly lenses: THREE.InstancedMesh;
  private readonly lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  // by lamp: sited (undefined: not yet), null: none can stand there
  private readonly sited: (Sited | null | undefined)[];
  private readonly ways: [number, number][];
  // by lamp, its glass's colour (lamplight.ts lampColour: its pool's)
  private readonly colours: THREE.Color[];
  private readonly grid = new Map<number, number[]>();
  private readonly at = new THREE.Vector3(Infinity, 0, 0);
  private pending = false;
  private waited = 0;

  constructor(scene: THREE.Scene, private readonly placed: readonly (readonly [number, number, number])[], origin: readonly [number, number] = [0, 0]) {
    const n = placed.length, g = partGeometries();
    const metal = new THREE.MeshLambertMaterial({ color: 0x3b4046 });
    this.posts = new THREE.InstancedMesh(g.post, metal, Math.max(1, n));
    this.heads = new THREE.InstancedMesh(g.head, metal, Math.max(1, n));
    this.lenses = new THREE.InstancedMesh(g.lens, this.lensMat, Math.max(1, n));
    this.posts.name = 'lamp-posts'; this.heads.name = 'lamp-heads'; this.lenses.name = 'lamp-lenses';
    for (const m of [this.posts, this.heads, this.lenses]) { m.count = 0; m.frustumCulled = false; this.group.add(m); }
    this.colours = placed.map(([x, y]) => { const [r, gr, b] = lampColour(x, y, origin); return new THREE.Color().setRGB(r / 255, gr / 255, b / 255, THREE.SRGBColorSpace); });
    this.lenses.setColorAt(0, this.colours[0] ?? new THREE.Color());
    this.sited = new Array(n).fill(undefined);
    this.ways = placed.map((_, i) => lampWay(placed, i));
    placed.forEach(([x, y], i) => {
      const k = cellKey(x, y);
      (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(i);
    });
    this.group.name = 'street-lamps';
    scene.add(this.group);
  }

  /** the lamps within POST_RANGE of the eyes drawn (gathered again as the eyes move, and while some near are not yet
   * sited, their voxels loading); night: 0..1, how far their glass is lit */
  update(camera: THREE.Camera, world: LampWorld | null, night: number, dt = 0) {
    this.lensMat.color.setScalar(0.32 + 3.2 * night);
    const p = camera.position;
    this.waited += dt;
    const moved = Math.hypot(p.x - this.at.x, p.z - this.at.z) > MOVE;
    if (!world || !(moved || (this.pending && this.waited > 1))) return;
    this.at.copy(p);
    this.waited = 0;
    this.gather(world, p.x, p.z);
  }

  /** the lamps drawn now: their number (tools/) */
  get drawn() { return this.posts.count; }

  private gather(world: LampWorld, cx: number, cz: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scale = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const R = POST_RANGE, c0x = Math.floor((cx - R) / CELL), c1x = Math.floor((cx + R) / CELL), c0y = Math.floor((cz - R) / CELL), c1y = Math.floor((cz + R) / CELL);
    let n = 0;
    this.pending = false;
    for (let cy = c0y; cy <= c1y; cy++) for (let cxx = c0x; cxx <= c1x; cxx++) for (const i of this.grid.get(cy * 65536 + cxx) ?? []) {
      const [x, y, g] = this.placed[i];
      if ((x - cx) ** 2 + (y - cz) ** 2 > R * R) continue;
      let s = this.sited[i];
      if (s === undefined) {
        const [dx, dr] = this.ways[i];
        s = siteLamp(world, x, y, g, dx, dr);
        if (s) this.sited[i] = s;
        else if (world.hasColumn(x, y)) this.sited[i] = null;
        else { this.pending = true; continue; }
      }
      if (!s) continue;
      // (the arm's way, turned about up: +x of the lamp's frame onto (ax, ar))
      q.setFromAxisAngle(up, Math.atan2(-s.ar, s.ax));
      this.posts.setMatrixAt(n, m.compose(pos.set(s.x, s.y, s.r), q, scale.set(1, s.top - s.y, 1)));
      m.compose(pos.set(s.x, s.top, s.r), q, scale.set(1, 1, 1));
      this.heads.setMatrixAt(n, m);
      this.lenses.setMatrixAt(n, m);
      this.lenses.setColorAt(n, this.colours[i]);
      n++;
    }
    for (const mesh of [this.posts, this.heads, this.lenses]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.lenses.instanceColor) this.lenses.instanceColor.needsUpdate = true;
  }
}

const CELL = 128;
const cellKey = (x: number, y: number) => Math.floor(y / CELL) * 65536 + Math.floor(x / CELL);
