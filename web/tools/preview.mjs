#!/usr/bin/env node
// A set piece as it builds now, beside its photographs: for the agent building it by hand, in seconds.
//
//   node tools/preview.mjs NAME [--fresh] [--size 640x420] [--out DIR]
//
// NAME: a set piece (scripts/passau.py SET_PIECES: stpaul, dom, oberhaus, mariahilf, ...). scripts/preview.py builds
// it again alone over the volume as the set pieces find it (cached; --fresh takes that again, about a minute: after a
// change to anything before the set pieces) and hands its level-1 node files over; this page and its meshers load them in
// place of the shipped ones (served by the page's route) and shoots the piece from the north, east, south and west, from
// above at the bearing of its photographs, and at eye height from the street (scripts/preview_photos.json: the views
// and the Commons files per piece). The photographs come from Wikimedia Commons once (data/cache/photos/, never
// committed) with their author and licence. Writes DIR (default data/cache/preview/NAME/): sheet.png (each render
// beside its photographs, the credits under them: open it with Read), the renders as <view>.png, credits.txt.
// What the set piece's build noted, and colours the shipped palette lacks, are printed. The page is served and shot by
// the kept vite and Chrome (tools/keeper.mjs, as tools/bench.mjs; also `node tools/bench.mjs set:NAME`).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdStill, keeper, settled } from './keeper.mjs';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.dirname(WEB);

const HELP = 'usage: node tools/preview.mjs NAME [--fresh] [--size 640x420] [--out DIR]';
const opt = { name: null, fresh: false, size: '640x420', out: null };
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i], v = () => process.argv[++i];
  if (a === '--fresh') opt.fresh = true;
  else if (a === '--size') opt.size = v();
  else if (a === '--out') opt.out = v();
  else if (a === '-h' || a === '--help') { console.log(HELP); process.exit(0); }
  else if (!a.startsWith('--') && !opt.name) opt.name = a;
  else { console.error('unknown argument', a, '\n' + HELP); process.exit(2); }
}
if (!opt.name) { console.error(HELP); process.exit(2); }
const OUT = path.resolve(opt.out ?? path.join(ROOT, 'data/cache/preview', opt.name));
const PHOTOS = path.join(ROOT, 'data/cache/photos');
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const secs = () => ((Date.now() - t0) / 1000).toFixed(1);

const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/preview_photos.json'), 'utf8'))[opt.name] ?? { views: {}, photos: [] };
const peds = spec.views?.ped ?? [225];

// --- the set piece's columns (scripts/preview.py) and the photographs, side by side --------------------------------
function columns() {
  return new Promise((res, rej) => {
    const p = spawn('uv', ['run', 'python', 'scripts/preview.py', opt.name, ...(opt.fresh ? ['--fresh'] : []), '--ped', ...peds.map(String)],
      { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] });
    p.on('exit', (c) => (c ? rej(new Error(`scripts/preview.py exited ${c}`)) : res(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cache/preview', opt.name, 'nodes.json'), 'utf8')))));
  });
}

// (a generic client name: Commons asks automated clients for one)
const UA = { 'User-Agent': 'voxel-set-piece-preview/1.0' };
const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
async function photo(file) {
  const key = file.replace(/[^\w.-]+/g, '_'), img = path.join(PHOTOS, key), info = `${img}.json`;
  if (fs.existsSync(info) && fs.existsSync(img)) return { ...JSON.parse(fs.readFileSync(info, 'utf8')), path: img };
  const q = new URLSearchParams({ action: 'query', format: 'json', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '800' });
  const r = await (await fetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers: UA })).json();
  const page = Object.values(r.query?.pages ?? {})[0], ii = page?.imageinfo?.[0];
  if (!ii) throw new Error(`not on Commons: ${file}`);
  const m = ii.extmetadata ?? {};
  const meta = { file, author: strip(m.Artist?.value) || 'unknown', licence: strip(m.LicenseShortName?.value) || 'unknown', url: ii.descriptionurl };
  const bytes = Buffer.from(await (await fetch(ii.thumburl ?? ii.url, { headers: UA })).arrayBuffer());
  fs.mkdirSync(PHOTOS, { recursive: true });
  fs.writeFileSync(img, bytes);
  fs.writeFileSync(info, JSON.stringify(meta));
  return { ...meta, path: img };
}
const photos = Promise.all(spec.photos.map(async (p) => {
  try { return { ...p, ...(await photo(p.file)) }; } catch (e) { console.warn(`photo ${p.file}: ${e.message}`); return null; }
}));

