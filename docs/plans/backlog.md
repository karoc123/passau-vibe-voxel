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
2. **Grenade.** In the flare's slot. The slot holds one thing: picking up a grenade, a charge or a flare drops what
   was in it (owner). Thrown, bounces, goes off after 3 s, a small crater. No count of its own beyond what loot gives.
3. **Demolition charge.** In the flare's slot as above: set on a wall, set off by a key, a crater of 4 m radius, enough to
   open a house wall.

## Vehicles

4. **A two-seat bomber.** A new plane package, clearly unlike the other planes to look at (shape, colour). The pilot
   flies, the second seat drops bombs (the air strike's bomb, `sim/air-strike.ts`); bombs unlimited for now. Reached from the Debug menu (enough, owner); a stand later at an airfield.
5. **An armoured car.** On wheels, four seats, a turret MG for a passenger. Rifle and MG fire does it no harm; the
   launcher, a grenade, a charge and bombs do. Reached from the Debug menu.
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
    and a small tower (gyroplane, paraglider, jet), one a longer paved strip (the fighter, the bomber). In the outer part of the map,
    on big flat meadows, apart from each other, no houses in the approach. 3-4 candidates written down with reasons
    for the owner; two picked by us and built, with stands for the planes (the owner may switch later).
11. **Places rebuilt by hand,** as Veste Oberhaus was (`scripts/veste.py`'s way: OSM outlines and LoD2 heights at
    build time, the hand work in silhouette, roofs, openings, materials and parts; Wikimedia Commons photos credited
    in the note; no Street View). Better pictures of places the pipeline builds poorly, one agent each, in this
    order (owner 2026-12-03):
    a. Kraftwerk Passau-Ingling (the Inn dam, its weir and powerhouse);
    b. Kraftwerk Kachlet (the Danube dam, its locks);
    c. Kraftwerk Hals (on the Ilz);
    d. Passau Hbf, the ZOB and the Schanzl (station building, platforms and roofs, the bus station, the
       Schanzlturm and the car park);
    e. Universität Passau (the campus buildings by the Inn);
    f. Mariahilf (the pilgrimage church on the hill, the covered Mariahilfstiege).
    What drives or walks there (roads, rails, the dams' crests) must still work: the gates guarding them run.
12. **Trains checked.** The owner often sees a train run through the town where there are no rails, and the tunnels
    between the ZOB and the university are not continuous. Find out why (`sim/train-traffic.ts`, the rail data from
    the pipeline) and fix it.
