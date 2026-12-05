# The game master

A round gives one co-op team (no PvP) an assignment in Passau. Three layers, each only reading the one above:

- **Mission**: static data. Phases, each with conditions and actions from a fixed vocabulary. Missions are data
  so new ones reuse the vocabulary; the vocabulary is tried and rebuilt when it does not carry.
- **Recipe**: the toolbox of one round (enemy kinds, events, loot, drop points, extraction), fixed at round start,
  static or rolled. The game master draws only from it.
- **Game master**: decides when and how much. The mission sets the peaks; between them it reacts to measured
  stress: build-up, peak, pause. It scales with player count (enemies, loot) and the lobby's difficulty.

The game master is one package. Its input is a situation picture (players, health, stress, phase, clock); its
output is only the existing world commands (spawners, supply drop, air strike, poison, fires, zone; ADR 0036).
Every number sits in its tuning file: tuning happens there and nowhere else.

## Round frame

- The free world is the waiting area. The lobby lists players with a ready tick, mission and difficulty. Anyone may
  change mission or difficulty; a change clears every tick. Solo works.
- All ready: 10 s countdown (a new join or a change resets it), then the drop. The team drops scattered, each
  player at a point of their own within about 1 km, and must find each other (owner Q77). A late joiner drops near
  the team.
- Recovery: a downed player crawls, a teammate revives with `E`; past the window the player drops in again
  without equipment; what they carried lies scattered where they fell (owner Q80). Everyone downed at once loses
  the round.
- Win: every connected player inside the extraction zone. Loss: the clock runs out, everyone is down, or both
  fire engines are lost. A result screen follows, then the world resets (destruction included).
- Shown to the player: a quest tracker on the right (WoW-like), a map marker and the clock. No radio, no briefing.

## The fire mission (the first content)

1. Drop and loot.
2. Fire at the Kapfinger-Turm by the ZOB: 5–8 fire points, no spread, light enemies at the fire. Two fire engines at
   fixed sites whose routes to the fire run on wide main roads, not through old-town alleys, and differ from
   each other. Fire points within the roof cannon's reach from the street.
3. Peak 1: the cannon's noise draws enemies to the fire.
4. Fire out: a pause with a supply drop. The extraction zone appears at a fixed open place fit for a helicopter
   (a recipe may later choose among several).
5. Finale: the helicopter needs 60 s; the team holds the zone.

The round clock starts at about 20 minutes; tuned in play.

## Difficulty

An internal target score: every recipe setting carries a signed number (scattered drop −10, more loot +10) and a
recipe sums to the target. The lobby's level shifts the target.

## Milestones (each ends playable)

1. **Lobby and round frame**: ready ticks, mission and difficulty choice, countdown, drop, clock, win or loss,
   result screen, world reset. Placeholder mission: reach the extraction zone.
2. **Phases and quest tracker**: the fire mission as data, fixed enemies at the fire, no game master yet.
3. **Game master**: situation picture, stress measure, enemy waves, scaling with player count, pauses with a
   supply drop. A headless bot-round gate checks the curve's shape (build-up, peak, pause), not exact numbers.
4. **Recipes and difficulty**: toolbox per round, target score, the lobby's level.

## Toolbox for later missions

Owner's examples of what the toolbox should carry one day (2026-12-05; not to build, a measure for the vocabulary):
- **The fragile parcel:** a load harmed by hard bumps, high g or blasts nearby; the driver must be quick and gentle,
  the partner clears the way ahead from a distance (rams traffic, stops enemies, clears blocks) without blasting
  near the load.
- **Active triangulation:** a target's signal (a black box, a fleeing vehicle) is located only where two players'
  bearing cones cross, e.g. one circling high in a plane, one driving the streets; a moving target makes both move.
- **Rolling pit stop:** the main vehicle leaks or burns fuel fast and must not stop; the partner gathers cans or
  drives a tanker and passes fuel within a radius while both drive, under fire.
- **The escape corridor:** the partner blocks chokepoints (junctions, bridges, narrow streets) behind or beside the
  transport with fire, wrecks or a building brought down in time, so pursuers are cut off.
- **Synchronous strike:** two far targets (masts, generators, a building's supports) destroyed or switched within a
  few seconds of each other, one player on the ground, one landing on a roof.

Objectives: intercept a moving vehicle, destroy a building (prepared ruin), operate transmitters, escort a person,
recover drifting cargo on the river. Events: air strikes, loot drops, poison clouds, bosses. Events should be
defined as recyclable data, not one-off code.

## Not now

Briefing, radio, round recap, persistence across rounds (ADR 0008), game feel (enemy threat, weapons: its own
track, not a prerequisite).

## Game decisions in force

- **Enemies are packages, one folder per kind** (walker, sprinter, screamer, brute, bomber, climber; bosses later).
- **Equipment: three slots** in the game and nowhere else: primary (MG, launcher, pump gun, crossbow, revolver),
  melee (katana, crowbar, bat, axe; fists when empty), utility (flare gun, fuel can). Bandages are a count with a key
  of their own, not a slot.
- **Loot is found.** Pickups lie in the world round the players as the vehicle stands do; their density is a
  control, on by default. In the orbit view a weapon is chosen from a menu to try it out.
- **Ammunition is limited** for every weapon that fires: a magazine and a reserve, reloaded when the magazine is
  empty (or on a key). Ammunition is found as loot. A weapon tried out from the orbit menu has unlimited reserve.
- **Digging is not part of the game.** Blasts break walls; players do not take out blocks.
