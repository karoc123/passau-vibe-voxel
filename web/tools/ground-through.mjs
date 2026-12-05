// Ground the foliage opens: a see-through crack in sloped ground a player notices at a grazing look, where the plain
// mesh is closed (the grass's flat top over a slope, the cap under it left out of the foliage's cover: a lower cap
// beside it opened a slit under the grass into nothing). Each level-1 node with a foliage tile meshed as the viewer
// shows it, plain (its own mesh) and with the foliage in (the foliage's mesh and the base's cover, mesher.worker.ts
// meshJob); at every sloped cap (core/surface.ts) a point just under it, and rays at it from the air, 8 bearings x 3
// low elevations, jittered (seeded per node): a ray the plain mesh stops at a front face has to be stopped at one with
// the foliage in too (back faces are not drawn: what one sees through them is the next front face). Rays from a point not clearly in the air (under a column's top or cap, off the node, in its
// outer two rows) are left out. Counts the sloped caps with such a ray.
// Default: a few fixed nodes (the reported cracks' and others with grass on slopes); --all: every level-1 node (in
// --jobs K processes, default min(16, cpus - 2)); -v: each node's, with a sample; --max N: PASS if at most N.
// usage (in web/): node tools/ground-through.mjs [tx_ty ...] [--all] [--jobs K] [-v] [--max N]; exit code 1 above it
// (VOXEL_DATA: other data, tools/data-dir.mjs)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dataDir as dir } from './data-dir.mjs';
console.log('PLAN 1');

const NODES = ['47_36', '61_7', '61_8', '25_19', '40_37'];
const AZ = 8, ELS = [6, 15, 30], L = 6;

const argv = process.argv.slice(2), V = argv.includes('-v');
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };

