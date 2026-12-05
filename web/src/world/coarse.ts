// A coarse level (2, 4, 8 m) with the edits in it. The pipeline's downsample is no plain reduction (wall colours per
// block, decks kept through a cascade, roofs: scripts/tiles.py), and a second one here would drift from it, so a coarse
// node is its file, patched only in the cells whose 1 m voxels differ from the 1 m files, by a rule relative to the
// file: most of a cell's solid voxels gone, air; voxels added where the file has air, as many as the downsample needs
// (a quarter of the cell), solid in the colour of the topmost of them; added on top of a solid cell, that colour too.
// So a coarse cell never decides an edit by itself: it follows what the 1 m columns say. Unedited, the patch is empty
// and the file shows as it is. Pure data.
import type { Columns, RawColumns } from '../core/tile-data';

export const COARSE_LEVELS = [2, 4, 8] as const;

/** a level-1 node's edits as the coarse cells they touch, per level: per cell 8 numbers, PATCH_STRIDE (its map cell
 * X, Y, Z at that level; of its s^3 voxels: b solid in the files, rem of those air now, add air in the files and solid
 * now; the colour of the topmost added voxel; 1 if that is the cell's topmost solid voxel now) */
export type NodePatch = Record<number, Int32Array>;
export const PATCH_STRIDE = 8;

/** what a coarse cell of file value c (0 air) becomes under an edit (s its size; the counts as NodePatch) */
export function patchCell(c: number, s: number, b: number, rem: number, add: number, topAdd: number, addTop: number) {
  if (c !== 0) {
    if (2 * rem > b) return 0;
    return add > 0 && addTop ? topAdd : c;
  }
  return 4 * add >= s * s * s ? topAdd : 0;
}

const offsets = (counts: Uint16Array) => {
  const off = new Uint32Array(counts.length + 1);
  for (let i = 0; i < counts.length; i++) off[i + 1] = off[i] + counts[i];
  return off;
};

const sameColumn = (a: RawColumns, ao: Uint32Array, b: RawColumns, bo: Uint32Array, c: number) => {
  const n = a.counts[c];
  if (n !== b.counts[c]) return false;
  const x = ao[c] * 3, y = bo[c] * 3;
  for (let k = 0; k < n * 3; k++) if (a.runs[x + k] !== b.runs[y + k]) return false;
  return true;
};

// one column's voxels (base over foliage) into out from z 0; returns its height (one past its top voxel)
function voxels(base: RawColumns, bo: Uint32Array, fol: RawColumns, fo: Uint32Array, c: number, out: Uint16Array) {
  let top = 0;
  for (const [cols, off] of [[fol, fo], [base, bo]] as const) {
    for (let r = off[c]; r < off[c + 1]; r++) {
      const z0 = cols.runs[r * 3], len = cols.runs[r * 3 + 1], id = cols.runs[r * 3 + 2];
      if (!id) continue;
      out.fill(id, z0, z0 + len);
      top = Math.max(top, z0 + len);
    }
  }
  return top;
}

export interface NodeVoxels { base: RawColumns; foliage: RawColumns }

/** node (tx, ty)'s edits as coarse cells (now: its columns, files: its files' columns), at each level */
export function nodePatch(N: number, tx: number, ty: number, files: NodeVoxels, now: NodeVoxels, levels: readonly number[] = COARSE_LEVELS): NodePatch {
  const S = N + 2, fb = offsets(files.base.counts), ff = offsets(files.foliage.counts), nb = offsets(now.base.counts), nf = offsets(now.foliage.counts);
  const differ: number[] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const c = x + 1 + S * (y + 1);
    if (!sameColumn(files.base, fb, now.base, nb, c) || !sameColumn(files.foliage, ff, now.foliage, nf, c)) differ.push(x, y);
  }
  const out: NodePatch = {};
  for (const s of levels) out[s] = new Int32Array(0);
  if (!differ.length) return out;
  let a = new Uint16Array(512), b = new Uint16Array(512);
  for (const s of levels) {
    const blocks = new Set<number>();
    for (let i = 0; i < differ.length; i += 2) blocks.add(Math.floor(differ[i] / s) + Math.floor(differ[i + 1] / s) * (N / s));
    const res: number[] = [];
    for (const k of blocks) {
      const bx = k % (N / s), by = Math.floor(k / (N / s));
      // per Z of the block: b, rem, add, the topmost added voxel's z and colour, the topmost solid voxel's z
      const st = new Map<number, number[]>();
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) {
        const c = bx * s + dx + 1 + S * (by * s + dy + 1);
        a.fill(0); b.fill(0);
        let h = 0;
        const need = (cols: RawColumns, off: Uint32Array) => { for (let r = off[c]; r < off[c + 1]; r++) h = Math.max(h, cols.runs[r * 3] + cols.runs[r * 3 + 1]); };
        need(files.base, fb); need(files.foliage, ff); need(now.base, nb); need(now.foliage, nf);
        if (h > a.length) { a = new Uint16Array(h * 2); b = new Uint16Array(h * 2); }
        voxels(files.base, fb, files.foliage, ff, c, a);
        voxels(now.base, nb, now.foliage, nf, c, b);
        for (let z = 0; z < h; z++) {
          const was = a[z], is = b[z];
          if (!was && !is) continue;
          const Z = Math.floor(z / s);
          let t = st.get(Z);
          if (!t) st.set(Z, t = [0, 0, 0, -1, 0, -1]);
          if (was) { t[0]++; if (!is) t[1]++; }
          if (is) {
            if (!was) { t[2]++; if (z > t[3]) { t[3] = z; t[4] = is; } }
            t[5] = Math.max(t[5], z);
          }
        }
      }
      const X = (tx * N) / s + bx, Y = (ty * N) / s + by;
      for (const [Z, t] of st) if (t[1] || t[2]) res.push(X, Y, Z, t[0], t[1], t[2], t[4], t[3] >= 0 && t[3] === t[5] ? 1 : 0);
    }
    out[s] = Int32Array.from(res);
  }
  return out;
}

