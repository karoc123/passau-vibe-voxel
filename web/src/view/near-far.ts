import * as THREE from 'three';

import type { CraftType, VehicleId } from '../sim/contract/ids';

// Every vehicle with a finer look near the camera (the traffic's, the river's ships, the crafts) is drawn with it
// within the distance at which its coarser look's gap to it spans GAP_PX pixels: the switch is then below what the eye
// tells apart, at whatever distance that is for its look. A look's gap is how far its coarser level's surface lies from
// the finer one's (m, the 90th percentile both ways; tools/looks.mjs measures it and holds GAPS to it). A look whose
// finer level has see-through glass where the coarser one paints it on counts at least PANE: what is seen through it
// (seats, frames) the surfaces' distance does not tell.
// The pixels are those of a 1080 px high view at the camera's field of view (on foot 74 degrees): a narrower one (the
// map's) magnifies the gap, and the finer look reaches as much further.

const GAP_PX = 2, REF_H = 1080, WALK_FOV = 74;
export const PANE = 0.1;
// (a ship's coarse level keeps all but round parts' sides and bevels: its gap is next to none)
type Kind = VehicleId | CraftType | 'cruiseShip' | 'excursionBoat';
export const GAPS: Partial<Record<Kind, number>> = {
  car: 0.06, city: 0.08, coupe: 0.05, classic: 0.08, police: 0.05, electric: 0.06, fireEngine: 0.06, tractor: 0.09, ape: 0.02,
  van: 0.04, camper: 0.04, pickup: 0.05, offroad: 0.12, armouredCar: 0.1, bus: 0.03, moto: 0.04, bicycle: 0.04, quad: 0.07,
  cruiseShip: 0.01, excursionBoat: 0.01,
  boat: PANE, jetski: PANE, fireBoat: PANE, zille: 0.012, kayak: 0.013, floatplane: PANE, jet: PANE, fighter: PANE, bomberPlane: PANE, glider: PANE, gyroplane: 0.12, hovercraft: 0.015,
  helicopter: 0.29, fireHelicopter: 0.29, gunship: PANE, airship: PANE, paraglider: 0.09, drone: 0.025,
};

/** m within which a look of gap g is drawn fine, seen at fov degrees */
export function nearMetres(g: number, fov = WALK_FOV) {
  return (g * REF_H) / (GAP_PX * 2 * Math.tan((fov * Math.PI) / 360));
}

/** the field of view (degrees) the near looks are chosen for: camera's, the walk's without one */
export const fovOf = (camera?: THREE.Camera) => (camera instanceof THREE.PerspectiveCamera ? camera.fov : WALK_FOV);

/** kind's gap; a kind with two levels and none in GAPS is a mistake the looks gate fails on */
export function gapOf(kind: Kind) {
  const g = GAPS[kind];
  if (g === undefined) throw new Error(`near-far: no gap for ${kind}`);
  return g;
}

/** a craft's two levels: near within nearMetres of its gap at the camera's field of view, far beyond (a little
 * hysteresis, so it does not flip at the line) */
export class NearFar extends THREE.LOD {
  constructor(near: THREE.Object3D, far: THREE.Object3D, readonly gap: number) {
    super();
    this.addLevel(near, 0);
    this.addLevel(far, nearMetres(gap), 0.1);
  }

  override update(camera: THREE.Camera) {
    this.levels[1].distance = nearMetres(this.gap, fovOf(camera));
    super.update(camera);
  }
}
