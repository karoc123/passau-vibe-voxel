// The fire boat's water cannon (sim/weapons/monitor/, view/weapons/monitor/, sim/crafts/fire-boat/) through a host on
// a synthetic world with a river beside a road: a player at the cannon of a fire boat on the river, aiming at a fire
// on the road 50 m off, sends its water up in an arc (the host raises the aim: lobs) that comes down on the fire and
// puts it out as the roof cannon's stream does, the host saying where it came down on the fire (a page draws steam
// there) and another page drawing the arc; it knocks an enemy on the bank back unharmed; aimed past its reach it
// comes down short, wetting nothing there.
// usage (in web/): node src/sim/weapons/monitor/gate.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 5');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { OUT_S } = await imp('src/sim/fires.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');

// the river west of x 50 (its top a metre under the road), the road east of it; the boat by the bank, along it
const G = 5, RIVER = 50, BX = 46, Z = 60, FIRE = BX + 50;
const { dir, data } = await synthData({ size: [256, 128], ground: (x) => x < RIVER ? G - 1 : G, surface: (x) => x < RIVER ? 'water' : 'road', boxes: [] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, spawners: [], interest: 300 }, data), sim = host.sim;
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
const players = [], checks = [];
const check = (ok, name) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const add = (name, x, z) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: G, z, h: 0, moving: false } } });
  const scene = new THREE.Scene(), view = new WeaponsView(scene, c);
  players.push({ c, link, view });
  return { c, scene, view };
};
const eye = new THREE.Vector3(FIRE - 20, G + 2, Z - 25);
const tick = async (n, before = () => {}) => {
  for (let i = 0; i < n; i++) {
    before();
    for (const p of players) p.c.update(STEP);
    host.update(STEP);
    for (const p of players) { p.link.deliver(); p.view.update(STEP, [], eye, false); }
    await new Promise((resolve) => setImmediate(resolve));
  }
};
const D = add('pilot', RIVER + 1, Z), P = add('gunner', RIVER + 1, Z + 1), O = add('observer', FIRE - 20, Z - 25);
const neutral = { throttle: 0, steer: 0, drift: false };
try {
  await tick(4);
  D.c.send({ kind: 'request', request: { kind: 'craft', type: 'fireBoat', spot: { x: BX, y: G - 1, z: Z, h: 0 } } });
  await tick(4);
  const craft = [...sim.crafts.values()].find((c) => c.type === 'fireBoat'), ref = { kind: 'craft', id: craft?.id };
  P.c.send({ kind: 'enterSeat', entity: ref, role: 'passenger' });
  await tick(4);
  const hold = (n, to) => tick(n, () => {
    D.c.send({ kind: 'seatInput', role: 'pilot', input: neutral });
    if (to) P.c.send({ kind: 'fire', slot: 0, h: Math.PI / 2, pitch: 0, to });
  });
  const loads = (since) => sim.eventsSince(since).filter((e) => e.kind === 'launch' && e.weapon === 'monitor');

  // a fire on the road 50 m off the boat, the cannon aimed at it
  P.c.send({ kind: 'request', request: { kind: 'light', x: FIRE, z: Z } });
  await hold(4);
  const lit = sim.fires.all.size === 1;
  let since = sim.tick, out = null, drawn = 0;
  const look = () => {
    let seen = 0;
    O.scene.traverseVisible((o) => { if (o.name === 'monitor-load') seen++; });
    drawn = Math.max(drawn, seen);
  };
  for (let i = 0; i < 8 / STEP && out === null; i++) {
    await hold(1, { x: FIRE, y: G, z: Z });
    look();
    if (!sim.fires.all.size) out = (i + 1) * STEP;
  }
  const first = loads(since)[0], from = first?.at, v = first?.v;
  const lob = v ? Math.atan2(v.y, Math.hypot(v.x, v.z)) : NaN, straight = from ? Math.atan2(G - from.y, FIRE - from.x) : NaN;
  check(P.c.seat()?.role === 'passenger' && P.c.seat()?.entity.id === craft?.id && lob > straight + 0.25,
    `at the fire boat's cannon, aimed at a fire 50 m off, its water leaves in an arc (${(lob * 180 / Math.PI).toFixed(0)} degrees up, the straight line ${(straight * 180 / Math.PI).toFixed(0)})`);
  for (let i = 0; i < 4 / STEP; i++) { await hold(1); look(); }
  const ends = O.c.eventsSince(since).filter((e) => e.kind === 'projectileEnd' && e.weapon === 'monitor');
  const wet = ends.filter((e) => e.wet), shot = loads(since).length;
  // (OUT_S of water on a fire puts it out: twelve loads a second, the first ones in the air ~2.5 s)
  check(lit && out !== null && out > OUT_S && out < OUT_S + 4 && wet.length >= 1 && wet.every((e) => Math.hypot(e.at.x - FIRE, e.at.z - Z) < 3 && Math.abs(e.at.y - G) < 1.5),
    `its water comes down on the fire and puts it out (${out?.toFixed(2)} s, ${shot} loads), the observer told where ${wet.length} came down on it`);
  check(drawn >= 12, `the observer draws the arc of water (${drawn} loads at once at most)`);

  // an enemy on the bank 8 m off the boat: knocked back away from it, unharmed
  P.c.send({ kind: 'request', request: { kind: 'enemy', enemy: 'walker', at: { x: RIVER + 4, z: Z, h: 0 } } });
  await hold(2);
  const n = [...sim.npcs.all.values()].find((q) => q.dead === null);
  let d0 = NaN, d1 = NaN, hp0, hp1;
  if (n) {
    n.body.fallAt({ x: RIVER + 4, y: G, z: Z }, { x: 0, y: 0, z: 0 }, 0);
    await hold(2);
    d0 = n.body.pos.x - BX;
    hp0 = sim.lives.hp(`npc:${n.id}`);
    for (let i = 0; i < 1 / STEP; i++) await hold(1, { x: n.body.pos.x, y: n.body.pos.y, z: n.body.pos.z });
    await hold(Math.round(0.3 / STEP));
    d1 = n.body.pos.x - BX;
    hp1 = sim.lives.hp(`npc:${n.id}`);
  }
  check(n && n.dead === null && hp1 === hp0 && d1 > d0 + 1, `its water knocks an enemy on the bank back from ${d0.toFixed(1)} m to ${d1.toFixed(1)} m off the boat, unharmed`);

  // a fire 150 m off, past its reach: the water comes down short of it (at its farthest), the fire burns on
  P.c.send({ kind: 'request', request: { kind: 'light', x: BX + 150, z: Z } });
  await hold(4);
  since = sim.tick;
  await hold(Math.round(3 / STEP), { x: BX + 150, y: G, z: Z });
  await hold(Math.round(5 / STEP));
  const far = sim.eventsSince(since).filter((e) => e.kind === 'projectileEnd' && e.weapon === 'monitor');
  const reach = Math.max(...far.map((e) => e.at.x - BX));
  check(far.length > 0 && reach > 70 && reach < 100 && sim.fires.all.size === 1 && far.every((e) => !e.wet),
    `aimed at a fire 150 m off, its water comes down short, ${reach.toFixed(0)} m off at most, and the fire burns on`);
} finally { host.dispose(); }
process.exitCode = checks.every(Boolean) ? 0 : 1;
