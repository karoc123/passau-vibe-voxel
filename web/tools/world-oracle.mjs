// The world model's oracle (docs/plans/one-world.md): a host in Node over a synthetic world (checks/world.ts: varied
// ground, a wall, a deck, water, trees; 2 x 2 nodes), with the views a player's world is built into attached to its
// model: the host's own (its ground and water: world/query.ts; its NPCs' walk grids), the road physics' terrain (Rapier
// chunks round three points), a craft's collision tiles and the page's 1, 2, 4 and 8 m meshes. Seeded batches of
// edits (craters, blocks, pieces cut free and let fall, a node and all nodes given their files again) go through world/edits.ts as the host's do; after each,
// and again once the NPCs have searched anew, every view attached must digest as it would if built from scratch from
// the model's columns now (an update that missed an edit, or touched too little, differs). The ways (sim/ways.ts:
// lanes and footways over the ground, one on the deck): every metre carried as built, and after each batch each
// metre's verdict the walk's rule asks of the query's ground. Across the views: the
// query's support and ground against the terrain's and the craft collision's, and each edited node's columns against
// its files with its ops applied again. The wire: two clients' models (mirrors) fed the sessions' log bytes, cut at
// random writes and joined in random runs, one joining at a random write, one starting over from another host's log;
// their nodes held and let go at random (made from the log, dropped with their files): each node as the host's, and
// the log through its encoding as it was. Prints what does not hear of the edits at all.
// usage (in web/): node tools/world-oracle.mjs [-v]; prints PASS with the counts, or the failures and exit code 1
import { imp, synthData } from './lib.mjs';
console.log('PLAN 1');

const t0 = performance.now(), verbose = process.argv.includes('-v');
const bad = [];
const check = (ok, what) => { if (!ok) { bad.push(what); console.log(`  FAIL ${what}`); } return ok; };

// a varied ground (1 to 9 m, slopes and 1 m steps), a wall, a deck on posts, a pond
const W = 256, D = 256;
// trees (a trunk, a crown in the foliage tiles), one across the nodes' edge
const trees = [[60, 60], [210, 70], [127, 230], [200, 210]];
const { dir, data } = await synthData({
  size: [W, D],
  ground: (x, z) => 5 + Math.round(2.5 * Math.sin(x / 19) + 1.5 * Math.cos(z / 13)),
  surface: (x, z) => ((x >> 4) + (z >> 4)) % 3 === 0 ? 'earth' : 'road',
  boxes: [
    { x0: 100, z0: 40, x1: 102, z1: 200, y0: 0, y1: 14, mat: 'wall' },
    { x0: 150, z0: 120, x1: 190, z1: 150, y0: 11, y1: 12, mat: 'deck' },
    { x0: 150, z0: 120, x1: 152, z1: 122, y0: 0, y1: 11, mat: 'deck' },
    { x0: 188, z0: 148, x1: 190, z1: 150, y0: 0, y1: 11, mat: 'deck' },
    { x0: 30, z0: 170, x1: 80, z1: 230, y0: 0, y1: 9, mat: 'water' },
    ...trees.map(([x, z]) => ({ x0: x, z0: z, x1: x + 1, z1: z + 1, y0: 4, y1: 15, mat: 'deck' })),
  ],
  foliage: trees.map(([x, z]) => ({ x0: x - 3, z0: z - 3, x1: x + 4, z1: z + 4, y0: 11, y1: 17, mat: 'leaf' })),
});
const { meta } = data, N = meta.tiles.N;
// the ways, on the ground's height every 2 m (clear of the wall, the pond, the trunks, under no deck): two two-lane
// roads across the map and one down it, a road onto the deck and along it on its top, footways
const groundAt = (x, z) => 5 + Math.round(2.5 * Math.sin(x / 19) + 1.5 * Math.cos(z / 13));
const line = (x0, z0, x1, z1, y) => {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2);
  return Array.from({ length: n + 1 }, (_, i) => { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; return [x, z, y ?? groundAt(Math.floor(x), Math.floor(z))]; });
};
const road = (a, b, lanes, p) => ({ a, b, w: a + 1, lanes, v: 12, c: 1, o0: 1.5, p });
data.traffic.roads = [road(0, 1, 2, line(4, 16, 250, 16)), road(2, 3, 2, line(4, 240, 250, 240)), road(4, 5, 1, line(120, 4, 120, 250)),
  road(6, 7, 1, line(154, 135, 186, 135, 12))];
