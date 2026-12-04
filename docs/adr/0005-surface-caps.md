# 0005 Sloped surfaces are data: caps

Status: accepted.

## Context

The world is 1 m voxels, so a street on a slope is a staircase. The viewer smoothed it three times over, each on its
own: the mesher's ramps, a second surface for the car, and the roofs' fitted planes. The car drove on something other
than what was drawn, wheels off the road on ramps and under bridge decks. Each tile saw only one column of its
neighbour. Voxels of 0.2 m were rejected for their data and meshing cost.

## Decision

- **A cap** replaces the top face of one run of one column by a quad with four corner heights. A column has at most
  two: on the run ending at the ground, and on its last run (a bridge's deck). A column without one is plain voxels.
- **The pipeline writes them** from the exact sources on the map's grid, so neighbouring nodes agree on the columns
  they share. Smoothing for driving happens there, once, and never crosses a wall, water or a deck's edge. What is
  smoothed is what is drawn. Changing the rules reruns one step, not the regions.
- **Every reader takes the same heights:** the mesher, the car's terrain, the walkers and the drone. There is no
  second surface and no inference from the voxels.
- **Edits.** A cap holds while its run still ends where it did, the cell above is air and the column is solid down to
  its lowest corner; otherwise the column is voxels. Dropping the passing edits restores the caps by themselves.
- **A cap stays within a metre of its voxel top**, so the voxel below stays a floor for physics.
- **Not capped:** lawns, fields, unpaved tracks and yards, stairs, water, and anything with a voxel standing on it.
  The car's step wedges help it up real steps.
- **Distance levels** have no ground caps.
- **Roofs are caps in a section of their own**, on every level, drawn only. Each roof cell's plane comes from the
  pipeline, and planes meet per grid point (ridge and hip the lowest, valley the highest). Being a separate section
  keeps every ground reader roof-free by construction. Roofs collide as voxels: nothing drives on a roof, and a
  walker or the drone on one is rare and within a metre of the slope.

## Consequences

- What the wheels touch is what is drawn; the owner's verdict on driving was "much better".
- Capped nodes draw more triangles than the same nodes as voxels.
- Data without the sections still loads: its streets and roofs are drawn and driven as voxel stairs.
- Gates hold the gap between the wheels and the drawn surface, and the sections' round trip.
