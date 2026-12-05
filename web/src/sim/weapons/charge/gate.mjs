// The demolition charge's gate, on a synthetic world through a real host (host/node.ts nodeHost): a house (walls 1 m
// thick, a roof) on flat ground. A charge found (walked over) is thrown by fire, short and flat (flying first, not
// stuck at once), sticks to the house's wall 4 m off and stays there (a page draws it) until fire again sets it off:
// a blast whose crater of 4 m opens the wall, a doorway and more through it, the wall 5 m along as it was; the charge
// is gone from the slot. Thrown into open space it comes down 4 to 6 m off and sticks to the ground; thrown at a
// helicopter standing there it sticks to it and rides along when it moves (on the host, on a page as drawn there, and
// its blast where the helicopter took it). A charge stuck and then swapped for a grenade lying there comes off the wall
// and lies before it.
// usage (in web/): node src/sim/weapons/charge/gate.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 7');

const { nodeHost, worldEdits } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { SPAWN_HEIGHT } = await imp('src/sim/craft/craft-collision.ts');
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
  // A 4 m and C 3 m before the house's west wall, facing it; an observer's page
  const A = add('a', X0 - 4, 64), C = add('c', X0 - 3, 58.5), O = add('observer', 40, 64);
  view = new WeaponsView(scene, O);
  view.poseOf = (e) => (e.kind === 'craft' ? O.crafts().find((c) => c.id === e.id)?.core.drawn(1) ?? null : null);
  await tick(8);
  sim.loot.drop('charge', X0 - 4, G, 64);
  await tick(3);
  check(A.kit()?.held[2] === 'charge', `a charge walked over is taken into the flare's slot (${A.kit()?.held[2]})`);

  // thrown at the wall; it flies, then sticks there, drawn, till fire again
  let t = sim.tick;
  const stuck = (c, since) => c.eventsSince(since).find((e) => e.kind === 'launch' && e.weapon === 'charge' && e.bounce && !e.v.x && !e.v.y && !e.v.z);
  fire(A);
  await tick(2);
  const thrown = A.eventsSince(t).find((e) => e.kind === 'launch' && e.weapon === 'charge' && !e.bounce), flew = shown('charge-thrown') === 1 && !stuck(A, t);
  await tick(Math.ceil(3 / STEP));
  const set = stuck(A, t), speed = thrown && Math.hypot(thrown.v.x, thrown.v.y, thrown.v.z);
  check(thrown && flew && speed > 6 && speed < 10 && thrown.v.y < 0.25 * speed && set && Math.abs(set.at.x - X0) < 0.1 && set.at.y > G && set.at.y < G + 2 &&
    !A.eventsSince(t).some((e) => e.kind === 'blast') && shown('charge-set') === 1 && A.kit()?.held[2] === 'charge',
    `fired, it is thrown flat (${speed?.toFixed(1)} m/s), flies (drawn so), sticks to the wall's face (x ${set?.at.x.toFixed(2)}, ${(set?.at.y - G).toFixed(2)} m up) and stays there, drawn on another page, 3 s without going off`);

  t = sim.tick;
  fire(A);
  let blast = null;
  for (let i = 0; i < 10 && !blast; i++) { await tick(); blast = A.eventsSince(t).find((e) => e.kind === 'blast' && e.weapon === 'charge'); }
  check(blast && blast.r === CHARGE_CRATER && Math.hypot(blast.at.x - set.at.x, blast.at.y - set.at.y, blast.at.z - set.at.z) < 0.15 && blast.at.x >= X0 && A.kit()?.held[2] === null && shown('charge-set') === 0,
    `fire again sets it off where it stuck (its middle in the wall), a blast of ${blast?.r} m; it is gone from the slot and the wall`);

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
  const along = [cz - 5, cz + 5].every((z) => cell(X0, cy, z)) && cx >= X0 - 1 && Math.abs(blast.at.x - X0) < 0.1;
  check(inWall > 20 && left === 0 && door === 6 && along,
    `a crater of ${CHARGE_CRATER} m opens the house's wall: ${inWall} cells of it made air, a doorway 2 m wide and 2.5 m high through it, the wall 5 m along as it was`);

  // a charge set and then swapped for a grenade lying there: off the wall, lying before it
  sim.loot.drop('charge', X0 - 3, G, 58.5);
  await tick(3);
  fire(C);
  await tick(20);
  sim.loot.drop('grenade', X0 - 2.7, G, 58.5);
  await tick(2);
  t = sim.tick;
  const setC = shown('charge-set');
  C.send({ kind: 'take' });
  await tick(3);
  const lies = [...sim.loot.near(X0 - 0.5, 58.5, 1.5)].find((s) => s.item === 'charge');
  check(setC === 1 && C.kit()?.held[2] === 'grenade' && lies && lies.x < X0 && Math.abs(lies.y - G) < 0.1 && shown('charge-set') === 0 && !C.eventsSince(t).some((e) => e.kind === 'blast'),
    `a charge set, swapped for a grenade, comes off the wall unexploded and lies before it (${lies?.x.toFixed(2)}, ${lies?.y.toFixed(2)})`);
  // (a thrower beside what it is thrown at: on the ground 4 to 6 m off in the open; stuck to a helicopter, riding with it)
  const thrower = async (name, x, z) => {
    const T = add(name, x, z);
    await tick(3);
    sim.loot.drop('charge', x, G, z);
    await tick(3);
    const at = sim.tick;
    fire(T);
    await tick(Math.ceil(2 / STEP));
    return { T, set: stuck(T, at) };
  };
  const field = await thrower('field', 20, 100);
  const away = field.set && Math.hypot(field.set.at.x - 20, field.set.at.z - 100);
  check(field.set && away > 4 && away < 6 && Math.abs(field.set.at.y - G) < 0.1,
    `thrown into open space it comes down ${away?.toFixed(1)} m off and sticks to the ground (${(field.set?.at.y - G).toFixed(2)} m up)`);

  const pilot = add('pilot', 30, 30);
  await tick(3);
  pilot.send({ kind: 'request', request: { kind: 'craft', type: 'helicopter', spot: { x: 30, y: G + SPAWN_HEIGHT.helicopter, z: 30, h: 0 } } });
  await tick(30);
  const heli = pilot.craftOf();
  pilot.send({ kind: 'leaveSeat' });
  await tick(10);
  const hb = await thrower('at heli', 25, 30), core = heli && sim.crafts.get(heli.id).core;
  const on = hb.set?.on?.kind === 'craft' && hb.set.on.id === heli?.id;
  const p0 = core && { ...core.pose }, rel = hb.set && p0 && { x: hb.set.at.x - p0.x, y: hb.set.at.y - p0.y, z: hb.set.at.z - p0.z };
  // (the helicopter taken 12 m off, turned a quarter: the charge goes with it, on the host and on the page)
  core?.reset({ x: 42, y: p0.y + 3, z: 34, h: Math.PI / 2 });
  await tick(5);
  const drawnAt = (() => { let m = null; scene.traverse((o) => { if (o.name === 'charge-set' && o.visible && o.position.distanceTo(new THREE.Vector3(42, 0, 34).setY(o.position.y)) < 4) m = o.position.clone(); }); return m; })();
  // (turned a quarter: along the heading becomes across)
  const p1 = core?.pose, want = rel && p1 && { x: p1.x + rel.z, y: p1.y + rel.y, z: p1.z - rel.x };
  const at = sim.tick;
  fire(hb.T);
  await tick(2);
  const boom = hb.T.eventsSince(at).find((e) => e.kind === 'blast' && e.weapon === 'charge');
  check(on && boom && want && Math.hypot(boom.at.x - want.x, boom.at.y - want.y, boom.at.z - want.z) < 0.05 && drawnAt && drawnAt.distanceTo(new THREE.Vector3(want.x, want.y, want.z)) < 0.3,
    `thrown at a helicopter it sticks to it (${on ? 'on it' : 'not on it'}) and rides along when it moves: set off where the helicopter took it (${boom ? Math.hypot(boom.at.x - want?.x, boom.at.z - want?.z).toFixed(2) : '-'} m off), drawn there on another page (${drawnAt ? drawnAt.distanceTo(new THREE.Vector3(want.x, want.y, want.z)).toFixed(2) : "-"} m off)`);
} finally { host.dispose(); }
if (fail.length) process.exit(1);
