# Stands: where the 25 ms goes, how other games do it, what to build

Research, 2026-12-02. Question (owner): from scratch, is there a better system for placing takeable vehicles on any
map, for 3-16 players, cheap on the host, phones as clients? Not just "spread the work over ticks".

## Answer in short

- The tiers near a player are fine as they are. An asleep craft costs ~3 µs a tick; keep it.
- The fault is where the search runs: in the host's tick, once per block per host run, restarting whenever a node is
  not in yet. All of the measured ~25 ms is the search; none is the standing vehicles.
- Better: the stands are data of the map build. The same finder runs once per data build (a tool, not a hand list),
  the host and the page both load the list. The host's tick then only stocks and empties; the page draws far stands
  itself from the list, as it draws the far traffic from `sim/flow.ts`.
- Spreading alone would also remove the spikes (three small fixes, below). It would not give the page far stands, and
  it keeps ~80 node loads per arriving player on the host.

## 1. Where the time goes (measured)

Method: a throwaway script (not in the repo) on the real data, `nodeHost` as `host/ws.ts:62` makes it
(`offThread: true`), 4 players at the cathedral, 600 ticks, the methods of `Stands` and `VoxelCollision` wrapped with
timers. One machine, one run each; treat the numbers as ±30 %. A block is 3 x 3 nodes of 128 m = 384 m a side; a wake
radius of 400 m (`sim/tuning.ts:38`) covers 9 blocks = 81 nodes.