data.traffic.peds = [{ a: 10, b: 11, w: 1, p: line(40, 4, 40, 160) }, { a: 12, b: 13, w: 1, side: 1, p: line(108, 110, 145, 110) },
  { a: 14, b: 15, w: 1, p: line(200, 30, 245, 100) }];
const { nodeHost, nodeModel, worldEdits: WE } = await imp('src/host/node.ts');
const T = await imp('src/physics/rapier/terrain.ts'), { VoxelCollision } = await imp('src/sim/craft/voxel-collision.ts');
const { digestOf } = await imp('src/world/model.ts'), WAYS = await imp('src/sim/ways.ts'), { frameOf, mapToGrid, cellToAbsZ, encodeOps, decodeOps } = await imp('src/core/layers.ts');
const { encodeLog, decodeLog, joinLogs } = await imp('src/world/log-wire.ts');
const R = (await import('@dimforge/rapier3d-compat')).default;
await R.init();

const server = nodeHost(dir, { world: 'tiles', edits: true, physics: { bodies: false } }, data);
server.trackEdits();
const model = server.model, ground = server.sim.ground, npcs = server.sim.npcs, frame = frameOf(meta), ways = server.sim.traffic.ways;
const settle = () => new Promise((r) => setImmediate(r));
ground.hold([{ x: W / 2, z: D / 2 }], W);

// the terrain round three points (one by the wall, one on the deck, one by the pond)
const spots = [{ x: 96, z: 100 }, { x: 170, z: 135 }, { x: 60, z: 160 }];
const terrain = new T.RapierTerrain(R, new R.World({ x: 0, y: -9.81, z: 0 }), meta, { x: 0, z: 0 }, { model, budgetMs: 1e9, reach: 40, needNow: 24 });
let clock = 0;
const buildTerrain = async () => {
  for (let z = N / 2; z < D; z += N) for (let x = N / 2; x < W; x += N) await terrain.prefetch(x, z);
  clock += 100;
  check(terrain.update(spots, clock).every(Boolean), 'the terrain round its points built');
};
// a craft hovering over the middle (its 3 x 3: every node)
let craftNow = 0;
const craft = new VoxelCollision(meta, model, () => craftNow);
const buildCraft = async () => {
  for (let i = 0; i < 50 && !(craftNow += 200, craft.prefetch({ x: 128, y: 30, z: 128 }, { x: 0, y: 0, z: 0 }), craft.ready); i++) await settle();
  check(craft.ready, 'the craft collision in');
};
for (let i = 0; i < 20 && model.size < 4; i++) await settle();
await buildTerrain();
await buildCraft();

// NPCs walking across the map (round the wall, onto the deck's foot, along the pond): their grids made by their searches
const walks = [[[80, 100], [130, 110]], [[140, 60], [200, 160]], [[20, 150], [100, 200]], [[110, 30], [90, 220]], [[200, 200], [120, 140]]];
walks.forEach(([[x, z]], i) => npcs.add(i + 1, { x, y: (ground.support(x, z, 400) ?? 5) + 0.1, z }));
const search = async () => {
  walks.forEach(([, [x, z]], i) => npcs.goTo(i + 1, { x, z }));
  for (let k = 0; k < 90; k++) { npcs.tick(1 / 30, () => [], [{ x: 128, z: 128 }]); if (k % 10 === 0) await settle(); }
};
await search();

