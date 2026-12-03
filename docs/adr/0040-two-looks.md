# 0040 Two looks: Standard and Illustrated

Status: accepted (2026-12-03).

## Decision

- The map has two looks, chosen in the Graphics menu and kept in the browser: Standard, and Illustrated (ink
  outlines, a soft warm light, the real colours a little towards a pastel per building, the real roofs softened).
- A link can ask for the illustrated look for a quick try.
- The look is built into the shaders when the page loads: changing it reloads the page.
- Standard is drawn exactly as before there was a choice; the illustrated look changes only the shading, the light,
  the colours and the post, never the map's data.
- No preset of the quality changes the look.

## Why

Of four style studies of the whole map (an architectural model, an illustrated one, a Townscaper-like one, and the
illustrated outlines in the Townscaper light) the owner liked the last. Its outlines are drawn in the ambient
occlusion's last step where that is on, not in a pass of their own. Switching it live would mean two of every city
shader.

## Consequences

- A change to the light, a material or a shader has to look right in both looks.
- Only one look besides Standard is kept; the other studies are in the history.
