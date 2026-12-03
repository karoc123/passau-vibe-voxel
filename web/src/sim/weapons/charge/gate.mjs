// The demolition charge's gate, on a synthetic world through a real host (host/node.ts nodeHost): a house (walls 1 m
// thick, a roof) on flat ground. A charge found (walked over) is set on the house's wall by fire and stays there (a page draws it)
// until fire again sets it off: a blast whose crater of 4 m opens the wall, a doorway and more through it, the wall
// 5 m along as it was; the charge is gone from the slot. A charge set and then swapped for a grenade lying there
// comes off the wall and lies before it.
// usage (in web/): node src/sim/weapons/charge/gate.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';

const { nodeHost, worldEdits } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
// (m: enough to open a house's wall, the owner's)
const CHARGE_CRATER = 4;
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');

// the house: x 60..72, z 58..70, walls 1 m thick and 6 m high, a roof 1 m thick on them
const G = 5, X0 = 60, X1 = 72, Z0 = 58, Z1 = 70, H = 6;
const { dir, data } = await synthData({ size: [128, 128], ground: () => G, surface: () => 'road',
  boxes: [
    { x0: X0, x1: X0 + 1, z0: Z0, z1: Z1, y0: G, y1: G + H, mat: 'wall' }, { x0: X1 - 1, x1: X1, z0: Z0, z1: Z1, y0: G, y1: G + H, mat: 'wall' },
    { x0: X0, x1: X1, z0: Z0, z1: Z0 + 1, y0: G, y1: G + H, mat: 'wall' }, { x0: X0, x1: X1, z0: Z1 - 1, z1: Z1, y0: G, y1: G + H, mat: 'wall' },
    { x0: X0, x1: X1, z0: Z0, z1: Z1, y0: G + H, y1: G + H + 1, mat: 'roof' },
  ] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, interest: 150 }, data);
host.trackEdits();
const N = data.meta.tiles.N, live = worldEdits.liveEdits, sim = host.sim;
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), players = [];
const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
const add = (name, x, z) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: G, z, h: Math.PI / 2, moving: false } } });
  players.push({ c, link });
  return c;
};
const scene = new THREE.Scene();
let view = null;
const tick = async (n = 1) => {
  for (let i = 0; i < n; i++) {
    for (const p of players) p.c.update(STEP);
    host.update(STEP);
    for (const p of players) p.link.deliver();
    view?.update(STEP, [], new THREE.Vector3(), false);
    await new Promise((r) => setImmediate(r));
  }
};
const shown = (name) => { let n = 0; scene.traverse((o) => { if (o.name === name && o.visible) n++; }); return n; };
// (whether a cell of the host's world is solid: its live edit, else the synthetic world)
const solid = (x, y, z) => y < G || (y < G + H + 1 && x >= X0 && x < X1 && z >= Z0 && z < Z1 && (y >= G + H || x === X0 || x === X1 - 1 || z === Z0 || z === Z1 - 1));
const cell = (x, y, z) => {
  const tx = Math.floor(x / N), ty = Math.floor(z / N), n = live.get(tx, ty);
  if (!n) return solid(x, y, z);
  const S = N + 2, c = x - tx * N + 1 + S * (z - ty * N + 1), { counts, runs } = n.base;
  let k = 0;
  for (let i = 0; i < c; i++) k += counts[i];
  for (let j = 0; j < counts[c]; j++) { const r = 3 * (k + j); if (y >= runs[r] && y < runs[r] + runs[r + 1]) return true; }
  return false;
};
const fire = (c) => c.send({ kind: 'fire', slot: 3, h: Math.PI / 2, pitch: 0 });

try {
  // A and C 1.5 m before the house's west wall, facing it; an observer's page
  const A = add('a', X0 - 1.5, 64), C = add('c', X0 - 1.5, 58.5), O = add('observer', 40, 64);
  view = new WeaponsView(scene, O);
  await tick(8);
  sim.loot.drop('charge', X0 - 1.5, G, 64);
  await tick(3);
  check(A.kit()?.held[2] === 'charge', `a charge walked over is taken into the flare's slot (${A.kit()?.held[2]})`);

  // set on the wall; it stays there, drawn, till fire again
  let t = sim.tick;
  fire(A);
  await tick(Math.ceil(3 / STEP));
  const set = A.eventsSince(t).find((e) => e.kind === 'launch' && e.weapon === 'charge');
  check(set && Math.abs(set.at.x - X0) < 0.05 && !A.eventsSince(t).some((e) => e.kind === 'blast') && shown('charge-set') === 1 && A.kit()?.held[2] === 'charge',
    `fired, it is set on the wall's face (x ${set?.at.x.toFixed(2)}) and stays there, drawn on another page, 3 s without going off`);

  t = sim.tick;
  fire(A);
  let blast = null;
  for (let i = 0; i < 10 && !blast; i++) { await tick(); blast = A.eventsSince(t).find((e) => e.kind === 'blast' && e.weapon === 'charge'); }
  check(blast && blast.r === CHARGE_CRATER && Math.hypot(blast.at.x - set.at.x, blast.at.y - set.at.y, blast.at.z - set.at.z) < 1e-6 && A.kit()?.held[2] === null && shown('charge-set') === 0,
    `fire again sets it off where it was set, a blast of ${blast?.r} m; it is gone from the slot and the wall`);

  // the crater: the wall within 4 m of the charge's cell air, a doorway (2 m wide, 2.5 m high) through it, the wall 5 m along as it was
  for (let i = 0; i < 100 && !live.size; i++) await tick();
  await tick(5);
  const cx = Math.floor(blast.at.x), cy = Math.floor(blast.at.y), cz = Math.floor(blast.at.z);
  let inWall = 0, left = 0;
  for (let y = G; y < G + H; y++) for (let z = Z0 + 1; z < Z1 - 1; z++) {
    if (Math.hypot(0, y - cy, z - cz) <= CHARGE_CRATER) { inWall++; if (cell(X0, y, z)) left++; }
  }
  let door = 0;
  for (let y = G; y < G + 2.5; y++) for (let z = 63; z <= 64; z++) if (!cell(X0, y, z)) door++;
  const along = [cz - 5, cz + 5].every((z) => cell(X0, cy, z)) && cx === X0;
  check(inWall > 30 && left === 0 && door === 6 && along,
    `a crater of ${CHARGE_CRATER} m opens the house's wall: ${inWall} cells of it made air, a doorway 2 m wide and 2.5 m high through it, the wall 5 m along as it was`);

  // a charge set and then swapped for a grenade lying there: off the wall, lying before it
  sim.loot.drop('charge', X0 - 1.5, G, 58.5);
  await tick(3);
  fire(C);
  await tick(3);
  sim.loot.drop('grenade', X0 - 1.2, G, 58.5);
  await tick(2);
  t = sim.tick;
  const setC = shown('charge-set');
  C.send({ kind: 'take' });
  await tick(3);
  const lies = [...sim.loot.near(X0 - 0.5, 58.5, 1.5)].find((s) => s.item === 'charge');
  check(setC === 1 && C.kit()?.held[2] === 'grenade' && lies && lies.x < X0 && Math.abs(lies.y - G) < 0.1 && shown('charge-set') === 0 && !C.eventsSince(t).some((e) => e.kind === 'blast'),
    `a charge set, swapped for a grenade, comes off the wall unexploded and lies before it (${lies?.x.toFixed(2)}, ${lies?.y.toFixed(2)})`);
} finally { host.dispose(); }
if (fail.length) process.exit(1);