// a seeded random
let seed = 7;
const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x297a2d39 | 0) >>> 0) / 2 ** 32;
const at = () => { const x = 4 + rnd() * (W - 8), z = 4 + rnd() * (D - 8); return { x, z, y: Math.floor(ground.support(x, z, 400) ?? 5) }; };
const block = (p, w, d, h, colour) => {
  const [col, row] = mapToGrid(frame, Math.floor(p.x), Math.floor(p.z));
  return { kind: 'box', col, row, z: cellToAbsZ(frame, p.y), w, d, h, colour };
};

// The wire: each client a mirror over the files (keep 0 and 1: a node let go is dropped at once or soon) and a session
// whose snapshots' logs it takes. Another random, so the edits are those without it
let wseed = 11;
const wrnd = () => ((wseed = Math.imul(wseed ^ (wseed >>> 15), 0x2c1b3c6d) + 0x297a2d39 | 0) >>> 0) / 2 ** 32;
const NODES = [[0, 0], [1, 0], [0, 1], [1, 1]];
const clients = [0, 1].map((keep) => ({ model: nodeModel(dir, N, keep, false, frame), session: null, held: new Set(), queue: [], bytes: 0, msgs: 0, first: 0 }));
clients[0].session = server.connect('w0');
let writes = 0, tick = 0, joinAt = 20 + Math.floor(wrnd() * 40), anew = 0;
model.now = () => tick;
const wireTake = (c) => { const log = c.session.snapshot().log; if (log) { c.queue.push(log); c.bytes += log.length; c.msgs++; c.first ||= log.length; } };
const wireFeed = (c) => { if (c.queue.length) c.model.take(joinLogs(c.queue.splice(0))); };
// a node held or let go: a hold that lands after it was let go is let go again
const toggle = (c, k) => {
  const [tx, ty] = NODES[k];
  if (c.held.delete(k)) { c.model.release(tx, ty); return; }
  c.held.add(k);
  return c.model.acquire(tx, ty);
};
const colDigest = (v) => (v ? digestOf([v.base.runs, v.base.counts, v.base.ground, v.foliage.runs, v.foliage.counts]) : 'none');
const nodesOf = (m) => NODES.map(([tx, ty]) => `${colDigest(m.columns(tx, ty))}${m.logged(tx, ty) ? '*' : ''}`).join(' ');
model.attach({
  name: 'wire',
  update: () => {
    writes++;
    tick += Math.floor(wrnd() * 3);
    if (writes === joinAt) clients[1].session = server.connect('w1');
    for (const c of clients) {
      if (!c.session) continue;
      if (wrnd() < 0.4) wireTake(c);
      if (wrnd() < 0.5) wireFeed(c);
      if (wrnd() < 0.3) toggle(c, Math.floor(wrnd() * 4));
    }
  },
  digest: () => clients.filter((c) => c.session).map((c) => nodesOf(c.model)).join(' | '),
  scratch: () => clients.filter((c) => c.session).map(() => nodesOf(model)).join(' | '),
});
// every client fed all the log so far, every node held (made from its files and the log), then as it was
async function wireIn() {
  for (const c of clients) if (c.session) { wireTake(c); wireFeed(c); }
  await Promise.all(clients.flatMap((c) => NODES.map(([tx, ty]) => c.model.acquire(tx, ty))));
  for (const c of clients) if (c.session) check(c.model.seq === model.seq, `the wire: a client at seq ${c.model.seq}, the host at ${model.seq}`);
}
const wireOut = () => { for (const c of clients) for (const [tx, ty] of NODES) c.model.release(tx, ty); };
// a client that takes another host's log first: its nodes their files, then this host's log whole
function startOver(c) {
  // (what the old session sent and it has not taken yet is gone with that session)
  c.queue.length = 0;
  c.model.take(encodeLog((model.id ^ 1) >>> 0, []));
  c.session = server.connect(`w${2 + anew++}`);
}

