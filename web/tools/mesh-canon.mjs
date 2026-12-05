// A mesh's canonical form, added into a multiset (key: count) with sign +1 or -1, so two meshes cancel where equal.
// Greedy merges may be cut in other places by sections: a quad on a grid rectangle in an axis plane counts as its unit
// cells with its attributes, a slope's top as the area its triangles cover of each unit cell, the rest as it is.
// into: a Map, or a Sum (its unit pieces only summed as hashes: a node's whole mesh is some 100 000 of them)
export function canon(m, into, sign) {
  if (!m) return;
  const P = m.pos, A = m.attr, pal = m.pal, bld = m.bld, map = into instanceof Map ? into : into.other;
  const add = (k) => { const v = (map.get(k) ?? 0) + sign; if (v) map.set(k, v); else map.delete(k); };
  const unit = into instanceof Map ? (head, a, b, c) => add(`${head} ${a} ${b} ${c}`) : (head, a, b, c) => into.unit(head, a, b, c, sign);
  for (let q = 0; q < m.quads; q++) {
    const V = [];
    for (let v = 0; v < 4; v++) {
      const i = q * 4 + v, f = A[i * 4 + 1] >> 2;
      // (a sunk top edge, INNER: its height as unsunk)
      V.push({ x: P[i * 3], y: P[i * 3 + 1] * 64 + f + (f === 63 && A[i * 4] % 8 < 4 ? 1 : 0), z: P[i * 3 + 2], ao: A[i * 4 + 1] & 3,
        rest: `${A[i * 4]},${A[i * 4] % 8 === 5 && A[i * 4 + 3] >= 1 && A[i * 4 + 3] <= 64 ? "g" : A[i * 4 + 2]},${A[i * 4 + 3]},${pal[i]},${bld ? bld[i] : 0}` });
    }
    const same = V.every((p) => p.rest === V[0].rest);
    const vals = (k) => {
      const o = [];
      for (const p of V) if (!o.includes(p[k])) o.push(p[k]);
      return o.sort((a, b) => a - b);
    };
    const xs = vals('x'), ys = vals('y'), zs = vals('z');
    const combos = (a, b, ka, kb) => a.length === 2 && b.length === 2 && a.every((u) => b.every((w) => V.some((p) => p[ka] === u && p[kb] === w)));
    let done = false;
    // a slope's top (roofs.ts: a merged one is drawn as a ladder of quads through the points along its sides, and how
    // its merge is cut moves them): the area each of its triangles covers of each unit cell, by the triangle's plane
    if (same && A[q * 16] % 8 === 5 && V.every((p) => p.ao === V[0].ao)) {
      const rest = `${V[0].rest} ${V[0].ao}`;
      if (!rectangle(V, xs, zs, rest, sign, map, into instanceof Map ? null : unit)) for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) cover(V[a], V[b], V[c], rest, sign, map);
      done = true;
    }
    if (same && !done) {
      // in an axis plane: [plane axis, u axis, v axis, unit along u, along v]
      for (const [pk, ua, va, uu, vu, pv] of [['x', 'z', 'y', 1, 64, xs], ['z', 'x', 'y', 1, 64, zs], ['y', 'x', 'z', 1, 1, ys]]) {
        if (pv.length !== 1) continue;
        const us = vals(ua), ws = vals(va);
        if (!combos(us, ws, ua, va) || (us[1] - us[0]) % uu || (ws[1] - ws[0]) % vu) continue;
        const role = (u, w) => V.find((p) => p[ua] === u && p[va] === w).ao;
        const ao = `${role(us[0], ws[0])}${role(us[1], ws[0])}${role(us[1], ws[1])}${role(us[0], ws[1])}`;
        const head = `A${pk}${pv[0]} ${V[0].rest} ${ao}`;
        for (let u = us[0]; u < us[1]; u += uu) for (let w = ws[0]; w < ws[1]; w += vu) unit(head, u, w, 0);
        done = true;
        break;
      }
      // a top over a grid rectangle, its corners at heights in one plane: unit cells with their corners' heights
      if (!done && A[q * 16] % 8 === 5 && combos(xs, zs, 'x', 'z')) {
        const c = (x, z) => V.find((p) => p.x === x && p.z === z);
        const w = xs[1] - xs[0], h = zs[1] - zs[0], q00 = c(xs[0], zs[0]).y, q10 = c(xs[1], zs[0]).y, q01 = c(xs[0], zs[1]).y, q11 = c(xs[1], zs[1]).y;
        if (q11 - q01 === q10 - q00 && (q10 - q00) % w === 0 && (q01 - q00) % h === 0) {
          const dx = (q10 - q00) / w, dz = (q01 - q00) / h;
          const ao = `${c(xs[0], zs[0]).ao}${c(xs[1], zs[0]).ao}${c(xs[1], zs[1]).ao}${c(xs[0], zs[1]).ao}`;
          const head = `B ${dx} ${dz} ${V[0].rest} ${ao}`;
          for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) unit(head, xs[0] + i, zs[0] + j, q00 + dx * i + dz * j);
          done = true;
        }
      }
    }
    if (!done) add(`C ${V.map((p) => `${p.x} ${p.y} ${p.z} ${p.ao} ${p.rest}`).sort().join('|')}`);
  }
}
// (areas: in into's '~' keys, summed; equal meshes cancel them to 0)
const coverKey = (cx, cz, h, dx, dz, det, rest) => `~T ${cx} ${cz} ${h.toFixed(4)} ${dx.toFixed(6)} ${dz.toFixed(6)} ${Math.sign(det)} ${rest}`;
// cover's of a quad on a grid rectangle in one plane, at once: its two triangles cover each unit cell whole. unit: a
// Sum's, the cells summed as hashes (a ladder's piece that is a rectangle in one mesh and not in the other then differs:
// a false alarm, never a difference missed)
function rectangle(V, xs, zs, rest, sign, into, unit) {
  if (xs.length !== 2 || zs.length !== 2) return false;
  const c = (x, z) => V.find((p) => p.x === x && p.z === z);
  const a = c(xs[0], zs[0]), b = c(xs[1], zs[0]), d = c(xs[0], zs[1]), e = c(xs[1], zs[1]);
  if (!a || !b || !d || !e || e.y - d.y !== b.y - a.y) return false;
  const w = xs[1] - xs[0], h = zs[1] - zs[0], dx = (b.y - a.y) / w, dz = (d.y - a.y) / h;
  const det = (V[1].x - V[0].x) * (V[2].z - V[0].z) - (V[1].z - V[0].z) * (V[2].x - V[0].x);
  const det2 = (V[2].x - V[0].x) * (V[3].z - V[0].z) - (V[2].z - V[0].z) * (V[3].x - V[0].x);
  if (Math.sign(det) !== Math.sign(det2) || !det) return false;
  if (unit) {
    const head = `~R ${dx} ${dz} ${Math.sign(det)} ${rest}`;
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) unit(head, xs[0] + i, zs[0] + j, Math.round((a.y + dx * i + dz * j) * 1e4));
    return true;
  }
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) {
    const k = coverKey(xs[0] + i, zs[0] + j, a.y + dx * i + dz * j, dx, dz, det, rest);
    const v = (into.get(k) ?? 0) + sign;
    if (Math.abs(v) > 1e-6) into.set(k, v); else into.delete(k);
  }
  return true;
}
function cover(p0, p1, p2, rest, sign, into) {
  const ux = p1.x - p0.x, uz = p1.z - p0.z, vx = p2.x - p0.x, vz = p2.z - p0.z, det = ux * vz - uz * vx;
  if (!det) return;
  const uy = p1.y - p0.y, vy = p2.y - p0.y, dx = (uy * vz - vy * uz) / det, dz = (ux * vy - vx * uy) / det;
  const xs = [p0.x, p1.x, p2.x], zs = [p0.z, p1.z, p2.z];
  for (let cx = Math.min(...xs); cx < Math.max(...xs); cx++) for (let cz = Math.min(...zs); cz < Math.max(...zs); cz++) {
    let poly = [[p0.x, p0.z], [p1.x, p1.z], [p2.x, p2.z]];
    for (const [ax, lim, keep] of [[0, cx, 1], [0, cx + 1, -1], [1, cz, 1], [1, cz + 1, -1]]) {
      const o = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], r = poly[(i + 1) % poly.length], dp = (p[ax] - lim) * keep, dr = (r[ax] - lim) * keep;
        if (dp >= 0) o.push(p);
        if ((dp >= 0) !== (dr >= 0)) { const t = dp / (dp - dr); o.push([p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t]); }
      }
      poly = o;
    }
    let ar = 0;
    for (let i = 0; i < poly.length; i++) { const p = poly[i], r = poly[(i + 1) % poly.length]; ar += p[0] * r[1] - r[0] * p[1]; }
    if (Math.abs(ar) < 1e-9) continue;
    const h = p0.y + dx * (cx - p0.x) + dz * (cz - p0.z);
    const k = coverKey(cx, cz, h, dx, dz, det, rest);
    const v = (into.get(k) ?? 0) + sign * Math.abs(ar) / 2;
    if (Math.abs(v) > 1e-6) into.set(k, v); else into.delete(k);
  }
}

