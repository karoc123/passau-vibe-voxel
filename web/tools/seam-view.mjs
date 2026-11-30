#!/usr/bin/env node
// Where two tiles meet over level ground, the seam must not show. Each tile draws its faces out through its border
// even into the next tile's solid (the next tile may not be shown yet), their top edge 1/64 m under the tops that meet
// there (mesher.worker.ts INNER): hidden, as long as nothing draws them before those tops. In the page (its own vite
// dev server, headless Chrome, a tiny real scene: four tiles with their foliage meeting on a meadow, the lowest
// graphics preset), the tiles are drawn once more, each mesh with its own material's depth test and depth offset but
// coloured by what the face is, from eyes a few centimetres either side of the seam looking along it (a face in the
// seam's plane is edge-on there: a depth offset that grows with a face's slope is at its largest), a metre off it, and
// from above: no pixel may be a side face in the seam's plane under the ground's top where the ground's top covers
// it, along the stretch where the ground is level across the seam. (Where the two tiles' tops leave a pixel between
// them -- their edges along the seam are cut at different places -- the face under it shows, as it is there to.)
// (Real data: after a rebuild that moves the meadow, the scene check fails and another seam is to be picked.)
// usage (in web/): node tools/seam-view.mjs [--port 5268]
import { createRequire } from 'node:module';
import path from 'node:path';
import { createServer } from 'vite';
import { web } from './data-dir.mjs';

const require = createRequire(path.join(web, 'package.json'));
const { chromium } = require('playwright-core');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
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

const server = await createServer({ root: web, logLevel: 'error', server: { host: '127.0.0.1', port: +opt('--port', 5268) } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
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
  if (errors.length) check('page_errors', false, errors.slice(0, 5));
} finally {
  await browser.close();
  await server.close();
}
process.exit(results.length && results.every(Boolean) ? 0 : 1);
