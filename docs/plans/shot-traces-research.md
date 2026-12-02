# Shot traces at scale: research and recommendation

Status: research only (2026-12-02), nothing changed in the code. Paths are relative to `web/src/`.

## 1. How a shot finds what it hits today

**One trace** (`sim/weapons/weapon.ts:104-116`):
1. Voxels: `world.voxels.raycast(o, d, max)`, a DDA step per voxel (`core/world.ts:236-254`, Amanatides & Woo).
   Its cost grows with the ray's length (one step a metre or so) and is small: a grenade's 1 m segment costs a few steps.
2. Bodies: `world.bodies(box)` over the ray's map AABB, padded by `BODY_REACH = 7` (`weapon.ts:30,109`). Each body
   then gets a 2-D segment-distance test (`:111`) and, if it passes, an oriented-box slab test (`boxHit`, `:126-142`).

**What `bodies()` actually does** (`sim/world-sim.ts:1106-1145`, a generator built anew for every call):
- Every car, live or detached (`:1112-1120`). For each it calls `T.carPose(..., flat=true)`, which evaluates two path
  points (`sim/road-net.ts:193-204`), only to reject the car by the box. The traffic has already computed each car's
  map centre this tick (`c.geo.cx/cy`, `sim/traffic.ts:705-725`), but this code does not use it. Survivors get a second
  `carPose` that reads the ground's voxels.
- Every pedestrian and rider (`:1121-1126`). For each it calls `personPoint(flat)` (two path evaluations,
  `road-net.ts:209-217`) before the box test. Positions are not cached anywhere.
- Every player avatar and every NPC/enemy (`:1127-1136`). It iterates `sim.npcs.all` linearly, although NPCs already
  sit in a per-tick `CellHash` (`sim/npcs.ts:106,178-182`, `near()` at `:158`).
- Every placed craft, with no box test at all (`:1137-1140`).
- Every yielded body allocates a `Body` object and an entity object.

So every trace is O(cars + people + riders + NPCs + crafts) in path evaluations and generator steps, whatever its
length. That is the measured ~75 µs.

**Callers that scale with shots × entities:**
- Hitscan (MG, revolver, fuel, water): one trace a shot (`weapons/mg/mg.ts:10` etc.), reached through `shoot()`
  (`world-sim.ts:947-948`) for players (`:838,849`) and for armed NPCs (`:223`) and enemy planes (`:1782`).
- Projectiles (launcher, crossbow, flare): `fly()` calls `stepProjectile` once a tick for each one aloft
  (`world-sim.ts:994-1015`), which is one full trace (`weapons/projectile.ts:15-27`). A grenade flies at 30 m/s with a
  4.5 s fuse (`weapons/launcher/launcher.ts:4-5`), so up to 135 full scans per grenade.
- Blast: one scan over the blast's box (`world-sim.ts:1538-1548`). Crush: one per spans op (`:784-787`).
- The pumpgun and melee already batch: they gather `bodies()` once and trace 9 pellets or a fan against that list
  (`weapons/pumpgun/pumpgun.ts:37-43`, `weapons/melee.ts:35`). This is the right pattern, applied per shot only.

**The same pattern costs per tick even with no shots:**
- `runOver()` runs every tick while any NPC exists (`world-sim.ts:563,857-880`). It calls `bodies()` with no box, so
  it computes the full pose of every car and every person, ground reads included, just to keep the vehicles.
- `prey()` runs once a tick for the foes (`enemies/foes.ts:72`). For every player in a vehicle it calls `boxOf()`
  (`world-sim.ts:1693-1702`), which is another unfiltered full scan (`:1099-1103`). `mayBoard` and `leaveSeat` also
  call `boxOf()`, but only per command.
- The page's gunner aim (`nav/gunner.ts:16-27`) traces against all avatars every frame. With 300 zombies this is
  linear but cheap, and it shares `trace()`.

**Rapier on the host is no target index today.** Its world holds the terrain only near moving bodies, and at most
`MAX_BODIES` traffic cars, those within `NEAR = 60` m of an edit (`physics/rapier/life-phys.ts:7-10,53,146`). The rest
of the traffic, the crowd, the NPCs and the avatars are not in it, and the shots' voxels are the host's own DDA, not
Rapier colliders.

