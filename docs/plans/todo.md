# To do

Open work only. When something lands, delete its line. Owner questions are in `FRAGEN.md`. Agreed tasks sized for
one agent each: `backlog.md` (owner 2026-12-02).

## Next, in this order (owner 2026-11-27)

- Game building blocks (owner 2026-11-27): a stable framework first, the game later; blocks that combine so concepts are
  tried fast. Direction: the whole map, moving by air, water and land (a squad's chain: helicopter, paraglider, on foot,
  speedboat), no house or alley fights. Decided: leaving a vehicle has several causes, each its own block (fuel, vehicle
  damage, fire from guns such as air defence; maybe more); one damage model for players, vehicles and enemies; enemies
  are NPCs on foot that also use vehicles (stationary guns besides); a seat may carry a tool (a co-pilot's job, not only
  firing), modular, not every seat; the speedboat gets two seats. No mode-as-data layer: a concept that carries comes
  later and turns the framework into a game. Loot and routes: not yet. NPCs: the walk run by the host too, ways found on
  a walkable grid made round them (craters count; no pipeline nav data); today's passers-by may go. An NPC boards with a
  player's commands and fires a player's weapons; once aboard, a vehicle's own AI may steer instead. Perception (sight
  lines, noise) built in small steps. A helicopter lands anywhere: that stays (owner 2026-11-27). Wind and weather noted
  for later. "Only on foot" needs no block. Order (the owner leaves it to us): NPCs on foot (built, ADR 0017, 0018:
  guard or patrol, sight, MG, search, lives, their samples; spawners built, ADR 0022: at the Oberhaus and the Racklau
  harbour, hits, hearing, alarms, leash; left: flanking, more spawners, the numbers tried in play); a fuel tank (built,
  ADR 0020, with the fuel can; the minutes halved again after play; left: the minutes tried in play); the gunner built
  (ADR 0019; left: the swing's numbers tried in play), no scout; the grappling hook built (ADR 0029; left: the numbers
  tried in play); NPCs in vehicles only once enemies on foot have been seen and played; air defence (owner 2026-11-27):
  no zones, a gun with a sight line, manned by an NPC, a player may take a gun won, it fires at whatever its mount can
  aim at, a reaction time and tracers warn (concept in the scratchpad's konzept-geschuetze-flugabwehr.md; owner: at a
  chosen place such as the Feste Oberhaus, not spread over the map; built: ADR 0023's lookout, and ADR 0038's
  anti-aircraft gun in its place at the Oberhaus; left: their numbers tried in play). The combat plane built for a
  player (ADR 0021; left: its numbers and the swing tried in play; dogfights later, not ruled out; bombs and rockets not
  yet). The enemy plane built (ADR 0027: the Oberhaus spawner's alarm calls one, it passes at every player; left: its
  numbers and its feel tried in play at the Oberhaus, boarding a moored plane at the shore, the pilot bailing out on a
  paraglider, an NPC on a seat as a body of its own). The military helicopter built (ADR 0024: bigger, four seats, two
  door guns, no pilot's gun, no hover hold, a co-op craft, sandbox only; today's helicopter a two-seater; left: its
  numbers, the swing and the drawn tilt against the level mount tried in play, firing from a pass at speed, a place on
  the map such as the Oberhaus once the spawner is cleared, NPC door gunners later). Health and damage built (ADR 0015);
  left of it: the numbers tried in play (a hard landing or a drone's bump may wreck too readily). Placed vehicles built
  as a first draft (ADR 0016, 0039; how and where not yet refined with the owner, expect changes); left of it: the draw
  cost of a dozen standing crafts on the phone (drawn out to 1.2 km, also on a phone), the numbers (wake 150 m and 3 s
  ahead, refill 300 s) tried in play. A helicopter stands on a vessel's deck (carried by the host; the page's run ahead
  sets it down but does not carry it: corrected each snapshot); the other crafts meet a deck as a wall.
- Roads by algorithm, for any map: measured (`road-drive`); rebuilt 2026-12-03 with the road faults fixed (deck ends,
  pits, a stray asphalt voxel, kinked deck lanes), then with the drawn street network: bumps 26, edges 16, tilt 40,
  steep 77, tight 284 (narrower class widths nudge lanes: bends just over 0.5 g). What is left: `roads.md`.
- Traffic gridlock: the double signalled junction at map 6400,2735 (nodes 389/390, a 13.8 m link) locks box-busy for 1.5-4 min at 17:00.
- Roofs: rule buildings (`scripts/roofs.py`), the owner picked the look `slopes` (2026-11-27), on in the map config
  and in the committed map (rebuilt 2026-11-27); for the owner to look at in the viewer. Not smoothed.
- 0.5 m blocks: not pursued (owner 2026-11-27: little gain for 3x the cost).

