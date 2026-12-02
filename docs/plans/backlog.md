# Backlog for agents (owner 2026-12-02)

Each entry was agreed with the owner one by one. Each is sized for one agent. Work from top to bottom inside a
group. A group may start before the group above it has finished, unless an entry names another entry under
"Depends on". When an entry lands, delete it here.

Every entry follows AGENTS.md. Run `gates --changed` before a merge. Add a new gate only if nothing existing can
guard the change. A check added to an existing gate is preferred. The owner does not want everything tested.
Commits stay local.

## 1. Foundations

### 3. Sides and enemies placed anywhere
- **Goal:** hostility follows sides, not camps, so the game master can later put enemies anywhere.
- **Behaviour:**
  - Sides: players, humans (guard, lookout, patrol) and zombies.
  - An enemy targets whatever it sees on a hostile side.
  - Guards take players first, then zombies. Zombies take players first, then human NPCs, as they already do.
  - Guards now fire at zombies, so a camp becomes a place where both sides wear each other down. Players may lure a
    horde there.
- **Where:**
  - `sim/enemies/` (`enemy.ts` `Senses`, `foes.ts`, `guard/guard-mind.ts`, `zombie.ts`).
  - `sim/camps.ts`.
  - The `enemy` control in `sim/controls.ts`, today `addEnemies` near the player.
- **Done when:**
  - The host can place an enemy of a kind at a position with no camp.
  - A guard placed without a camp stands its post.
  - A guard fires at a zombie in sight and prefers a player.
  - A check in an existing gate (`npc-fight` or `zombies`) proves it.
- **Not:** squads, alarms or leashes for enemies placed without a camp. No game master.

### 10. Shot traces through one body table per tick
- **Goal:** keep the host's tick cheap under sustained fire by 5+ players. Read `shot-traces-research.md` first.
- **Behaviour:** nothing visible. Hits stay the same.
- **Where:**
  - `sim/world-sim.ts`: `ShotWorld.bodies()`, `runOver()`, `prey()` and `boxOf()`.
  - `sim/weapons/weapon.ts` and `sim/weapons/projectile.ts`.
  - `core/cell-hash.ts` gets a cell-walking ray query.
- **How:**
  - Build one table of bodies (kind, id, position, heading, size) per tick, in an 8 m grid.
  - Build it on the first query of a tick, so a quiet tick pays nothing.
  - Traces, projectile steps, blasts, `runOver`, `prey` and `boxOf` all read the table.
- **Done when:**
  - A throwaway comparison shows that old and new traces give the same hits over the same rays. Delete it after.
  - The sustained-fire part of `tools/load.mjs` is measured before and after, and the shots' share of the tick has
    dropped clearly.
- **Not:** lag compensation. The table keeps it possible later.

### 26. Zone
- **Goal:** a building block for extraction and objectives.
- **Behaviour:**
  - A host control puts down a marked area, a circle with a colour.
  - The area is drawn in the world and on the map.
  - The host reports who is inside.
  - In sandbox, the orbit menu sets and clears a zone.
- **Where:** `sim/controls.ts`, `sim/world-sim.ts` or a module of its own, a view and the map in `nav/orbit.ts`.
- **Done when:** a zone set from the menu shows in the world and on the map, and entering and leaving it is
  reported.
- **Not:** extraction rules, a round clock or HUD text.

### 8. Gates consolidated
- **Goal:** a typical change under `src/sim/**` runs `gates --changed` in under 3 minutes.
- **How:**
  - Merge gates that guard the same thing.
  - Narrow their `paths`.
  - Delete gates that no longer guard anything a player would notice.
  - The agent decides on its own and does not present a list first.
  - `paint` fails under `-j 8` (twice out of three runs), though it passes alone. Make it wait for a state, not a
    time.
- **Where:** `web/tools/gates.mjs` and the gates in `web/tools/` and `src/**/gate.mjs`.
- **Done when:**
  - The 3-minute target is measured.
  - `gate-coverage` is green.
  - `paint` passes 10 runs in a row at `-j 8`.

## 2. Game, in parallel

### 1. Decoys
- **Behaviour:** these sources pull zombies within the given radius:
  - a flare burning on the ground, ~60 m, while it burns;
  - a driver's horn, on a key, ~80 m;
  - a parked car shot at sets off its alarm, ~100 m for ~30 s.
- **Sound:** horn and alarm only report to the silent `view/sound.ts`, as sirens do. There is no real audio.
- **Where:**
  - `sim/enemies/foes.ts` (`heard`).
  - `sim/weapons/flare/`.
  - `sim/world-sim.ts`: car hits, and the horn request.
- **Done when:** a check in `zombies` shows a zombie walking to each kind of decoy.
- **Not:** bells, sirens or waves; the game master; real sound.

