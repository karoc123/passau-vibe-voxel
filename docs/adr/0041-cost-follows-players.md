# 0041 Cost follows players, not the city

Status: accepted (owner), amended by [ADR 0043](0043-one-world.md). Amends [ADR 0008](0008-server-vision.md): its player
numbers and its persistence point.

## Context

The map is several km² and keeps growing. The owner provides the hosts, and a small board such as a Raspberry Pi is
a wish. A host that simulates the whole city cannot grow with the map.

## Decision

- **The goal:** 3–8 players at once is normal, 16 is a round, 50 is a stress test.
- **Cost depends on players and what they see.** Street life runs in rings round each player and whatever a player
  acts on from afar. Each player gets a count budget. Each client is sent only what is near it. The city's size does
  not appear in the tick.
- **Far traffic is cheap, not absent.** Beyond the rings the host keeps every car as a coarsely stepped leg, sent
  within a pixel at its distance. Trains are a timetable every page works out, plus the host's track breaks.
- **Overload order.** Over its tick the host first thins the ambient people, then the cars, then lowers the send rate
  of other players' agents. It never touches the player's own vehicle, and the clock never goes into slow motion.
- **Solo play always runs in a Web Worker.** The page talks to its own worker the way it talks to a remote host.
- **No bit-exact determinism.** Runs must agree within tolerances, not bit for bit. Nothing replays a run.
- **WebSocket first.** Snapshots are self-contained and inputs are sent redundantly, so datagrams (WebTransport)
  become a transport swap later, not a redesign.
- **No persistence.** A host restart starts the world afresh; edits and left vehicles are kept by presence.
- **Orbit mode counts as a presence**, unseen by the others.

## Why

Every game that serves many players over a large map uses nested rings per player and shows distant life as a cheap
picture. A count per player is what bounds a small host. Determinism and persistence cost work on every change and
bought nothing the game needs.

## Consequences

- The wire is compacted (typed arrays, deltas) or a hot part moved to Rust only after a measurement on a small host
  shows the need.
- A car seen from afar is the car met: the same id, made an agent at the ring. Legs cost the host per car, which is
  city-wide state; it grows with the map, not with the tick's work near players.
