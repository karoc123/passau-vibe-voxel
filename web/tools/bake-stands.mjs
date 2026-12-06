// The stands of placed vehicles (sim/stand-finder.ts, run in Node over every block of the map), as the data build
// finds them once: writes stands.json (sim/stands-file.ts), which the host stocks and the page draws far off. The host
// finds them itself on a build without it.
// usage (in web/): node tools/bake-stands.mjs [data dir, default public/data] [out, default <data dir>/stands.json]
import fs from 'node:fs';
import path from 'node:path';
import { imp } from './lib.mjs';
import { web } from './data-dir.mjs';

const dir = path.resolve(process.argv[2] ?? path.join(web, 'public/data'));
const out = path.resolve(process.argv[3] ?? path.join(dir, 'stands.json'));
const { readHostData, nodeModel } = await imp('src/host/node.ts');
const { RoadNet } = await imp('src/sim/road-net.ts');
const { VoxelCollision } = await imp('src/sim/craft/voxel-collision.ts');
const { StandFinder, blocksOf } = await imp('src/sim/stand-finder.ts');
const { standRecord, FINDER_VERSION } = await imp('src/sim/stands-file.ts');
const { DEFAULT_TUNING } = await imp('src/sim/tuning.ts');

const t0 = performance.now();
const data = readHostData(dir), meta = data.meta;
if (!meta.world?.buildId) throw new Error(`${dir}/meta.json has no world.buildId (scripts/world_id.py): no stands to tie to it`);
// (the roads as the host's traffic has them: the finder samples their lanes)
const finder = new StandFinder({ roads: new RoadNet(data.traffic).roads, berths: data.boats?.berths ?? [], boat: DEFAULT_TUNING.crafts.boat.law,
  airfields: meta.airfields ?? [] });
const cache = nodeModel(dir, meta.tiles.N), now = () => performance.now();
const { side: S, nx, nz } = blocksOf(meta), stands = [];
for (let bz = 0; bz < nz; bz++) for (let bx = 0; bx < nx; bx++) {
  const box = [bx * S, bz * S, (bx + 1) * S, (bz + 1) * S], col = new VoxelCollision(meta, cache, now);
  do { col.prefetch({ x: box[0] + S / 2, y: 0, z: box[1] + S / 2 }, { x: 0, y: 0, z: 0 }); await new Promise((r) => setImmediate(r)); } while (!col.ready);
  const r = finder.block(col, box).next();
  if (!r.done) throw new Error('bake-stands: the finder yielded with no time limit');
  for (const s of r.value) stands.push(standRecord(s));
  col.release();
}
fs.writeFileSync(out, JSON.stringify({ buildId: meta.world.buildId, finder: FINDER_VERSION, stands }));
const n = (k) => stands.filter((s) => (k === 'car' ? s.c : s.t === k)).length;
console.log(`stands: ${stands.length} over ${nx * nz} blocks (${['car', 'helicopter', 'fireHelicopter', 'boat', 'fireBoat', 'zille', 'kayak', 'hovercraft', 'floatplane', 'fighter', 'paraglider', 'jetpack', 'wingsuit', 'skateboard', 'quad', 'gyroplane', 'glider', 'jet', 'bomberPlane'].map((k) => `${n(k)} ${k}`).join(', ')}) in ${((performance.now() - t0) / 1000).toFixed(1)} s -> ${out}`);
