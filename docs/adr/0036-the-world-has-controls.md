# 0036 The world has controls, not game modes

Status: accepted (owner, 2026-12-01). Replaces the game-mode layer of [ADR 0008](0008-server-vision.md).

## Context

ADR 0008 put the rules of a game in a mode layered on the world sim: whether a seat may be taken, whether the world
may be edited, how long a player is down, whether a vehicle wrecks. Only one mode was ever built, and it allowed
everything. The owner's picture of the game is a different one: there is the game and there is the orbit view, and
later a lobby starts a round that a game master system rolls and runs.

## Decision

- **Two ways to play, one world.** In the game a player is in the world on foot or in a seat. In the orbit view they
  look from above, try things out (a helicopter, a weapon) and later build. Neither is a set of rules in the sim.
- **The world has no rules about use.** A vehicle that is there may be boarded; a weapon fired; blasts break walls.
  Whether there is traffic, a crowd, enemies or loot is a question of what is in the world, not of permission.
- **The world has controls.** Everything that may be turned from outside the sim is one face of it: the time of day,
  the spawners' places, putting down a craft or an NPC, whether voxels may be edited by players, and later the density
  of traffic and crowd, spawns by enemy kind, events, loot. The orbit menu turns them through a player's request
  today.
- **A round is a game master turning the controls over time.** It is not built yet. A quiet city, a rising infection
  and a dead city full of zombies are three settings of the same controls, not three modes.
- **Digging is not part of the game.** Players do not take blocks out of the world; the developer's click-to-dig
  switch is gone. The edit command stays for tools and for building later, off unless a host turns it on.
- Values a round may change (time down, where a player comes back) are tuning until a round needs them as controls.

## Consequences

- One place answers a player's request; it grows with the controls a round needs, not with modes.
- Enemy kinds, spawning and the infection are built against the controls, so the game master can later drive them
  without a second way into the sim.
