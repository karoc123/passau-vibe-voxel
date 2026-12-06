# 0001 World layers

Status: accepted. Amended by [ADR 0043](0043-one-world.md): the distance levels show the edits.

## Context

Players change the world: they destroy (not kept) and may build (kept). The pipeline's node files are rebuilt from
the sources now and then and must stay reproducible.

## Decision

Three layers, composed per node when it is loaded:

- **L0, the base build.** The node files of one pipeline build, named by a build id hashed from the tiles' contents,
  so the same tiles give the same id anywhere. A build is never edited in place. A server and a client compare the
  build id, the format version and the palette before they replay ops.
- **L1, kept edits.** Players' building, stored as ordered ops and replayed over L0 on every load. Reserved for
  player building; ADR 0041 keeps nothing across a host restart.
- **L2, passing edits.** Destruction, applied over L0 and L1 while the node is held. Dropping L2 gives exactly L0 + L1.
- **Ops, not snapshots.** A node's delta is the ordered list of ops touching it, its margin included, so every node is
  built from its own deltas alone and shared margin columns agree. Encoded columns are a cache.
- **Canonical result.** Composed columns are in the node file's own form, so an edited node is meshed, collided and
  written like a pipeline node, and an unedited one re-encodes byte for byte.
- **Ground.** Edits lower the ground where they dig below it and never raise it above the build's.
- **Edits are the world's.** One function applies an op; the physics and the viewer read the result. The renderer
  freeing a node never drops an edit: the world sim keeps it by presence (ADR 0008).
- **Distance levels show the edits**, as their file patched where the 1 m result differs (ADR 0043).
- **The core has no three.js and no DOM**, so the viewer, the tools and the host share one implementation. A gate
  enforces it.

## Reserved

- **Bricks:** sub-metre detail as a sparse refinement of single 1 m cells, keyed by the cell's address. A refined cell
  keeps a coarse palette id for everything that does not read bricks.
- Rebasing L1 onto a new build: ops are absolute (ADR 0002), so they replay over any build; conflicts with what the
  new build changed need a policy.
