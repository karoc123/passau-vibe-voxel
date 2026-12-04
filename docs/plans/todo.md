# To do

Open work only. When something lands, delete its line. Owner questions are in `FRAGEN.md`. Agreed tasks sized for
one agent each: `backlog.md`.

## Game building blocks (owner)

A stable framework first, the game later: blocks that combine, so concepts are tried fast. The whole map, moving by
air, water and land; no house or alley fights. Loot and routes wait for a concept.

Numbers to try in play: the enemies on foot and their spawners; the fuel tank's minutes; the gunner's swing; the
grappling hook; the lookout and the anti-aircraft gun at the Oberhaus; the combat plane and its swing; the enemy plane
and its feel at the Oberhaus; the military helicopter's swing and its drawn tilt against the level mount; health and
damage (a hard landing or a drone's bump may wreck too readily); placed vehicles' wake and refill.

Open:
- More spawners. NPCs in vehicles only once enemies on foot have been seen and played.
- Perception (sight lines, noise) in small steps.
- The enemy plane: boarding a moored plane at the shore, the pilot bailing out on a paraglider, an NPC on a seat as a
  body of its own.
- The military helicopter: firing from a pass at speed, a place on the map once the Oberhaus spawner is cleared, NPC
  door gunners.
- Placed vehicles: how and where, refined with the owner; the draw cost of many standing crafts on the phone.
- Dogfights later, not ruled out. Wind and weather later.
- Roads by algorithm, for any map: what is left is in `roads.md`.
- Traffic gridlock: the double signalled junction at map 6400,2735 locks box-busy for minutes in the evening rush.
- Roofs: the rule buildings' `slopes` look is on, for the owner to look at in the viewer.

Standing rules: desktop first, and the phone must keep running well (the owner tests on it); the traffic sim is
frozen (fixes only); meadows and roofs are never smoothed.

## The map's look (owner 2026-12-03)

Goal: plays well and looks good, Passau recognisable on a meta level; "prettier" means drawn differently, not more
expensive.
- Trees as instanced voxel models, a study on an agent branch waiting for the owner: costs more triangles so far; next the budget, per-tile culling, impostors far. A hit tree goes, a stump stays.
Then: the play places (6-10, proposed, the owner votes); the house kit at the owner's street once the style is
picked; the quarters' identity after that (not every settlement a highlight).

## Airfields

- The two built strips (Oberstadel, paved; Schalding by the A3 rest area, grass) are for the owner to look at; he may
  switch them.

## The gamemaster (owner)

- The gamemaster through the controls: `gamemaster.md`.

## Now: the server (ADR 0041)

- Measure a host on a Raspberry Pi; only then compact the wire or move a hot part to Rust.

## Later, in this order of likelihood

- Overload (ADR 0041): all three steps built (host/overload.ts), but the third cuts a whole session's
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
- A headless probe mode (no city, players placed, an item, a round end).
- Lag compensation for hits.
- Host lags, once a dump (`./voxel dump`) points at the host and not at what part: a CPU profile on demand
  (`./voxel profile S`, Node's own inspector, no package); bots that walk, drive and fire against a remote host (the
  `load` gate's clients, aimed at a URL).
- Gates: many guard `src/sim/**`, so a sim change starts most of them, the browser ones the slowest. Merge those guarding the same, narrow the paths, drop what no longer
  guards what a player notices.

## On hold until the game is decided (owner 2026-11-24)

- Once a concept is picked: player building and destruction (FRAGEN 7, 8), round length. Decided: a lobby later.
- Creative mode (the map maintained by hand, kept apart from a round's damage): who may write (the team only, never
  in a deployed build), where the edits live, how they survive a pipeline rebuild. A concept first.
- Enterable houses: probed, on hold (owner 2026-11-27, `building-looks.md`).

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
