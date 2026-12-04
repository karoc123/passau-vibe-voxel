# 0008 The server the engine is built towards

Status: accepted. Amended by [ADR 0041](0041-cost-follows-players.md) (player numbers, persistence). Builds on
[ADR 0006](0006-world-sim-seam.md) and [ADR 0007](0007-player-control-in-world-sim.md).

## Context

The goal is a world in Passau, hosted by a server and played by several people at once.

## Decision

- **One world per server.** Module-level world state is acceptable; world instances are not threaded through the code.
- **The server is authoritative.** It simulates traffic, physics and every player's vehicle or walker. Clients send
  input and draw snapshots; they may predict their own vehicle with the same sim code. So everything a player controls
  runs on the world clock in the sim, never in a viewer shell.
- **Nothing assumes one local player or one focus.**
- **Edits live on the server, by presence.** A changed node is kept while a player is near it and may be dropped when
  none is. The renderer never decides whether an edit exists.
- **Edits are bounded.** Not a block-building game: damage is temporary by default; a house a player builds is likely
  later.
- **Gameplay state lives in the sim**, keyed by player and entity ids, never in fields the presentation writes.
- **Co-op in vehicles is the long-term focus.** Control is per seat, not per vehicle: a seat holds at most one player
  and takes that role's input.
- **The rules of a game are layered on the world sim**, not woven into it (ADR 0036). The sim offers entities with
  ids, seats and health as general mechanisms.
- **Creative mode stays** for checking and developing the world: a client with no authority over others, its orbit
  view a presence they do not see. It must not leak into the sim.
- **A vehicle stays in the world when its player gets out**, for another player to take, and goes by the presence
  rule.
- **A player on foot is always an avatar of their own**, never a person of the crowd. Following a crowd person is an
  observer camera.
- **No player accounts** for now.
- **TypeScript.** Server and client share the sim, and Rapier runs as WebAssembly. The sim stays free of three.js and
  the DOM so a hot part can be moved to Rust behind the same interface, only after a measurement shows the need.

## Consequences

- On foot, a vehicle within reach is got into by asking the host for its seat. Getting out puts the body down beside
  the vehicle in the same tick.
- The world sim ticks whether or not a viewer draws it; events carry their tick so several clients can read them.
- The city's population is a control of the world, not a fixed part of the sim.
