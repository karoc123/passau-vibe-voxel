# One world: the base data, a log of edits, and views derived from them

Replaces `world-state.md` (its causes stand, its fix was patching). Checked against the code on 2026-12-05. Numbers
marked *measured* were taken that day on the WSL box while a map rebuild ran (load 28 on 20 cores): upper bounds.

## What is true today

The voxels already have one owner and a log. An edit is a `WorldOp`; the host applies it per level-1 node
(`core/world-edits.ts` `applyNow`, `editNode`), keeps each node's ops in order (`core/live-edits.ts` `LiveNode.ops`),
and sends a session the ops of the nodes near it by index (`sim/server/sim-server.ts` `EditFeed`, `EditNote.from`).
The page replays them over its own files with the same code (`client/sim-client.ts` `applyEdit`). A recomputation from
scratch exists too (`core/layers.ts` `effectiveColumns`), used by one gate only. So point 1 of the direction is half
built. ADR 0009 still says "edits cross as columns": the code sends ops.

What is missing is that only some readers go through that state. Each reader has its own door to the data:

| reader | reads | hears of an edit |
|---|---|---|
| 1 m mesh (`stream.ts` `onLive`, `mesher.worker.ts`) | the node file by URL, or columns handed over once edited | `liveEdits.listen`, five flags per tile (`edited`, `shows`, `again`, `stale`, `secHot`) |
| 2, 4, 8 m meshes (`city.ts` pick, `tile-request.ts`) | `tiles/2,4,8` by URL | never (ADR 0001) |
| the page's walk (`stream.ts` `World`) | the finest tile loaded, coarse ones too | through the 1 m tile |
| host queries (`core/tile-world.ts`) | a `TileCache` of its own kind | `version++` |
| car physics (`physics/rapier/terrain.ts`) | a `TileCache`, its own if none is given | `listen`, by region |
| NPC ways (`sim/way.ts`, `npcs.ts`) | the host's voxels | `WorldSim.edited(box)`: stale |
| agents (`sim/traffic.ts`) | heights baked into `traffic.json`; the voxels only inside `EditBoxes` | `edited(box)` |
| trains (`sim/coaches.ts`) | `traffic.json` and the clock | never |
| far cars (`sim/flow.ts`, `sim-client.ts` `farCars`) | `traffic.json` and the clock | never |

`decodeTile` is called in two modules, a `TileCache` is built in four, tile URLs are made in `stream.ts` as well. There are three change
feeds (`liveEdits.listen`, `WorldSim.edited`, `ColumnSource.version`) and no reader is checked against another.

Sizes (*measured*): a crater is 14 B as `encodeOps`, about 65 B as the JSON the socket sends today; 1000 craters 6.6 kB
binary. A 30 x 8 m deck as a spans op: 62 B. Replaying over a real node: 0.3-0.5 ms an op one by one, 200 craters in
one pass 7-11 ms; reading and decoding a node's two files 3-5 ms. A node held costs up to 650 kB (`tile-memory`). The
map has 2571 level-1 nodes, 492 lane-km of road (4427 flow cars at full density), 4 tracks with 11 services.

## Target

### The state

- **Base:** one pipeline build (ADR 0001 L0): the level-1 tiles and their foliage, the ways (`traffic.json`: roads,
  footways, tracks), boats, stands. The `tiles/2,4,8` files stop being a source: they are the pipeline's cache of a
  derived view (below).