async function check(mesher, req, TD, SF, ctx, key) {
  const N = ctx.N, S = N + 2, G = S, [tx, ty] = key.split('_').map(Number);
  const has = (f) => fs.existsSync(path.join(dir, 'tiles', `${f}.bin`));
  const raw = (f) => { const b = zlib.gunzipSync(fs.readFileSync(path.join(dir, 'tiles', `${f}.bin`))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const load = async (f) => TD.decodeTile(raw(f), N);
  const base = TD.decodeTile(raw(`1/${key}`), N), caps = SF.capField(N, base);
  if (!caps) return [];
  const fol = has(`1f/${key}`) ? TD.decodeTile(raw(`1f/${key}`), N) : null;
  const tops = (cols) => {
    const t = new Float32Array(S * S);
    for (let i = 0, k = 0; i < S * S; i++) for (let e = k + cols.counts[i]; k < e; k++) if (cols.runs[k * 3 + 2]) t[i] = Math.max(t[i], cols.runs[k * 3] + cols.runs[k * 3 + 1]);
    return t;
  };
  const top = tops(base);
  if (fol) { const ft = tops(fol); for (let i = 0; i < top.length; i++) top[i] = Math.max(top[i], ft[i]); }
  // (a cap may stand over its voxel's top)
  for (let i = 0; i < top.length; i++) for (let sl = 0; sl < 2; sl++) if (caps.z[2 * i + sl]) for (let k = 0; k < 4; k++) top[i] = Math.max(top[i], SF.cornerQ(caps, i, sl, k) / 64);
  const plain = scene([(await mesher.meshJob(req.tileRequest(ctx, 1, tx, ty, false, (k) => k), load)).out]);
  if (!fol) return [];
  const r = await mesher.meshJob(req.tileRequest(ctx, 1, tx, ty, true, (k) => k), load), shown = scene([r.out, r.base].filter(Boolean));
  let h = (tx * 7919 + ty * 104729) >>> 0 || 1;
  const rnd = () => { h = (Math.imul(h, 1103515245) + 12345) >>> 0; return h / 2 ** 32; };
  let bad = 0, sample = null;
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) for (let sl = 0; sl < 2; sl++) {
    const c = (y + 1) * S + x + 1;
    if (!SF.capRamped(caps, c, sl)) continue;
    const lo = Math.min(...[0, 1, 2, 3].map((k) => SF.cornerQ(caps, c, sl, k))) / 64, z = caps.z[2 * c + sl];
    if (lo - 0.15 <= z - 1) continue;
    let hit = false;
    for (let ai = 0; ai < AZ && !hit; ai++) for (const el of ELS) {
      const az = (ai + 0.2 + 0.6 * rnd()) / AZ * 2 * Math.PI, e = (el - 2 + 4 * rnd()) * Math.PI / 180;
      const p = [x + 0.25 + 0.5 * rnd(), lo - 0.15, y + 0.25 + 0.5 * rnd()];
      const d = [-Math.cos(az) * Math.cos(e), -Math.sin(e), -Math.sin(az) * Math.cos(e)], o = [p[0] - d[0] * L, p[1] - d[1] * L, p[2] - d[2] * L];
      // (from the air over the node: over every column's top it passes over, its own included)
      if (o[0] < 1 || o[2] < 1 || o[0] >= N - 1 || o[2] >= N - 1) continue;
      let air = true;
      for (let t = 0; t < L - 1.5 && air; t += 0.25) {
        const q = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
        if (q[1] < top[(Math.floor(q[2]) + 1) * S + Math.floor(q[0]) + 1] + 0.05) air = false;
      }
      // (a ray the plain mesh does not stop at a front face is not the foliage's doing)
      if (!air || !plain(o, d, L - 0.01) || shown(o, d, L - 0.01)) continue;
      hit = true;
      sample ??= { cell: [x, y, z], ray: d.map((v) => +v.toFixed(2)), p: p.map((v) => +v.toFixed(2)) };
      break;
    }
    if (hit) bad++;
  }
  return bad ? [['foliage', bad, sample]] : [];

  // does o + t d, t in (0, tmax), meet a front face of the meshes?
  function scene(meshes) {
    // the triangles in node coordinates (A, e1, e2, normal), and per 1 m cell of the node and its apron those over it
    const T = [], cell = Array.from({ length: G * G }, () => []);
    for (const m of meshes) {
      const X = (i) => m.pos[i * 3] - tx * N, Y = (i) => m.pos[i * 3 + 1] + (m.attr[i * 4 + 1] >> 2) / 64, Z = (i) => m.pos[i * 3 + 2] - ty * N;
      for (let q = 0; q < m.quads; q++) for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
        const ia = q * 4 + a, ib = q * 4 + b, ic = q * 4 + c, ax = X(ia), ay = Y(ia), az = Z(ia);
        const e1 = [X(ib) - ax, Y(ib) - ay, Z(ib) - az], e2 = [X(ic) - ax, Y(ic) - ay, Z(ic) - az];
        const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
        if (Math.hypot(nx, ny, nz) < 1e-9) continue;
        const n = T.length / 12;
        T.push(ax, ay, az, ...e1, ...e2, nx, ny, nz);
        const xs = [ax, ax + e1[0], ax + e2[0]], zs = [az, az + e1[2], az + e2[2]];
        const g = (v, lo) => Math.max(0, Math.min(G - 1, Math.floor((lo ? Math.min(...v) - 1e-6 : Math.max(...v) + 1e-6) + 1)));
        for (let gz = g(zs, true); gz <= g(zs, false); gz++) for (let gx = g(xs, true); gx <= g(xs, false); gx++) cell[gx + G * gz].push(n);
      }
    }
    const stamp = new Int32Array(T.length / 12);
    let ray = 0;
    return (o, d, tmax) => {
      ray++;
      let gx = Math.floor(o[0] + 1), gz = Math.floor(o[2] + 1);
      const sx = d[0] > 0 ? 1 : -1, sz = d[2] > 0 ? 1 : -1, dx = Math.abs(1 / d[0]), dz = Math.abs(1 / d[2]);
      let tX = ((d[0] > 0 ? gx + 1 : gx) - (o[0] + 1)) / d[0], tZ = ((d[2] > 0 ? gz + 1 : gz) - (o[2] + 1)) / d[2];
      for (let it = 0; it < 4 * G; it++) {
        if (gx >= 0 && gz >= 0 && gx < G && gz < G) for (const i of cell[gx + G * gz]) {
          if (stamp[i] === ray) continue;
          stamp[i] = ray;
          const k = i * 12, e1x = T[k + 3], e1y = T[k + 4], e1z = T[k + 5], e2x = T[k + 6], e2y = T[k + 7], e2z = T[k + 8];
          const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-12) continue;
          const inv = 1 / det, sx_ = o[0] - T[k], sy_ = o[1] - T[k + 1], sz_ = o[2] - T[k + 2], u = (sx_ * px + sy_ * py + sz_ * pz) * inv;
          if (u < -1e-7 || u > 1 + 1e-7) continue;
          const qx = sy_ * e1z - sz_ * e1y, qy = sz_ * e1x - sx_ * e1z, qz = sx_ * e1y - sy_ * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
          if (v < -1e-7 || u + v > 1 + 1e-7) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t > 1e-6 && t < tmax && T[k + 9] * d[0] + T[k + 10] * d[1] + T[k + 11] * d[2] < 0) return true;
        }
        if (Math.min(tX, tZ) > tmax) break;
        if (tX < tZ) { tX += dx; gx += sx; } else { tZ += dz; gz += sz; }
      }
      return false;
    };
  }
}