// The 1 m meshes as the page's workers keep them (mesher.worker.ts runJob): a mirror of the host's model fed its log;
// each node the host tells of meshed again where the mirror's position of it moved on, in sections from the last job's
// (the worker's memo): its base tile alone, and its foliage tile with the base's cover. Against the node meshed whole
// at that position, compared in canonical form. (Kept up before each look, meshUp: the jobs are async)
globalThis.self ??= globalThis; // (the worker module sets self.onmessage when loaded)
const mesher = await imp('src/mesher.worker.ts'), TR = await imp('src/tile-request.ts');
const { canon: meshCanon, Sum } = await import('./mesh-canon.mjs');
const mctx = { N, W: meta.W, D: meta.D, ...TR.paletteFlags(meta.palette) };
const mirror = nodeModel(dir, N, 4, false, frame);
const tiles = NODES.map(([tx, ty]) => ({ tx, ty, seq: -1, base: new Map(), fol: new Map(), cover: new Map() }));
const due = new Set(NODES.map((_, k) => k));
let fed = 0, meshed = 0, meshDigest = '', meshScratch = '';
const meshJob = (t, foliage, sections, cover) => mesher.runJob(mirror, mctx.innerPal, { type: 'job',
  req: { ...TR.tileRequest(mctx, 1, t.tx, t.ty, foliage, (k) => k), url: undefined, under: undefined },
  tx: t.tx, ty: t.ty, foliage, sections, from: t.seq < 0 ? null : t.seq, coverFrom: t.seq < 0 ? null : t.seq, fields: false, cover });
const put = (map, sec) => { sec?.ids.forEach((k, i) => map.set(k, sec.meshes[i])); };
// (a section's Sum kept with its mesh: only those meshed again are digested again)
const sums = new WeakMap();
const sumOf = (x) => { let v = sums.get(x); if (!v) { meshCanon(x, v = new Sum(), 1); sums.set(x, v); } return v; };
const hash = (meshes) => [...meshes].reduce((a, x) => a.add(sumOf(x)), new Sum()).digest();
async function meshUp() {
  const bytes = model.logAfter(fed);
  if (bytes) mirror.take(bytes);
  fed = model.seq;
  check(mirror.seq === model.seq, `the meshes' mirror at seq ${mirror.seq}, the host at ${model.seq}`);
  for (const k of due) {
    const t = tiles[k];
    if (t.seq === mirror.nodeSeq(t.tx, t.ty)) continue;
    const b = await meshJob(t, false, true, false), f = await meshJob(t, true, true, true);
    put(t.base, b.sec); put(t.fol, f.sec); put(t.cover, f.baseSec);
    t.seq = b.seq;
    meshed++;
  }
  due.clear();
  const kept = [], whole = [];
  for (const t of tiles) {
    const b = await meshJob(t, false, false, false), f = await meshJob(t, true, false, false);
    kept.push(`${t.tx}_${t.ty}@${t.seq} ${hash(t.base.values())} ${hash(t.fol.values())} ${hash(t.cover.values())}`);
    whole.push(`${t.tx}_${t.ty}@${b.seq} ${hash([b.out])} ${hash([f.out])} ${hash([f.base])}`);
  }
  meshDigest = kept.join(' | '); meshScratch = whole.join(' | ');
}
const nodeIndex = (tx, ty) => NODES.findIndex(([x, y]) => x === tx && y === ty);
model.attach({
  name: 'mesh-1m',
  update: (c) => { for (const [tx, ty] of [...c.nodes, ...(c.logged ?? [])]) due.add(nodeIndex(tx, ty)); },
  digest: () => meshDigest,
  scratch: () => meshScratch,
});

