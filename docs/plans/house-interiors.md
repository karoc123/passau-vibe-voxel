# Blown-open houses: what no longer holds falls (plan)

The inside of a blown-open house is drawn (ADR 0031). Open, nice to have: parts no longer held up fall.

## Collapse: not as "what floats, falls" -- it almost never floats

Measured on Altstadt fronts (20 nodes round 63_21, 480 blasts of r 3 m, 30 per front, a support check after each:
flood from the ground through the solid cells of a box round the blast): 4 % of the blasts leave anything
unconnected, 3.7 voxels on the mean (median 2, max 17). Houses are solid masses; a 3 m sphere never cuts one free. A
stricter rule (a cell must rest on one below or hang at most 2 cells sideways) triggers on 29 % of the blasts,
median 1 voxel: a sphere's roof is an arch. The check itself is cheap: 0.33 ms a blast in a 17 x 17 box (1.8 ms in
49 x 49), against ~0.1 ms for the carve; a volley of 16 adds ~5 ms to a tick of ~25 (budget 66).

- Stage 1 (small): on the host, after a blast, the support check in the box round it; what is cut free is removed
  in the same tick as box ops (1.8 column spans on the mean, a few bytes each, the same path as the crater: clients,
  colliders, the things standing on it fall by the existing rule) with the blast's dust. It only removes crumbs
  hanging in the air; no bodies, no falling chunks.
- Stage 2 (a decision for the owner, a rule of the game, not physics): a house undercut falls -- per building and
  metre of height the share of its footprint blown away is counted (cheap, from the building ids the host has),
  and over a threshold everything above drops or crumbles. Needs one new op ("building B above z", the op head has
  one kind free) so it costs bytes like a crater, and a view for it (dust, the block sinking); Rapier debris for 16
  players firing is not in the tick's budget and not proposed.
