# 0037 An enemy is a package

Status: accepted (2026-12-02). Builds on [ADR 0035](0035-a-craft-is-a-package.md), as the weapons and crafts are
packages, and on [ADR 0036](0036-the-world-has-controls.md).

## Context

The spawners' guards had one mind wired into the host. Zombies brought six more kinds, each with its own numbers and a
trick (a scream, a fuse, climbing), and hundreds of them at once. Written into the host as the guards were, every kind
would have added branches to its tick, its health, its wire and its drawing.

## Decision

- Each enemy kind is a package on the sim's side (its toughness, pace, gait, weapon or blow, and its mind) and one on
  the page's side (its look). A registry on each side lists them; nothing else imports a package.
- Every mind has one interface: it is told what it perceives and returns what it wants done (where to walk, whether
  to fire, strike, warn, alarm or burst). The host carries it out by the same rules for every kind.
- The zombie kinds share one mind made from their numbers; a kind's package only gives what differs.
- A blow is drawn back before it lands, shown on the page as a warning: an enemy's and a player's alike. Stepping away
  or knocking the striker back makes it miss.
- The crowd's enemies walk by shared flow fields towards the players, kept apart, stepped less often far from every
  player, and the host bounds its path searches per tick: hundreds cost it about a millisecond.
- The crowd is the world's: its rate and horde chance are world controls, the debug menu's sliders and the URL's.
- Enemies are drawn instanced, a mesh per body part for all of them; the guards stay figures with a gun in hand.

## Consequences

- A new enemy kind is its two folders and a registry line on each side; the wire carries its kind as a few bits.
- What brings enemies on (waves, escalation, decoys) is the gamemaster's, through the same controls.
- The layer check fails an import of a package from outside it or its registry.
