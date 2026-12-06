import * as THREE from 'three';
import { DOUBLE_RANGE, doubleDirections } from '../../../sim/weapons/doublebarrel/doublebarrel';
import { bulletView } from '../bullet-view';
import type { WeaponView } from '../weapon-view';
import { DOUBLEBARREL_MUZZLE, doublebarrelModel } from './doublebarrel-model';

export function doublebarrelView(): WeaponView {
  const view = bulletView('doublebarrel', doublebarrelModel, DOUBLEBARREL_MUZZLE, 3.2);
  return {
    ...view,
    event(e, own, muzzle) {
      if (e.kind !== 'volley') return;
      const origin = new THREE.Vector3().copy(e.at), from = muzzle ?? origin;
      const directions = doubleDirections(e.h, e.pitch);
      e.stops.forEach((distance, i) => {
        if (distance < 0 || !directions[i]) return;
        const to = origin.clone().addScaledVector(directions[i], distance ? distance / 100 : DOUBLE_RANGE);
        view.streak(from, to, distance > 0, own);
      });
    },
  };
}
