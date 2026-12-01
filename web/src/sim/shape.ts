/** a box upright on a pose: half its width (hx) and length (hz, along the heading; its middle fwd m ahead of the
 * pose), from y0 to top m over the pose's y */
export interface Shape { hx: number; hz: number; fwd?: number; y0?: number; top: number; roof?: false }
