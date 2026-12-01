# 0033 What a weapon does: four kinds of outcome

Status: accepted (2026-12-01, with the revolver, the katana, the pump shotgun, the crossbow and the water cannon).

## Decision

- A weapon is a package of its own (its numbers, its fire, its drawing, its gate). Its fire returns one of four kinds
  of outcome, and the host acts on each kind in one place, whatever the weapon:
  - a ray: hit or not at once (machine gun, revolver, water cannon);
  - a projectile: flown on the host tick by tick along a ballistic arc until it meets something or its time runs
    out; it either bursts (grenade: a blast and a crater) or strikes what it met (crossbow bolt);
  - a swing: a fan of short rays round the attacker, each body hurt at most once;
  - a volley: a fixed pellet pattern round the aim, damage summed per body and falling off with distance.
- What the host tells the pages is the outcome, not the weapon: a shot, a launch and its end or blast, a swing, a
  volley. A projectile has an id from its launch to its end, so a page stops the one it drew. A volley sends only its
  aim and how far each pellet got; the page rebuilds the same pattern.
- The host hands the weapon what it cannot see itself (the shooter's run over the ground), never a weapon's rule.
- A weapon may have a magazine (shots, then a reload) or a full cycle between shots. Only the player holding it is
  told what is left, and only while it is not full.
- Some weapons are only on a mount (the water cannon): no foot slot.

## Why

- A new weapon must not change the host. The outcome kinds are few; weapons are many.
- An id per projectile: telling a burst from the shooter's oldest grenade in the air broke as soon as two weapons
  fired projectiles.
- A volley as its aim and its stops: nine pellets as nine shots would be nine times the bytes, and the pattern is
  fixed, so nothing is lost.

## Consequences

- A weapon whose fire is none of the four kinds needs a fifth here, and the host and the pages taught it once.
- No sound plays yet. The pages report each weapon event to a silent sound service, so sounds need no view changed.
