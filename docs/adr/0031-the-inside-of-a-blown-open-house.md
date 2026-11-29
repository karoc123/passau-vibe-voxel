# 0031 The inside of a blown-open house is the mesher's, not the data's

Status: accepted (2026-11-29). Builds on [ADR 0003](0003-remesh-cost.md).

## Decision

- A face is uncovered when the cell before it is empty now and was solid in the node's file. The mesher gives such
  a face an interior palette entry in place of its voxel's own, and leaves out what belongs to a facade (where the
  wall ends, the wall's direction, the roof's plane). Everything that draws a house's surface does so alike: voxel
  faces, the flattened diagonal walls, the sides of sloped roofs; the plain mesh and the one under the foliage.
- The interior entries are the viewer's: a few tones appended to the palette texture after the build's (masonry,
  concrete, timber, each with a darker one for a floor every three metres of height), and one table from material
  to interior entry. They carry the existing indoor material, so the shader is unchanged. The ground and plain
  civil works keep their own entries.
- Only an edited node is compared with its file. The worker that meshes a node's edits reads the file once and
  keeps it for the node's next edits.
- Nothing of it is in a column, an op, a node file or the build's palette. Every page derives it from its own
  files and the columns it shows.

## Why

- The pipeline fills a building solid with its facade's entry, and the shader paints windows on every upright face
  of a wall material: a crater showed windows inside the wall (owner 2026-11-29).
- Interior entries written into the voxels (a crater repainting its shell, or houses filled with an interior entry
  behind a facade shell) would change the palette, the physics' reading of it and every node file, need a rebuild,
  and take the facade from the hole's rim on the outside too.
- The shader cannot know what the file held before a face without another texture fetch on every wall fragment,
  the costliest place on a phone.
- Measured (17 craters of 3 m into Altstadt facades): the edit's meshing job takes the same time with and without
  it, 0.1 % more quads (about 80 of the inside per crater), 1 ms once per node for its file, ~0.3 MB per node kept.

## Consequences

- Host and clients have nothing to keep in step; a late joiner and a node dropped back to its files show the same.
- The tones can be changed without a rebuild.