// A multiset's digest that adds up: unit pieces as two 32-bit sums of their hashes, the rest (other) as a Map. The
// Sum of meshes is the sum of theirs (add), so a mesh kept in parts is digested part by part
const heads = new Map();
const mix = (h) => { h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
const strHash = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; };
export class Sum {
  lo = 0; hi = 0; other = new Map();
  unit(head, a, b, c, sign) {
    let h = heads.get(head);
    if (h === undefined) heads.set(head, h = strHash(head));
    const x = mix(h ^ mix(a + 0x9e3779b9 ^ mix(b ^ mix(c * 64 + 7))));
    this.lo = (this.lo + sign * x) | 0;
    this.hi = (this.hi + sign * mix(x ^ 0x5bd1e995)) | 0;
  }
  add(o) {
    this.lo = (this.lo + o.lo) | 0; this.hi = (this.hi + o.hi) | 0;
    for (const [k, v] of o.other) this.other.set(k, (this.other.get(k) ?? 0) + v);
    return this;
  }
  digest() {
    let h = strHash([...this.other].filter(([, v]) => Math.abs(v) > 1e-6).map(([k, v]) => `${k}=${Math.round(v * 1000)}`).sort().join('\n'));
    return [this.lo >>> 0, this.hi >>> 0, h].map((v) => v.toString(16).padStart(8, '0')).join('');
  }
}