// --- the views -----------------------------------------------------------------------------------------------------
// [name, camera, target] in the viewer's metres (x: map column, y: height, z: map row; north is -z)
function views(cols, fov, aspect) {
  const [r0, r1, c0, c1, z0, z1] = cols.piece ?? [...cols.box, cols.ground, cols.top];
  const cx = (c0 + c1) / 2, cz = (r0 + r1) / 2, ground = cols.ground, top = Math.max(z1, ground + 4);
  const target = [cx, ground + (top - ground) * 0.45, cz];
  const half = (fov * Math.PI) / 360, halfH = Math.atan(Math.tan(half) * aspect);
  const hx = (c1 - c0) / 2, hz = (r1 - r0) / 2, hy = (top - ground) / 2;
  const at = (az, el) => {
    const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
    // (fits the piece's box seen from there: its extent across the view and up it)
    const across = Math.abs(Math.cos(a)) * hx + Math.abs(Math.sin(a)) * hz, deep = Math.abs(Math.sin(a)) * hx + Math.abs(Math.cos(a)) * hz;
    const up = hy * Math.cos(e) + deep * Math.sin(e);
    const d = 0.5 * deep * Math.cos(e) + 1.08 * Math.max(across / Math.tan(halfH), up / Math.tan(half));
    return [target[0] + Math.sin(a) * Math.cos(e) * d, target[1] + Math.sin(e) * d, target[2] - Math.cos(a) * Math.cos(e) * d];
  };
  const t = spec.views?.top ?? { az: 210, el: 45 };
  const out = [['n', at(0, 10), target], ['e', at(90, 10), target], ['s', at(180, 10), target], ['w', at(270, 10), target],
    ['top', at(t.az, t.el), target]];
  cols.eyes.forEach(([x, y, z], i) => out.push([i ? `ped${i + 1}` : 'ped', [x, y, z], [cx, y + (top - y) * 0.35, cz], 75]));
  return out;
}

