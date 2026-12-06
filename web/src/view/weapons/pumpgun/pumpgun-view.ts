import * as THREE from 'three';
import { smooth } from '../../../core/num';
import { PUMP_CYCLE, PUMP_RANGE, pumpDirections } from '../../../sim/weapons/pumpgun/pumpgun';
import { bulletView } from '../bullet-view';
import type { WeaponView } from '../weapon-view';
import { FOREGRIP, PUMPGUN_MUZZLE, TRAVEL, pumpgunModel } from './pumpgun-model';

export function pumpgunView(): WeaponView {
  const view = bulletView('pumpgun', pumpgunModel, PUMPGUN_MUZZLE, 2.8);
  const pumping = new Map<string, number>();
  return {
    ...view,
    event(e, own, muzzle) {
      if (e.kind !== 'volley') return;
      pumping.set(e.player, 0);
      const origin = new THREE.Vector3().copy(e.at), from = muzzle ?? origin;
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
