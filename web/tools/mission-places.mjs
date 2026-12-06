// The fire mission's places on the real data (sim/mission.ts), through a host on the real tiles: each fire of the
// tower reached by a fire engine's water cannon standing on the street below (within its range and its upward pitch,
// the stream not stopped short by a wall, ending within the fire's reach) and burning at a wall, not in the air; each
// engine's spot on its ground and level; the extraction zone open, level ground; the supply drop on the ground.
// usage (in web/): node tools/mission-places.mjs; prints PASS lines, or FAIL and exit 1
import { imp, sessionLink } from './lib.mjs';
import { DATA, hasData } from './real-city.mjs';

if (!hasData()) { console.log(`SKIP mission-places: no ${DATA}meta.json`); process.exit(0); }
const { nodeHost, readHostData } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { ENGINE_SPOTS, MISSION_GROUND, STREET, TOWER_FIRES } = await imp('src/sim/mission.ts');
const { mountOf, mountPoint, vehicleSeats } = await imp('src/sim/seats.ts');
const { water } = await imp('src/sim/weapons/water/water.ts');
const fires = TOWER_FIRES, mission = MISSION_GROUND.fire;
console.log(`PLAN ${fires.length + ENGINE_SPOTS.length + 2}`);

const fail = [], check = (ok, s) => (ok ? console.log(`PASS ${s}`) : fail.push(s));
const settle = () => new Promise((r) => setImmediate(r));
const real = readHostData(DATA), host = nodeHost(DATA, { world: 'tiles', physics: { bodies: false } }, real), sim = host.sim;
const link = sessionLink(host.connect('p')), c = new MirrorSimClient(new CloneLink(link), structuredClone(real.traffic), null, host.hello);
const tick = async (n = 1) => { for (let i = 0; i < n; i++) { c.update(STEP); host.update(STEP); link.deliver(); await settle(); } };
// the player walked there, till the host has its ground
const go = async (x, z) => {
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: 300, z, h: 0, moving: false } } });
  for (let i = 0; i < 600 && !sim.npcs.world?.waterColumn(x, z); i++) await tick();
  await tick(20);
};
const ground = (x, z, top = 1e4) => sim.ground.support(x, z, top);
const V = sim.voxels, unit = (v) => { const L = Math.hypot(v.x, v.y, v.z); return { x: v.x / L, y: v.y / L, z: v.z / L }; };
const ray = async (o, d, max) => { for (let i = 0; i < 200 && !V.ready(o, d, max); i++) await tick(); return V.raycast(o, d, max); };
// (how near the stream's end a fire is wet: sim/fires.ts WET_R)
const WET_R = 3;

// the cannon on an engine standing on the street, facing the tower
await go(STREET.x, STREET.z);
const m = mountOf(vehicleSeats('car', 'fireEngine'), { role: 'passenger', index: 0 });
const tower = { x: fires.reduce((s, f) => s + f.x, 0) / fires.length, z: fires.reduce((s, f) => s + f.z, 0) / fires.length };
const h = Math.atan2(tower.x - STREET.x, tower.z - STREET.z), o = mountPoint(m, { x: STREET.x, y: ground(STREET.x, STREET.z), z: STREET.z, h });
for (const f of fires) {
  const v = { x: f.x - o.x, y: f.y - o.y, z: f.z - o.z }, L = Math.hypot(v.x, v.y, v.z), d = unit(v), pitch = Math.asin(d.y);
  const hit = await ray(o, d, water.range + 1), end = Math.min(hit, water.range), off = Math.abs(L - end);
  // (a window burning: a wall within 2 m past it, the way the stream goes)
  const wall = await ray({ x: f.x, y: f.y, z: f.z }, d, 3);
  check(L <= water.range && pitch <= m.pitch[1] && off <= WET_R && wall <= 2,
    `the fire at ${f.x},${f.y},${f.z}: ${L.toFixed(1)} m of ${water.range} from the cannon on the street, up ${(pitch * 180 / Math.PI).toFixed(0)} deg of ${(m.pitch[1] * 180 / Math.PI).toFixed(0)}, the stream ending ${off.toFixed(1)} m from it, a wall ${wall.toFixed(1)} m past it`);
}

// each engine's spot: on its ground, level over the engine's length and width
for (const e of ENGINE_SPOTS) {
  await go(e.x, e.z);
  const g = ground(e.x, e.z), s = Math.sin(e.h), k = Math.cos(e.h);
  const corners = [[3.7, 1.3], [3.7, -1.3], [-3.7, 1.3], [-3.7, -1.3]].map(([a, b]) => ground(e.x + s * a + k * b, e.z + k * a - s * b, g + 3));
  const tilt = Math.max(...corners.map((y) => Math.abs(y - g)));
  check(Math.abs(g - e.y) < 1.5 && tilt < 0.8, `the engine's spot at ${e.x},${e.z}: ground ${g.toFixed(1)} (given ${e.y}), level within ${tilt.toFixed(2)} m`);
}

// the zone: open, level ground (no house or tree in it rises over it); the supply drop on the ground
const Z = mission.zone, drop = mission.phases.flatMap((p) => p.enter).find((a) => a.kind === 'supplyDrop')?.at;
await go(Z.x, Z.z);
const ys = [];
for (let a = 0; a < 16; a++) for (const r of [0, Z.r / 2, Z.r]) ys.push(ground(Z.x + Math.sin(a * Math.PI / 8) * r, Z.z + Math.cos(a * Math.PI / 8) * r));
const rise = Math.max(...ys) - Math.min(...ys);
check(rise < 3, `the extraction zone at ${Z.x},${Z.z} r ${Z.r}: open ground, ${rise.toFixed(1)} m from its lowest to its highest`);
await go(drop.x, drop.z);
const dg = ground(drop.x, drop.z);
check(Number.isFinite(dg) && dg > 0, `the supply drop at ${drop.x},${drop.z} on the ground (${dg.toFixed(1)})`);

host.dispose?.();
for (const f of fail) console.log(`FAIL ${f}`);
process.exit(fail.length ? 1 : 0);
