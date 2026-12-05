// The fuel can's gate, on a synthetic world through a real host (host/node.ts nodeHost): a player on foot with the can
// (the orbit menu's) pours it into a parked car with a tank run low: each pour fills the tank by the can's share, up
// to full; one into the air fills nothing and harms nobody; a can empties after its pours and the next one (carried
// besides) is taken up in its reload; others see the pour.
// usage (in web/): node src/sim/weapons/fuel/gate.mjs; prints PASS lines, or FAIL and exit 1
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 3');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { Tank, FUEL, LEVELS } = await imp('src/sim/tank.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');

const G = 5, X = 34, Z = 26;
const { dir, data } = await synthData({ size: [128, 128], ground: () => G, surface: () => 'road', boxes: [] });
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
const tick = async (n = 1, each = () => {}) => {
  for (let i = 0; i < n; i++) {
    each();
    for (const p of players) p.c.update(STEP);
    host.update(STEP);
    for (const p of players) p.link.deliver();
    await new Promise((r) => setImmediate(r));
  }
};
// a car parked 2 m north of A, its tank at a quarter
const id = 301, car = { kind: 'car', id, e: 0, lane: 0, s: 0, ds: 0, off: 0, dOff: 0, prev: -1, prevOff: 0, next: -1,
  len: 4.6, bus: false, col: '#888888', brake: 0, v: 0, wait: 0, why: 'free', by: null, block: null,
  geo: { px: 0, py: 0, cx: X, cy: Z + 3, z: G, fx: 1, fy: 0 }, detachedPose: { x: X, y: G, z: Z + 3, h: Math.PI / 2, pitch: 0, roll: 0 } };
car.tank = new Tank(FUEL.car);
car.tank.level = LEVELS / 4;
host.sim.traffic.detachedCars.push(car);

try {
  const A = add('a', X, Z), O = add('observer', X + 6, Z);
  await tick(8);
  A.send({ kind: 'request', request: { kind: 'arm', weapon: 'fuel' } });
  await tick(2);
  const can = weaponById('fuel'), pours = (c, since) => c.eventsSince(since).filter((e) => e.kind === 'shot' && e.weapon === 'fuel');
  let t = host.sim.tick;
  A.send({ kind: 'fire', slot: 3, h: 0, pitch: -0.3 });
  await tick(2);
  const one = car.tank.level;
  check(pours(A, t)[0]?.hit?.kind === 'car' && one === LEVELS / 4 + Math.round(can.fills * LEVELS) && pours(O, t).length === 1,
    `a pour into the car fills its tank by ${can.fills * 100} % (${LEVELS / 4} to ${one} of ${LEVELS}), seen by another`);
  await tick(Math.ceil(1 / can.rate / STEP));
  t = host.sim.tick;
  A.send({ kind: 'fire', slot: 3, h: Math.PI, pitch: 0 });
  await tick(2);
  check(pours(A, t)[0]?.hit === null && car.tank.level === one && O.health(`player:${O.player}`) === null, 'a pour into the air fills nothing and harms nobody');
  t = host.sim.tick;
  await tick(Math.ceil(12 / STEP), () => A.send({ kind: 'fire', slot: 3, h: 0, pitch: -0.3 }));
  const all = pours(A, t), gap = Math.max(...all.slice(1).map((e, i) => e.tick - all[i].tick)) * STEP;
  check(car.tank.level === LEVELS && Math.abs(gap - can.magazine.reload) < 2 * STEP,
    `poured on, the tank ends full (${car.tank.level}); an emptied can is changed in ${gap.toFixed(2)} s`);
} finally { host.dispose(); }
if (fail.length) process.exit(1);