// The 2, 4 and 8 m meshes (coarse.ts): each level's one node over the map, its file a downsample of the files written
// here (as scripts/tiles.py: a cell solid at a quarter of its voxels, in the colour of its topmost). Kept up as the
// page's are (stream.ts): meshed again by the mirror (its patches kept) where an edit under it moved its position on.
// Against the node meshed from its file patched cell by cell here, voxel by voxel from the host's columns and files
// (another reading of the rule: what a cell's voxels say, patchCell).
const C = await imp('src/world/coarse.ts'), { decodeTile } = await imp('src/core/tile-data.ts');
const zlib = await import('node:zlib'), fsx = await import('node:fs'), pathx = await import('node:path');
const S2 = N + 2, LEVELS = [2, 4, 8];
// every map column's voxels (64 m), base over foliage, of a model's node columns (get: columns or files); index x + W z
function mapVoxels(get) {
  const out = [];
  for (let ty = 0; ty < D / N; ty++) for (let tx = 0; tx < W / N; tx++) {
    const v = get(tx, ty);
    for (const cols of [v.foliage, v.base]) {
      for (let c = 0, r = 0; c < S2 * S2; c++) {
        const x = tx * N + (c % S2) - 1, z = ty * N + Math.floor(c / S2) - 1, inside = c % S2 >= 1 && c % S2 <= N && c >= S2 && c < S2 * (N + 1);
        for (let k = 0; k < cols.counts[c]; k++, r++) {
          if (!inside) continue;
          const col = out[x + W * z] ??= new Uint16Array(64);
          col.fill(cols.runs[r * 3 + 2], cols.runs[r * 3], cols.runs[r * 3] + cols.runs[r * 3 + 1]);
        }
      }
    }
  }
  for (let i = 0; i < W * D; i++) out[i] ??= new Uint16Array(64);
  return out;
}
const vox = (V, x, z) => (x < 0 || z < 0 || x >= W || z >= D ? null : V[x + W * z]);
const fileVox = mapVoxels((tx, ty) => model.files(tx, ty));
// each level's cells from the files (node 0_0 with its apron): per column its Z cells
const fileCells = {};
for (const s of LEVELS) {
  const cells = fileCells[s] = [], ground = new Uint8Array(S2 * S2);
  for (let Y = -1; Y <= N; Y++) for (let X = -1; X <= N; X++) {
    const col = new Uint16Array(64 / s);
    for (let Z = 0; Z < 64 / s; Z++) {
      let n = 0, top = -1, colour = 0;
      for (let dz = 0; dz < s; dz++) for (let dx = 0; dx < s; dx++) {
        const v = vox(fileVox, X * s + dx, Y * s + dz);
        for (let z = Z * s; v && z < Z * s + s; z++) if (v[z]) { n++; if (z > top) { top = z; colour = v[z]; } }
      }
      if (4 * n >= s ** 3) col[Z] = colour;
    }
    cells.push(col);
    for (let Z = col.length - 1; Z >= 0; Z--) if (col[Z]) { ground[X + 1 + S2 * (Y + 1)] = Z + 1; break; }
  }
  const runsOf = (cols) => { const counts = new Uint16Array(S2 * S2), runs = []; cols.forEach((col, c) => { for (let z = 0; z < col.length;) { if (!col[z]) { z++; continue; } let e = z + 1; while (e < col.length && col[e] === col[z]) e++; runs.push(z, e - z, col[z]); counts[c]++; z = e; } }); return { counts, runs: Uint16Array.from(runs) }; };
  const { counts, runs } = runsOf(cells);
  const f = pathx.join(dir, 'tiles', String(s), '0_0.bin');
  fsx.mkdirSync(pathx.dirname(f), { recursive: true });
  fsx.writeFileSync(f, zlib.gzipSync(tileFile([['cnts', counts], ['grnd', ground], ['runs', runs]])));
  fileCells[s].runsOf = runsOf; fileCells[s].ground = ground;
}
function tileFile(sections) {
  const pad = (n) => n + (-n & 3);
  let size = 8 + 8 * sections.length;
  for (const [, v] of sections) size += pad(v.byteLength);
  const out = new Uint8Array(size), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x32545856, true); dv.setUint32(4, sections.length, true);
  let at = 8 + 8 * sections.length;
  sections.forEach(([tag, v], k) => {
    for (let i = 0; i < 4; i++) out[8 + 8 * k + i] = tag.charCodeAt(i);
    dv.setUint32(8 + 8 * k + 4, v.byteLength, true);
    out.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), at);
    at += pad(v.byteLength);
  });
  return out;
}
// level s's node patched voxel by voxel: its columns (the file's where no cell changed)
function bruteCoarse(s, nowVox) {
  const cells = fileCells[s].map((col, i) => {
    const X = (i % S2) - 1, Y = Math.floor(i / S2) - 1, out = col.slice();
    for (let Z = 0; Z < col.length; Z++) {
      let b = 0, rem = 0, add = 0, topZ = -1, topAdd = 0, topNow = -1;
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) {
        const was = vox(fileVox, X * s + dx, Y * s + dy), is = vox(nowVox, X * s + dx, Y * s + dy);
        if (!was) continue;
        for (let z = Z * s; z < Z * s + s; z++) {
          if (was[z]) { b++; if (!is[z]) rem++; }
          if (is[z]) { if (!was[z]) { add++; if (z > topZ) { topZ = z; topAdd = is[z]; } } topNow = Math.max(topNow, z); }
        }
      }
      if (rem || add) out[Z] = C.patchCell(col[Z], s, b, rem, add, topAdd, topZ >= 0 && topZ === topNow ? 1 : 0);
    }
    return out;
  });
  const { counts, runs } = fileCells[s].runsOf(cells);
  return { counts, runs, ground: fileCells[s].ground, planes: null, bld: null, rooms: null, caps: null, roofCaps: null, fields: null, extra: new Map() };
}
const coarseReq = (s) => ({ type: 'job', req: { ...TR.tileRequest(mctx, s, 0, 0, false, (k) => k), url: undefined, under: undefined },
  tx: 0, ty: 0, foliage: false, sections: false, from: null, coverFrom: null, fields: false, cover: false });