## 2. How others do it (primary sources)

- **Uniform grid / spatial hash, rebuilt every frame.** This is the standard broadphase when many objects of similar
  size all move every frame. A rebuild is O(n) with a small constant, and a ray walks only the cells it crosses (a 2-D
  DDA over cells, as for voxels). Teschner et al., *Optimized Spatial Hashing for Collision Detection of Deformable
  Objects*, VMV 2003, analyse cell size and hash size: https://cgweb.informatik.uni-freiburg.de/publications/2003_VMV_collisionDetectionHashing.pdf
  Grid traversal: Amanatides & Woo 1987, http://www.cse.yorku.ca/~amana/research/grid.pdf. Ericson, *Real-Time
  Collision Detection*, ch. 7 (grids, hashing, choosing the cell at about the object size).
- **Dynamic BVH (Box2D, Bullet DBVT, Rapier's broad phase) and Jolt's quad tree.** These suit objects that persist
  and differ widely in size, with refit or incremental reinsertion as they move. Catto, GDC 2019:
  https://box2d.org/files/ErinCatto_DynamicBVH_GDC2019.pdf. Jolt keeps a few layer trees (static and dynamic), expands
  the nodes of moved bodies and rebuilds a tight tree once a step: https://jrouwe.github.io/JoltPhysics/index.html#broad-phase.
  When nearly everything moves every tick, a tree pays refit cost for no gain over a grid.
- **Sweep-and-prune.** Built for finding overlapping pairs between frames that change little. It does not answer ray
  queries well, so it does not fit here.
- **Rapier scene queries.** `castRay` / `castShape` / `intersectionsWithRay` run over all colliders in the world, with
  group, flag and predicate filters: https://rapier.rs/docs/user_guides/javascript/scene_queries/. A collider moved
  outside `step()` needs `propagateModifiedBodyPositionsToColliders()` (rapier3d-compat 0.21 `pipeline/world.d.ts:89`).
  To use it for shots, every crowd member, car and zombie would have to be a kinematic collider updated across the JS↔WASM
  boundary each tick, and the voxels near every shot would have to be colliders too.
- **Lag compensation (Valve Source).** The server keeps about 1 s of hitbox history and rewinds only the entities
  worth rewinding for a usercmd. It does so for players by default, and for hitboxes along the weapon ray. Rockets and
  grenades are not compensated; they fly in server time.
  Sources: https://developer.valvesoftware.com/wiki/Lag_Compensation,
  https://developer.valvesoftware.com/wiki/Latency_Compensating_Methods_in_Client/Server_In-game_Protocol_Design_and_Optimization,
  https://wiki.teamfortress.com/wiki/Lag_compensation. The lesson: hitscan against a history of the tick's body table,
  projectiles against the present one. Both need the same small "what bodies are where this tick" structure, not a
  physics world.

## 3. Recommendation: one per-tick body table plus a map grid, all hit queries go through it

**The general change.** Stop deriving bodies' poses on demand inside each consumer. Once a tick, write one
authoritative **body table**: struct-of-arrays holding kind, id, x, y, z, h, r, l, ht, plus an `own` mask to skip the
shooter. Index it in a **uniform 2-D grid on the map** (x, z). Every hit-like query reads that table: traces,
projectile steps, blasts, crush, `boxOf`, `runOver`, `prey`. Today's `ShotWorld.bodies()` generator becomes a thin
adapter over the table. This is the structure that lag compensation will need anyway (section 2), and the snapshot
writer could later read from it too.

**What changes where:**
1. New `sim/body-table.ts` (no three.js), reusing `core/cell-hash.ts` with an 8 m cell. A body is inserted with its
   reach (half diagonal) as `r`. Add a `ray(ox, oz, ex, ez, pad, fn)` that walks the cells along the segment (2-D DDA)
   and uses the existing `seen` marks to report each body once.
2. `world-sim.ts`: build the table lazily, at the first query of a tick (a tick-number check), so a tick with no
   shots and no NPCs pays nothing. Sources:
   - cars: `c.geo.cx/cy` or `detachedPose`, already computed by `traffic.snapshot()`;
   - people and riders: one `personPoint(flat)` each, or better, cache the map point in the traffic tick that already
     walks them;
   - NPCs: from `npcs.all`, or by delegating to their existing `CellHash`;
   - avatars and crafts: few, insert directly.
   Store **map-only** data plus heading and extents. Compute the exact height (the ground read in
   `carPose`/`personPoint`) only in the narrow phase, for the few candidates the grid returns.
3. `weapons/weapon.ts`: replace `ShotWorld.bodies(near)` with `ShotWorld.along(o, d, t, fn)` / `within(box, fn)`.
   `trace()` keeps its segment and box tests unchanged, so hits stay bit-identical; a golden test can confirm this.
   Pumpgun and melee keep their gather-once pattern.
4. Replace the full scans in `runOver()` (iterate only the vehicles' rows), `prey()`/`boxOf()` (an id→row map) and
   `blast()`/`inSpans()` (`within`).
5. Later, for lag compensation: keep the last ~10 tables (about 330 ms) in a ring and run hitscan against the one the
   shooter saw (`within` a capsule round the ray). Projectiles stay on the present table.

**Expected cost.** These are estimates, to be confirmed by measuring. Assume about 2,000 traffic bodies near the
players, 300 zombies and a few crafts.

| | today | with table + grid |
|---|---|---|
| per trace | ~75 µs, plus ~10 µs once 300 zombies are scanned | ~2-5 µs: 15-30 cells for 100 m, a handful of candidates, 1-3 exact poses, plus the voxel DDA |
| build | none | ~50-100 µs, once a tick and only when the tick queries (about one of today's scans) |
| `runOver` + `prey` per tick | a full-pose scan each, plus one per driving player | near zero (rows of vehicles, id lookups) |

Load for 5 players × 10 shots/s (≈1.7 traces/tick), about 7 grenades aloft, 20 armed NPCs (≈1.3 traces/tick), and
pumpgun gathers:
- typical: about 10-15 traces a tick, which is ~1.1-1.3 ms today and ~0.15-0.2 ms with the grid (build included);
- peak: about 40 traces a tick, ~3.5 ms today and ~0.3 ms with the grid.

Removing the unfiltered scans in `runOver` and `prey` may save as much again as the trace work. Measure these first.

**Why not the alternatives:**
- Rapier queries would mean thousands of kinematic colliders updated over WASM each tick, terrain colliders round
  every shot, no tick history, and a second physics world for the page's prediction.
- A BVH buys nothing when everything moves every tick and sizes are similar (0.3-7 m).
- Sweep-and-prune does not answer rays.

Batching all of a tick's traces into one pass is the build-once-per-tick step itself; beyond that, sorting the rays
gains little at tens per tick.

**Risks:**
- A grid with 8 m cells and a 7 m bus means an inserted body touches up to 9 cells. That is fine, but keep `r` true to
  the body or a long ray visits many duplicate nodes.
- Order of hits: keep the "nearest t wins" rule, so the order the grid returns bodies in does not matter.
- The table must be built after anything that moved bodies in the tick. `fly()` runs at the `shots` lap before the
  traffic and NPC steps (`world-sim.ts:530`), so it sees last tick's poses, as it does today. Commands that fire
  (`apply`) also run before. Decide explicitly and invalidate the table after the traffic/NPC step if a later query
  needs fresh poses.
- Crafts have compound shapes (`craftBox`); keep them as one box row or several rows.
- Lazy building hides cost in whichever tick fires first. It is still bounded at about one of today's scans.

**How to measure:**
- `tools/load.mjs` sustained-fire section ("sustained fire run ...", `tools/load.mjs:200-264`; `node tools/load.mjs
  --players 16`): its p50/p95/p99 are the gate numbers.
- `tools/host-dump.mjs FILE` on a recorder dump (`./voxel dump`, `host/recorder.ts`): per-part laps, where `shots` is
  the `fly()` lap and `enemies`/`npcs`/`traffic` hold the `prey`/`runOver` scans. The ~2 ms "shots" figure probably
  came from there.
- `tools/volley.mjs` for the page side.
- `tools/zombies.mjs` / `tools/npc-fight.mjs` for crowds.
- Add a micro-benchmark: traces per second against a frozen tick with N bodies, comparing old and new over the same
  rays, with identical hits asserted.
