// The hand grenade's gate, on a synthetic world through a real host (host/node.ts nodeHost): the flare's slot holds
// one thing: a player who starts with nothing takes a flare walked over, and E at a grenade, a charge or a flare lying
// there swaps it for the one in the slot, that one put down where they stand to be taken again. A grenade found is
// thrown at a wall: it bounces off it, goes off 3 s after the throw on the street before it, harms a player beside it,
// leaves a small crater of 2 m (the street beyond as it was) and is gone from the slot; a page draws it flying, lying and
// going off.
// usage (in web/): node src/sim/weapons/grenade/gate.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 8');

const { nodeHost, worldEdits } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { GRENADE_FUSE } = await imp('src/sim/weapons/grenade/grenade.ts');
// (m: the small crater the owner asked for)
const GRENADE_CRATER = 2;
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');

const G = 5, WALL = 60;
const { dir, data } = await synthData({ size: [128, 128], ground: () => G, surface: () => 'road',
  boxes: [{ x0: WALL, x1: WALL + 1, z0: 0, z1: 128, y0: G, y1: G + 12, mat: 'wall' }] });
const solid = (x, y, z) => y < G || (x >= WALL && x < WALL + 1 && y < G + 12);
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, interest: 150 }, data);
host.trackEdits();
const N = data.meta.tiles.N, live = worldEdits.liveEdits, sim = host.sim;
const traffic = () => ({ roads: [], peds: [], ctrls: [] }), players = [];
const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
const add = (name, x, z) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: G, z, h: 0, moving: false } } });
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
// (a cell of the host's world: its live edit, else the synthetic world)
const cell = (x, y, z) => {
  const tx = Math.floor(x / N), ty = Math.floor(z / N), n = live.get(tx, ty);
  if (!n) return solid(x, y, z);
  const S = N + 2, c = x - tx * N + 1 + S * (z - ty * N + 1), { counts, runs } = n.base;
  let k = 0;
  for (let i = 0; i < c; i++) k += counts[i];
  for (let j = 0; j < counts[c]; j++) { const r = 3 * (k + j); if (y >= runs[r] && y < runs[r] + runs[r + 1]) return true; }
  return false;
};

try {
  const A = add('a', 40, 64), B = add('b', 54, 66), O = add('observer', 30, 70);
  view = new WeaponsView(scene, O);
  await tick(8);
  const slot = () => A.kit()?.held[2] ?? null;
  const lying = (item) => A.pickups().filter(([, it, x, , z]) => it === item && Math.hypot(x / 100 - 40, z / 100 - 64) < 1.5).length;

  // the flare's slot: one thing; E swaps what lies there for it, the old one put down to be taken again
  const was = slot();
  sim.loot.drop('flare', 40, G, 64);
  await tick(3);
  const first = slot();
  const order = [];
  for (const item of ['grenade', 'charge', 'flare', 'grenade']) {
    sim.loot.drop(item, 40.5, G, 64);
    await tick(3);
    const before = slot(), notTaken = before !== item;
    A.send({ kind: 'take' });
    await tick(3);
    order.push(`${before}->${slot()}`);
    if (!(notTaken && slot() === item && lying(before) === 1 && lying(item) === 0)) order.push('(wrong)');
    // (what was put down taken away again, for the next)
    for (const s of [...sim.loot.near(40, 64, 3)]) sim.loot.take(s.id);
    await tick(2);
  }
  check(was === null && first === 'flare', `a new player has nothing in the flare's slot (${was}) and takes a flare walked over (${first})`);
  check(!order.includes('(wrong)'), `E swaps a grenade, a charge or a flare lying there for the one in the slot, that one put down there (${order.join(', ')})`);

  // thrown at the wall 20 m off: it bounces off it and goes off on the street before it after its fuse
  const hb = sim.lives.hp('player:b') ?? 100;
  const t = sim.tick;
  A.send({ kind: 'fire', slot: 3, h: Math.PI / 2, pitch: 0.6 });
  let blast = null, flying = 0, resting = 0;
  for (let i = 0; i < (GRENADE_FUSE + 1) / STEP && !blast; i++) {
    await tick();
    flying = Math.max(flying, shown('hand-grenade'));
    blast = A.eventsSince(t).find((e) => e.kind === 'blast' && e.weapon === 'grenade');
    if (!blast && O.eventsSince(t).some((e) => e.kind === 'launch' && e.bounce && !e.v.x && !e.v.y && !e.v.z)) resting = Math.max(resting, shown('hand-grenade'));
  }
  const evs = A.eventsSince(t), launch = evs.find((e) => e.kind === 'launch' && !e.bounce), bounces = evs.filter((e) => e.kind === 'launch' && e.bounce);
  const fuse = blast && launch ? (blast.tick - launch.tick) * STEP : NaN;
  check(launch && bounces.some((b) => b.v.x < 0), `thrown at the wall it bounces back off it (${bounces.length} bounce(s), back at ${bounces.find((b) => b.v.x < 0)?.v.x.toFixed(1)} m/s)`);
  check(Math.abs(fuse - GRENADE_FUSE) <= STEP + 1e-6 && blast.at.x < WALL && blast.at.y < G + 0.5, `it goes off ${fuse.toFixed(2)} s after the throw, on the street before the wall (${blast?.at.x.toFixed(1)}, ${blast?.at.y.toFixed(2)})`);
  check(blast?.r === GRENADE_CRATER && slot() === null, `a crater of ${blast?.r} m; the grenade is gone from the slot (${slot()})`);
  check(flying > 0 && resting > 0 && shown('hand-grenade') === 0, 'the page draws it flying, lying where it came to rest and gone once it went off');
  await tick(3);
  check((sim.lives.hp('player:b') ?? 100) < hb, `B, a few metres off, is hurt (${hb} -> ${sim.lives.hp('player:b')})`);

  // its crater: every cell within 1.5 m of its cell air, the street beyond ${GRENADE_CRATER + 1} m as it was
  for (let i = 0; i < 100 && !live.size; i++) await tick();
  const cx = Math.floor(blast.at.x), cy = Math.floor(blast.at.y), cz = Math.floor(blast.at.z);
  let carved = 0, wrong = 0;
  for (let y = cy - 4; y <= cy + 4; y++) for (let z = cz - 4; z <= cz + 4; z++) for (let x = cx - 4; x <= cx + 4; x++) {
    const d = Math.hypot(x - cx, y - cy, z - cz), now = cell(x, y, z);
    if (d <= GRENADE_CRATER) { if (now) wrong++; else if (solid(x, y, z)) carved++; } else if (d > GRENADE_CRATER + 1 && now !== solid(x, y, z)) wrong++;
  }
  check(carved >= 8 && wrong === 0, `a small crater: ${carved} cells of the street within ${GRENADE_CRATER} m made air, beyond ${GRENADE_CRATER + 1} m as it was (${wrong} wrong)`);
} finally { host.dispose(); }
if (fail.length) process.exit(1);
