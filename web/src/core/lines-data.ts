// lines.json (scripts/lines.py): the thin lines drawn as strips on the ground instead of painted into it. A track is
// its centreline (its two rails and its sleepers are laid along it; a deck's on its bridge's deck, not on the ground
// under it), a pitch's line the line itself, a barrier (a fence, a guard rail, a handrail, a low wall) its line on the
// ground, where it is stood upright.

/** a line's kind, as scripts/lines.py KIND numbers them */
export const LINE_KIND = { track: 0, pitch: 1, deck: 2, fence: 3, guard_rail: 4, handrail: 5, wall: 6 } as const;
export type LineKind = keyof typeof LINE_KIND;

/** one line: its points in map metres (x: column, y: row, growing south) */
export interface Line { kind: LineKind; x: Float64Array; y: Float64Array }

const KIND_OF = Object.fromEntries(Object.entries(LINE_KIND).map(([k, v]) => [v, k as LineKind]));

/** lines.json's records ([kind, x0, y0, dx1, dy1, ...] in centimetres) as lines; a kind this code does not know is
 * left out (a newer pipeline's) */
export function decodeLines(data: { lines: number[][] }): Line[] {
  const out: Line[] = [];
  for (const q of data.lines) {
    const kind = KIND_OF[q[0]];
    if (!kind) continue;
    const n = (q.length - 1) / 2, x = new Float64Array(n), y = new Float64Array(n);
    let px = 0, py = 0;
    for (let i = 0; i < n; i++) { px += q[1 + 2 * i]; py += q[2 + 2 * i]; x[i] = px / 100; y[i] = py / 100; }
    out.push({ kind, x, y });
  }
  return out;
}
