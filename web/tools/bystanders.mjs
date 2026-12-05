// The others a zombie goes for besides the players (sim/bystanders.ts), through a real host in Node on a synthetic
// world with no player near: a person of the crowd a walker comes near runs from it, faster than it walks, and away;
// one that cannot get away (a footway two metres long) is struck down by its blows, gone from the crowd and drawn
// falling on the page; a spawner's guard beside a walker is hurt by its blows. A person shot by a player is hurt and runs.
// usage (in web/): node tools/bystanders.mjs; prints PASS lines, or FAIL and exit 1
import { imp, sessionLink, synthData } from './lib.mjs';
console.log('PLAN 5');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : (console.log(`FAIL ${s}`), fail.push(s)));
const settle = () => new Promise((r) => setImmediate(r));

// flat ground at G; a long footway along z 300, a short one (2 m, its ends nowhere) at z 340
const G = 5, FOOT = 300, TRAP = 340;
const { dir, data } = await synthData({ size: [512, 384], ground: () => G, surface: () => 'earth', boxes: [] });
data.traffic.peds = [{ p: [[20, FOOT, G], [500, FOOT, G]], a: 0, b: 1, w: 2 }, { p: [[300, TRAP, G], [302, TRAP, G]], a: 2, b: 3, w: 1 }];
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, spawners: [], interest: 400 }, data), sim = host.sim, N = sim.npcs, T = sim.traffic;
const link = sessionLink(host.connect('a')), A = new MirrorSimClient(new CloneLink(link), { roads: [], peds: data.traffic.peds, ctrls: [] }, null, host.hello);
const tick = async (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    A.update(STEP);
    host.update(STEP);
    link.deliver();
    await settle();
    if (each?.() === true) return i;
  }
  return n;
};
// (the player out of every zombie's sight, the footways in its traffic's circle)
A.send({ kind: 'view', view: { focus: { x: 300, z: 220 } } });
A.send({ kind: 'request', request: { kind: 'walk', pose: { x: 300.5, y: G, z: 220.5, h: 0, moving: false } } });
await tick(40);
const where = (p) => { const q = T.personPoint(p, 0, { x: 0, y: 0, z: 0 }); return { x: q.x, z: q.y }; };
const person = (e, s, v = 1.2) => {
  const p = { kind: 'person', id: 9000 + e * 100 + Math.round(s), e, dir: 1, s, v, lat: 0.5, ph: 0, wait: false, col: '#3d6fa8' };
  T.people.push(p);
  return p;
};
const clear = () => { for (const [id, n] of N.all) N.all.delete(id); };

// a walker 4 m ahead of a person: they run from it, faster than it walks
const p1 = person(0, 200), at1 = where(p1);
const z1 = sim.addEnemy({ x: at1.x + 4, y: G, z: FOOT }, 'walker');
const v0 = p1.v;
await tick(30);
const d0 = Math.hypot(where(p1).x - N.all.get(z1).pose.x, where(p1).z - N.all.get(z1).pose.z);
await tick(60);
const d1 = Math.hypot(where(p1).x - N.all.get(z1).pose.x, where(p1).z - N.all.get(z1).pose.z);
check(p1.v >= 5 && p1.v > v0 && d1 > d0 + 3 && T.people.includes(p1),
  `a person a walker comes near runs from it at ${p1.v.toFixed(1)} m/s (was ${v0}), ${d0.toFixed(1)} m then ${d1.toFixed(1)} m from it`);
clear();

// one on a footway with no way off: struck down by a walker's blows, gone from the crowd, drawn falling on the page
const p2 = person(1, 1), t0 = sim.tick;
sim.addEnemy({ x: 306, y: G, z: TRAP }, 'walker');
await tick(30 * 20, () => !T.people.includes(p2));
const fell = A.eventsSince(t0).some((e) => e.kind === 'struck' && e.person === p2.id);
const blows = A.eventsSince(t0).filter((e) => e.kind === 'impact' && e.entity.kind === 'person' && e.entity.id === p2.id).length;
check(!T.people.includes(p2) && fell && blows >= 2 && sim.lives.hp(`person:${p2.id}`) === undefined,
  `a person with no way off is struck down by ${blows} blows of a walker in ${((sim.tick - t0) * STEP).toFixed(1)} s, gone from the crowd, falling on the page (${fell})`);
clear();

// a guard beside a walker: hurt by its blows
const g = sim.addNpc({ x: 150, y: G, z: 250 }, undefined, { kind: 'guard', x: 150, z: 250, h: 0 });
sim.addEnemy({ x: 152, y: G, z: 250 }, 'walker');
await tick(30 * 6, () => (sim.lives.hp(`npc:${g}`) ?? 100) < 100);
check((sim.lives.hp(`npc:${g}`) ?? 100) < 100, `a guard beside a walker is hurt by its blows (health ${sim.lives.hp(`npc:${g}`) ?? 100})`);
clear();

// a person shot by a player: hurt, and running
const p3 = person(0, 290, 0), at3 = where(p3);
A.send({ kind: 'request', request: { kind: 'walk', pose: { x: at3.x, y: G, z: at3.z - 10, h: 0, moving: false } } });
A.send({ kind: 'request', request: { kind: 'arm', weapon: 'revolver' } });
await tick(10);
const slot = sim.kitOf(sim.players.get('a')).held.primary === 'revolver' ? 1 : 0;
A.send({ kind: 'fire', slot, h: 0, pitch: -0.02 });
await tick(10);
const hurt = sim.lives.hp(`person:${p3.id}`);
check(hurt !== undefined && hurt < 40 && p3.v >= 5, `a person shot by a player is hurt (health ${hurt}) and runs (${p3.v.toFixed(1)} m/s)`);

host.dispose();
if (fail.length) { for (const f of fail) console.log(`FAIL ${f}`); process.exit(1); }
console.log('PASS bystanders');
