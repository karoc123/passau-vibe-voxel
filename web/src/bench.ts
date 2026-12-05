// The model bench (bench.html, rendered by tools/bench.mjs): one model alone on a gridded ground in a plain daylight,
// with no world, tiles or sim, so that a look being built is seen in a second or two after each edit.
//   ?model=vehicle:ID[:near|far|open|all]  craft:TYPE[:near|far|both]  ship:boat|ship[:near|far|both]
//          module:PATH#EXPORT (an export of src/PATH: an Object3D or a { group }, or a function or a { look() } giving one,
//          called with no argument)
//   a bare name is looked up as a vehicle, a craft, then a ship
// Looks of several levels stand in a row left to right as seen from the front (+z, where the vehicles face).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CraftType, VehicleId } from './sim/contract/ids';
import { VEHICLE_IDS } from './sim/vehicles';
import { shipLook } from './view/boats';
import { CRAFT_TYPES } from './view/crafts';
import { vehicleMats } from './view/meshes';
import { craftLevel, vehicleLook } from './view/showroom';

type Look = { label: string; group: THREE.Object3D };
// name -> [azimuth, elevation] in degrees: azimuth 0 stands in front (+z), 90 on the model's left (+x)
const VIEWS: Record<string, [number, number]> = {
  fl: [35, 18], front: [0, 8], left: [90, 8], back: [180, 8], br: [215, 18], right: [270, 8], top: [20, 72], under: [30, -35],
};
const SHIPS = ['boat', 'ship'] as const;

async function looks(spec: string): Promise<Look[]> {
  let [kind, name = '', level = ''] = spec.split(':');
  if (!['vehicle', 'craft', 'ship', 'module'].includes(kind)) {
    [name, level] = [kind, name];
    kind = (VEHICLE_IDS as string[]).includes(name) ? 'vehicle' : (CRAFT_TYPES as string[]).includes(name) ? 'craft' : 'ship';
  }
  const levels = (all: string[], dflt: string) => {
    const want = level || dflt, out = want === 'all' || want === 'both' ? all : [want];
    if (out.some((l) => !all.includes(l))) throw new Error(`${spec}: level ${want}, not one of ${all.join(', ')}, both`);
    return out;
  };
  if (kind === 'vehicle') {
    if (!(VEHICLE_IDS as string[]).includes(name)) throw new Error(`no vehicle ${name}: ${VEHICLE_IDS.join(', ')}`);
    const mats = vehicleMats(new THREE.MeshBasicMaterial({ color: 0xfff3dd }));
    return levels(['near', 'open', 'far'], 'near').map((l) => ({ label: l, group: vehicleLook(name as VehicleId, l === 'far' ? 'far' : 'near', l === 'open', mats) }));
  }
  if (kind === 'craft') {
    if (!(CRAFT_TYPES as string[]).includes(name)) throw new Error(`no craft ${name}: ${CRAFT_TYPES.join(', ')}`);
    return levels(['near', 'far'], 'near').map((l) => ({ label: l, group: craftLevel(name as CraftType, l === 'far' ? 1 : 0) }));
  }
  if (kind === 'ship') {
    if (!(SHIPS as readonly string[]).includes(name)) throw new Error(`no vehicle, craft or ship ${name}`);
    return levels(['near', 'far'], 'near').map((l) => ({ label: l, group: shipLook(name as 'boat' | 'ship', l === 'near') }));
  }
  const [file, exp = 'default'] = name.split('#');
  const mod = await import(/* @vite-ignore */ `/src/${file}`);
  const v = mod[exp], made = typeof v === 'function' ? await v() : typeof v?.look === 'function' ? v.look() : v;
  const group = made instanceof THREE.Object3D ? made : made?.group;
  if (!(group instanceof THREE.Object3D)) throw new Error(`src/${file}#${exp}: no Object3D, { group }, function or { look() } giving one`);
  group.visible = true;
  return [{ label: exp, group }];
}

function triangles(o: THREE.Object3D) {
  let n = 0;
  o.traverseVisible((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const g = m.geometry as THREE.BufferGeometry, per = (g.index?.count ?? g.attributes.position?.count ?? 0) / 3;
    n += per * (m instanceof THREE.InstancedMesh ? m.count : 1);
  });
  return n;
}

