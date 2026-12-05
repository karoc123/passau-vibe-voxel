// The flare gun's gate, on a synthetic world through a real host (host/node.ts nodeHost): a player on foot with the
// flare gun (the orbit menu's) fires a flare over another player: it arcs down (its flight the shared projectile's)
// onto the street short of a wall, harming nobody; a nearby page draws it flying and then burning where it came down
// for its burn time, and lets it go; one flare a magazine, the next after its reload.
// usage (in web/): node src/sim/weapons/flare/gate.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 4');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { FLARE_BURN } = await imp('src/sim/weapons/flare/flare.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');

const G = 5, WALL = 60;
const { dir, data } = await synthData({ size: [128, 128], ground: () => G, surface: () => 'road',
  boxes: [{ x0: WALL, x1: WALL + 1, z0: 0, z1: 128, y0: G, y1: G + 12, mat: 'wall' }] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, interest: 150 }, data);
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
const tick = async (n = 1, each = () => {}) => {
  for (let i = 0; i < n; i++) {
    each();
    for (const p of players) p.c.update(STEP);
    host.update(STEP);
    for (const p of players) p.link.deliver();
    view?.update(STEP, [], new THREE.Vector3(), false);
    await new Promise((r) => setImmediate(r));
  }
};
// (its embers and smoke as drawn: points and puffs in view)
const drawn = (name) => { let n = 0; scene.traverse((o) => { if (o.name === name && o.visible) n += o.isInstancedMesh ? o.count : o.geometry.drawRange.count; }); return n; };
const burning = () => { let n = 0; scene.traverse((o) => { if (o.name === 'flare-burning' && o.visible) n++; }); return n; };

try {
  const A = add('a', 20, 64), B = add('b', 40, 64), O = add('observer', 30, 70);
  view = new WeaponsView(scene, O);
  await tick(8);
  A.send({ kind: 'request', request: { kind: 'arm', weapon: 'flare' } });
  await tick(2);
  const gun = weaponById('flare');
  let t = host.sim.tick;
  // (along +x, a little up: over B's head at 20 m, falling, and on to the wall)
  A.send({ kind: 'fire', slot: 3, h: Math.PI / 2, pitch: 0.25 });
  await tick(3);
  const flying = burning();
  let end = null;
  for (let i = 0; i < 200 && !end; i++) { await tick(); end = O.eventsSince(t).find((e) => e.kind === 'projectileEnd' && e.weapon === 'flare'); }
  check(flying === 1 && end?.hit === 'world' && end.at.x > 41 && end.at.x <= WALL + 0.1 && end.at.y < G + 3 && B.health(`player:${B.player}`) === null,
    `a flare flies (drawn on another page), arcs over B down before the wall (${end?.at.x.toFixed(1)}, ${end?.at.y.toFixed(1)}) and harms nobody`);
  await tick(Math.ceil(FLARE_BURN / 2 / STEP));
  const mid = burning(), embers = drawn('flare-embers'), smoke = drawn('flare-smoke');
  await tick(Math.ceil(FLARE_BURN / 2 / STEP) + 5);
  check(mid === 1 && burning() === 0, `it burns where it came down for ${FLARE_BURN} s and is let go`);
  check(embers > 5 && smoke > 5, `burning, it throws up embers (${embers} drawn) and smoke (${smoke} puffs)`);
  // a flare a magazine: the next only after its reload
  t = host.sim.tick;
  await tick(Math.ceil(3 / STEP), () => A.send({ kind: 'fire', slot: 3, h: -Math.PI / 2, pitch: 0.3 }));
  const launches = A.eventsSince(t).filter((e) => e.kind === 'launch' && e.weapon === 'flare');
  const gap = (launches[1]?.tick - launches[0]?.tick) * STEP;
  check(launches.length === 2 && Math.abs(gap - gun.magazine.reload) < 2 * STEP, `one flare at a time, the next after ${gap.toFixed(2)} s`);
} finally { host.dispose(); }
if (fail.length) process.exit(1);
