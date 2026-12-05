#!/usr/bin/env node
// The model bench: one model or construct rendered alone from a few sides into one sheet, in a few seconds, for the
// agent building or reviewing its look (the world page takes a minute to show one car).
//
//   node tools/bench.mjs MODEL [--views fl,front,left,back,br,top] [--size 480x360] [--out DIR] [--list]
//
// MODEL (src/bench.ts): vehicle:ID[:near|far|open|all], craft:TYPE[:near|far|both], ship:boat|ship[:near|far|both],
// module:PATH#EXPORT (any src/ module's function returning an Object3D: a builder's new construct), or a bare name
// (armouredCar, fighter:both). set:NAME is a set piece: tools/preview.mjs NAME with the arguments after it.
// Views: fl front left back br right top under, or AZ/EL in degrees (azimuth 0 in front, 90 on the model's left).
// The page and Chrome are kept running between calls (tools/keeper.mjs), sources read as they are now: an edit shows
// on the next call. Writes DIR (default data/cache/bench/MODEL/): sheet.png (open it with Read) and <view>.png.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { keeper } from './keeper.mjs';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HELP = 'usage: node tools/bench.mjs MODEL [--views fl,front,left,back,br,top] [--size 480x360] [--out DIR] [--list]\n'
  + '       node tools/bench.mjs set:NAME [preview.mjs options]';
const t0 = Date.now();
const opt = { model: null, views: 'fl,front,left,back,br,top', size: '480x360', out: null, list: false };
const argv = process.argv.slice(2);
if (argv[0]?.startsWith('set:')) {
  const r = spawnSync(process.execPath, [path.join(WEB, 'tools/preview.mjs'), argv[0].slice(4), ...argv.slice(1)], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], v = () => argv[++i];
  if (a === '--views') opt.views = v();
  else if (a === '--size') opt.size = v();
  else if (a === '--out') opt.out = v();
  else if (a === '--list') opt.list = true;
  else if (a === '-h' || a === '--help') { console.log(HELP); process.exit(0); }
  else if (!a.startsWith('--') && !opt.model) opt.model = a;
  else { console.error('unknown argument', a, '\n' + HELP); process.exit(2); }
}
if (!opt.model && !opt.list) { console.error(HELP); process.exit(2); }

const k = await keeper(), [base, browser] = await Promise.all([k.vite(), k.browser()]);
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
try {
  await page.goto(`${base}bench.html${opt.list ? '' : `?model=${encodeURIComponent(opt.model)}`}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__bench, null, { timeout: 120000 });
  if (opt.list) {
    for (const [kind, names] of Object.entries(await page.evaluate(() => window.__bench.list))) console.log(`${kind.padEnd(8)} ${names.join(' ')}`);
  } else {
    const err = await page.evaluate(() => window.__bench.error);
    if (err) throw new Error(err);
    const [w, h] = opt.size.split('x').map(Number), views = opt.views.split(',');
    const r = await page.evaluate(([v, w, h]) => window.__bench.shoot(v, w, h), [views, w, h]);
    const out = path.resolve(opt.out ?? path.join(WEB, '..', 'data/cache/bench', opt.model.replace(/[^\w.-]+/g, '_')));
    fs.mkdirSync(out, { recursive: true });
    for (const [name, b64] of Object.entries(r.views)) fs.writeFileSync(path.join(out, `${name.replace(/[^\w-]+/g, '_')}.png`), Buffer.from(b64, 'base64'));
    fs.writeFileSync(path.join(out, 'sheet.png'), Buffer.from(r.sheet, 'base64'));
    console.log(await page.evaluate(() => window.__bench.info));
    console.log(`${path.join(out, 'sheet.png')} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  if (errors.length) console.log(`page errors: ${errors.slice(0, 5).join(' | ')}`);
  await browser.close();
}
