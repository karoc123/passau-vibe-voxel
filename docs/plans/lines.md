# Lines: rails and pitch markings drawn as strips

Step 1 is built (`scripts/lines.py`, `lines.json`, `web/src/core/lines-data.ts`); the voxels are still painted. The
prototype it rests on is commit `d0bc5ffd0` (reverted in the next one).

## Today

`voxelize.py` paints thin features into the ground's colours, one cell at a time: a rail is its line 0.72 m either side
of the track, burned into every cell it touches; a pitch's line is a 1 m ring inside the pitch's outline. Two rails
1.44 m apart on a 1 m grid merge into a dark band two to four cells wide with islands of ballast; a court's ring steps
along every slanted edge and has no inner lines at all. Road lane markings were already dropped for this reason; only
zebra crossings are painted. Trains follow their paths in the traffic data, not the rail voxels.

## Recommendation

Draw them as the drawn street network already draws carriageways: the pipeline ships the lines as vectors, the
viewer lays thin strips on the ground of the loaded 1 m nodes, and the voxels under them are no longer painted.
- Rails: two bars 0.16 m wide and 0.14 m high per track, and a sleeper every 1.2 m. Pitches: flat lines 0.14 m wide
  on the outline, and a tennis court's lines from a template where the mapped pitch is one court.
- A line is cut at the cell borders it crosses; each piece lies on its cell's ground, with a riser where the ground
  steps. So it works on uncapped ground (courts and ballast are stepped) without smoothing a meadow.
- Drawn only: collision, trains, walkers and cars meet the same voxels as before, now in the bed's colour.

Why not the others: a texture or decal per ground tile needs 5-10 cm texels to hold a 14 cm line (a 128 m node at
5 cm is 2560 px a side) and a second ground material; sub-voxel geometry in the tiles means a new tile section, the
mesher and every level; anti-aliased palette colours widen the line to 2 m and still step. The strips reuse the
tiles' material, so night, wet, the seasons and both looks come along.

## Measured

- Painted today, whole map: 165,612 rail cells, 12,649 pitch line cells, 3,249 crossing cells in the 1 m nodes
  (41,329 / 3,135 / 804 at 2 m). 73 km of open-air track, 88 pitches (31 soccer, 21 tennis) with 14 km of outline.
- Painting them out saves almost nothing: 105,924 of 56,106,918 triangles at 1 m (0.19 %), 0.09 % at 2 m; the
  station node 11,552 -> 11,228, the tennis node 15,204 -> 15,202. There is no performance gain to be had here.
- The prototype's strips, unmerged: the station (9 nodes, bars and sleepers) 18,448 triangles in 4 draws; the
  tennis club (12 nodes, 9 courts) 5,262 in 5. Merging pieces of one height and sharing the streets' mesh per node
  should bring that to a few thousand and no extra draw. So: a small cost, bought for the look.
- Shots (station, courts; day, night, snow) show straight rails and court lines; in snow a pitch line turns grey
  slush, because the shader takes every marking for a carriageway's.

## Steps (one agent each)

1. Done: `scripts/lines.py` writes `lines.json` (tracks as centrelines on the ground and on decks, pitch outlines
   0.5 m inside the mapped edge, the tennis template where a pitch's rectangle holds one court: 12 of 21). The
   painting stays until step 2 draws, so no track is ever invisible; `voxelize.py` is untouched because any change to
   it marks every region changed.
2. Viewer: the strips (decoded by `lines-data.ts`), laid with the streets' strips (same node bookkeeping, budget,
   reach, edits: a piece whose ground an edit moved is not drawn), pieces of one height merged, a pitch line taking
   its ground's snow cover, rails ~10 cm high (owner), sleepers every 1.2 m. With it, `voxelize.py` stops painting
   `rails`, `bridge_rails` and `pitch_lines` into the exported ground (it keeps its rail mask) and imports
   `lines.py`'s rules (TRACKS, `marked`), which today copy its own. Then the regions the lines touch are rebuilt
   (`JUST=` these 33: 0_0,0_1024,0_2048,0_4096,0_5120,1024_1024,1024_2048,1024_5120,1024_6144,1024_8192,2048_2048,
   2048_3072,2048_4096,2048_5120,2048_6144,2048_7168,2048_8192,2048_9216,3072_2048,3072_3072,3072_4096,3072_5120,
   3072_6144,3072_7168,3072_8192,3072_9216,4096_2048,4096_3072,4096_4096,4096_5120,4096_6144,5120_2048,5120_6144;
   333 nodes of 2,571). A shot gate over the station and one court.
3. Only if wanted: fences and guard rails as thin upright strips (backlog 25). No soccer template, no road markings
   (owner).

## Open questions (owner)

- Beyond the 1 m nodes (about 420 m) rails then show only as the ballast band, where today the 2 m level smears
  them dark. Acceptable, or should the far levels keep a darker track bed?
- Sleepers: yes (prototype `?lines=2`), or rails alone?
- Rails 0.14 m high are drawn only: a walker's feet sink into them. Fine?
- Pitch lines: outlines and tennis only, or soccer too? OSM maps no markings; a template guesses them.
- Road markings and fences: in this work, or later?
