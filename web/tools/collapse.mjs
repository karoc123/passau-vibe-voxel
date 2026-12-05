// A piece of the world cut free falls and lands as the same voxels, on a synthetic world (flat ground; a road bridge
// on three piers; a footbridge one voxel wide between two towers; a bridge over a basin of water) through a real host
// in Node (host/node.ts nodeHost, its road physics loaded), the launcher's craters handed to it as its grenades'
// blasts are (WorldSim.takeDamage):
//   a span cut at one end stays (the other still holds it);
//   cut at both ends, its middle falls: an event the players are sent, the voxels gone from the deck's height and,
//   a fall later, on the ground below, voxel for voxel the ones that fell; what stood on it (a parked car, an NPC, a
//   player on foot) ends on top of it, an NPC under it is dead;
//   a crumb left between two craters is gone without a fall; a piece over deep water sinks and is not put down;
//   a player joining afterwards, sent the world's log, ends with the host's columns; what the piece cost on the wire.
// usage (in web/): node tools/collapse.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 14');

const { nodeHost, nodeModel } = await imp('src/host/node.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { frameOf, mapToGrid, cellToAbsZ } = await imp('src/core/layers.ts');
const { encodeLog } = await imp('src/world/log-wire.ts');
const { PIECE_G, CRUMB } = await imp('src/core/support.ts');
const { Foot } = await imp('src/nav/foot.ts');
const { MoveKeys } = await imp('src/nav/move-keys.ts');
const { Glide } = await imp('src/nav/glide.ts');
const { FallingPieces } = await imp('src/view/pieces.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
// the ground, the road bridge's top (a road voxel on a concrete one), its middle's z; the two cuts through its west span
const G = 5, DECK = 17, MID = 128, CUT_A = 40, CUT_B = 110;
const boxes = [
  { x0: 20, x1: 236, z0: 118, z1: 138, y0: DECK - 2, y1: DECK - 1, mat: 'deck' },
  { x0: 20, x1: 236, z0: 118, z1: 138, y0: DECK - 1, y1: DECK, mat: 'road' },
  ...[[20, 24], [124, 132], [232, 236]].map(([x0, x1]) => ({ x0, x1, z0: 118, z1: 138, y0: G, y1: DECK - 2, mat: 'wall' })),
  // the footbridge between its towers
  { x0: 100, x1: 140, z0: 60, z1: 61, y0: 15, y1: 16, mat: 'deck' },
  { x0: 96, x1: 100, z0: 58, z1: 63, y0: G, y1: 16, mat: 'wall' }, { x0: 140, x1: 144, z0: 58, z1: 63, y0: G, y1: 16, mat: 'wall' },
  // the basin (its bed at 1 m, water up to the ground's height) and the bridge over it, on the banks
  { x0: 60, x1: 200, z0: 190, z1: 230, y0: 1, y1: G, mat: 'water' },
  { x0: 50, x1: 210, z0: 205, z1: 211, y0: 11, y1: 13, mat: 'deck' },
  { x0: 50, x1: 56, z0: 205, z1: 211, y0: G, y1: 11, mat: 'wall' }, { x0: 204, x1: 210, z0: 205, z1: 211, y0: G, y1: 11, mat: 'wall' },
];
const wet = (x, z) => x >= 60 && x < 200 && z >= 190 && z < 230;
const { dir, data } = await synthData({ size: [256, 256], ground: (x, z) => (wet(x, z) ? 1 : G), surface: () => 'earth', boxes });
const server = nodeHost(dir, { world: 'tiles', stands: false, spawners: [], physics: { bodies: true }, interest: 400 }, data);
server.trackEdits();
const sim = server.sim, N = data.meta.tiles.N, frame = frameOf(data.meta);

const players = [];
const player = (name) => {
  const s = server.connect(name), link = sessionLink(s), got = { events: [], logs: [] };
  link.onSnapshot = (snap) => { got.events.push(...snap.events); if (snap.log) got.logs.push(snap.log); };
  s.send({ kind: 'view', view: { focus: { x: 128, z: 128 } } });
  players.push({ s, link });
  return Object.assign(s, { got });
};
let draw = null;
const tick = async () => {
  server.update(STEP);
  for (const p of players) p.link.deliver();
  draw?.();
  await new Promise((r) => setImmediate(r));
};
const run = async (s, each = () => {}) => { for (let i = 0; i < s / STEP; i++) { await tick(); each(); } };

// column (x, z) of the host's world as it is now: its runs "z0+len:id", bottom up; over: only those from that height
const column = (x, z, over = 0) => {
  const tx = Math.floor(x / N), ty = Math.floor(z / N), c = server.model.columns(tx, ty).base, at = x - tx * N + 1 + (N + 2) * (z - ty * N + 1);
  let k = 0;
  for (let i = 0; i < at; i++) k += c.counts[i];
  const out = [];
  for (let i = 0; i < c.counts[at]; i++, k++) if (c.runs[k * 3] >= over) out.push(`${c.runs[k * 3] - over}+${c.runs[k * 3 + 1]}:${c.runs[k * 3 + 2]}`);
  return out.join(' ');
};
const columns = (x0, x1, z0, z1, over) => { const out = []; for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) out.push(column(x, z, over)); return out; };

const watcher = player('watcher');
// a page's world model fed a player's log, every node of the world held (made from its files and the log)
const ALL = []; for (let ty = 0; ty * N < 256; ty++) for (let tx = 0; tx * N < 256; tx++) ALL.push([tx, ty]);
const mirror = async () => { const m = nodeModel(dir, N, 9, false, frame); await m.hold(ALL); return m; };
const feed = (m, p) => { for (const l of p.got.logs.splice(0)) m.take(l); };
// the watcher's page: its world model, and the pieces drawn from it
const seen = await mirror(), page = { tick: 0, model: seen, eventsSince: (tick) => watcher.got.events.filter((e) => e.tick > tick) };
const drawn = new FallingPieces(page, frame, data.meta.palette), boxesDrawn = () => drawn.group.children.reduce((n, m) => n + m.count, 0);
draw = () => {
  feed(seen, watcher);
  page.tick = sim.tick;
  drawn.update(STEP);
};
await run(0.2);
await sim.loadPhysics({ x: 128, z: 128 });

// the launcher's craters (r 3 m) at map points, handed to the host as its blasts' are; a cut: a row of them across
const take = sim.takeDamage.bind(sim), craters = [];
sim.takeDamage = () => [...take(), ...craters.splice(0, 40)];
const crater = (x, y, z) => {
  const [col, row] = mapToGrid(frame, Math.floor(x), Math.floor(z));
  craters.push({ player: watcher.player, op: { kind: 'sphere', col, row, z: cellToAbsZ(frame, y), r: 3, colour: 0 } });
};
const cut = async (x, y, z0, z1) => { for (let z = z0 + 1; z < z1; z += 3) crater(x, y, z); while (craters.length) await tick(); await run(0.2, walk); };
const falls = () => watcher.got.events.filter((e) => e.kind === 'fall');

// on the span's middle: a parked car, an NPC, a player on foot; under it, on the ground: an NPC
const X = 75, parked = sim.traffic.parkAgain({ len: 4.6, bus: false, col: '#888888' }, { x: X - 10, y: DECK, z: MID, h: Math.PI / 2, pitch: 0, roll: 0 }, 9001);
const rider = sim.addNpc({ x: X, y: DECK, z: MID }), under = sim.addNpc({ x: X + 10, y: G, z: MID });
const walker = player('walker'), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
const foot = new Foot(camera, { target: new THREE.Vector3() }, new MoveKeys(), new Glide(camera), () => sim.ground, () => []);
foot.pos.set(X + 5, DECK, MID);
foot.feet = DECK;
walker.send({ kind: 'request', request: { kind: 'walk', pose: { x: X + 5, y: DECK, z: MID, h: 0, moving: false } } });
function walk() {
  foot.updateWalk(STEP, null);
  walker.send({ kind: 'seatInput', role: 'walker', input: { x: foot.pos.x, y: foot.feet, z: foot.pos.z, h: foot.yaw, moving: false } });
}
const on = [['the parked car', () => parked.detachedPose.y], ['the NPC', () => sim.npcs.all.get(rider)?.pose.y ?? NaN], ['the player on foot', () => sim.players.get(walker.player)?.walk?.pose.y ?? NaN]];
await run(2, walk);
check(on.every(([, y]) => Math.abs(y() - DECK) < 0.3), `a car, an NPC and a player stand on the span at ${DECK} m (${on.map(([w, y]) => `${w} ${y().toFixed(2)}`).join(', ')})`);

// cut at one end: the rest of the span hangs on the middle pier
const whole = columns(CUT_A + 4, CUT_B - 3, 118, 138, DECK - 2);
await cut(CUT_A, DECK - 1, 118, 138);
await run(1, walk);
check(column(CUT_A, MID, G) === '' && falls().length === 0 && columns(CUT_A + 4, CUT_B - 3, 118, 138, DECK - 2).join() === whole.join() && on.every(([, y]) => Math.abs(y() - DECK) < 0.3),
  `cut through at x ${CUT_A}, the span stays: held by the pier at its other end (${falls().length} falls, the things on it at ${on.map(([, y]) => y().toFixed(2)).join(', ')})`);

// cut at the other end too: the middle falls
const visited = sim.cut.visited;
await cut(CUT_B, DECK - 1, 118, 138);
const [f] = falls(), drop = DECK - 2 - G, t = Math.sqrt(2 * drop / PIECE_G);
check(falls().length === 1 && f.drop === drop && !f.sinks && Math.abs(f.at.x - (CUT_A + CUT_B) / 2) < 3 && Math.abs(f.at.z - MID) < 1,
  `cut at x ${CUT_B} too, the middle falls: the players are told one piece from (${f?.at.x}, ${f?.at.y}, ${f?.at.z}) falls ${f?.drop} m (${drop} to the ground)`);
check(columns(CUT_A + 4, CUT_B - 3, 118, 138, G).every((c) => c === ''), 'its voxels are out of the world at once: nothing over the ground between the cuts');
const t0 = sim.tick, mesh = drawn.group.children[0], rows = (ops) => ops.find((op) => op.kind === 'spans')?.rows.length / 6;
const y0 = mesh?.position.y;
await run(0.5, walk);
check(drawn.count === 1 && y0 > -0.5 && Math.abs(mesh.position.y + 0.5 * PIECE_G * 0.7 ** 2) < 1 && mesh.count === rows(seen.edited(0, 0)?.ops ?? []),
  `the page draws it falling from the op that took it out: ${mesh?.count} boxes, ${(-y0).toFixed(2)} m down at first, ${(-mesh?.position.y).toFixed(2)} m after 0.7 s`);
const lands = () => column(X, MID, G) !== '';
while (!lands() && (sim.tick - t0) * STEP < 5) { await tick(); walk(); }
const took = (sim.tick - t0 + 0.2 / STEP) * STEP, down = -mesh.position.y;
await run(0.5, walk);
check(Math.abs(down - drop) < 0.01 && drawn.count === 0 && boxesDrawn() === 0, `drawn ${down.toFixed(2)} m down when its voxels are put there, and no more half a second later`);
const landed = columns(CUT_A + 4, CUT_B - 3, 118, 138, G);
check(lands() && Math.abs(took - t) < 0.2 && landed.join() === whole.join(),
  `${took.toFixed(2)} s later (a fall of ${drop} m at ${PIECE_G} m/s^2: ${t.toFixed(2)} s) it lies on the ground, voxel for voxel what fell (${landed.filter((c, i) => c !== whole[i]).length} of ${whole.length} columns differ; one: "${landed[0]}")`);
await run(4, walk);
const top = G + 2;
check(on.every(([, y]) => Math.abs(y() - top) < 0.3), `what stood on it lies on it, at ${top} m: ${on.map(([w, y]) => `${w} ${y().toFixed(2)}`).join(', ')}`);
check(sim.npcs.all.get(under)?.dead != null || !sim.npcs.all.has(under), 'the NPC under it is dead');
check(sim.npcs.all.get(rider)?.dead === null, 'the NPC that rode it down is not');
console.log(`  the search: ${sim.cut.visited - visited} column segments for the second cut's ${Math.ceil(20 / 3)} craters`);

// a crumb: two craters 8 m apart leave one voxel of the footbridge between them
const before = { falls: sim.cut.falls, crumbs: sim.cut.crumbs };
crater(110, 15, 60); crater(118, 15, 60);
while (craters.length) await tick();
await run(0.5, walk);
check(column(114, 60, G) === '' && sim.cut.crumbs === before.crumbs + 1 && sim.cut.falls === before.falls && falls().length === 1 && column(125, 60, G) !== '',
  `a crumb (under ${CRUMB} voxels) left between two craters is gone with them, no fall (the footbridge beyond still there: "${column(125, 60, G)}")`);

// over deep water: the piece sinks
const bed = columns(100, 160, 205, 211, 0);
await cut(80, 12, 205, 211);
await cut(180, 12, 205, 211);
const sunk = falls()[1];
await run(3, walk);
check(falls().length === 2 && sunk.sinks && sunk.drop === 10 && columns(100, 160, 205, 211, 0).every((c, i) => c === bed[i].split(' ').slice(0, 2).join(' ')),
  `a piece cut over 4 m of water sinks (falls ${sunk?.drop} m to the bed, told as sinking) and is not put down: the columns there are bed and water ("${column(130, 207)}")`);

// a late joiner is sent the world's log and ends with the host's columns
const late = player('late'), lateModel = await mirror();
await run(0.5, walk);
feed(lateModel, late);
const bytes8 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
let same = 0, nodes = 0;
for (const [tx, ty] of ALL) {
  if (!server.model.logged(tx, ty)) continue;
  nodes++;
  const mine = lateModel.edited(tx, ty), host = server.model.columns(tx, ty);
  if (mine && bytes8(mine.base.runs).equals(bytes8(host.base.runs)) && mine.base.ground.join() === host.base.ground.join()) same++;
}
check(nodes > 0 && same === nodes, `a player joining afterwards makes the host's columns from the log it is sent (${same} of ${nodes} nodes the same)`);
// (the piece's entries: its spans ops out and down, each entry as it crosses in the log)
const pieceOf = (op) => op.kind === 'spans' && op.col === f.col && op.row === f.row;
const piece = server.model.log.filter((e) => e.ops?.some(pieceOf)), spans = piece.flatMap((e) => e.ops.filter(pieceOf));
const bytes = JSON.stringify(f).length + encodeLog(server.model.id, piece).length;
check(spans.length >= 2 && bytes < 6000, `the piece (${spans[0]?.rows.reduce((n, v, i, R) => (i % 6 === 3 ? n + v * R[i + 1] : n), 0)} voxels in ${spans[0]?.rows.length / 6} rows) on the wire: its event (JSON) and its ${spans.length} ops (out, and down; one per node touched) in the log, ${bytes} bytes`);

server.dispose();
if (fail.length) { console.log(`FAIL ${fail.length}`); process.exit(1); }