const coarse = LEVELS.map((s) => ({ s, seq: -1, mesh: null, due: true, digest: '', scratch: '' }));
let coarseMeshed = 0;
async function coarseUp() {
  const nowVox = mapVoxels((tx, ty) => model.columns(tx, ty));
  for (const c of coarse) {
    if (c.due && c.seq !== mirror.coarseSeq(c.s, 0, 0)) {
      const r = await mesher.runJob(mirror, mctx.innerPal, coarseReq(c.s));
      c.seq = r.seq; c.mesh = r.out; coarseMeshed++;
    }
    c.due = false;
    const file = bruteCoarse(c.s, nowVox), r = await mesher.runJob({ coarse: async () => ({ file, seq: model.coarseSeq(c.s, 0, 0) }) }, mctx.innerPal, coarseReq(c.s));
    c.digest = `${c.seq} ${hash([c.mesh])}`; c.scratch = `${r.seq} ${hash([r.out])}`;
  }
}
for (const c of coarse) {
  model.attach({
    name: `coarse-${c.s}`,
    update: (ch) => {
      for (const [tx, ty] of [...ch.nodes, ...(ch.logged ?? [])]) {
        const [x0, y0, x1, y1] = C.coarseOver(N, c.s, tx, ty);
        if (x0 <= 0 && 0 <= x1 && y0 <= 0 && 0 <= y1) c.due = true;
      }
    },
    digest: () => c.digest,
    scratch: () => c.scratch,
  });
}

let checks = 0, crossed = 0, replayed = 0;
const views = new Set();
function oracle(when) {
  for (const v of model.views) {
    views.add(v.name);
    const a = v.digest(), b = v.scratch();
    checks++;
    check(a === b, `${when}: view ${v.name} kept up ${a}, built anew ${b}`);
  }
}