| What | ms for 9 blocks | Where |
|---|---|---|
| Finder runs thrown away because a node was not in (579 restarts) | 194 | `stands.ts:250-253`, restart at `:247` |
| Speedboats (grid 12 m, bank search, `findSpawn`) | 70, worst 20 | `stands.ts:337-369` |
| Hovercraft (grid 12 m, 8 rays to water each) | 71, worst 14 | `stands.ts:392-400` |
| Floatplane and combat plane (8 runs of up to 300 m) | 27, worst 8 | `stands.ts:373-388` |
| Paraglider | 24, worst 4 | `stands.ts:416-437` |
| Helicopter | 15, worst 3 | `stands.ts:404-412` |
| Cars (loops all 4120 roads' boxes per block) | 7 | `stands.ts:441-460` |
| Road cells for `offRoad`, built per block | 9, worst 6 | `stands.ts:272-297` |
| Stocking: 17 crafts at ~0.5 ms, 9 cars at ~0.02 ms | 10 | `world-sim.ts:1872-1880` |
| `clear` checks, emptying, the rest of `update` | under 1 | `stands.ts:203-215`, `world-sim.ts:1888-1894` |

Total 446 ms over ~110 ticks: p95 6 ms, p99 13 ms, worst tick 20 ms. That matches the ~25 ms in `docs/plans/todo.md`.

Why it spikes:

- `look` returns false on a missing node, so `looked` stays false and every wanted block is tried in the same tick
  (`stands.ts:200`): 9 partial searches a tick until the nodes arrive, 4 loads at a time
  (`voxel-collision.ts:13`).
- Each try runs the boat finder from the start until it meets the missing node (up to 7 ms each, 32 ms with
  synchronous loads), then throws it all away.
- The search is cut per class, not per ms: one class of one block is 8-20 ms in one tick.
- The search reads 1.5 M columns for 9 blocks without restarts (3.1 M with them): `surface` and `waterColumn`,
  `voxel-collision.ts:179-194, 286-307`. `waterColumn` is two thirds of the reads.

Costs outside the `stands` part of a tick, not measured here:

- 81 node files decoded on the host's thread per arrival area (`core/tile-cache.ts:60-65`), and per block a second
  copy with offsets and caps (`voxel-collision.ts:20-21`). They land in the gaps between ticks.
- Snapshot bytes: a craft is sent once, 310-380 bytes of JSON each before deflate; ~6 kB for 17 crafts, in bursts of
  1-5 crafts as blocks finish. Small.

What standing vehicles cost: 17 asleep crafts and 9 parked cars with 4 sessions add 0.08 ms to a 0.3 ms tick. Every
placed craft is still serialized each tick to see whether it changed (`server/snapshot.ts:26-36`) and its solids are
built each tick (`world-sim.ts:553-554`); at this count it does not matter.

Two things found on the way:

- `update` walks every block ever looked at, each stand against each player, every tick (`stands.ts:203`). Harmless
  now; it grows with the map explored and with players.
- Stand cars share `PARKED_MAX = 128` with the players' parked cars and wrecks (`traffic.ts:42, 1257`). 27 car stands
  were found for one spot. With 16 players spread out, stand cars alone can fill the cap; `stockCar` then returns
  null and the stand retries every 5 s for ever (`stands.ts:221`).

To measure on a running host: `./voxel dump`, then `node tools/host-dump.mjs FILE --worst 10` (in `web/`) prints the
`stands` part per tick and the worst ticks. `node tools/load.mjs --players 16` is the load gate (minutes).
`node tools/stands.mjs -v` is the stands gate.

## 2. How other games do it

| Game | Where spots come from | What exists far away | Source |
|---|---|---|---|
| GTA SA, IV, V | Car generators baked into the map data (position, heading, model or zone table). GTA V has 9,984. | A record. The engine makes a real car near the player and removes it far off. | [gtamods IPL CARS](https://gtamods.com/wiki/Item_Placement#CARS), [v-cargens](https://github.com/root-cause/v-cargens) |
| DayZ | A list of positions per vehicle event (`cfgeventspawns.xml`); the economy keeps a target count (`nominal`) and never spawns within `saferadius` of a player. | Real, persistent vehicles, a few dozen per map. | [DayZ modding wiki](https://stardz-team.github.io/DayZ-Modding-Wiki/en/09-server-admin/05-vehicle-spawning) (secondary; Bohemia's wiki refused the fetch) |
| Arma 3 | Placed by the mission. | Real entities with simulation switched off past a distance: empty vehicles 250 m, crewed 350 m, doubled for whoever is moving. | [Dynamic Simulation](https://community.bistudio.com/wiki/Arma_3_Dynamic_Simulation) (via search summary) |
| Minecraft (Paper) | n/a | Two radii: entities tick within 16-64 blocks, are sent to clients within 64-128. | [Paper config](https://docs.papermc.io/paper/reference/spigot-configuration/) |
| Luanti | n/a | Objects are live within `active_block_range` (4 blocks of 16 m), stored as static data in the block outside it; clients know of objects within 8 blocks. | [settingtypes.txt](https://raw.githubusercontent.com/luanti-org/luanti/master/builtin/settingtypes.txt) |
| Unreal Mass (City Sample) | Generated distribution. | The entity stays; its look changes by distance: full actor, cheap actor, instanced mesh, nothing. | [Mass overview](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-mass-gameplay-in-unreal-engine) |
| Rust | Spawn points at monuments and roadsides, made when the procedural map is generated; a population number per vehicle type. | Real, persistent, decaying. | [Facepunch commits](https://commits.facepunch.com/r/rust_reboot/main/Bikes/spawning) (thin), rest from memory |
| Just Cause | Authored spawn points at settlements and bases. | Nothing until near. | Memory only |

From memory, not checked: GTA generators do not spawn in view or when the spot is blocked; Rust's and Just Cause's
details.

What they agree on:

1. Nobody searches the world for spots while the game runs. Spots are found when the map is made, by hand or by a
   generator, and shipped as data.
2. Far away a vehicle is a record, or a real entity that is not simulated. Today's asleep craft is the Arma answer.
3. The radius in which a thing is real and the radius in which a client sees it are separate (Paper, Luanti, Mass).
   Here they are coupled the wrong way: crafts are sent within 1050 m (`server/interest.ts:26`) but stocked only
   within 400 m, so a helicopter pops in at 400 m.

## 3. Recommended design

### Data flow

- The finder becomes a pure module (`sim/stand-finder.ts`: columns, roads, berths in; stands out). It is today's
  `find`, `roadsIn`, `landingRoom` and `collisionColumns`, unchanged in what they decide.
- A tool (`tools/bake-stands.mjs`, called from the data build) runs it over every block and writes
  `data/stands.json`: per stand id, kind, type, x, y, z, h, a car's colour; plus the build id (`meta.world.buildId`)
  and a version of the finder's constants. Estimate: ~365 blocks, under 2,500 stands, ~30 kB gzipped, ~15-30 s of
  one core at build time.
- The host loads it at start (`HOST_FILES`), the page as a data file. Still no hand list; any map gets stands by
  running its build.
- No file, or its build id differs: the host falls back to the finder at run time, with the three fixes of "Only
  spreading" below. Fixtures and maps built without the step keep working.

### Tiers

| Tier | Where | Who holds it | Cost |
|---|---|---|---|
| Record | Whole map | Host and page, from `stands.json` | None per tick |
| Drawn proxy | ~150 m to the page's draw distance (~1.2 km, less on a phone) | Page only: the craft's look, still, instanced | Host: none. Wire: the ids of empty stands, sent on change |
| Real, asleep | Within 150 m plus 3 s of the player's speed; kept 60 m further | Host, as today | ~3 µs a tick; ~0.5 ms once to make |
| Awake | Touched, harmed, moved | Host, as today | A craft's step |

- The page draws a proxy for every stand in range unless the host lists it as empty or a real craft or car stands
  within ~3 m of it. No stand id on the craft's wire is needed.
- The speed term makes a jet at 100 m/s get real vehicles 450 m ahead; on foot it is 150 m.
- 150 m instead of 400 m holds about a seventh of the vehicles: ~4 per player instead of ~26. That ends the pressure
  on `PARKED_MAX` and the first-send burst.

### Host's tick

- The stands in a grid by place. Per player, the cells in reach; staggered, each player every 10 ticks.
- At most 2 vehicles stocked a tick, nearest first (a teleport or respawn would otherwise make 26 at once, ~10 ms).
- An asleep craft is made without its `VoxelCollision`; today one is built and released at once
  (`world-sim.ts:1811, 1877`). That is most of the 0.5 ms.
- Expected: under 0.05 ms a tick, under 1.5 ms in the worst tick, no node loads at all for stands.

### What goes away

- From the tick: `look`, the `Block` state and its generator, `NOT_IN`, `giveUp`, the per-block `VoxelCollision`
  and its 81 node loads per area (`stands.ts:138-139, 240-260`).
- The loop over all blocks each tick (`stands.ts:203`).
- Kept: `stock`, `release`, `forget`, `seated`, refill out of sight, the `StandWorld` seam, the `stands` gate.
- Loot can stay as it is: its block look is a road walk with one floor read per spot and no node loads. If stands
  get a baked file, baking loot spots into it is cheap but not needed.

### Migration

1. Fixes to the run-time search (half a day; ends the spikes; the fallback path keeps them).
2. Finder into its own module; bake tool; host reads `stands.json`; fallback when missing. Gate: baked and run-time
   stands of a block are the same.
3. Grid, stock cap, asleep craft without collision.
4. Page: load the list, draw proxies; snapshot carries empty stand ids on change.
5. Wake radius 400 to 150 plus speed; tune in play.
6. Amend ADR 0016: "no pipeline step" becomes "found by the build, by the host when the build has none".

Steps 1-3 are host only and remove the cost. Steps 4-5 are the visible gain and can wait.

### Risks

- ADR 0016 chose "no pipeline step, a map's edits need no rebuild". Nothing is lost in practice: a block is looked
  at once per host run today, so craters never moved a stand. But it is the owner's decision to reverse.
- A stale file after a rebuild: the build id check and the fallback cover it; a changed finder constant needs the
  version in the file.
- The build is Python, the finder TypeScript: the bake is a Node step in the build, a second runtime there.
- A far proxy cannot be shot or rammed. A rocket at a helicopter 300 m off does nothing to it. Same class as "an
  asleep craft does not feel a crater under it", already accepted.
- A crater at a stand made before it is stocked: `clear` does not see ground. One surface read at stocking would.
- Proxy and real craft must stand at the same pose or the swap shows; the baked `y` is the settled one, so it should.
- Draw cost of proxies on a phone: unmeasured; the todo already lists "the draw cost of a dozen standing crafts".

## Only spreading (if the owner wants the least change)

Today's design then stays, and these three changes end the spikes:

1. Start a block's search only when all its 9 nodes are in; no throw, no restart. Saves 43 % of all stands time.
2. One block a tick whatever it returns (`stands.ts:200`).
3. Yield inside the grids every ~2 ms instead of once per class.

Result: ~2 ms a tick for ~15 ticks per block, 9 blocks in ~4 s. Left as it is: the node loads on the host, the
pop-in at 400 m, ~26 vehicles per player, the parked-car cap.