### 2. Thrown off a motorbike
- **Behaviour:**
  - On a crash above ~25 km/h, the rider is thrown forward and lands on foot.
  - The rider takes fall damage by speed and is down at high speed.
  - The bike lies there and can be ridden again.
  - Below the threshold, nothing changes.
- **Where:** `sim/world-sim.ts` (`harm`, `crash`), `sim/health.ts`. The zombies branch did this once: commit
  9ac556beb, "dismount on crash".
- **Done when:** a check in an existing gate crashes a bike above and below the threshold.

### 4. Revive
- **Behaviour:**
  - Down lasts ~30 s, and the player crawls slowly meanwhile.
  - A teammate holding E for 3 s beside them brings them back at low health.
  - When the time runs out, they get up on their own, as today.
- **Where:** `sim/world-sim.ts` (`lives.down`, `comeBack`), walking, the prompt on the page.
- **Done when:** a check in `zombies` or `health` shows a revive and a timeout.
- **Not:** the restart on the outskirts without equipment (game master).

### 6. Anti-aircraft gun as a thing
- **Behaviour:**
  - The gun is a standing vehicle package (ADR 0035) with no drive.
  - It has one gunner's seat with a turning mount, like the military helicopter's door guns.
  - At the Oberhaus it replaces today's lookout.
  - An NPC gunner sits on it. Once the gunner is shot, a player can take the seat.
  - It fires at whatever the mount can aim at, after a reaction time and with tracers.
  - In sandbox, it can also be placed from the garage.
- **Depends on:** 3.
- **Where:** `sim/crafts/<new>/`, `sim/camps.ts`, `sim/seat-spec.ts`, `ui/garage.ts`, ADR 0023.

### 7. Rolling out on an empty tank
- **Behaviour:** with an empty tank, a car rolls freely with little friction and a long run, faster downhill. Only
  the brake stops it.
- **Where:** `sim/tank.ts` and the car's drive (ADR 0020).
- **Size:** small, ~20–30 lines.

### 15. Guards: field of view and cover
- **Behaviour:**
  - Guards see ~120° ahead, so a player can sneak up from behind.
  - Under fire, a guard moves to the nearest point within ~10 m that voxels hide from the shooter, and fires from
    there.
- **Packaging:** a module of its own in `sim/enemies/guard/`, off with one line and gone with its file.
- **Depends on:** 3.
- **Not:** flanking.

### 16. Pickups lie still on the ground
- **Behaviour:**
  - Items do not spin. Today `view/loot-view.ts:50` turns them with `rotation.y`.
  - They lie flat on the voxel surface.
  - They use the voxel models from the zombies branch: `view/pickups.ts`, commits e55e2614d and c5a9a4f72.
- **Done when:** existing gates are green.

### 19. The enemy plane leads its target
- **Behaviour:**
  - The pilot estimates the target's velocity from the last two points seen.
  - It aims where the target will be after the rounds' flight time.
- **Where:** only `sim/pilot-mind.ts`.
- **If it grows past that file:** stop and report.

### 20. Spawners, and a second one at Racklau harbour
- **Rename:** "camp" becomes "spawner" everywhere: code, tuning, ADRs (a note in 0022), `GLOSSARY.md` and gates.
- **Hafen Racklau:**
  - A second spawner with a few guards, a patrol along the quay and a lookout. No plane.
  - If Racklau lies outside the map, report it; do not move the spawner elsewhere.
- **Depends on:** 3.

### 21. Fire
- **Behaviour:**
  - A fire burns at a point, with flames and smoke.
  - Standing in it harms.
  - The fire engine's water cannon (`sim/weapons/water/`, harmless today) puts it out in a few seconds.
  - A burning wreck gets a fire.
  - A host control lights one, and the orbit menu can do it in sandbox.
- **Light:**
  - There is no real light per fire: the flames glow themselves, with a cheap orange patch on the ground.
  - Later, only the nearest fire might get a real light.
- **Budget:** 20 fires add under ~1 ms to a frame on a phone (4x CPU throttle). Instanced meshes; the host checks
  harm a few times a second.
- **Not:** spreading.

### 22. A marker on the map
- **Behaviour:** in the map view, a click sets a point that teammates see on their map for a while.
- **Not:** a marker in the world.

### 23. Air strike
- **Behaviour:**
  - A host control and a sandbox menu entry.
  - A red marker on the ground warns ~5 s ahead, then one or more blasts with craters.

### 24. Supply drop
- **Behaviour:**
  - A plane passes over, and a crate falls under a parachute.
  - Smoke shows where it lands.
  - It holds good loot (`sim/loot.ts`).
  - A host control and a sandbox menu entry.

### 25. Poison cloud
- **Behaviour:**
  - A visible area where players slowly lose health.
  - A host control and a sandbox menu entry.

