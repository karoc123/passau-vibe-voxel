#!/usr/bin/env node
// Where two tiles meet over level ground, the seam must not show. Each tile draws its faces out through its border
// even into the next tile's solid (the next tile may not be shown yet), their top edge 1/64 m under the tops that meet
// there (mesher.worker.ts INNER): hidden, as long as nothing draws them before those tops. In the page (the kept vite
// dev server, headless Chrome, a tiny real scene: four tiles with their foliage meeting on a meadow, the lowest
// graphics preset), the tiles are drawn once more, each mesh with its own material's depth test and depth offset but
// coloured by what the face is, from eyes a few centimetres either side of the seam looking along it (a face in the
// seam's plane is edge-on there: a depth offset that grows with a face's slope is at its largest), a metre off it, and
// from above: no pixel may be a side face in the seam's plane under the ground's top where the ground's top covers
// it, along the stretch where the ground is level across the seam. (Where the two tiles' tops leave a pixel between
// them -- their edges along the seam are cut at different places -- the face under it shows, as it is there to.)
// (Real data: after a rebuild that moves the meadow, the scene check fails and another seam is to be picked.)
// The levels guard (in this gate as it draws the same tiles): a 2, 4 or 8 m level only reduces the 1 m result (its
// coarse.ts patch of the edits, the shader's season rule: a bare crown drawn coarse is its 1 m skeleton averaged, not a
// brown mass). A wood on a hill (Freudenhain, ~150-450 m off) drawn once at 1 m and once forced coarse (city.ts 'far':
// 2 m), from one camera, each against its own shot with the city hidden; both blurred to the 2 m cell's size at the
// nearest trees (k px blocks): the blocks' cover (not the sky) and their mean colour compared. In July, in January,
// and in July after a blast cut a notch into the crowns on the skyline (a page's own host with ?edits=1): there the
// blocks the blast changed at 1 m are to change coarse too (the patch). Measured 2026-12-05: colour off by ~22 of 255
// (cover 1.01, 4 darker) in July, ~31 (1.03, 1-4 darker) in January, ~22 after the blast with 0.82 of its 39 blocks
// changed coarse; the January wood's old rule (four fifths of a bare crown's blocks kept) was off by ~36 (1.05, 16
// darker), a coarse level that ignored the edits changed none of the blast's blocks.
// usage (in web/): node tools/seam-view.mjs [--shots DIR] (the levels guard's shots, to look at)
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './data-dir.mjs';
import { imp } from './lib.mjs';
import { pageServer } from './page-gate.mjs';
console.log('PLAN 12');
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;

// the seam between the tiles 40_12 and 40_13 (?cam= in the project grid; world metres: the plane z = SEAM, the meadow's
// top at TOP, level on both sides from x = LEVEL[0] to LEVEL[1]), where the line was seen
const Q = 'cam=-1023.7,104.3,-384,-1021.4,103,-383.5&crop=64&ui=0&autores=0&weather=clear&date=7-15&hour=13&taa=0'
  + '&res=0.6&detail=0.5&shadow=1024&ao=0&bloom=0&tilt=0&refl=0&lodpx=2.2';
const SEAM = 1664, TOP = 103, X0 = 5120.3, LEVEL = [5120, 5150];
// eyes and what they look at (world metres): along the seam from either side of it, and down on it
const VIEWS = [
  ...[0.04, 0.01, -0.01, -0.04, 1, -1].map((e) => ({ name: `along the seam, ${e} m off it`, eye: [X0, TOP + 1.3, SEAM + e], at: [X0 + 2.3, TOP, SEAM + 0.5 * Math.sign(e)] })),
  { name: 'from above, the south', eye: [5135, TOP + 37, SEAM + 25], at: [5135, TOP, SEAM] },
  { name: 'from above, the north', eye: [5135, TOP + 37, SEAM - 25], at: [5135, TOP, SEAM] },
];