Decided: desktop first, the phone must keep running well (the owner tests on it); the traffic sim is frozen (fixes
only); meadows and roofs are never smoothed; the world ticks at 30 Hz.

## The map's look (owner 2026-12-03)

Goal: plays well and looks good, Passau recognisable on a meta level; "prettier" means drawn differently, not more
expensive. Studies on agent branches, not merged, waiting for the owner:
- Veste Oberhaus by hand (`worktree-agent-af7c74e340f347e00`, `scripts/veste.py`): merge, then region 2048_8192
- Streets graded and drawn (`worktree-agent-a65f20e1a63034ff1`): map-wide needs a full rebuild and `road-drive`'s
  budgets set again.
- Trees as instanced voxel models (`worktree-agent-a052213154dc4281c`, research `docs/plans/trees.md` on it): costs
  more triangles than today so far; next the budget, per-tile culling, impostors far. A hit tree goes, a stump stays.
Then: the play places (6-10, proposed, the owner votes); the house kit at the owner's street once the style is
picked; the quarters' identity after that (not every settlement a highlight).

## Airfields (candidates; four built in `scripts/airfields.py`, the owner may switch; strips levelled, 1:2 banks)
- Built, grass (glider club): **Außernreuth** (2500,-1495), 360 m, runway 15/33, 1.9 %, between two lanes 21–26 m past its ends, houses 180 m past the SSE end; the owner's 460 m on heading 35 crossed both lanes. `?cam=2500,280,-1175,2500,120,-1495`
- Built, gravel (farm): **Ingling** (410,2790), 280 m, runway 18/36, 1.6 %, north of the Güterweg Hörl (17 m past the S end), the 110/30 kV lines 260 m past it, wooded slope past the N end; south of the lane the lines cross the land. `?cam=410,193,3110,410,33,2790`
- Built, paved: **Oberstadel** (-1992,-723), 500 m, runway 06/24, 1.8 % (relief 14 m), no trees, no house in either approach, a power line 440 m past the WSW end, a farm ~60 m off the middle; 4.2 km from the Dom. `?cam=-1992,260,-403,-1992,98,-723`
- Built, grass: **Schalding r. d. Donau** by the A3 rest area (-5713,-796), 400 m, runway 15/33, 2.5 % (relief 14 m), houses 195 m past the NNW end and 315 m past the SSE end, a farm ~80 m off the SSE end, map edge 495 m NNW; 7.8 km from the Dom, 3.7 km from Oberstadel. `?cam=-5713,224,-476,-5713,64,-796`
- Not built: **Englbolding** (-2407,-1486), 420 m, runway 01/19, 2.1 %, a hamlet's houses beside the north threshold, map edge 345 m N, 0.8 km from Oberstadel `?cam=-2407,274,-1166,-2407,114,-1486`; **Königschalding** (-5282,864), 420 m, runway 16/34, 2.0 %, 22 trees' cells to fell, houses 183 m N and 279 m S, map edge 333 m S; 7.3 km out `?cam=-5282,243,1184,-5282,83,864`; **Stelzlhof** (-1312,414), flattest (1.6 %) but a house 24 m and a power line at its west end.

## The zombies branch taken over, step by step (owner 2026-12-01)

Steps 1–4 and 6 landed (sim base, world controls, equipment, enemy packages with crouching, injury, windup and
knockback; the zombies' bystanders).
- Step 5, a plan of its own (owner 2026-12-02): the gamemaster through the controls (`gamemaster.md`): the director (kinds weighted by escalation), waves
  (bells, sirens), the outbreak's timer and escalation (crowd thinned, street lights out by sector).

## Now: the server (target-architecture.md, owner 2026-11-26)

- **Step 8** of target-architecture.md.

## Later, in this order of likelihood

- Overload (target-architecture.md): all three steps built (host/overload.ts), but the third cuts a whole session's
  snapshots to every second tick (not for a player in a vehicle or firing), not the others' agents inside one: that
  needs AgentWire to keep what a snapshot leaves out. Cars given back refill slowly (from sources).
- Bandwidth (owner 2026-11-26: <= 20 kB/s mean, 50 peak, phones over the internet): at the cathedral, deflated per
  player, ~10 kB/s on foot, ~13 driving, ~15 in the helicopter, ~1 far off; ws-smoke holds it under 25; a round of
  16 at the cathedral 13–15 after the 1500 craters of its sustained run (`load` holds 20; it had crept to 18–19.5). One player alone: on foot ~2, flying ~3.5, driving 90 km/h through
  the city 5–6 with a worst second of 8–11 (`drive-bytes` holds 20 / 50); a cell coming into the circle shows no peak.
  What is left is every tick's moving bodies (the most of a round's bytes: the traffic within 60 m of a crater and
  the driven cars). Not measured: a busy square, a late joiner after many
  craters (a node's whole op list), a phone on 4G. Binary only after a Pi measurement.
- Host tick under sustained fire (16 launchers by the cathedral, 150 s): p50 ~6, p95 ~13, p99 ~16 ms. What is left
  of it is the shots' flight and traces (~2 ms a tick) and deflating the snapshots (~6 s of the 150); measured on a
  shared machine, p99 10–35 between runs.
- The page under a volley (`volley`, phone 4x CPU): a node's crater ~4 ms on its main thread (its columns made again
  ~1.5, sent to the mesher ~1), 16 shooters ~30 ms/s and no frame held up by them, 32 ~60 ms/s with the worst frame's
  edits 26–50 ms. Next if it shows: the columns made in the mesher worker instead of on the page (they are copied
  there anyway), not before a real phone shows hitches.
