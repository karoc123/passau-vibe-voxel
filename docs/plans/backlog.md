# Backlog for agents (owner 2026-12-02)

Each entry was agreed with the owner one by one. Each is sized for one agent. Work from top to bottom inside a
group. A group may start before the group above it has finished, unless an entry names another entry under
"Depends on". When an entry lands, delete it here.

Every entry follows AGENTS.md. Run `gates --changed` before a merge. Add a new gate only if nothing existing can
guard the change. A check added to an existing gate is preferred. The owner does not want everything tested.
Commits stay local.

## First, as soon as an agent is free

0. **Look d as a menu option.** From the style branch (`worktree-agent-a675354ff1391f07b`): only look d is kept
   (a, b, c go, `look.ts` shrinks), chosen in the Graphics menu as "Standard / Illustrated", kept by the settings and
   applied by reloading the page (the look is baked into the shaders at load). `?look=d` stays for a quick try. The
   default look stays byte-identical. The cost the owner accepted: light, material and shader changes must look
   right in both.

## Weapons (owner 2026-12-03)

A player starts with nothing and finds these as loot (`sim/loot.ts`), or takes them from the Debug menu.

1. **Sniper rifle with a scope.** Two zoom levels, the bullet drops over distance, one head hit kills, a body
   needs two. A weapon package like the others (`sim/weapons/*`, `view/weapons/*`).
2. **Grenade.** In the flare's slot (the slot holds what was found: flare, grenade, charge, chosen by the slot's key),
   thrown, bounces, goes off after 3 s, a small crater. No count of its own beyond what loot gives.
3. **Demolition charge.** Also in the flare's slot: set on a wall, set off by a key, a crater of 4 m radius, enough to
   open a house wall.

## Vehicles

4. **A two-seat bomber.** A new plane package, clearly unlike the other planes to look at (shape, colour). The pilot
   flies, the second seat drops bombs (the air strike's bomb, `sim/air-strike.ts`); bombs unlimited for now.
5. **An armoured car.** On wheels, four seats, a turret MG for a passenger. Rifle and MG fire does it no harm; the
   launcher, a grenade, a charge and bombs do.
6. **Vehicle models of finer blocks: drafts.** A car and the helicopter built of ~12.5 cm blocks, shown beside today's
   for the owner to judge whether detailed models are worth it. An upgrade, not a break in style. Draw cost measured.

## Enemies

7. **Guards flank.** A squad no longer comes only straight on. Inside the guard package only (`sim/enemies/guard`).

## The map

8. **Veste Niederhaus by hand,** with the kit Veste Oberhaus was built with (`scripts/veste.py`): its ranges by OSM
   id, its round tower as a part, Wikimedia Commons photos credited in the note. A region rebuild in the agent's
   worktree, not in main's data.
9. **A bridge builder:** decks, piers, arches and railings along OSM's bridge ways (Schanzlbrücke, Luitpoldbrücke,
   Innsteg, Fünferlsteg first), tied to the existing deck and bridgehead logic.
10. **Two airfields inland,** so planes are not only at the water, and not alike: one a grass strip with a hangar
    and a small tower (gyroplane, paraglider, jet), one a longer paved strip (the fighter, the bomber). First 3-4
    places on meadows proposed to the owner, who picks two; then built, with stands for the planes.
11. **Play places:** 6-10 places designed for play (cover, ways in by air, water and land, a landing spot, sight
    lines, landmarks that orient from the air), proposed with reasons; the owner votes before anything is built.
12. **Trains checked.** The owner often sees a train run through the town where there are no rails, and the tunnels
    between the ZOB and the university are not continuous. Find out why (`sim/train-traffic.ts`, the rail data from
    the pipeline) and fix it.
