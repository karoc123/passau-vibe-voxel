// A craft with no drive (the anti-aircraft gun): put down, it comes down on the highest solid top at or under its spot's
// height once its tile is in, and stands there; its seats' input moves nothing. No three.js, no DOM
// (tools/core-deps.mjs).
import { FixedStep } from '../../core/fixed-step';
import type { CraftSpot } from '../contract/commands';
import type { StandCoreState } from '../contract/crafts';
import type { CraftInput } from '../contract/inputs';
import type { CraftCore } from './craft-core';
import { Tank } from '../tank';
import { NO_CRAFT_INPUT } from './special-core';
import { CEILING, type VoxelCollision } from './voxel-collision';

/** as drawn: where it stands and its heading */
export interface StandDrawn { x: number; y: number; z: number; h: number }

const STILL = Object.freeze({ x: 0, y: 0, z: 0 });

export class StandCore implements CraftCore<CraftInput, never, StandDrawn, StandCoreState> {
  // (one step a tick is plenty: it only looks for the ground under it once)
  readonly clock = new FixedStep(1 / 30, 2, 0.1);
  readonly neutral = NO_CRAFT_INPUT;
  readonly events: never[] = [];
  readonly tank = new Tank(null);
  readonly velocity = STILL;
  private readonly at = { x: 0, y: 0, z: 0, h: 0 };
  private settled = false;

  // radius: its collision's cube, its body's reach
  constructor(readonly reach: { radius: number }) {}

  reset(spot: CraftSpot) {
    Object.assign(this.at, { x: spot.x, y: spot.y ?? CEILING, z: spot.z, h: spot.h });
    this.settled = false;
  }

  keep() {}

  step(_input: CraftInput, _dt: number, col: VoxelCollision) {
    if (this.settled) return true;
    const top = col.solidTop(this.at.x, this.at.z, this.at.y);
    if (top === null) return false;
    this.at.y = top;
    this.settled = true;
    return true;
  }

  unrest() { this.settled = false; }

  get pose() { return { ...this.at }; }
  drawn(_alpha: number): StandDrawn { return { ...this.at }; }

  save(): StandCoreState { return { at: { ...this.at }, settled: this.settled, ...this.tank.save() }; }
  load(s: StandCoreState) {
    Object.assign(this.at, s.at);
    this.settled = s.settled;
    this.tank.load(s);
  }
}