/** coarse node (TX, TY) of level s (cols: its file's columns) with patches over it (those of the level-1 nodes that
 * meet it or its apron); the columns unchanged (the same object) where no patch changes a cell of it. A column a
 * patch changed loses its roof plane (the face it lit may be gone) */
export function patchColumns<C extends Columns>(cols: C, N: number, s: number, TX: number, TY: number, patches: readonly Int32Array[]): C {
  const S = N + 2, X0 = TX * N - 1, Y0 = TY * N - 1;
  const byCol = new Map<number, number[]>();
  for (const p of patches) for (let i = 0; i < p.length; i += PATCH_STRIDE) {
    const x = p[i] - X0, y = p[i + 1] - Y0;
    if (x < 0 || y < 0 || x >= S || y >= S) continue;
    const c = x + S * y;
    let L = byCol.get(c);
    if (!L) byCol.set(c, L = []);
    L.push(...p.subarray(i + 2, i + PATCH_STRIDE));
  }
  if (!byCol.size) return cols;
  const off = offsets(cols.counts), changed = new Map<number, number[]>();
  for (const [c, L] of byCol) {
    const R = cols.runs, col: number[] = [];
    let h = 0;
    for (let r = off[c]; r < off[c + 1]; r++) h = Math.max(h, R[r * 3] + R[r * 3 + 1]);
    for (let k = 0; k < L.length; k += 6) h = Math.max(h, L[k] + 1);
    const v = new Uint16Array(h);
    for (let r = off[c]; r < off[c + 1]; r++) v.fill(R[r * 3 + 2], R[r * 3], R[r * 3] + R[r * 3 + 1]);
    let any = false;
    for (let k = 0; k < L.length; k += 6) {
      const Z = L[k], to = patchCell(v[Z], s, L[k + 1], L[k + 2], L[k + 3], L[k + 4], L[k + 5]);
      if (to !== v[Z]) { v[Z] = to; any = true; }
    }
    if (!any) continue;
    for (let z = 0; z < h;) {
      if (!v[z]) { z++; continue; }
      let e = z + 1;
      while (e < h && v[e] === v[z]) e++;
      col.push(z, e - z, v[z]);
      z = e;
    }
    changed.set(c, col);
  }
  if (!changed.size) return cols;
  const C = S * S, counts = cols.counts.slice();
  let n = 0;
  for (let c = 0; c < C; c++) { const e = changed.get(c); if (e) counts[c] = e.length / 3; n += counts[c]; }
  const runs = new Uint16Array(n * 3);
  for (let c = 0, at = 0; c < C; c++) {
    const e = changed.get(c);
    if (e) runs.set(e, at); else runs.set(cols.runs.subarray(off[c] * 3, off[c + 1] * 3), at);
    at += counts[c] * 3;
  }
  let planes = cols.planes ?? null;
  if (planes) { planes = planes.slice(); for (const c of changed.keys()) planes[c] = 0; }
  return { ...cols, counts, runs, planes };
}

/** the level-1 nodes whose edits can show in coarse node (s, TX, TY) (those meeting it or its apron), [x0, y0, x1, y1]
 * inclusive, unclipped */
export function nodesUnder(N: number, s: number, TX: number, TY: number) {
  const lo = (T: number) => Math.floor((T * N * s - s) / N), hi = (T: number) => Math.floor(((T + 1) * N * s + s - 1) / N);
  return [lo(TX), lo(TY), hi(TX), hi(TY)] as const;
}

/** the coarse nodes of level s whose patch level-1 node (tx, ty) can change, [X0, Y0, X1, Y1] inclusive */
export function coarseOver(N: number, s: number, tx: number, ty: number) {
  const L = N * s, lo = (t: number) => Math.floor((t * N - s) / L), hi = (t: number) => Math.floor(((t + 1) * N + s - 1) / L);
  return [lo(tx), lo(ty), hi(tx), hi(ty)] as const;
}
