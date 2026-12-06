import type { Path, PathData } from './path';
import type { CarState, Person } from './contract/agents';
import type { Tank } from './tank';

interface SignalRef { ctrl: number; axis: number }
export interface Controller { x: number; y: number; off: number }

export interface RoadData extends PathData {
  a: number; b: number; w: number;
  lanes: number;
  v: number;
  c: number;
  o0: number;
  sig?: SignalRef & { s: number };
}
export interface Road extends RoadData, Path { i: number; lists: Car[][] }

interface PedData extends PathData { a: number; b: number; w: number; x?: SignalRef; side?: number; bk?: number }
export interface PedEdge extends PedData, Path { i: number }

// a railway track and the routes on it (view/trains.ts)
// a, b: where the route starts and ends at a station on the map, its terminus (none: it goes on beyond the track's end)
export interface TrainService { ref: string; op: string; stops: number[]; a?: number; b?: number }
export interface TrainPathData extends PathData { svc: TrainService[] }

export interface TrafficData {
  roads: RoadData[];
  peds: PedData[];
  ctrls: { x: number; y: number }[];
  heads?: [number, number, number, number, number, number][];
  trains?: TrainPathData[];
  restr?: [number, number, number, string][];
}

// why an agent waits, and for whom: the chains these form are where deadlocks are found and broken
interface Blocked {
  v: number;
  why: string;
  by: Agent | null;
  ignore?: Agent | null;
  ignoreT?: number;
}

// a car of the traffic: what a snapshot carries of it (the contract's CarState: contract/agents.ts) and the traffic's own
export interface Car extends Blocked, CarState {
  kind: 'car';
  /** its tank once a player drove it (WorldSim) */
  tank?: Tank;
  lcTo?: number;
  v0f: number;
  ghost: number;
  boxNode: number;
  boxFrom: number;
  boxTo: number;
  boxLane: number;
  boxT: number;
  boxTurn: number;
  geo: { px: number; py: number; cx: number; cy: number; z: number; fx: number; fy: number };
  block: { o: Car; gap: number } | null;
  // what standing in its way it stopped for: its middle on the map, its reach along the car's line, the room the car
  // needs across it (null: none)
  stand?: { x: number; z: number; ext: number; need: number } | null;
  // getting past it: the offset driven at until its rear is past far (s on its road; near: where it begins); back:
  // moving back into its lane
  pass?: { off: number; near: number; far: number; need: number; back?: boolean };
  // where it was last placed on the map (x, z) and from where on which road (s, e: -1 never), for what is sent
  // (sim/traffic.ts placeOf)
  px?: number;
  pz?: number;
  ps?: number;
  pe?: number;
  // a leg's car ahead in its lane and where what blocks its lane stops it (s; Infinity: nothing), as last looked for
  // (sim/traffic.ts stepLegs; undefined: to be looked for on its next step)
  legLead?: Car | null;
  legCap?: number;
  // the last tick a leg's speed changed or it was made a leg (sim/traffic.ts stepLegs): one steady since a session's
  // last look at it is not looked at again (sim/server/interest.ts carLook)
  vAt?: number;
}

export type Agent = Car;
export type Rideable = Car | Person;
export type Kind = 'car' | 'person';
