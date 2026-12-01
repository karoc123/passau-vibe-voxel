import * as THREE from 'three';
import { smooth } from '../../../core/num';
import { PUMP_CYCLE, PUMP_RANGE, pumpDirections } from '../../../sim/weapons/pumpgun/pumpgun';
import { aimDir } from '../../../sim/weapons/weapon';
import { bulletView } from '../bullet-view';
import { boxModel, type WeaponView } from '../weapon-view';

const FOREGRIP = 0.58, TRAVEL = 0.24;

function pumpgunModel() {
  const metal = 0x363c47, barrel = 0x212730, wood = 0x794b36, liner = 0x302525;
  const g = boxModel([
    [metal, [0, 0.05, 0.10], [0.105, 0.13, 0.41]],
    [wood, [0, -0.02, -0.28], [0.095, 0.16, 0.31]],
    [liner, [0, -0.02, -0.429], [0.101, 0.169, 0.026]],
    [wood, [0, -0.09, -0.10], [0.086, 0.18, 0.11]],
    [barrel, [0, 0.085, 0.71], [0.073, 0.062, 0.93]],
    [metal, [0, 0.006, 0.614], [0.054, 0.055, 0.63]],
    [liner, [0, -0.073, 0.07], [0.045, 0.015, 0.137]],
    [metal, [0, 0.125, 1.08], [0.021, 0.024, 0.042]],
  ]);
  g.children[1].rotation.x = 0.12;
  const pump = boxModel([[wood, [0, -0.02, 0], [0.117, 0.10, 0.283]]]);
  for (const z of [-0.105, -0.065, -0.025, 0.015, 0.055, 0.095]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.123, 0.099, 0.015), new THREE.MeshLambertMaterial({ color: liner }));
    rib.position.set(0, -0.02, z);
    pump.add(rib);
  }
  pump.name = 'pumpgun-foregrip';
  pump.position.z = FOREGRIP;
  g.add(pump);
  return g;
}

export function pumpgunView(): WeaponView {
  const view = bulletView('pumpgun', pumpgunModel, 2.8);
  const pumping = new Map<string, number>();
  return {
    ...view,
    event(e, own, muzzle) {
      if (e.kind !== 'volley') return;
      pumping.set(e.player, 0);
      const origin = new THREE.Vector3().copy(e.at), from = muzzle ?? origin;
      if (!own) view.fired?.(origin, new THREE.Vector3().copy(aimDir(e.h, e.pitch)));
      const directions = pumpDirections(e.h, e.pitch);
      e.stops.forEach((distance, i) => {
        if (distance < 0 || !directions[i]) return;
        const to = origin.clone().addScaledVector(directions[i], distance ? distance / 100 : PUMP_RANGE);
        view.streak(from, to, distance > 0, own);
      });
    },
    update(dt, eye) {
      view.update(dt, eye);
      for (const [player, time] of pumping) {
        if (time + dt >= PUMP_CYCLE) pumping.delete(player);
        else pumping.set(player, time + dt);
      }
    },
    pose(player, model) {
      const t = (pumping.get(player) ?? 0) / PUMP_CYCLE;
      const back = smooth(0.12, 0.37, t) * (1 - smooth(0.48, 0.82, t));
      const pump = model.getObjectByName('pumpgun-foregrip');
      if (pump) pump.position.z = FOREGRIP - TRAVEL * back;
    },
  };
}
