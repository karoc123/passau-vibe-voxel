// What the page's camera sees from the seat it holds in a craft, run in the page (page.evaluate(seatView)): where
// the camera is in the craft's frame as drawn this frame against where the seat's eyes are (sim/seat-spec.ts seatEye;
// a gun's mount), and the share of its view whose first face drawn is the craft's own (its look, who sits in it).
// For the gates (menu.mjs); the page's own modules imported from the dev server.
export async function seatView() {
  const T = window.__three, THREE = T.THREE, cam = T.camera, sim = window.__sim, seat = sim.seat();
  if (seat?.entity.kind !== 'craft') return null;
  const c = sim.crafts().find((q) => q.id === seat.entity.id);
  if (!c) return null;
  const { vehicleSeats, placeOf, mountOf } = await import('/src/sim/seats.ts');
  const { seatEye } = await import('/src/sim/seat-spec.ts');
  const d = c.core.drawn(sim.time.alpha), seats = vehicleSeats('craft', c.type);
  const at = 'p' in d ? new THREE.Vector3(d.p.x, d.p.y, d.p.z) : new THREE.Vector3(d.x, d.y, d.z);
  const fwd = 'p' in d ? new THREE.Vector3(d.fwd.x, d.fwd.y, d.fwd.z) : new THREE.Vector3(Math.sin(d.h), 0, Math.cos(d.h));
  const up = 'p' in d ? new THREE.Vector3(d.up.x, d.up.y, d.up.z) : new THREE.Vector3(0, 1, 0);
  const left = new THREE.Vector3().crossVectors(up, fwd);
  const r = cam.position.clone().sub(at), local = new THREE.Vector3(r.dot(left), r.dot(up), r.dot(fwd));
  const m = mountOf(seats, seat), place = placeOf(seats, seat), want = m ? m.at : place && seatEye(place);
  const off = want ? local.distanceTo(new THREE.Vector3(want.x, want.y, want.z)) : null;
  // the meshes drawn near the craft (its look, the figures in it), opaque
  T.scene.updateMatrixWorld(true);
  const near = [], sphere = new THREE.Sphere();
  T.scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    if ([o.material].flat().every((x) => x.transparent)) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
    if (sphere.center.distanceTo(at) - sphere.radius < 15 && sphere.radius < 40) near.push(o);
  });
  const ray = new THREE.Raycaster();
  ray.near = cam.near;
  let n = 0, blocked = 0;
  for (let i = 0; i < 24; i++) for (let j = 0; j < 14; j++) {
    ray.setFromCamera(new THREE.Vector2((i + 0.5) / 12 - 1, (j + 0.5) / 7 - 1), cam);
    n++;
    if (ray.intersectObjects(near, false).length) blocked++;
  }
  return { seat: `${seat.role} ${seat.index}`, local: local.toArray().map((v) => +v.toFixed(2)), off: off === null ? null : +off.toFixed(2), blocked: +(blocked / n).toFixed(2) };
}