// the query (the host's ground) against the terrain's chunks and the craft's columns, on a grid round the points
function cross(when) {
  for (const s of spots) for (let dz = -30; dz <= 30; dz += 3) for (let dx = -30; dx <= 30; dx += 3) {
    const x = s.x + dx + 0.5, z = s.z + dz + 0.5;
    const q = ground.support(x, z, 400), t = terrain.groundAt(x, z, 400);
    crossed++;
    // (the query stands on water's top, the terrain's bodies float in it)
    if (q !== null && t !== null && terrain.waterAt(x, z) < 0) check(Math.abs(q - t) < 1e-3, `${when}: support at ${x}, ${z}: query ${q}, terrain ${t}`);
    const g = ground.groundAt(x, z), c = craft.voxelGround(x, z);
    if (g !== null && c !== null) check(Math.abs(Math.floor(g) - c) < 1e-3 || Math.abs(g - c) < 1e-3, `${when}: ground at ${x}, ${z}: query ${g}, craft ${c}`);
  }
}

// every metre of every way: as the view has it, the walk's rule asked of the query (outside the edits' boxes:
// carried, as the base is). loaded: every metre carried. The metres not carried counted by verdict
const { at: pathAt, pt } = await imp('src/sim/path.ts'), { laneOffset } = await imp('src/sim/road-net.ts'), { opRegion } = await imp('src/world/node-edit.ts');
const T0 = server.sim.traffic, wayMetres = [];
T0.roads.forEach((e, i) => { for (let k = 0; k < e.lanes; k++) wayMetres.push([e, ways.laneLine(i, k), laneOffset(e, k)]); });
T0.peds.forEach((e, i) => WAYS.PED_OFFS.forEach((o) => wayMetres.push([e, ways.pedLineAt(i, o), o])));
const unbroken = new Map(), wayCounts = [0, 0, 0];
let wayed = 0;
function waysCross(when) {
  const P = pt(), n = [0, 0, 0];
  const edited = (x, z) => (model.ops(Math.floor(x / N), Math.floor(z / N)) ?? []).some((op) => { const r = opRegion(frame, op); return x >= r[0] && x < r[2] && z >= r[1] && z < r[3]; });
  for (const [e, l, off] of wayMetres) for (let s = 0; s <= Math.floor(e.L); s++) {
    pathAt(e, s, off, P);
    const want = edited(Math.floor(P.x), Math.floor(P.y)) ? WAYS.wayAt(ground, P.x, P.y, P.z) : WAYS.CARRIED, got = ways.at(l, s);
    n[got]++; wayed++;
    if (when === 'loaded') unbroken.set(l, (unbroken.get(l) ?? true) && want === WAYS.CARRIED);
    check(got === want, `${when}: way line ${l} at ${s} m (${P.x.toFixed(1)}, ${P.y.toFixed(1)}, ${P.z.toFixed(1)}): view ${got}, the rule ${want}`);
  }
  for (let k = 0; k < 3; k++) wayCounts[k] += n[k];
  if (verbose) console.log(`  ${when}: ways ${n[0]} m carried, ${n[1]} over a gap, ${n[2]} blocked`);
}

// each edited node's columns against its files (a fresh model's) with its ops applied again
const files = nodeModel(dir, N, 9);
async function replay(when) {
  for (const [tx, ty, node] of [...model.editedNodes()]) {
    const v = await files.acquire(tx, ty), again = WE.editNodeOps(frame, tx, ty, v, node.ops ?? [], []);
    files.release(tx, ty);
    replayed++;
    const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);
    check(same(again.base.runs, node.base.runs) && same(again.base.counts, node.base.counts) && same(again.base.ground, node.base.ground)
      && same(again.foliage?.runs ?? v.foliage.runs, node.foliage?.runs ?? v.foliage.runs), `${when}: node ${tx}_${ty} replayed from its files and ops`);
  }
}

async function after(when) {
  await wireIn();
  await meshUp();
  await coarseUp();
  oracle(when);
  await buildTerrain();
  await buildCraft();
  await search();
  oracle(`${when}, searched again`);
  wireOut();
  cross(when);
  waysCross(when);
  await replay(when);
}

