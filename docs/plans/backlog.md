# Backlog for agents (owner 2026-12-02)

Each entry was agreed with the owner one by one. Each is sized for one agent. Work from top to bottom inside a
group. A group may start before the group above it has finished, unless an entry names another entry under
"Depends on". When an entry lands, delete it here.

Every entry follows AGENTS.md. Run `gates --changed` before a merge. Add a new gate only if nothing existing can
guard the change. A check added to an existing gate is preferred. The owner does not want everything tested.
Commits stay local.

## 4. Pipeline, one after another (each rebuilds the map)

The owner allows rebuilds for these entries.

### Last: Spitalhofstraße 34 after an open photo
- **How:**
  - Write an override (the building is LoD2's alone now) after a photo from Mapillary (CC-BY-SA) or Wikimedia
    Commons, translated into the override's values.
  - Credit the source in the override's `note`.
- **Not:** Google Street View, whose terms forbid content made from it, also by eye.