let browser = null;
try {
  const k = await keeper();
  const [cols, url] = await Promise.all([columns(), k.vite()]);
  browser = await k.browser();
  console.log(`columns in ${secs()} s`);
  const [w, h] = opt.size.split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const meta = JSON.parse(fs.readFileSync(path.join(WEB, 'public/data/meta.json'), 'utf8'));
  const [ox, oz] = meta.origin ?? [0, 0];
  const vs = views(cols, 50, w / h);
  const [, p0, t0_] = vs[0];
  const proj = (v) => [v[0] + ox, v[1], v[2] + oz];
  const m = 180, [r0, r1, c0, c1] = cols.box;
  const q = new URLSearchParams({ play: '', ui: '0', autores: '0', weather: 'clear', date: '7-15', hour: '13',
    cam: [...proj(p0), ...proj(t0_)].map((v) => v.toFixed(1)).join(','), crop: [c0 - m + ox, r0 - m + oz, c1 + m + ox, r1 + m + oz].join(',') });
  // the set piece's node files in place of the shipped ones, for the page and its meshers alike (each loads its
  // nodes' files; the page's world model is a mirror only its log writes)
  const files = new Map();
  for (const n of cols.nodes) for (const [s, f] of [['1', n.base], ['1f', n.foliage]]) if (f) files.set(`${s}/${n.tx}_${n.ty}`, Buffer.from(f, 'base64'));
  let served = 0;
  await page.context().route(/\/tiles\/(1f?)\/(\d+_\d+)\.bin(\?.*)?$/, (route) => {
    const [, s, k] = route.request().url().match(/\/tiles\/(1f?)\/(\d+_\d+)\.bin/);
    const body = files.get(`${s}/${k}`);
    if (!body) return route.fallback();
    served++;
    return route.fulfill({ status: 200, contentType: 'application/octet-stream', body });
  });
  await page.goto(`${url}?${q}`, { waitUntil: 'commit' });
  const settle = () => settled(page);
  await settle();
  await holdStill(page);
  await page.evaluate(() => {
    const T = window.__three;
    // (the map's camera kept over what is under it, never looking up, landing near the street: not for the eye's view)
    T.nav.clamp = () => {}; T.controls.maxPolarAngle = Math.PI; T.controls.minDistance = 0;
  });
  console.log(`page ready in ${secs()} s (${served} of the piece's ${files.size} node files served so far)`);
  const shots = {}, took = [];
  for (const [name, pos, target, fov] of vs) {
    await page.evaluate(([pos, target, fov]) => {
      const T = window.__three;
      T.camera.fov = fov; T.camera.updateProjectionMatrix();
      T.camera.position.set(...pos); T.controls.target.set(...target); T.controls.update();
    }, [pos, target, fov ?? 50]);
    await page.waitForTimeout(150);
    await settle();
    await page.evaluate(() => window.__three.daylight.redrawShadow(true));
    await page.waitForTimeout(250);
    const png = await page.screenshot();
    fs.writeFileSync(path.join(OUT, `${name}.png`), png);
    shots[name] = png.toString('base64');
    took.push(`${name} ${secs()}`);
  }
  const lod = await page.evaluate(() => window.__three.city()?.lod?.shownBy ?? null).catch(() => null);
  console.log(`views in ${secs()} s (each done at: ${took.join(', ')}; nodes shown per level ${JSON.stringify(lod)})`);

  // --- the sheet: each view's render, its photographs beside it, their credits under them ----------------------------
  const ph = (await photos).filter(Boolean);
  const rows = vs.map(([name]) => ({ name, render: shots[name], photos: ph.filter((p) => p.view === name).map((p) => ({ b64: fs.readFileSync(p.path).toString('base64'), credit: `${p.file} -- ${p.author}, ${p.licence}` })) }));
  const credits = ph.map((p) => `${p.file}: ${p.author}, ${p.licence} (${p.url})`).join('\n');
  fs.writeFileSync(path.join(OUT, 'credits.txt'), `Photographs from Wikimedia Commons (data/cache/photos/, not committed):\n${credits}\n`);
  const sheet = await page.evaluate(async ([rows, w, h, title]) => {
    const load = async (s) => { const im = new Image(); im.src = `data:image/png;base64,${s}`; await im.decode(); return im; };
    const pad = 8, cap = 16, rowH = h + cap + pad;
    const imgs = await Promise.all(rows.map(async (r) => ({ ...r, im: await load(r.render), ps: await Promise.all(r.photos.map(async (p) => ({ ...p, im: await load(p.b64) }))) })));
    const width = Math.max(...imgs.map((r) => w + pad + r.ps.reduce((s, p) => s + Math.round((p.im.width * h) / p.im.height) + pad, 0)));
    const c = document.createElement('canvas');
    c.width = width + pad; c.height = 28 + imgs.length * rowH;
    const g = c.getContext('2d');
    g.fillStyle = '#1d1f22'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#e8e8e8'; g.font = 'bold 15px sans-serif'; g.fillText(title, pad, 19);
    g.font = '12px sans-serif';
    imgs.forEach((r, i) => {
      const y = 28 + i * rowH;
      g.drawImage(r.im, pad, y, w, h);
      g.fillStyle = '#e8e8e8'; g.fillText(`render: ${r.name}`, pad, y + h + 13);
      let x = pad + w + pad;
      for (const p of r.ps) {
        const pw = Math.round((p.im.width * h) / p.im.height);
        g.drawImage(p.im, x, y, pw, h);
        g.fillStyle = '#b8c4cc';
        g.save(); g.beginPath(); g.rect(x, y + h, pw, cap); g.clip(); g.fillText(p.credit, x, y + h + 13); g.restore();
        x += pw + pad;
      }
    });
    return c.toDataURL('image/png').split(',')[1];
  }, [rows, w, h, `${opt.name}: render (left) | Wikimedia Commons photographs (right; author, licence under each)`]);
  fs.writeFileSync(path.join(OUT, 'sheet.png'), Buffer.from(sheet, 'base64'));
  if (errors.length) console.log(`page errors: ${errors.slice(0, 5).join(' | ')}`);
  console.log(`${path.join(OUT, 'sheet.png')} in ${secs()} s (renders ${vs.map(([n]) => n).join(', ')}; credits.txt)`);
} finally {
  if (browser) await browser.close();
}