- **Log:** one ordered list for the whole world, each entry with a sequence number and the host's tick. Three kinds:
  a voxel op (as today, pieces cut free included); a node reset (the keeper's drop, today a null note); a fact the
  host decided that cannot be recomputed, because it depends on when something was where (first user: a train wrecked,
  below). Only the host appends. Every session gets the whole log, on connect as one binary block, then entry by entry.
- Nothing else is state of the world's shape. Agents, bodies, seats stay the sim's state as they are.

### The world model (`src/world/`, no three.js, no DOM; runs on the host, the page and in the mesher workers)

```
world.log                       the entries; append (host) or take (client, from the wire)
world.columns(s, tx, ty)        a node's columns at level 1, 2, 4 or 8: base with the log applied; undefined: not in
world.hold(points, r) / release which level-1 nodes a reader needs in (as core/tile-world.ts hold today)
world.query                     today's World (solid, support, blocked, raycast, water), always over level 1
world.ways                      the ways with what the voxels say of them (below)
world.attach(view)              the only way to hear of a change: { seq, box in map metres with heights, nodes }
world.seq(tx, ty)               the last entry that touched a node
```

Level-1 columns are not kept map-wide. The log is. A node is made (files + its ops in one pass) when a reader holds
it, and let go after: the page keeps about 40 as today, the host those near players and under its edits.

### The views

A view is registered with `attach` and has three things: `update(change)`, a build from scratch, and a digest. The
registry is what the guard walks, so a view cannot exist outside the guard.

| view | derived from | recomputes on a change |
|---|---|---|
| columns 1 m | files, the node's ops | the node, in one pass (`editNodeOps`) |
| columns 2, 4, 8 m | the level's file; in cells whose 1 m voxels differ from the base, a downsample of the 1 m columns | the cells under the box |
| meshes, every level | `world.columns`; a mesh job names the node and the log position, the worker builds the columns with the same module | 1 m: the sections under the box (ADR 0003); coarse: the node, in a worker |
| collision, walk, crafts, bodies' terrain | `world.query`, level 1 | the chunks under the box (as `terrain.ts invalidate`) |
| NPC grid | `world.query` | stale under the box (as today) |
| ways | base paths; inside changed boxes the walk's own rule per metre: carried (support within 1 m under the path), blocked (solid in the headroom) | the ways whose corridor crosses the box (`core/cell-hash.ts`) |
| agents (host) | `world.ways`: over a gap a car is a body and falls, a person falls; a blocked stretch is a thing in the way (the passing and turning round that exist); nothing spawns on a broken stretch | reads the view |
| far cars (page; the host for spawning) | roads, clock, `world.ways`: a flow car is on a road only before its first break | reads the view |
| trains (host and page) | timetable, clock, the log's wreck facts | reads the log |

Each mesh shown carries the log position it was built at. The streamer compares it with `world.seq` and asks again:
that one rule replaces the five flags, and "the tile shows what the walk reads" becomes an assertion.

### Host and client

The host owns the log, everything with a memory (agents, bodies, wrecks) and the healing policy. The client owns
nothing of the world; it mirrors the log and derives every view it needs itself: its meshes at every level, its
walker's and its predicted car's collision, the far cars, the trains' picture. Solo play is the same with the host in
the worker. Host and page agree because both run `src/world/` over the same build (hello checks it) and the same log.

### Network cost

- Steady: one entry per op instead of one note per node touched (a crater on a corner is sent four times today). 16
  players at two craters a second: 32 entries, about 2 kB/s to each client as JSON, 0.5 kB/s binary.
- Connect: the whole log as `encodeOps` bytes: 10 000 craters are about 65 kB, far less gzipped.
- Files: a page loads the two level-1 files (33 kB mean, 120 kB at most) of an edited node only when a view of its
  needs it: the node is within the view distance, or an op's box crosses a road it draws flow on. Nearest first.

### Budgets (each a number a gate holds)

- Host tick: `load`'s p95 and p99 as today; the ways view under 0.2 ms an op.
- Page: an op applied within the frame it arrives (`volley`'s numbers); at most two far nodes made a frame; a coarse
  node meshed again within a second of its edit; no more level-1 nodes held than today.
- Join: a late joiner within 300 m of 1000 craters walks on the right voxels before it is given its body.
- Wire: `drive-bytes` and `load` bytes per player not above today's with nobody firing.

## Where the direction is wrong or too costly

1. **"Only state: base plus log" needs a third kind of entry.** A train's wreck depends on which train was where at
   which tick. Recomputing that needs the world's state after every single op. It is a fact the host decides and logs.
   The rule: an entry is anything that cannot be recomputed from the base and the entries before it.
2. **"No system reads the files" must hold per module, not per thread.** The mesher workers decode tiles off the main
   thread and must keep doing so (`fly-stream`'s frame budget). So the worker imports `src/world/` and builds columns
   there. `core-deps` enforces: `decodeTile`, `TileCache`, the tile and ways URLs are imported inside `src/world/`
   only. Data that is look and not world (windows, climate, labels, lamps, far ground) stays outside the rule, listed.
3. **"The voxels carry it", but only where the log touched.** A train or far car that reads the voxels under it
   everywhere makes the host hold tiles under every train and road: the city's size in the tick, against ADR 0041.
   Outside changed boxes the base is the answer, and the base is checked once, at build time, by the same function
   (`road-headroom` becomes that check). Inside them the ways view asks the voxels. Same result, cost by edits.
4. **Far traffic as "the same simulation, coarser" is not affordable and not needed.** 4427 cars map-wide against a
   budget of 700 a player; every client would have to be sent them (a pilot sees kilometres), or run the same sim
   bit for bit, which ADR 0041 rules out. The systematic answer is the one used for meshes: far traffic is a view,
   not a simulation. It has no state, so there is nothing for a host to decide; it is a function of replicated inputs
   and so the same on every page. What was missing is that it reads the world (the ways view) and that near and far
   never both own a road: the host states the active cells per session, promotes every flow car of a cell it takes,
   and the page draws flow on exactly the other roads. Under load the host takes fewer cells, never thins inside one.
5. **Coarse levels cannot be recomputed whole on the client.** The pipeline's downsample is not a plain reduction
   (wall colours per block, decks kept over open air through a cascade, roof planes: `scripts/tiles.py`). A second
   implementation in TypeScript would drift. So a coarse node is its file, patched only in the cells whose 1 m voxels
   differ from the base, by a small rule relative to the base (most of a cell's solid voxels gone: air; voxels added:
   solid in their colour). Unedited, the patch is empty and the file shows unchanged.
6. **The map-wide log is cheap; map-wide columns are not.** 300 edited nodes held are 195 MB. Hence: log everywhere,
   columns by need, derived results (coarse patches, way verdicts) kept small after the node is let go.

## Testing

Where the time goes today (seconds recorded in `gates.mjs`, each gate alone): the fast set is 77 gates, 1021 s of
work. Eight of them drive headless Chrome and take 537 s (ride-along 150, paint 90, layout-touch 80, maps 70,
layout-desktop 56, menu 55, wall-view 30, seam-view 6). At most two browsers run at once, so they alone last 269 s;
`load` runs alone after them, 75 s. The other 68 gates are 409 s of work and finish inside that window on the six
free lanes. So the "six minutes" are eight browser gates plus `load`, and none of the eight guards the world's state.
Each browser gate starts a Chrome and a vite dev server of its own with a cold cache. A change under `src/core/`
selects every gate, so every step of this work would pay the six minutes for checks of menus and paint.

What the architecture changes:

- **The guard over the class, `world-oracle`** (Node, a synthetic world of `checks/world.ts` with a road bridge, a
  footbridge, a track under them, a house, a river; target under 10 s). Seeded random entries (craters, blocks,
  pieces cut and put down, resets) at random places, weighted to node corners, level-8 block edges and ways. After
  each batch, for every registered view: the digest of the updated view equals the digest of one built from scratch.
  Then three checks between views, the "two answers" class: `query.support` equals the collision chunk's height and
  the 1 m mesh's top at random points; a coarse cell is air only where the patch rule says so of the 1 m columns;
  a way is carried exactly where the walk stands. Then replication: a second model fed the log through the wire's
  encoding, cut at random places, joined at a random position, nodes made and let go at random, ends with the same
  digests. A new view fails registration until it has a scratch build and a digest. In the full set the same on a few
  real nodes.
- **Views are pure modules.** Columns, coarse patches, ways, flow, trains, collision chunks and the mesher all run in
  Node today (the mesher in `tris.mjs`, `section-check`, `mesh-golden`). Only `stream.ts` and `city.ts` need a GPU,
  and after step 3 they decide nothing: one assertion in `seam-view` (every shown mesh is at its node's log position)
  covers them.
- **Retired into `world-oracle`:** `layers`, `world-smoke`, `section-check` (70 s, full set), `flow`, the replication
  half of `tile-memory`, the late-joiner checks of `collapse` and the launcher gate. `edit-roundtrip`'s foliage cases
  move in as fixed cases. `road-headroom` stays as the build-time check, calling the ways view. `fall`, `collapse`,
  `volley`, `mesh-golden` stay: they assert behaviour or cost, not agreement.

## Steps (one agent each, in order; the game may be broken from 2 to 5)

0. **Runner.** Landed 2026-12-05: full fast set 421 s (was 726), a `src/core/` change 87 s; left: the browser
   gates sum to ~400 s against 268 (menu, maps; the maps flag wait is 35 s), one unexplained menu flake under load.
1. **The model and the guard.** `src/world/` with the log, `columns` at level 1, `hold`, `query`, `attach`; today's
   `TileCache`, `LiveEdits`, `tileWorld`, `world-edits` move behind it. Collision terrain, host queries and the NPC
   grid attach as views. `world-oracle` with those views. The import rule in `core-deps`, with a baseline of today's
   offenders that may only shrink (`stream.ts`, `mesher.worker.ts`, `viewer-tiles.ts`). Done when: `world-oracle` is
   green for these views and prints the readers not yet attached; the old gates still pass.
   *Built (2026-12-05):* the log holds a write's ops and nodes (no tick, the box without heights, the last 4096);
   the page's model writes one entry per node it is sent (the wire stays per node until step 2). The road
   physics' car terrain and a craft's collision attach too; the agents, the wire and the 1 m mesh hear the writes as
   pending readers. The ways' URL rule waits for step 5 (the ways come in `traffic.json`); `viewer-tiles.ts` no
   longer offends. No gate retired: those listed above check meshes, the wire or the real data, steps 2 and 3.
2. **The log on the wire.** (Voxel ops and resets only; no third entry kind, see `one-world-moving.md`.) One sequence for the world, a tick per entry, sent to every session, binary on connect;
   the keeper's drop is a reset entry; the client makes nodes by need. Done when: the replication part of
   `world-oracle` is green; `load` and `drive-bytes` hold their bytes; `EditFeed`'s nearness rule is gone.
   *Built (2026-12-05):* the log messages are binary (varints, differences run on across a message), a binary
   WebSocket frame beside the JSON one; one crater ~13 B in a long log, 26 B alone; 1500 craters 19 kB on connect (7
   deflated). The log has no cap: a reset takes its nodes out of the entries before it and drops those left empty, so
   it grows with the edited nodes, not the writes. A log id per host: a client handed another host's log starts
   over. The page's model keeps per node only the ops since its last reset and makes a node when someone holds its
   files (the 1 m tiles of an edited node hold it); it lets the node go with its files. A change to a node not made
   tells its readers `logged`, not columns. An edit's promise resolves on the host's answer. The wire is a view in
   `world-oracle` (no pending reader left for it). Gates whose check was the nearness rule now check the new truth:
   in `launcher` a far player is sent the entry and makes none of its nodes; the clients there, in `collapse`,
   `tile-memory` and `ws-smoke` hold the nodes they compare.
3. **Meshes through the model.** A mesh job names node, level and log position; the worker builds columns with
   `src/world/`; every mesh carries its position; the page's walk reads level 1 only. The tile's edit flags go. Done
   when: the mesh view is green in `world-oracle` (sections equal the whole node); `mesh-golden` is unchanged for
   unedited nodes; `volley` and `fly-stream` hold; the baseline of step 1 is empty.
   *Built (2026-12-05):* each mesher keeps its own mirror model (four nodes), fed the log before each job; every
   job, at every level, reads its node through it, the page sends no columns and no URLs. A 1 m tile's data come back
   with its mesh, of one log position, so the page no longer edits columns itself (volley: edits' work 19 to 3 ms/s).
   A node whose position moved is meshed again in sections from the worker's memo; a node's jobs go to one worker.
   The walk stands on level 1 alone; getting out of a craft and the canopy keep all levels (where no 1 m tile is in,
   the walk has nothing). In `world-oracle` the mesh view runs the worker's job on a mirror fed the host's log,
   compared with the node meshed whole in `section-check`'s canonical form (now shared).
4. **Coarse levels.** The patch rule, the coarse nodes meshed again from patched columns. Done when: the three
   coarse views are green; with `playtest.mjs` a span blown at the Haitzinger Brücke is gone for a page 600 m away
   and for one that joins afterwards (a shot each); held nodes on the page not above today's. Also the levels guard
   and the season rule of `one-world-moving.md`: a coarse level reduces the 1 m result, never decides; trees jump
   between levels in summer too (owner), so the guard's summer shot must hold as well as the winter one.
   *Built (2026-12-05):* a coarse node is its file patched where the 1 m columns differ from the 1 m files (no second
   downsample beside the pipeline's): a cell loses its solid when over half its file voxels are air now, an air cell
   gets the topmost added colour when a quarter of it is solid now. The patch of a node is kept per level-1 node and
   computed whole again when its log position moves. The page's own host takes `?edits=1` (a browser gate's blasts),
   playtest `--edits`, `blast` and `join`. The season rule: a bare crown drawn coarse keeps 0.3 of its blocks as
   bark-brown twigs (was 0.8 kept), measured by the levels guard in `seam-view` (one camera, 1 m and 2 m, blurred to
   2 m: colour, lightness and cover; July, January, July after a blast).
5. **Ways, on the host only.** Agents read it; `traffic.ts` stops asking the ground inside `EditBoxes`;
   `road-headroom` calls the view. No ways view on the page, no node files fetched for far roads. Done when: the ways
   view is green; `fall` is green; no agent is over a gap for a second without falling.
   *Built (2026-12-06):* the view lives in the domain layer beside the traffic (the layer rule: data may not know
   roads); it is every metre of every lane and of a footway's line and a metre either side, carried, over a gap or
   blocked by the walk's rule, asked only inside the regions of each edited node's ops (the base is the answer
   elsewhere). The agents' hooks on the model ride on this checked view, so the model's unchecked readers are gone.
   On a gap a person falls, a car with a body falls by physics, one without is put out as a loose wreck; cars drive
   in (no braking, as decided). Blocked ahead: a car stands before it, turns round where nothing of its road is
   open; a person turns round. The first edit lays out all metres (about 86 ms once on the real data), then about
   0.02 ms an op. The real base misses the rule on 74 lane metres (30 roads, at most 17 m on one) and on 2.6% of
   footway metres (baked heights; the old hole check missed them alike): road-headroom bounds the lanes' exceptions,
   and its roads-under-roads check now asks "never blocked" (a 1 m gap there is counted in the budget). Far nodes not
   drawn while pieces fall there: not this step.
6. **The roster** (replaces "far cars", `one-world-moving.md` concept B): the host owns every car of the city as a
   leg (way, place at a tick, speed); inside a player's ring the same car, same id, runs in the full sim; promote and
   demote at the rings; the far fall is a plain arc without physics; legs on the wire with the pixel rule; the page
   draws what it is sent. Done when: the movers check is green; in a two-page session both pages show the same car
   ids on a street 1 km from both; the camera ring and `farCars` are gone; `load` and `drive-bytes` stay under their
   limits.
   *Built (2026-12-06):* a leg is a whole car kept in its road's lane lists beside the agents, so promoting and
   demoting moves it between two lists and keeps everything else. The roster is filled once from the hour's flow; then
   births keep the hour's count (1500 m from every player where possible) and deaths happen at a road's end out of
   sight. The overload's car share scales that count, so thinning takes cars out of the whole city. Legs keep their
   gap and stop at what an edit left in their lane. Their next road comes from the seeded random numbers, so a host
   replays alike. Demotion waits while a car turns, passes or has a body. A leg over a gap falls along its heading
   and lands on the first solid under it, stopping at a hole's far wall. The host sends every car within 1500 m to
   every player, as exact as a pixel at its distance: its slack lets the worst stray, along and across, stay within one
   pixel, and a far car is not resent for its brake lights alone. The page draws only what it is sent; a far road's
   cars are drawn only in view (the camera ring, `farCars` and the page's flow are gone).
   Numbers: movers is a new check that replaces `flow`, with 7 checks. It compares 29 091 cars against the host,
   worst at 37% of the allowance; 78 cars were promoted and 80 demoted; two pages 1071 m apart hold the same ids on
   the 6 streets about 1 km from both. drive-bytes: 10.4 kB/s mean, 18.4 kB/s worst second (limits 20 and 50).
   load: 13.1 kB/s mean, 17.9 kB/s peak per player, tick p95 27.9 ms (budget 33).
   Gates changed: `flow` is gone, its train half in movers (step 8 folds it); `overload` thins the roster's count;
   `fly-stream` names the road cull. The roster's random draws change the scenes the gates replay. In `life-edit`
   that exposed a car with a body passing a wreck 0.15 m off and grazing it, so a car out of the traffic is now
   passed with 0.3 m more room.
   Cost brought back (2026-12-06). Lockstep bench, 2 players 1 km apart, no world, tick / send in ms: the parent
   0.57 / 0.23; the roster as first merged 1.13 / 0.83; now 1.03 / 0.39. Five changes did it. Legs look for the car
   ahead and their lane's block only every 8th tick, and are placed every 10 m as they step. Each session finds its
   cars through a 250 m grid round its eye. Cars are sent by their distance from the eye, not from the focus as well;
   with both, a player looking down from 250 m was sent two circles. A far car is looked at every few ticks, as many
   as keep an unforeseen stop within its pixel. A leg steady since the last look is held for 60 ticks unless it
   changes road, and every page looks at a car on the tick it changes road, so pages agree on ids and roads. The page
   draws 390 cars from the street and 405 from 250 m up; the parent drew 340 and 394, the merged roster 394 and 709.
   It holds about 800 to 870 cars, where the parent held about 60 and made up the far ones itself. A car held without a
   look leaves at once when it leaves the roster or the eye's reach.
   ride-along failed about 1 run in 3 under load. The cause was the jet's low exit: the first spot beside the jet was
   over a roof, so the fall was refused and the player stepped out onto the roof. The fall now takes any spot round
   the craft with a drop of a step or more. `canopy` checks every aircraft with a roof on its first spot's side.
   ride-along then passed 5 runs in a row, 82/82 each, at load 3 to 22. movers: 7/7, worst at 46% of the allowance.
   drive-bytes: 10.1 kB/s mean, 18.1 kB/s worst second. load: tick p95 18.2 ms, 14.2 kB/s mean, 20.0 kB/s peak per player.
7. **Trains.** The timetable writes legs on the host, cut at a break; the page evaluates legs with the code it has.
   Done when: on the synthetic world a train meets a blown span, alike on the host and two pages, in the movers
   check; no coach's middle is inside a solid voxel in an hour of timetable.
   *Built (2026-12-06):* the timetable stays a pure function on both ends; what the host adds is the breaks. The ways
   view now has a line for each track beside the roads and footways, so a track metre is carried, a gap or blocked
   like a lane's, and is asked only where an edit was. The host opens a break at each run of track metres that are not
   carried, once what lies on from it is loaded: the track, its first and last metre, the traffic clock then, and a
   look of what is solid along the straight from the metre before it (each 1 m column it crosses, 3 m above the rail
   to 48 m below, as solid spans). Breaks go to the pages by reference, once on joining and again when they change;
   coaches are still never sent. Host and page feed the same breaks into the same timetable. A coach leaves the rails
   when its middle reaches the break's first metre, or at once if it was already over the span when the break opened.
   From there it falls level along its heading at its speed, stepped at 1/30 s by the far car's fall (one rule, now
   shared), onto the first solid of the look. A column the look did not cover is a wall. The earliest break on a
   coach's way wins. Wrecks pile at the same spot with no physics between them. A break keeps the newest departure's
   wreck once all of it is down, plus anything still coming off; older wrecks go, so an hour of trains does not pile
   up. A break closes when its first metre is carried again (a rebuilt span), and its wrecks go with it.
   The far fall's wall test now also asks "blocked", not only the support's height, so a wall taller than the support
   looks stops a falling car as it stops a coach. That closes the whole class of walls the old test could not see.
   Numbers: movers gains a synthetic railway: a 60 m line over a valley on a deck, with 60 services, and the span
   blown at 8 s. It has 9 checks. Coaches were alike on the host and on two pages plus one joining late over 648 page
   ticks, 562 of them with coaches off the rails, 0 unlike. 8 coaches lie under the deck. Longest at rail level over
   the gap: 0.27 s. Over an hour of timetable, 33 240 coach poses had 0 middles in a solid voxel, with 4 coaches still
   lying under the deck. Lockstep bench, 2 players, no world, tick / send in ms: before 1.02 / 0.39, after 1.05 / 0.40.
   drive-bytes: 10.1 kB/s mean, 18.3 kB/s worst second (limits 20 and 50). load: tick p95 17.1 ms, 14.7 kB/s mean,
   18.7 kB/s peak per player. ride-along 82/82.
   Gates changed: the real-data part of movers asked for no snapshot with trains; it still does, and now also asks
   that the breaks were sent exactly once to each page. The far fall's module is in the shared layer (core-deps),
   since the page steps a coach's fall.
8. **Tidy.** Retire the gates named above; a new ADR for this; amend 0001 (levels show edits), 0009 (edits cross as
   a log), 0041 (the host owns every car and train as legs; far traffic is no longer drawn per device); `flow` and
   the far half of `popin-check` are folded into the movers check; delete this plan, `one-world-moving.md` and
   `world-state.md`. Done when:
   the fast set's time and gate count are in the commit message, both lower than today's.
   Then the owner's cases replayed with two pages and looked at by the lead (owner Q71): a bridge blown by one player
   is gone and impassable for the other, also for one who joins later; a train meets the gap and falls; a far car
   flown up to is still there; no car drives over a destroyed road.

## Risks

- **`stream.ts`** (773 lines: foliage covers, sections, lost contexts) is the hardest rewrite; step 3 may need two
  agents in a row. The oracle cannot see the GPU side: shots before and after.
- **Host and page computing different columns** from the same ops. Integer voxel maths and one code path make it
  unlikely; the replication check and a digest per node in the debug hooks are the net.
- **A node with thousands of ops** replays slowly (about 0.05 ms an op in one pass, 0.4 one by one). If `volley`
  shows it, the log gets a fourth kind of entry, a node's columns as a snapshot. Not built before it is measured.
- **The coarse patch's look:** a thin deck in an 8 m cell, the seam between patched and pipeline cells. Tuned by
  shots; the guard holds whatever the rule is.
- **The phone:** the join backlog and coarse remeshing under fire. Budgets above; `volley` and `fly-stream` judge.
- **Wrecks without end** at a gap on a busy road: bounded by the caps on bodies and wrecks that exist.
- **The traffic sim is frozen** (todo.md). Steps 5 and 6 change what it reads and where it spawns, not how it drives.

## Owner's answers (2026-12-05)

1. Far traffic: concept B of `one-world-moving.md` (owner 2026-12-05): far cars become real cars the host owns.
   A car or train falling beyond about 350 m from every player drops in a plain arc and stays as a wreck. Roads
   behind a blown bridge run empty; no rerouting. The 1 m look of a tree is the truth in every season; coarse levels
   reduce it (and trees jump between levels in summer too). No people beyond 200 m for now.
2. Trains keep coming on their timetable and fall into the gap each time, like the cars. At the wreck limit the
   oldest wreck goes, never one within a player's view distance.
3. Cars drive into a gap and fall. No braking, not later either.
4. Healing as recommended: edits stay until the host restarts; at the memory cap only the longest untouched node
   group goes back, never one in view.
5. Steps 5 and 6 may change what the traffic sim reads and where it spawns; the driving model stays.
6. One agent at a time from step 0 on; other work waits while the architecture is built.
