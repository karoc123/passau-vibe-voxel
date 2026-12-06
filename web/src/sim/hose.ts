// The fire engine's hose: pulled off a vehicle that has one (sim/vehicles.ts VehicleType hose) by a player on foot
// beside its end, it is in their hands in place of what their utility slot holds (sim/kit.ts) until they put it back,
// leave their feet, go down, or walk it out past its length: then it winds back onto the vehicle. Its stream is the
// weapon `hose` (sim/weapons/hose/). The hose is a line that sags between the vehicle and the hand, no rope: it meets
// nothing on its way and is never caught (owner Q94: no tangle). No three.js, no DOM (tools/core-deps.mjs).
import type { Vec3 } from '../core/vec';
import type { VehicleId } from './contract/ids';
import type { Pose } from './contract/pose';
import { pointOn } from './seats';
import { vehicleOf } from './vehicles';

/** m of hose: how far from where it leaves the vehicle the hand may take it (the host's word); m from that point a
 * player on foot pulls it (the page offers it a step nearer) */
export const HOSE = { length: 40, reach: 3 } as const;

/** where the hose of car c (at pose) leaves it, or null: it has none */
export function hoseEnd(c: { vt?: VehicleId; bus: boolean }, pose: Pose & { pitch?: number; roll?: number }): Vec3 | null {
  const at = vehicleOf(c).hose;
  return at ? pointOn(at, pose) : null;
}
