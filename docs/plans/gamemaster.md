# The game master

A concept to grow, not a build plan. What is decided is marked so; the rest is open. Decisions that are made for
good move to an ADR (ADR 0036 holds the first ones).

## Decided

- **Two ways to play, one world.** In the *game* a player is in the world on foot or in a seat. In the *orbit view*
  they look from above, try things out (a helicopter, a weapon) and later build. Neither is a rule set in the sim.
- **The world has no rules about use, only controls.** What is in the world may be used by whoever is there. What
  may be turned from outside the sim is one face of it: the controls. The orbit menu turns them through a player's
  request today; the game master turns them later. No second way into the sim.
- **The game master is a system, not a person.** It leads the players through a round: it rolls the round, sets the
  time of day, changes spawns, triggers events and may decide whether traffic runs at all. Where there is a vehicle,
  it can be boarded; the game master decides whether there are vehicles, not whether they may be used.
- **A round** is started together from a lobby (later). The game master rolls what kind of round it is. Examples,
  all settings of the same controls:
  - a quiet city: normal traffic and crowd, no zombies;
  - a rising infection: the crowd thins and zombies grow over the round (up to 60 min);
  - a dead city: no crowd, no traffic, zombies everywhere.
- **Enemies are packages, one folder per kind** (walker, sprinter, screamer, brute, bomber, climber; bosses later).
- **Equipment: three slots** in the game and nowhere else: primary (MG, launcher, pump gun, crossbow, revolver),
  melee (katana, crowbar, bat, axe; fists when empty), utility (flare gun, fuel can). Bandages are a count with a key
  of their own, not a slot.
- **Loot is found.** Pickups lie in the world round the players as the vehicle stands do; their density is a
  control, on by default. In the orbit view a weapon is chosen from a menu to try it out.
- **Ammunition is limited** for every weapon that fires: a magazine and a reserve, reloaded when the magazine is
  empty (or on a key). Ammunition is found as loot. A weapon tried out from the orbit menu has unlimited reserve.
- **Digging is not part of the game.** Blasts break walls; players do not take out blocks.

## Controls (built and wanted)

| Control | State |
| --- | --- |
| time of day and day of the year | built |
| enemy camps: their places | built |
| put down a craft, an NPC enemy, call an enemy plane | built (orbit menu) |
| players may edit voxels | built (off; tools and building later) |
| pickup density; a weapon tried out with rounds without end | built (host option; orbit menu) |
| spawns by enemy kind, hordes | with the enemy packages |
| infection over the round, acoustic waves | with the infection |
| traffic density, crowd density | wanted |
| districts going dark | idea |

## Ideas for rounds and events (not decided)

- **Acoustic waves:** church bells (the cathedral) or sirens at intervals set the zombies near them moving: phases of
  calm and stress instead of a straight rise.
- **Fuel and abandoned vehicles:** refuelling and changing vehicles matter; running dry while a horde comes is
  pressure without an artificial rule.
- **Scarce ammunition** drives players off safe roofs instead of letting them set up shooting stands.
- **Loud and quiet:** crouching and moving slowly shrink the zombies' perception; lost from sight, they go to where
  they last saw or heard someone. Melee is quiet and saves ammunition.
- **Distraction:** running or honking vehicles, car alarms, thrown lures, far destruction pull hordes away; loud
  events (flyovers, blasts, bells) cover quieter actions.
- **Domino effect and choke points:** a startled zombie wakes those near it; dense groups block bridges and alleys,
  vehicles too.
- **Co-op rescue:** flares call a helicopter or boat for extraction but draw zombies as well. Injuries may slow a
  player until bandaged in safety.
- **Missions:** objectives the game master spawns during a round (find, reach, rescue, hold).

## Open

- What ends a round: an extraction, an objective chain, a time limit, a flood, open-ended.
- How the game master rolls a round, and whether it reacts to how the players are doing (difficulty by players,
  by losses).
- How many squads, and whether PvP is an option.
- Persistence across rounds (accounts, owned things) stays out of scope (ADR 0008).
