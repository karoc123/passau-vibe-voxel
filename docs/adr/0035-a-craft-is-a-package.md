# 0035 A craft is a package

Status: accepted (2026-12-01). Builds on [ADR 0009](0009-layers-and-owners.md) and [ADR 0011](0011-craft-looks.md),
as the weapons are packages.

## Context

A new craft touched about fifteen tables across the sim, the contract, the host, the page and the gates: its core, its
tuning group, its tank, its health, its solid shape, its seats, whether it flies for the send radius, which state is
not on the wire, whether its seats are in the air, its icon, its menu button, its help and its camera. Each table
listed every craft again; forgetting one was caught, if at all, by a type check far from the craft.

## Decision

- Each craft type is a package on the sim's side: its core with its motion law's numbers and its tank, its health,
  its shape (body and wings; a light craft's boxes), its seats and their mounts, whether it flies, and when its seats
  are in the air. Its look's package on the page's side carries its model, name, icon, help and chase camera.
- One registry on each side lists the packages, one line each. Every table by craft type is made from them; nothing
  else imports a package.
- A craft belongs to a family: the core it runs (boat, special, drone, plane). The contract names each type's family
  once; a type's events and wire state are its family's. A family's code keeps only the law and its base numbers.
- The shells are per family and take their crafts from the registry: a new plane, boat or hover aircraft gets its
  button, help and camera from its packages.
- The tuning keeps each craft's numbers apart, so a host that changes one craft sends that craft alone in its hello.

## Consequences

- A new craft of an existing family is its two folders, a registry line on each side and its family in the contract.
  A new family is new law code, as before.
- Where the world stocks crafts stays a choice of the stands, per type.
- The layer check fails an import of a package from outside it or its registry.
