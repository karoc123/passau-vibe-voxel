// The fire extinguisher (sim/weapons/extinguisher/, view/weapons/extinguisher/) through a host on a synthetic world:
// found lying about it goes into the utility slot by walking over it; its powder puts a fire out in a few seconds,
// shows on the own page and another's, and harms nothing; it empties after its magazine and its slot is free again.
// usage (in web/): node src/sim/weapons/extinguisher/gate.mjs; prints PASS lines, or FAIL and exit 1
import * as THREE from 'three';
import { imp, sessionLink, synthData } from '../../../../tools/lib.mjs';
console.log('PLAN 4');

const { nodeHost } = await imp('src/host/node.ts');
const { MirrorSimClient, CloneLink } = await imp('src/client/sim-client.ts');
const { STEP } = await imp('src/sim/road-net.ts');
const { weaponById } = await imp('src/sim/weapons/index.ts');
const { WeaponsView } = await imp('src/view/weapons/weapons-view.ts');
const { OUT_S } = await imp('src/sim/fires.ts');

// (m above its feet the host fires a walker's shots from)
const G = 5, X = 40, Z = 40, EYE = 1.28;
const { dir, data } = await synthData({ size: [128, 128], ground: () => G, surface: () => 'road', boxes: [] });
const host = nodeHost(dir, { world: 'tiles', physics: { bodies: false }, spawners: [], interest: 150 }, data), sim = host.sim;
const traffic = () => ({ roads: [], peds: [], ctrls: [] });
const players = [], checks = [];
const check = (ok, name) => { checks.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const add = (name, x, z) => {
  const link = sessionLink(host.connect(name)), c = new MirrorSimClient(new CloneLink(link), traffic(), null, host.hello);
  c.send({ kind: 'view', view: { focus: { x, z } } });
  c.send({ kind: 'request', request: { kind: 'walk', pose: { x, y: G, z, h: Math.PI, moving: false, arm: 'extinguisher' } } });
  const scene = new THREE.Scene(), view = new WeaponsView(scene, c);
  players.push({ c, link, view });
  return { c, scene, view };
};
const eye = new THREE.Vector3(X, G + 1.6, Z);
const tick = async (n, before = () => {}) => {
  for (let i = 0; i < n; i++) {
    before();
    for (const p of players) p.c.update(STEP);
    host.update(STEP);
    for (const p of players) { p.link.deliver(); p.view.update(STEP, [], eye, false); }
    await new Promise((resolve) => setImmediate(resolve));
  }
};
const A = add('holder', X, Z), O = add('observer', X + 3, Z - 2);
const w = weaponById('extinguisher'), size = w.magazine.size;
const powder = (scene) => { let n = 0; scene.traverse((o) => { if (o.name === 'extinguisher-stream' && o.visible) n++; }); return n; };

try {
  await tick(4);
  sim.loot.drop({ item: 'extinguisher' }, X, G, Z);
  await tick(3);
  check(w.kit === 'utility' && A.c.kit()?.held[2] === 'extinguisher' && A.c.kit()?.rounds.find(([id]) => id === 'extinguisher')?.[1] === size,
    `found lying about, it is taken into the utility slot, full (${size} bursts, ${(size / w.rate).toFixed(0)} s of powder)`);

  // a fire 4 m ahead: the powder on it puts it out in a few seconds, seen on both pages, the observer unharmed
  const spot = { x: X, z: Z - 4 };
  A.c.send({ kind: 'request', request: { kind: 'light', x: spot.x, z: spot.z } });
  await tick(4);
  const lit = sim.fires.all.size === 1;
  let out = null, ownSeen = 0, theirSeen = 0;
  const pitch = -Math.atan2(EYE, 4);
  for (let i = 0; i < 6 / STEP && out === null; i++) {
    await tick(1, () => A.c.send({ kind: 'fire', slot: 3, h: Math.PI, pitch }));
    ownSeen = Math.max(ownSeen, powder(A.scene)); theirSeen = Math.max(theirSeen, powder(O.scene));
    if (!sim.fires.all.size) out = (i + 1) * STEP;
  }
  check(lit && out !== null && out < OUT_S + 1 && ownSeen > 0 && theirSeen > 0,
    `its powder puts a fire 4 m off out (${out?.toFixed(2)} s), drawn on the own page and another's`);

  // (sprayed at the observer: no harm)
  const hp0 = sim.lives.hp(`player:${O.c.player}`), t0 = sim.tick;
  await tick(10, () => A.c.send({ kind: 'fire', slot: 3, h: Math.PI / 2 + Math.atan2(2, 3), pitch: -0.1 }));
  const hits = sim.eventsSince(t0).filter((e) => e.kind === 'shot' && e.hit?.kind === 'avatar').length;
  check(hits > 2 && sim.lives.hp(`player:${O.c.player}`) === hp0, `it harms nobody it is sprayed at (${hits} bursts on another player)`);

  // the trigger held until it is empty: then it is gone, the slot free for the next one found
  let left = A.c.kit()?.rounds.find(([id]) => id === 'extinguisher')?.[1] ?? 0;
  for (let i = 0; i < 30 / STEP && A.c.kit()?.held[2] === 'extinguisher'; i++) {
    await tick(1, () => A.c.send({ kind: 'fire', slot: 3, h: 0, pitch: 0 }));
    left = A.c.kit()?.rounds.find(([id]) => id === 'extinguisher')?.[1] ?? 0;
  }
  const spent = sim.eventsSince(0).filter((e) => e.kind === 'shot' && e.weapon === 'extinguisher').length;
  check(A.c.kit()?.held[2] === null && spent === size && left <= 1, `it empties after ${spent} bursts and the utility slot is free again`);
} finally { host.dispose(); }
process.exitCode = checks.every(Boolean) ? 0 : 1;
