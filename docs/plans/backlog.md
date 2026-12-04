# Backlog for agents (owner 2026-12-02)

Each entry was agreed with the owner one by one. Each is sized for one agent. Work from top to bottom inside a
group. A group may start before the group above it has finished, unless an entry names another entry under
"Depends on". When an entry lands, delete it here.

Every entry follows AGENTS.md. Run `gates --changed` before a merge. Add a new gate only if nothing existing can
guard the change. A check added to an existing gate is preferred. The owner does not want everything tested.
Commits stay local.

## Vehicles

6. **Vehicle models of finer blocks: drafts.** A car and the helicopter built of ~12.5 cm blocks, shown beside today's
   for the owner to judge whether detailed models are worth it. An upgrade, not a break in style. Draw cost measured.

12. **The bomber finished** (owner 2026-12-04): in the vehicle menu, started in the air there as in Debug; four seats
    (the two new ones passengers; the garage text says so); the bomb aimer's view without the nose glass in front of
    the eye, and the bomb seen in hand at that seat; its own bomb, twice the air strike's harm and a larger crater
    (the air strike stays as it is; the `load` gate's bandwidth holds).
13. **A crash breaks what it hits** (owner 2026-12-04): when a craft or car is wrecked by a crash, a crater on the host at
    the contact point, sized by speed (clamped), through the weapons' crater path so every client gets it. Only a
    wreck makes one.

## The map

11. **Places rebuilt by hand,** as Veste Oberhaus was (`scripts/veste.py`'s way: OSM outlines and LoD2 heights at
    build time, the hand work in silhouette, roofs, openings, materials and parts; Wikimedia Commons photos credited
    in the note; no Street View). Better pictures of places the pipeline builds poorly, one agent each, in this
    order (owner 2026-12-03):
    d. Passau Hbf, the ZOB and the Schanzl (station building, platforms and roofs, the bus station, the
       Schanzlturm and the car park);
    e. Universität Passau (the campus buildings by the Inn);
    f. Mariahilf (the pilgrimage church on the hill, the covered Mariahilfstiege).
    What drives or walks there (roads, rails, the dams' crests) must still work: the gates guarding them run.

14. **Airfields seen and lit** (owner 2026-12-04): the strips and an airfield icon with the name on the minimap and the
    full map; at night edge lights along the strip, the apron floodlit, a lit tower cab. Rebuild the airfields' regions.
15. **Two more airfields, spread over the map** (owner 2026-12-04): none of Englbolding, Königschalding, Stelzlhof
    (they sit too near the two built ones); find two sites far from Oberstadel and Schalding and from each other (open
    land, no house in the approaches), each looking different (hangars, tower or hut, grass or gravel), lit as in 14.
    Every plane that is not a seaplane stands on an airfield, none on water; seaplanes only on water. The spread of
    the planes over the fields is ours. Depends on 14.
16. **The Fürstenbau's faces smooth again** (owner 2026-12-04, e.g. voxel 2392,101,380): on faces not along the grid the
    windows sit flush, no quoins on the steps, one-cell bumps and notches filled. Region 2048_8192.