async function load() {
  globalThis.self ??= globalThis; // (the worker module sets self.onmessage when loaded)
  const { imp } = await import('./lib.mjs');
  const mesher = await imp('src/mesher.worker.ts'), req = await imp('src/tile-request.ts'), TD = await imp('src/core/tile-data.ts'), SF = await imp('src/core/surface.ts');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  const ctx = { N: meta.tiles.N, W: meta.W, D: meta.D, ...req.paletteFlags(meta.palette) };
  return (key) => check(mesher, req, TD, SF, ctx, key);
}

if (argv.includes('--worker')) {
  const run = await load();
  process.on('message', async (keys) => {
    const out = [];
    for (const k of keys) out.push([k, await run(k)]);
    process.send(out, () => {});
  });
  process.on('disconnect', () => process.exit(0));
  process.send('ready');
} else {
  const t0 = performance.now();
  if (!fs.existsSync(path.join(dir, 'meta.json'))) { console.log(`SKIP ground-through: no data (${dir})`); process.exit(0); }
  const all = argv.includes('--all');
  const named = argv.filter((a, i) => /^\d+_\d+$/.test(a) && argv[i - 1] !== '--jobs' && argv[i - 1] !== '--max');
  const keys = all ? fs.readdirSync(path.join(dir, 'tiles/1')).filter((f) => f.endsWith('.bin')).map((f) => f.slice(0, -4))
    : (named.length ? named : NODES).filter((k) => fs.existsSync(path.join(dir, 'tiles/1', `${k}.bin`)));
  let res = [];
  if (all) {
    const jobs = Math.max(1, +(opt('--jobs') ?? Math.min(16, os.availableParallelism() - 2)));
    const shards = Array.from({ length: jobs }, (_, j) => keys.filter((_, i) => i % jobs === j)).filter((s) => s.length);
    const self_ = fileURLToPath(import.meta.url);
    res = (await Promise.all(shards.map((s) => new Promise((ok, fail) => {
      const w = fork(self_, ['--worker'], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      w.on('message', (msg) => { if (msg === 'ready') w.send(s); else { ok(msg); w.disconnect(); } });
      w.on('exit', (code) => { if (code) fail(new Error(`worker exited ${code}`)); });
    })))).flat();
  } else {
    const run = await load();
    for (const k of keys) res.push([k, await run(k)]);
  }
  let count = 0;
  const worst = [];
  for (const [k, vs] of res.sort((a, b) => a[0].localeCompare(b[0]))) for (const [view, n, smp] of vs) {
    count += n;
    worst.push([n, k, view]);
    if (V) console.log(`  ${k} ${view}: ${n} caps, e.g. cell ${smp.cell.join(',')} ray ${smp.ray.join(',')} p ${smp.p.join(',')}`);
  }
  worst.sort((a, b) => b[0] - a[0]);
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  console.log(`${count} sloped caps seen through in ${keys.length} nodes (${secs} s); worst (caps, node, view): ${worst.slice(0, 5).map((w) => w.join(' ')).join(', ') || 'none'}`);
  const max = +(opt('--max') ?? 0), ok = count <= max;
  console.log(`${ok ? 'PASS' : 'FAIL'} ground-through: ${count} sloped caps seen through in ${all ? 'every node' : keys.join(' ')}, at most ${max}`);
  process.exit(ok ? 0 : 1);
}