const { url, browser } = await pageServer(dataDir);
const results = [];
const check = (name, pass, detail) => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(detail)}`); };
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${url}?${Q}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 300000 });
  await page.waitForFunction(() => { const c = window.__three.city(); return c?.complete && c?.settled && window.__streamer?.idle; }, null, { timeout: 300000, polling: 200 });
  const seen = await page.evaluate(([views, seam, top, level]) => {
    const T = window.__three, group = window.__streamer.group, R = T.renderer, gl = R.getContext(), cam = T.camera;
    const SM = T.scene.children.find((o) => o.material?.isShaderMaterial).material.constructor;
    // a tile material's stand-in: its vertices where the tiles' shader puts them (the height's part under a metre,
    // voxelMaterial.ts SUB_Y), its side, depth test and depth offset; red a face up or down, green any other, blue such
    // a one in the seam's plane under the ground's top where it is level; or (only.value 1) the faces up or down alone
    const stand = new Map(), only = { value: 0 };
    const standIn = (m) => {
      if (!stand.has(m)) stand.set(m, new SM({
        uniforms: { uSeam: { value: seam }, uTop: { value: top }, uX0: { value: level[0] }, uX1: { value: level[1] }, uOnly: only },
        vertexShader: `attribute vec4 vattr; varying vec3 wp; varying float flat_;
          void main() { vec3 p = position; p.y += floor(vattr.y / 4.0 + 0.01) / 64.0; flat_ = mod(vattr.x, 8.0) > 3.5 ? 1.0 : 0.0;
            wp = (modelMatrix * vec4(p, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
        fragmentShader: `uniform float uSeam; uniform float uTop; uniform float uX0; uniform float uX1; uniform float uOnly; varying vec3 wp; varying float flat_;
          void main() { if (uOnly > 0.5 && flat_ < 0.5) discard;
            gl_FragColor = flat_ > 0.5 ? vec4(1.0, 0.0, 0.0, 1.0) : abs(wp.z - uSeam) < 0.004 && wp.y < uTop - 0.002 && wp.x > uX0 && wp.x < uX1 ? vec4(0.0, 0.0, 1.0, 1.0) : vec4(0.0, 1.0, 0.0, 1.0); }`,
        side: m.side, depthFunc: m.depthFunc, polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits,
      }));
      return stand.get(m);
    };
    const meshes = [];
    group.traverse((o) => { if (o.isMesh) meshes.push([o, o.material]); });
    const offset = meshes.filter(([o, m]) => o.visible && m.polygonOffset).length;
    for (const [o, m] of meshes) o.material = standIn(m);
    const was = [cam.position.clone(), cam.quaternion.clone()], W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(W * H * 4), tops = new Uint8Array(W * H * 4);
    const out = [];
    for (const v of views) {
      cam.position.set(...v.eye); cam.lookAt(...v.at); cam.updateMatrixWorld();
      const draw = (o, into) => { only.value = o; R.setRenderTarget(null); R.setClearColor(0x000000, 1); R.clear(); R.render(group, cam); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, into); };
      draw(0, px); draw(1, tops);
      let flat = 0, over = 0, between = 0;
      for (let i = 0; i < px.length; i += 4) { if (px[i] > 127) flat++; else if (px[i + 2] > 127) { if (tops[i] > 127) over++; else between++; } }
      out.push({ name: v.name, over, between, ground: +(flat / (W * H)).toFixed(2) });
    }
    for (const [o, m] of meshes) o.material = m;
    cam.position.copy(was[0]); cam.quaternion.copy(was[1]); cam.updateMatrixWorld();
    return { views: out, offset, meshes: meshes.length };
  }, [VIEWS, SEAM, TOP, LEVEL]);
  // (the scene is what the check is about: the ground in view, and tiles drawn with a depth offset, the foliage's)
  check('scene', seen.offset >= 2 && seen.views.every((v) => v.ground > 0.2), { meshes: seen.meshes, 'drawn with a depth offset': seen.offset, want: 'at least 2, and the ground over a fifth of each view' });
  for (const v of seen.views) check(`seam hidden ${v.name}`, v.over === 0, { 'pixels of a border face drawn over the top covering it': v.over, 'in a gap between the tops': v.between, ground: v.ground });
  await page.close();

  // The levels guard: July (then the blast), January
  const LQ = 'play&edits=1&cam=133,100,106,300,86,-61&crop=260&ui=0&autores=0&weather=clear&hour=12&taa=0'
    + '&res=1&detail=1&shadow=2048&ao=0&bloom=0&tilt=0&refl=0';
  // the blast: spheres (r 10 m) over a 60 x 30 m notch of the crowns on the skyline (map metres, height in cells)
  const NOTCH = { x: 6395, z: 1982, y: [98, 110] };
  // the coarse cell (m) and the nearest trees' distance (m) the blur is sized for; the bounds a shot keeps to
  const CELL = 2, NEAR = 150, MAX_COLOUR = 33, MAX_LUM = 10, COVER = [0.96, 1.04], BLAST_BLOCKS = 20, BLAST_SEEN = 0.6;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const levels = async (date, blast) => {
    const p = await browser.newPage({ viewport: { width: 960, height: 600 } });
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${url}?${LQ}&date=${date}`);
    await p.waitForFunction(() => window.__ready === true, null, { timeout: 300000 });
    await p.evaluate(() => { if (window.__life) window.__life.group.visible = false; });
    // (the shadow map is redrawn a while after the city settles: city.ts, main.ts stillDue)
    const settle = async () => {
      await p.waitForTimeout(300);
      await p.waitForFunction(() => { const c = window.__three.city(); return c?.complete && c?.settled && window.__streamer?.idle; }, null, { timeout: 300000, polling: 200 });
      await p.waitForTimeout(1000);
    };
    const grab = async (name) => { const b = await p.screenshot(shots ? { path: path.join(shots, `${name}.png`) } : {}); return b.toString('base64'); };
    const hidden = async (name) => {
      await p.evaluate(() => { window.__streamer.group.visible = false; });
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const b = await grab(name);
      await p.evaluate(() => { window.__streamer.group.visible = true; });
      return b;
    };
    const pair = async (tag) => {
      const out = [];
      for (const mode of ['off', 'far']) {
        await p.evaluate((m) => window.__three.city().setLod({ mode: m, px: 0.05 }), mode);
        await settle();
        out.push(await grab(`${tag}-${mode}`), await hidden(`${tag}-${mode}-bg`));
      }
      return out;
    };
    // per k px block: the share of pixels not the city-hidden shot's (cover) and the mean colour, of each image pair
    const blocks = (pairs) => p.evaluate(async ([pairs, cell, near]) => {
      const px = async (b64) => {
        const bm = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
        const c = new OffscreenCanvas(bm.width, bm.height).getContext('2d');
        c.drawImage(bm, 0, 0);
        return c.getImageData(0, 0, bm.width, bm.height);
      };
      const cam = window.__three.camera;
      return Promise.all(pairs.map(async ([a, b]) => {
        const [I, B] = await Promise.all([px(a), px(b)]), W = I.width, H = I.height;
        const k = Math.max(2, Math.round(cell * H / (2 * near * Math.tan(cam.fov * Math.PI / 360)))), cover = [], colour = [];
        for (let by = 0; by + k <= H; by += k) for (let bx = 0; bx + k <= W; bx += k) {
          let n = 0; const m = [0, 0, 0];
          for (let y = by; y < by + k; y++) for (let x = bx; x < bx + k; x++) {
            const i = 4 * (x + W * y);
            if (Math.max(Math.abs(I.data[i] - B.data[i]), Math.abs(I.data[i + 1] - B.data[i + 1]), Math.abs(I.data[i + 2] - B.data[i + 2])) > 24) n++;
            for (let j = 0; j < 3; j++) m[j] += I.data[i + j];
          }
          cover.push(n / (k * k)); colour.push(m.map((v) => v / (k * k)));
        }
        return { k, cover, colour };
      }));
    }, [pairs, CELL, NEAR]);
    const dCol = (a, b) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 3;
    const compare = ([f, c]) => {
      let sf = 0, sc = 0, n = 0, d = 0, l = 0;
      for (let i = 0; i < f.cover.length; i++) {
        sf += f.cover[i]; sc += c.cover[i];
        if (f.cover[i] > 0 || c.cover[i] > 0) { n++; d += dCol(f.colour[i], c.colour[i]); l += (c.colour[i][0] + c.colour[i][1] + c.colour[i][2] - f.colour[i][0] - f.colour[i][1] - f.colour[i][2]) / 3; }
      }
      return { k: f.k, cover: +(sc / sf).toFixed(3), colour: +(d / n).toFixed(1), lighter: +(l / n).toFixed(1), seen: +(sf / f.cover.length).toFixed(2) };
    };
    const [f0, f0b, c0, c0b] = await pair(date);
    const before = await blocks([[f0, f0b], [c0, c0b]]);
    const res = { [date]: compare(before) };
    if (blast) {
      const L = await imp('src/core/layers.ts'), fr = await p.evaluate(() => window.__sim.model.frame), ops = [];
      for (let a = -42; a <= 42; a += 14) for (let b = 0; b <= 42; b += 14) for (const y of NOTCH.y) {
        const [col, row] = L.mapToGrid(fr, Math.round(NOTCH.x + (a + b) / Math.SQRT2), Math.round(NOTCH.z + (a - b) / Math.SQRT2));
        ops.push({ kind: 'sphere', col, row, z: L.cellToAbsZ(fr, y), r: 14, colour: 0 });
      }
      const hit = await p.evaluate(async (ops) => {
        const nodes = new Set();
        for (const op of ops) for (const n of await window.__sim.edit(op)) nodes.add(n.join('_'));
        return nodes.size;
      }, ops);
      const [f1, f1b, c1, c1b] = await pair(`${date}-blast`);
      const after = await blocks([[f1, f1b], [c1, c1b]]);
      // the blocks the blast changed at 1 m (their colour by over 20), and of them those it changed coarse (over 10)
      let changed = 0, too = 0;
      for (let i = 0; i < after[0].colour.length; i++) {
        if (dCol(before[0].colour[i], after[0].colour[i]) <= 20) continue;
        changed++;
        if (dCol(before[1].colour[i], after[1].colour[i]) > 10) too++;
      }
      res[`${date} after a blast`] = { ...compare(after), nodes: hit, 'blocks changed at 1 m': changed, 'changed coarse too': +(too / Math.max(1, changed)).toFixed(2) };
    }
    await p.close();
    return res;
  };
  const L = { ...(await levels('7-15', true)), ...(await levels('1-15', false)) };
  for (const [name, r] of Object.entries(L)) {
    check(`levels ${name}`, r.seen > 0.3 && r.colour <= MAX_COLOUR && Math.abs(r.lighter) <= MAX_LUM && r.cover >= COVER[0] && r.cover <= COVER[1]
      && (r.nodes === undefined || (r.nodes > 0 && r['blocks changed at 1 m'] >= BLAST_BLOCKS && r['changed coarse too'] >= BLAST_SEEN)),
      { ...r, want: `the city over 0.3 of the 1 m shot; blurred to ${CELL} m, the coarse shot's colour off by at most ${MAX_COLOUR}, no more than ${MAX_LUM} lighter or darker, its cover ${COVER.join('-')} of the 1 m one's${r.nodes === undefined ? '' : `; the blast in the shot (${BLAST_BLOCKS} blocks or more), ${BLAST_SEEN} of them changed coarse too`}` });
  }
  if (errors.length) check('page_errors', false, errors.slice(0, 5));
} finally {
  await browser.close();
}
process.exit(results.length && results.every(Boolean) ? 0 : 1);
