import * as THREE from 'three';
import { absToCellZ, gridToMap, type Frame, type WorldOp } from '../core/layers';
import type { LiveNode } from '../world/model';
import { PIECE_G } from '../core/support';
import type { SimEvent } from '../sim/contract/events';

type Fall = Extract<SimEvent, { kind: 'fall' }>;
type Spans = Extract<WorldOp, { kind: 'spans' }>;

/** what the pieces are drawn from: the host's events, and the page's own edits (the op that took a piece out holds
 * its voxels) */
export interface PiecesSource { readonly tick: number; eventsSince(tick: number): SimEvent[]; readonly model: { edited(tx: number, ty: number): LiveNode | undefined } | null }

// s an event waits for its op (the node's files may be loading); s a landed piece stays until its node is meshed with
// the voxels put down; m a box is smaller than its voxels, so those win where both are drawn
const WAIT_S = 1.5, LINGER_S = 0.25, INSET = 0.02;

interface Falling { mesh: THREE.InstancedMesh; drop: number; sinks: boolean; t: number }

/** the pieces cut free, drawn falling: each a mesh of plain boxes in its voxels' colours from the moment the host
 * takes it out of the world until its voxels are put down where it lands (or it is under water) */
export class FallingPieces {
  readonly group = new THREE.Group();
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private seen: number;
  private waiting: { e: Fall; t: number }[] = [];
  private falling: Falling[] = [];

  constructor(private readonly client: PiecesSource, private readonly frame: Frame, private readonly palette: readonly (readonly number[])[]) {
    this.seen = client.tick;
  }

  /** the pieces in the air now */
  get count() { return this.falling.length; }

  update(dt: number) {
    const C = this.client;
    for (const e of C.eventsSince(this.seen)) if (e.kind === 'fall') this.waiting.push({ e, t: 0 });
    this.seen = C.tick;
    this.waiting = this.waiting.filter((w) => {
      const op = this.cut(w.e);
      if (op) this.falling.push({ mesh: this.mesh(op), drop: w.e.drop, sinks: w.e.sinks, t: w.t });
      return !op && (w.t += dt) < WAIT_S;
    });
    this.falling = this.falling.filter((f) => {
      f.t += dt;
      f.mesh.position.y = -Math.min(f.drop, 0.5 * PIECE_G * f.t * f.t);
      if (f.t < Math.sqrt(2 * f.drop / PIECE_G) + (f.sinks ? 0 : LINGER_S)) return true;
      this.group.remove(f.mesh);
      f.mesh.dispose();
      return false;
    });
  }

  // the op that took e's piece out, among the edits of the node its middle is in
  private cut(e: Fall): Spans | null {
    const N = this.frame.N, ops = this.client.model?.edited(Math.floor(e.at.x / N), Math.floor(e.at.z / N))?.ops ?? [];
    for (let i = ops.length - 1; i >= 0; i--) {
      const op = ops[i];
      if (op.kind === 'spans' && op.colour === 0 && op.col === e.col && op.row === e.row && op.z === e.z) return op;
    }
    return null;
  }

  private mesh(op: Spans) {
    const R = op.rows, [x0, y0] = gridToMap(this.frame, op.col, op.row), z0 = absToCellZ(this.frame, op.z);
    const mesh = new THREE.InstancedMesh(this.box, this.material, R.length / 6), m = new THREE.Matrix4(), c = new THREE.Color();
    for (let k = 0, i = 0; k < R.length; k += 6, i++) {
      const w = R[k + 3], h = R[k + 4], p = this.palette[R[k + 5]];
      m.makeScale(w - INSET, h - INSET, 1 - INSET).setPosition(x0 + R[k] + w / 2, z0 + R[k + 2] + h / 2, y0 + R[k + 1] + 0.5);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, p ? c.setRGB(p[0] / 255, p[1] / 255, p[2] / 255, THREE.SRGBColorSpace) : c.set(0x808080));
    }
    // (its instances lie anywhere on the map: the unit box's bounds say nothing of them)
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }
}
