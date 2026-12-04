# Build fixtures

Run `uv run python scripts/check.py verify --fixture scripts/fixtures/haissengasse.json`
from the repository root. Each fixture builds under `data/check/<fixture>/base/`. Its
`data/debug/report.json` contains human-readable notes and counters keyed by region.

[road-defects.json](road-defects.json) defines the local checks for the fixed road defects
and the nearby fixture features. Each box covers a half-open rectangle in project
coordinates, ordered `[x0, z0, x1, z1]`. Road and water heights use the map base.
Deck heights measure clearance above the water, `bridge` heights a deck's surface over land (map base). A `dry` box
must hold no water.

## Gotchas

Some general checks fail on main for a fixture as a whole, outside its local defects; compare with main before
blaming a change. The LoD2 ratio measures how many outlines were shifted among those already
matched to LoD2. The lower ratios in Gaißa and Kachlet describe fewer shifts,
while the checks on the share of building cells using LoD2 roofs pass.

A full fixture `build` runs `phenology.py` after voxelization. On Gaißa, its
iNaturalist query yielded no observations for the fixture's urban tree genera.
The urban class list was empty, and `site_classes` raised `IndexError` when
selecting a class for an urban tree. `verify` can check the fixture's voxel
output before that step.
