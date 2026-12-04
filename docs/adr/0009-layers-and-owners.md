# 0009 Layers and owners

Status: accepted. Builds on [ADR 0006](0006-world-sim-seam.md) and [ADR 0008](0008-server-vision.md).

## Context

The host has thin clients (ADR 0008). Keeping three.js and the DOM out of the sim was not enough: the client drove
the world's clock and focus, connection state sat in the world sim, and the page drew the sim's own objects. The
structure below makes the server path the one every transport uses, and keeps it that way mechanically.

## Decision

Layers, innermost first; a module imports its own layer and those inside it, nothing else:

- **data:** voxel columns, the tile format and cache, edits, world queries.
- **contract:** what crosses between host and client; types and constants only, all plain data.
- **shared:** code both sides run (prediction re-runs it).
- **domain:** the world and its rules.
- **server:** sessions, snapshots per session, the host and its platform entries. Only the host's entries read a
  clock, a file or a URL.
- **client:** the link to a host; never imports domain or server.
- **touch:** fingers as sticks, taps and holds; knows no mode. Touch is read nowhere else.
- **presentation:** three.js, DOM and input; never imports domain or server.
- **app:** composition and frame order; the only place that builds server and client together.

No value-import cycles; debug hooks in one place; the contract declares no class or function body. A gate enforces
the table, and its baseline of old violations may only shrink.

One owner per piece of state:

- **World state** (entities, seats, edits, world time, tick): the domain, changed only by commands applied in a tick.
- **Connection state** (player id, read cursors, acks): the host's session. It stamps its player on every command, so
  a client cannot name another.
- **Drawn state** (interpolated poses, fades, picks): client and presentation, keyed by entity id.
- **View state** (camera, graphics, weather look): presentation and app.

Every client checks the host's hello (protocol, data build) before it sends or draws anything; its tuning is the
host's. The host owns the time of day, the same for everyone. The page draws from snapshots in every mode. Edits
cross as columns, not ops, so the client needs no determinism.

## Consequences

- A new transport is a new link and a new host entry; nothing below them changes.
