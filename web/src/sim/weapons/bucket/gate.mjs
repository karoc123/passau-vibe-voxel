// The fire helicopter's water bucket (sim/craft/bucket.ts, sim/weapons/bucket/, view/weapons/bucket/) through a host
// on a synthetic world with a river beside a road: empty it lets nothing go; hovered low over the river it fills, the
// page told how full; let go over a fire its water falls from the bucket and puts the fire out, the host saying where
// it came down on the fire (a page draws steam there) and another page drawing it falling; it knocks an enemy under it
// back unharmed; held on, the bucket runs dry and lets nothing more go.
// usage (in web/): node src/sim/weapons/bucket/gate.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 6');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { SPAWN_HEIGHT } = await imp('src/sim/craft/craft-collision.ts');
const { OUT_S } = await imp('src/sim/fires.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');

// the river west of x 50 (its top a metre under the road), the road east of it
const G = 5, RIVER = 50, X = 100, Z = 60;
const { dir, data } = await synthData({ size: [160, 128], ground: (x) => x < RIVER ? G - 1 : G, surface: (x) => x < RIVER ? 'water' : 'road', boxes: [] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, spawners: [], interest: 200 }, data), sim = host.sim;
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
const eye = new THREE.Vector3(X - 20, G + 2, Z - 20);
const tick = async (n, before = () => {}) => {
  for (let i = 0; i < n; i++) {
    before();
    for (const p of players) p.c.update(STEP);
    host.update(STEP);
    for (const p of players) { p.link.deliver(); p.view.update(STEP, [], eye, false); }
    await new Promise((resolve) => setImmediate(resolve));
  }
};
const P = add('pilot', X, Z), O = add('observer', X - 20, Z - 20);
const neutral = { turn: 0, drive: 0, lift: 0, side: 0 };
try {
  await tick(4);
  P.c.send({ kind: 'request', request: { kind: 'craft', type: 'fireHelicopter', spot: { x: X + 10, y: G + SPAWN_HEIGHT.fireHelicopter, z: Z, h: 0 } } });
  await tick(4);
  const craft = [...sim.crafts.values()].find((c) => c.type === 'fireHelicopter'), core = craft?.core, b = core?.bucket, T = b?.t;
  // the craft put where asked, hovering (its stick let go each tick)
  const put = (x, y, z) => { core.motion.reset({ x, y, z }, 0); };
  const hold = (n, fire) => tick(n, () => {
    P.c.send({ kind: 'seatInput', role: 'pilot', input: neutral });
    if (fire) {
      const at = { x: 0, y: 0, z: 0 };
      b.where(core.motion.p, core.motion.velocity, core.motion.heading, at);
      P.c.send({ kind: 'fire', slot: 0, h: core.motion.heading, pitch: -Math.PI / 2, to: { x: at.x, y: at.y - 10, z: at.z } });
    }
  });
  const loads = (since) => sim.eventsSince(since).filter((e) => e.kind === 'launch' && e.weapon === 'bucket');
  const pageBucket = () => P.c.crafts().find((c) => c.id === craft.id)?.core.bucket;

  let since = sim.tick;
  await hold(20, true);
  check(P.c.seat()?.role === 'pilot' && b && b.load === 0 && loads(since).length === 0, 'in the fire helicopter its bucket starts empty and lets nothing go');

  // hovered with the bucket's bottom a metre into the river
  put(RIVER - 15, G - 1 + T.line - 1, Z);
  await hold(Math.round((T.fill + 0.5) / STEP));
  const page = pageBucket();
  check(b.water && b.load === 1 && page?.load === 1, `hovered low over the river its bucket is full in ${T.fill} s, the pilot's page told (${page?.load})`);

  // a fire on the road; the craft 15 m over it, the bucket let go
  P.c.send({ kind: 'request', request: { kind: 'light', x: X, z: Z } });
  await tick(4);
  const lit = sim.fires.all.size === 1;
  put(X, G + T.line + 15, Z);
  await hold(2);
  since = sim.tick;
  let out = null, drawn = 0;
  const look = () => {
    let seen = 0;
    O.scene.traverseVisible((o) => { if (o.name === 'bucket-load') seen++; });
    drawn = Math.max(drawn, seen);
  };
  for (let i = 0; i < 6 / STEP && out === null; i++) {
    await hold(1, true);
    look();
    if (!sim.fires.all.size) out = (i + 1) * STEP;
  }
  for (let i = 0; i < 2 / STEP; i++) { await hold(1); look(); }
  const ends = O.c.eventsSince(since).filter((e) => e.kind === 'projectileEnd' && e.weapon === 'bucket');
  const wet = ends.filter((e) => e.wet), poured = loads(since).length;
  check(lit && out !== null && out > OUT_S / 0.5 / 8 && out < 3.5 && wet.length >= 1 && wet.every((e) => Math.abs(e.at.y - G) < 1.5),
    `let go 15 m over a fire its water puts it out (${out?.toFixed(2)} s, ${poured} loads), the observer told where ${wet.length} came down on it`);
  check(drawn >= 4, `the observer draws the water falling (${drawn} loads at once at most)`);

  // an enemy under the bucket (filled again, by hand: the river shown above): knocked back, unharmed
  b.load = 1;
  P.c.send({ kind: 'request', request: { kind: 'enemy', enemy: 'walker', at: { x: X, z: Z, h: 0 } } });
  await tick(2);
  const n = [...sim.npcs.all.values()].find((q) => q.dead === null);
  let d0 = NaN, d1 = NaN, hp0, hp1;
  if (n) {
    const at = { x: 0, y: 0, z: 0 };
    b.where(core.motion.p, core.motion.velocity, core.motion.heading, at);
    n.body.fallAt({ x: at.x + 1.5, y: G, z: at.z }, { x: 0, y: 0, z: 0 }, 0);
    await hold(2);
    d0 = Math.hypot(n.body.pos.x - at.x, n.body.pos.z - at.z);
    hp0 = sim.lives.hp(`npc:${n.id}`);
    await hold(Math.round(0.5 / STEP), true);
    await hold(Math.round(1.5 / STEP));
    d1 = Math.hypot(n.body.pos.x - at.x, n.body.pos.z - at.z);
    hp1 = sim.lives.hp(`npc:${n.id}`);
  }
  check(n && n.dead === null && hp1 === hp0 && d1 > d0 + 0.5, `the water knocks an enemy under the bucket back from ${d0.toFixed(1)} m to ${d1.toFixed(1)} m, unharmed`);

  // held on till it runs dry: nothing more let go
  await hold(Math.round(3 / STEP), true);
  since = sim.tick;
  await hold(20, true);
  check(b.load === 0 && loads(since).length === 0 && pageBucket()?.load === 0, 'held on, the bucket runs dry and lets nothing more go');
} finally { host.dispose(); }
process.exitCode = checks.every(Boolean) ? 0 : 1;