await after('loaded');
for (let batch = 0; batch < 6; batch++) {
  const ops = [];
  for (let k = 0; k < 6; k++) { const p = at(); ops.push(WE.crater(p.x, p.y, p.z, 1 + Math.floor(rnd() * 12) / 4)); }
  // (craters on the wall and the deck's posts too, so pieces come free)
  ops.push(WE.crater(101, 6, 60 + rnd() * 100, 3), WE.crater(151, 6, 121, 2.5));
  // (and in a crown)
  const [tx0, tz0] = trees[batch % trees.length];
  ops.push(WE.crater(tx0 + rnd() * 4 - 2, 14, tz0 + rnd() * 4 - 2, 2));
  // (and on the ways: a road's lanes, the deck's road, a footway)
  { const x = 20 + rnd() * 200; ops.push(WE.crater(x, groundAt(Math.floor(x), 16), 16 + rnd() * 4, 2.5)); }
  ops.push(WE.crater(158 + rnd() * 24, 11.5, 135, 2), WE.crater(40, groundAt(40, 50), 30 + rnd() * 120, 2));
  for (let k = 0; k < 3; k++) ops.push(block(at(), 2 + Math.floor(rnd() * 4), 2 + Math.floor(rnd() * 4), 1 + Math.floor(rnd() * 3), 4));
  // a block across a node's edge
  ops.push(block({ x: N - 2, z: 60 + Math.floor(rnd() * 100), y: 6 }, 4, 3, 2, 3));
  for (const op of ops) await WE.apply(op);
  // what they cut free: taken out, and set down where it lands
  const { falls } = WE.freed(ops.filter((o) => o.colour === 0));
  for (const f of falls) { await WE.apply(f.cut); if (f.land) await WE.apply(f.land); }
  if (batch === 2) WE.drop(0, 1);
  if (batch === 3) startOver(clients[0]);
  if (batch === 4) WE.dropAll();
  await after(`batch ${batch}${batch === 2 ? ' (a node dropped)' : batch === 4 ? ' (all dropped)' : ''}`);
}

// the log through its encoding: every entry as it is, its tick too
const back = decodeLog(encodeLog(model.id, model.log));
// (an op's form: as its own encoding gives it back, its defaults filled)
const canon = (E) => JSON.stringify(E.map((e) => ({ ...e, ops: e.ops && decodeOps(encodeOps(e.ops)) })));
check(back.length === 1 && back[0].host === model.id && canon(back[0].entries) === canon(model.log), 'the log through its encoding as it was');
check(clients[1].session !== null, `the second client joined (at write ${joinAt} of ${writes})`);
const sent = clients.reduce((n, c) => n + c.bytes, 0), firsts = clients[1].first;

check([...unbroken.values()].every(Boolean) && unbroken.size === wayMetres.length, `the ways as built: all ${unbroken.size} lines carried every metre`);
check(wayCounts[1] > 0 && wayCounts[2] > 0, `the edits broke the ways: ${wayCounts[1]} metres over a gap, ${wayCounts[2]} blocked over the states`);
const deaf = ['the trains', 'far cars (core/world.ts heights off the files)'];
terrain.dispose(); craft.release(); server.dispose();
const ms = performance.now() - t0;
if (verbose || bad.length) console.log(`  log ${model.log.length} entries; views ${[...views].join(', ')}`);
console.log(`  ${deaf.join('; ')}: do not hear of the edits`);
if (!check(views.size >= 10, `the views attached: ${[...views].join(', ')}`) || bad.length) {
  console.log(`FAIL world-oracle: ${bad.length} failures`);
  process.exit(1);
}
console.log(`PASS world-oracle: ${views.size} views (${[...views].join(', ')}) equal to themselves built anew, ${checks} digests over 7 states; ${crossed} points across query, terrain and craft; ${wayed} way metres against the rule (${wayCounts[1]} over a gap, ${wayCounts[2]} blocked); ${replayed} nodes replayed; ${meshed} 1 m nodes meshed again in sections, ${coarseMeshed} coarse; the wire: ${writes} writes, ${sent} B to 2 clients, one joining at write ${joinAt} sent ${firsts} B (${(ms / 1000).toFixed(1)} s)`);
process.exit(0);