- E20: a headless probe mode (no city, players placed, an item, a round end), once E15/E16 exist.
- M7–M10: wire compaction, lag compensation for hits (with the first weapon).
- Host lags, once a dump (`./voxel dump`) points at the host and not at what part: a CPU profile on demand
  (`./voxel profile S`, Node's own inspector, no package); bots that walk, drive and fire against a remote host (the
  `load` gate's clients, aimed at a URL).
- Gates: 66 fast (~14 min one after another), many guarding `src/sim/**`, so a sim change starts 30+ of them, the
  browser ones the slowest (`ride-along` 150 s). Merge those guarding the same, narrow the paths, drop what no longer
  guards what a player notices.

## On hold until the game is decided (owner 2026-11-24)

- Once a concept is picked: player building and destruction (FRAGEN 7, 8), round length. Decided: a lobby later.
- Creative mode (the map maintained by hand, kept apart from a round's damage): who may write (the team only, never
  in a deployed build), where the edits live, how they survive a pipeline rebuild. A concept first.
- E15 health and items, E16 spawn/despawn/keep.
- Enterable houses: probed, on hold (owner 2026-11-27, `building-looks.md`).
- M2 `?pace=1`: real frame times and judder on the owner's machine.
- Debug spawning of crafts and car type stays client-trusted until placed vehicles replace it.

## Pipeline and city

- A house blown open shows plain blocks inside (ADR 0031): the owner picks the tones and whether the storeys' bands
  stay, on desktop and phone. Not done: a filled eave step's fascia into a crater keeps the roof's look. Then the
  collapse, `house-interiors.md`.

- Road spots the general fixes leave: `roads.md`.
- `voxelize.py` stage split (each stage a function over a context, one per commit under the golden check): only when a
  pipeline feature needs it.

## Small defects

- The edit keep radius (600 m) and delay (120 s) are guesses.
- Temporary damage needs the tile cache to expose a node's raw files.
- Kept things: crafts and cars left still go 120 s after the last player leaves (only craters last, until the host
  restarts); wrecks are kept as cars.
- Solo, the worker and the page each fetch and decode the nodes round the player (on foot ~60 of the worker's ~80
  files; 4x CPU throttle): the worker's decoding ~30 ms and its gunzip off the page's thread, its first snapshot 6-8 s
  before the city's first frame. Left as is; a channel page to worker only when a measurement shows the start waits.
- The own car answers ~15–30 ms later in solo since step 1 (render clock ~0.5 tick behind): its prediction runs only
  over a network. Its page world has the terrain alone, so the traffic, other players' cars and coaches come as a
  correction (the traffic does not brake for the car run ahead as it does for a craft); pushing along a wall the two
  worlds part more often (a third of the snapshots stepped again). Rapier on the page: 1.7 MB gzipped loaded on the
  first drive, ~20 MB to instantiate, its memory ~100 MB more with the city's terrain round the car (Node's RSS).
- Prediction: an event told ahead that the host then never has (a plane's crash on a craft or car that turned or braked
  away within a round trip) stays told: tint, shake, message, the plane snapped back. Left: rare, a crafts' meet tells
  none, and taking it back runs through the client, the craft link and the plane's nav.
- Floatplane at 240 km/h low over the city (tools/fly-stream.mjs): no ground missing, queue empty, the host's collision
  tiles in time. Left on a phone (4x CPU, 2 M budget): 1 m reaches a median ~320 m ahead (2 m beyond; the budget, not
  the stream: a lead of 3 s instead of 2 took 1 m from under the plane); ~16-20 frames a minute over 50 ms (up to
  ~80 ms) on a ~15 ms frame, the stream's share ~6, the town's life ~4 ms a frame (far traffic ~1.4 ms, posing the
  cars in view). Not measured: the GPU's uploads, the workers on a slow CPU (CDP throttles only the main thread). (A
  profiled run's one ~600 ms frame is the CDP profiler starting, not the page.)
- A coloured light at night at voxel 1005,79,2339 (a cadastre car park in the forest; nothing in the map data lights there): look at it in the viewer some time (owner 2026-12-04: low priority).
