# 0004 Node file sections: one registry, unknown tags kept

Status: accepted.

## Context

A node file is a table of 4-byte tags and their sections. The tags were listed in three places, and the writer
silently dropped any tag it did not know. Pipeline steps read, change and write nodes in place, so a section added by
one step disappeared when another step that did not know it rewrote the node.

## Decision

- **One registry** lists each section's tag, levels, layout, owning step and whether it is reserved, in write order.
  The pipeline and the page each hold a copy; a gate checks that both list the same tags in the same order.
- **Append-only.** New tags go last and a tag is never reused.
- **A changed layout takes a new tag.** The old one is retired: it keeps its name and place, flagged reserved. A node
  without the new tag still decodes, so new code runs on old data until the rebuild.
- **A tag is reserved for sub-metre bricks** (ADR 0001): only its name and place are taken.
- **Unknown tags are kept.** The writer emits the registry's tags in order, then any other tag sorted by name. The
  output is deterministic, and a node holding only registry tags is unchanged byte for byte.
- **The page's decoder hands back every section it does not decode**, raw, so no consumer is blind to it.

## Consequences

- A step can add a section before the registry lists it without other steps losing it. It is still registered before
  it ships, so its order is fixed.
- A gate re-encodes nodes and checks they come out byte for byte, unknown and reserved tags included.
- gzip's header stores the file name, so a byte comparison has to rewrite a node under the same name.
