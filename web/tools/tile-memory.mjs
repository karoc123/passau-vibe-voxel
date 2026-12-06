// What a node held by a world model costs.
// The page's sim worker holds ~40 level-1 nodes round a player on foot (~1 MB each before: the whole file and the
// shader's fields kept beside the columns), a network host up to its keep of 256; a phone's tab and a Pi pay it.
// The nodes within R m of the cathedral acquired from a fresh model: the array buffers they keep, per node, under BOUND.
// usage (in web/): node tools/tile-memory.mjs; prints PASS with the numbers, or FAIL
import v8 from 'node:v8';
import vm from 'node:vm';
import { DATA, hasData, load } from './real-city.mjs';
console.log('PLAN 1');

if (!hasData()) { console.log(`SKIP tile-memory: no ${DATA}meta.json / traffic.json`); process.exit(0); }
v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');
const R = 300, BOUND = 650e3; // (measured 1090 kB before, ~560 kB after)
const { readHostData, nodeModel } = await load('host/node.ts');
const data = readHostData(DATA), N = data.meta.tiles.N, spot = data.meta.labels.find((l) => l.kind === 'cathedral') ?? { x: 8085, y: 2771 };
const fail = [];
// the array buffers held, once collected: gc() returns before V8's sweeper has freed the dead ones off the main thread,
// and on a loaded machine they are still counted then (seen: 1184 kB a node, 550 a moment later); so again until two
// readings agree
const held = async () => {
  let was = NaN;
  for (let i = 0; i < 50; i++) {
    gc();
    const now = process.memoryUsage().arrayBuffers;
    if (now === was) return now;
    was = now;
    await new Promise((r) => setTimeout(r, 20));
  }
  return was;
};

const nodes = [];
for (let ty = Math.floor((spot.y - R) / N); ty <= Math.floor((spot.y + R) / N); ty++)
  for (let tx = Math.floor((spot.x - R) / N); tx <= Math.floor((spot.x + R) / N); tx++) nodes.push([tx, ty]);
const before = await held(), cache = nodeModel(DATA, N, 0);
const got = (await Promise.all(nodes.map(([tx, ty]) => cache.acquire(tx, ty).then(() => 1, () => 0)))).reduce((a, b) => a + b, 0);
const perNode = (await held() - before) / got;
if (!(got > 20)) fail.push(`only ${got} nodes read round the cathedral`);
if (!(perNode <= BOUND)) fail.push(`${(perNode / 1e3).toFixed(0)} kB held per node, over ${BOUND / 1e3}`);

const line = `${got} nodes round the cathedral, ${(perNode / 1e3).toFixed(0)} kB held per node (bound ${BOUND / 1e3}; ~40 on foot: ${(perNode * 40 / 1e6).toFixed(0)} MB)`;
console.log(fail.length ? `FAIL tile-memory: ${fail.join('; ')}\n  (${line})` : `PASS tile-memory: ${line}`);
process.exit(fail.length ? 1 : 0);