### 27. Transmitter
- **Behaviour:**
  - An object started with E.
  - Its progress runs while a player is near and pauses when everyone leaves.
  - It is loud: it draws zombies, through the hearing from 1.
  - A host control and a sandbox menu entry.
- **Depends on:** 26 (its area). It shares the noise mechanism with 1.

## 3. Performance

### 17. Vehicle stands from the data build
- **Goal:** read `stands-research.md` first.
- **How:**
  - Today's stand finder runs once per data build as a Node tool and writes `data/stands.json`.
  - The page draws far stands itself from the list (~150 m to ~1.2 km), as it draws far traffic from `flow.ts`.
  - The host sends only the ids of empty stands.
  - Real, asleep vehicles exist only within ~150 m plus 3 s of the player's speed.
  - With no file, or a wrong build id, the host falls back to the run-time finder.
- **Also:**
  - Stand cars get their own cap, apart from `PARKED_MAX`.
  - A refused stand stops retrying forever.
  - `update` stops walking every block ever seen.
- **ADR:** a new ADR replaces 0016's "no pipeline step".
- **Done when:**
  - `./voxel dump` and `tools/host-dump.mjs` show no stand tick over ~1 ms with 4 players arriving.
  - Far vehicles do not pop in at 400 m.

## 4. Pipeline, one after another (each rebuilds the map)

The owner allows rebuilds for these entries.

### 11. The Inn railway bridge's truss
- **Behaviour:** the Wels–Passau line's Inn bridge near Ingling (ways 131994367, 131994370) gets its through truss.
  The deck is already right.

### 13. Road faults in `voxelize.py`
- **Fix:**
  - deck ends metres off the road;
  - pits;
  - asphalt voxels standing on the ground (B 85);
  - the A 3's kinked line (smooth the way's polyline before drawing).
- **Spots:** listed in `roads.md`, "How the main roads drive".
- **Done when:** `road-drive` numbers are given before and after.

### 14. ALKIS ponds
- **Behaviour:** about 23 000 cells of ponds that ALKIS maps and OSM does not are drawn as water. The data is
  already in.

### 18. The floating strip at -1102,1292
- **Behaviour:** cells right at an LoD2 edge are no longer raised from the surface model (DOM), so a DOM step one
  cell off LoD2 cannot stand as a strip 10 m up. The fix covers the whole class, not one spot.

### 12. Spitalhofstraße 34
- **How:**
  - Rebuild the override (`scripts/overrides/building/135267426.json`) from LoD2, the surface model and the
    orthophoto.
  - If it is not clearly better than no override, remove the override.
- **Judging:** the owner judges the look.

### Last: Spitalhofstraße 34 after an open photo
- **How:**
  - Refine the override after a photo from Mapillary (CC-BY-SA) or Wikimedia Commons, translated into the override's
    values.
  - Credit the source in the override's `note`.
- **Not:** Google Street View, whose terms forbid content made from it, also by eye.

## 5. Small

### 5. More types in the traffic
- **Behaviour:**
  - Driving: city car (~1 in 10), electric (1 in 25), off-roader (1 in 30), classic (1 in 60) and police (1 in 80,
    no lights).
  - Parked only: tractor, Ape and fire engine.
- **Where:** `trafficType` in `sim/vehicles.ts` and the parked cars' type.
- **Not:** a change to how the traffic drives. It is frozen.

### 9. Shader warnings X3595 and X4122
- **Source:** both come from ANGLE's Direct3D compiler, in the owner's browser on Windows. They cannot be seen
  here.
- **X3595:** a texture read with implicit derivatives inside a loop of varying length. Use an explicit LOD, or a
  loop of fixed length.
- **X4122:** constants folded past float precision, such as `0.996094` or `1 - tiny`. Rewrite them.
- **Where:** `voxelMaterial.ts`, `taa.ts`, `post.ts`.
- **Done when:**
  - The fix is shown by reading the shaders.
  - The picture gates are unchanged.
  - The owner sees the log during normal play; no separate test from them.

### 28. The player's own rider on a motorbike
- **Goal:** a player on a motorbike is always seen sitting on it.
- **Behaviour:** today a player who gets on a motorbike sometimes rides one with no rider on it. The rider is the
  player's own avatar, every time, for themselves and for other players.
- **Where:** find the cause first. Candidates: `nav/board.ts`, `nav/nav.ts`, `sim/figure.ts`, `sim/entities.ts`,
  `client/sim-client.ts`, `sim/world-sim.ts`.
- **Done when:** the cause is named; a check in an existing gate gets on a motorbike several ways (walk up, garage,
  network client) and asserts a rider figure is drawn on it.
- **Not:** new rider poses or animation.
