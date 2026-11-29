# Blown-open houses: what no longer holds falls (plan)

The inside of a blown-open house is drawn (ADR 0031). Open, nice to have: parts no longer held up fall.

## Collapse: not as "what floats, falls" -- it almost never floats

Measured on Altstadt fronts (20 nodes round 63_21, 480 blasts of r 3 m, 30 per front, a support check after each:
flood from the ground through the solid cells of a box round the blast): 4 % of the blasts leave anything
unconnected, 3.7 voxels on the mean (median 2, max 17). Houses are solid masses; a 3 m sphere never cuts one free. A
stricter rule (a cell must rest on one below or hang at most 2 cells sideways) triggers on 29 % of the blasts,
median 1 voxel: a sphere's roof is an arch. The check itself is cheap: 0.33 ms a blast in a 17 x 17 box (1.8 ms in
49 x 49), against ~0.1 ms for the carve; a volley of 16 adds ~5 ms to a tick of ~25 (budget 66).

- Built (ADR 0032): what a blast cuts free is found by the host each tick; crumbs go with the blast, a larger
  piece (a bridge's span) falls and lies below as the same voxels. That took the op head's last free kind.
- Stage 2 (a decision for the owner, a rule of the game, not physics): a house undercut falls -- per building and
  metre of height the share of its footprint blown away is counted (cheap, from the building ids the host has),
  and over a threshold everything above drops or crumbles: as a piece of ADR 0032 (its two edits, another motion
  for a house toppling into the street) and a view for it (dust); Rapier debris for 16 players firing is not in the
  tick's budget and not proposed.
