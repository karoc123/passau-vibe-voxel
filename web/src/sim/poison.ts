// The poison cloud: one area a control puts down (as the zone), where every player in the world slowly loses health,
// in a vehicle too (the gas gets in). It does not drift or thin out: the control clears it. No three.js, no DOM
// (tools/core-deps.mjs).
import type { Vec3 } from '../core/vec';
import { CLOUD_H, type Cloud } from './contract/commands';

/** points a second the cloud takes off a player in it (slowly: time to walk out), checked every SEEP_S s */
export const CLOUD_POINTS = 2, SEEP_S = 1;

export class PoisonCloud {
  /** the cloud (replaced, never changed in place: the wire sends it when it is another object), or null */
  cloud: Readonly<Cloud> | null = null;
  private checked = -Infinity;

  /** at clock (s), every SEEP_S: harm told each of those at their places (`at`) in the cloud and the points it takes */
  seep<P>(clock: number, at: Iterable<[P, Vec3]>, harm: (p: P, points: number) => void) {
    const C = this.cloud;
    if (!C || clock - this.checked < SEEP_S - 1e-9) return;
    this.checked = clock;
    for (const [p, v] of at) if (Math.hypot(v.x - C.x, v.z - C.z) <= C.r && Math.abs(v.y - C.y) <= CLOUD_H) harm(p, CLOUD_POINTS * SEEP_S);
  }
}