async function bench(spec: string) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c9d3dc');
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight('#e4ecf3', '#8a8070', 1.4));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  // each look on its own at the origin, its bottom on the ground; shown one at a time
  const row = (await looks(spec)).map(({ label, group }) => {
    group.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(group), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    group.position.add(new THREE.Vector3(-c.x, -b.min.y, -c.z));
    group.traverse((o) => { if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) o.castShadow = o.receiveShadow = true; });
    scene.add(group);
    const sphere = new THREE.Sphere(new THREE.Vector3(0, s.y / 2, 0), Math.max(0.5, s.length() / 2));
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? s.x / 2 : -s.x / 2, i & 2 ? s.y / 2 : -s.y / 2, i & 4 ? s.z / 2 : -s.z / 2));
    return { label, group, sphere, corners, info: `${label} ${s.x.toFixed(1)}x${s.y.toFixed(1)}x${s.z.toFixed(1)} m ${(triangles(group) / 1000).toFixed(1)}k tris` };
  });
  const Rmax = Math.max(...row.map((l) => l.sphere.radius));

  // the ground: 1 m lines, every 10 m darker
  const size = Math.max(20, Math.ceil((Rmax * 4) / 10) * 10);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size * 40, size * 40), new THREE.MeshStandardMaterial({ color: '#a9a596', roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const fine = new THREE.GridHelper(size, size, '#8d897c', '#8d897c'), coarse = new THREE.GridHelper(size, size / 10, '#5c594f', '#5c594f');
  fine.position.y = 0.002; coarse.position.y = 0.004;
  scene.add(ground, fine, coarse);
  const show = (look: (typeof row)[number]) => {
    for (const l of row) l.group.visible = l === look;
    const R = look.sphere.radius;
    // (from the front right, high: every view gets some light and some shade)
    sun.position.set(-0.55 * R * 4, 1.1 * R * 4, 0.6 * R * 4);
    sun.target.position.copy(look.sphere.center);
    Object.assign(sun.shadow.camera, { left: -R * 1.6, right: R * 1.6, top: R * 1.6, bottom: -R * 1.6, near: 0.1, far: R * 10 });
    sun.shadow.camera.updateProjectionMatrix();
    camera.near = Math.max(0.01, R / 200); camera.far = R * 60;
  };

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const view = (name: string): [number, number] => {
    const v = VIEWS[name] ?? (name.match(/^(-?[\d.]+)\/(-?[\d.]+)$/)?.slice(1, 3).map(Number) as [number, number] | undefined);
    if (!v) throw new Error(`view ${name}: one of ${Object.keys(VIEWS).join(', ')} or AZ/EL`);
    return v;
  };
  return {
    info: `${spec}: ${row.map((l) => l.info).join(' | ')}`,
    /** each view of each look rendered at w x h, and a sheet of them under a title line (one look: its views in rows of
     * three; several: a column each), as PNGs in base64 */
    shoot(names: string[], w: number, h: number) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
      // (as near as every corner of the look's box stays in the frame)
      const fit = (corners: THREE.Vector3[], dir: THREE.Vector3) => {
        const right = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, dir).normalize();
        if (right.lengthSq() < 0.5) right.set(1, 0, 0);
        const up = new THREE.Vector3().crossVectors(dir, right);
        return 1.06 * Math.max(...corners.map((p) => p.dot(dir) + Math.max(Math.abs(p.dot(right)) / tanH, Math.abs(p.dot(up)) / tanV)));
      };
      const frames = row.flatMap((look, j) => names.map((name, i) => ({ look, name, i, j })));
      const cols = row.length > 1 ? row.length : Math.min(3, names.length), pad = 6, cap = 16, top = 22;
      const at = (f: (typeof frames)[number]) => (row.length > 1 ? [f.j, f.i] : [f.i % cols, Math.floor(f.i / cols)]);
      const sheet = document.createElement('canvas');
      sheet.width = cols * (w + pad) + pad;
      sheet.height = top + Math.ceil(frames.length / cols) * (h + cap + pad);
      const g = sheet.getContext('2d')!;
      g.fillStyle = '#1d1f22'; g.fillRect(0, 0, sheet.width, sheet.height);
      g.fillStyle = '#e8e8e8'; g.font = 'bold 13px sans-serif'; g.fillText(this.info, pad, 15);
      g.font = '12px sans-serif';
      const views: Record<string, string> = {};
      for (const f of frames) {
        if (f.i === 0) show(f.look);
        const { center } = f.look.sphere, [az, el] = view(f.name).map(THREE.MathUtils.degToRad);
        const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
        camera.position.copy(dir).multiplyScalar(fit(f.look.corners, dir)).add(center);
        camera.lookAt(center);
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
        const [cx, cy] = at(f), x0 = pad + cx * (w + pad), y0 = top + cy * (h + cap + pad);
        g.drawImage(renderer.domElement, x0, y0, w, h);
        const label = row.length > 1 ? `${f.look.label} ${f.name}` : f.name;
        g.fillStyle = '#e8e8e8'; g.fillText(label, x0, y0 + h + 12);
        views[label] = renderer.domElement.toDataURL('image/png').split(',')[1];
      }
      return { sheet: sheet.toDataURL('image/png').split(',')[1], views };
    },
  };
}

const w = window as unknown as { __bench: unknown };
const spec = new URLSearchParams(location.search).get('model');
if (!spec) w.__bench = { list: { vehicle: VEHICLE_IDS, craft: CRAFT_TYPES, ship: SHIPS, views: Object.keys(VIEWS) } };
else bench(spec).then((b) => { w.__bench = b; }, (e: Error) => { w.__bench = { error: e.message }; });
