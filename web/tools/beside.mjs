#!/usr/bin/env node
// A branch beside main: the same view of the world rendered from a worktree's own src and web/public and from the main
// checkout's, side by side in one PNG, for the lead agent to look at before handing a branch to the owner.
//
//   node tools/beside.mjs CAM|QUERY [--branch DIR] [--base DIR] [--crop R] [--q "k=v&..."] [--size 960x600] [--out FILE]
//
// CAM: x,y,z,tx,ty,tz as ?cam= (the project grid's metres); or a query of the world page (view=dom&hour=22,
// focus=bld:123). --branch: the worktree (default: this checkout), --base: what it is set beside (default: the main
// checkout, as it is on disk). --crop R (default 320; 0: the whole city, up to a minute a side) loads the tiles within
// R m of the target only. Both pages are shot with what moves held still (as tools/shoot.mjs), served in dev mode by
// the kept vites (tools/keeper.mjs; a worktree's own web/public as tools/wt.sh vite-own serves it). Writes FILE
// (default data/cache/beside/<branch>.png: open it with Read) with each side's branch and commit over it, and the
// share of pixels that differ by more than 24 levels.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { holdStill, keeper, settled } from './keeper.mjs';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HELP = 'usage: node tools/beside.mjs CAM|QUERY [--branch DIR] [--base DIR] [--crop R] [--q "k=v&..."] [--size 960x600] [--out FILE]';
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
const opt = { view: null, branch: path.dirname(WEB), base: null, crop: '320', q: '', size: '960x600', out: null };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], v = () => argv[++i];
  if (a === '--branch') opt.branch = path.resolve(v());
  else if (a === '--base') opt.base = path.resolve(v());
  else if (a === '--crop') opt.crop = v();
  else if (a === '--q') opt.q = v();
  else if (a === '--size') opt.size = v();
  else if (a === '--out') opt.out = v();
  else if (a === '-h' || a === '--help') { console.log(HELP); process.exit(0); }
  else if (!a.startsWith('--') && !opt.view) opt.view = a;
  else { console.error('unknown argument', a, '\n' + HELP); process.exit(2); }
}
if (!opt.view) { console.error(HELP); process.exit(2); }
opt.base ??= git(WEB, 'worktree', 'list', '--porcelain').split('\n')[0].replace(/^worktree /, '');
const t0 = Date.now(), secs = () => ((Date.now() - t0) / 1000).toFixed(1);

const q = new URLSearchParams({ play: '', ui: '0', autores: '0', weather: 'clear', date: '7-15', hour: '13' });
for (const part of [/^-?[\d.]+(,-?[\d.]+){5}$/.test(opt.view) ? `cam=${opt.view}` : opt.view, opt.q, +opt.crop ? `crop=${opt.crop}` : ''])
  for (const [k, v] of new URLSearchParams(part)) q.set(k, v);
const label = (dir) => {
  const dirty = git(dir, 'status', '--porcelain', '--', 'web/src', 'web/public').length ? ', changes not committed' : '';
  return `${git(dir, 'rev-parse', '--abbrev-ref', 'HEAD')} ${git(dir, 'rev-parse', '--short', 'HEAD')}${dirty}`;
};
const sides = [opt.base, opt.branch].map((dir) => ({ dir, label: label(dir) }));

const k = await keeper();
const [w, h] = opt.size.split('x').map(Number);
const browser = await k.browser();
try {
  const shots = await Promise.all(sides.map(async (s) => {
    const url = await k.vite(path.join(s.dir, 'web'), path.join(s.dir, 'web/public'));
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${url}?${q}`, { waitUntil: 'commit' });
    await settled(page);
    await holdStill(page);
    await page.waitForTimeout(800);
    const png = await page.screenshot();
    if (errors.length) console.log(`${s.label}: page errors: ${errors.slice(0, 3).join(' | ')}`);
    console.log(`${s.label} shot at ${secs()} s`);
    return png.toString('base64');
  }));
  const page = await browser.newPage();
  const r = await page.evaluate(async ([shots, labels, title]) => {
    const ims = await Promise.all(shots.map(async (s) => { const im = new Image(); im.src = `data:image/png;base64,${s}`; await im.decode(); return im; }));
    const W = ims[0].width, H = ims[0].height, pad = 6, top = 40, c = document.createElement('canvas');
    c.width = 2 * W + 3 * pad; c.height = H + top + pad;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#1d1f22'; g.fillRect(0, 0, c.width, c.height);
    ims.forEach((im, i) => g.drawImage(im, pad + i * (W + pad), top));
    const a = g.getImageData(pad, top, W, H).data, b = g.getImageData(2 * pad + W, top, W, H).data;
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) n++;
    const px24 = (100 * n) / (W * H);
    g.fillStyle = '#e8e8e8'; g.font = '12px sans-serif'; g.fillText(`${title}   (px > 24: ${px24.toFixed(2)} %)`, pad, 14);
    g.font = 'bold 13px sans-serif';
    labels.forEach((l, i) => g.fillText(l, pad + i * (W + pad), 33));
    return { png: c.toDataURL('image/png').split(',')[1], px24 };
  }, [shots, sides.map((s, i) => `${i ? 'branch' : 'base'}: ${s.label}`), `?${decodeURIComponent(q.toString())}`]);
  const out = path.resolve(opt.out ?? path.join(WEB, '..', 'data/cache/beside', `${path.basename(opt.branch)}.png`));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(r.png, 'base64'));
  console.log(`${out} in ${secs()} s (px > 24: ${r.px24.toFixed(2)} %)`);
} finally {
  await browser.close();
}
