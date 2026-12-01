// The hello (sim/contract/hello.ts; docs/adr/0009-layers-and-owners.md): made by the host (sim/server/sim-server.ts
// SimServer.hello, from the data build hostSim checked and the sim's tuning), compared by the client with its own
// (client/sim-client.ts MirrorSimClient). Shared by both ends: no three.js, no DOM.
//   hello       a hello of this code: PROTOCOL, the build, the tuning's client parts (sim/tuning.ts ClientTuning). A
//               craft's numbers that are code, not tuning (its step, its laws' shape, its scale), are the protocol's:
//               PROTOCOL bumped when they change
//   helloMismatch, checkHello  what differs (null: nothing); the error a client refuses with
import type { DataBuild } from '../core/data-contract';
import { PROTOCOL, type Hello } from './contract/hello';
import { CRAFT_TYPES, type CraftTunings } from './crafts';
import { DEFAULT_TUNING, type ClientTuning, type Tuning } from './tuning';

export function clientTuning(t: Tuning): ClientTuning {
  const { ride, crafts, fuel } = t;
  return { ride, crafts, fuel };
}

const CLIENT_DEFAULTS = clientTuning(DEFAULT_TUNING);
// each default group's JSON (a craft's by its type), so a hello compares without stringifying the defaults again
const DEFAULT_JSON = new Map<unknown, string>([
  ...Object.values(CLIENT_DEFAULTS).map((g) => [g, JSON.stringify(g)] as const),
  ...Object.values(CLIENT_DEFAULTS.crafts).map((g) => [g, JSON.stringify(g)] as const),
]);
const differs = (group: unknown, base: unknown) => group !== base && JSON.stringify(group) !== DEFAULT_JSON.get(base);

/** the tuning a hello carries: the groups that differ from the shared defaults, a craft's by its type */
export type HelloTuning = Partial<Omit<ClientTuning, 'crafts'>> & { crafts?: Partial<CraftTunings> };

/** Shared defaults need no bytes. A customized group is sent whole, including its nested values (a craft's alone). */
export function hello(build: DataBuild | null, t: Tuning = DEFAULT_TUNING): Hello & { tuning: HelloTuning } {
  const c = clientTuning(t), tuning: { -readonly [G in keyof HelloTuning]: HelloTuning[G] } = {};
  if (differs(c.ride, CLIENT_DEFAULTS.ride)) tuning.ride = c.ride;
  if (differs(c.fuel, CLIENT_DEFAULTS.fuel)) tuning.fuel = c.fuel;
  const crafts = CRAFT_TYPES.filter((k) => differs(c.crafts[k], CLIENT_DEFAULTS.crafts[k]));
  if (crafts.length) tuning.crafts = Object.fromEntries(crafts.map((k) => [k, c.crafts[k]]));
  return { protocol: PROTOCOL, build: build && { formatVersion: build.formatVersion, buildId: build.buildId }, tuning };
}

/** The client restores the shared defaults after it has accepted the host's protocol. */
export function readTuning(h: Hello): ClientTuning {
  const t = h.tuning as HelloTuning;
  return { ...CLIENT_DEFAULTS, ...t, crafts: { ...CLIENT_DEFAULTS.crafts, ...t.crafts } };
}

/** what differs between the host's hello and the client's own, said; null if they match (the tuning is the host's) */
export function helloMismatch(host: Hello, mine: Pick<Hello, 'protocol' | 'build'>): string | null {
  const out: string[] = [];
  if (host.protocol !== mine.protocol) out.push(`protocol ${host.protocol}, this client speaks ${mine.protocol}`);
  const b = (x: DataBuild | null) => (x ? `${x.buildId} (format ${x.formatVersion})` : 'none');
  if (b(host.build) !== b(mine.build)) out.push(`data build ${b(host.build)}, this client loaded ${b(mine.build)}`);
  return out.length ? `the host's ${out.join('; ')}` : null;
}

/** the host's hello if it matches the client's own; else the error the client refuses it with */
export function checkHello(host: Hello, mine: Pick<Hello, 'protocol' | 'build'>): Error | null {
  const m = helloMismatch(host, mine);
  return m ? new Error(`sim: host refused: ${m}. Reload the page (or run the tool) against a host of the same code and data`) : null;
}
