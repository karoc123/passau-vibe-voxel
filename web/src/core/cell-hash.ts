// Things on the map by square cells, rebuilt as a whole once they moved and then asked by place: asking every thing
// instead cost each NPC a pass over every car, craft, vessel and coach a tick. No three.js, no DOM.

// Bucket count: a power of two; a few hundred things over a few dozen cells each fit it with short chains
const BUCKETS = 1024, MASK = BUCKETS - 1;
const bucket = (cx: number, cz: number) => (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & MASK;

export class CellHash<T> {
  private readonly items: T[] = [];
  private x = new Float64Array(64);
  private z = new Float64Array(64);
  private r = new Float64Array(64);
  // each cell an item touches, a node: its cell, its item, the next node in its bucket
  private readonly head = new Int32Array(BUCKETS).fill(-1);
  private next = new Int32Array(256);
  private nodeX = new Int32Array(256);
  private nodeZ = new Int32Array(256);
  private item = new Int32Array(256);
  private nodes = 0;
  // each item's last query (near: an item over several cells met once)
  private seen = new Int32Array(64);
  private query = 0;
  private asking = false;

  /** cell: m a side */
  constructor(private readonly cell: number) {}

  clear() {
    this.head.fill(-1);
    this.items.length = 0;
    this.nodes = 0;
  }

  /** t, there within the square of half side r round (x, z) */
  add(t: T, x: number, z: number, r: number) {
    const i = this.items.length;
    if (i === this.x.length) { this.x = grow(this.x); this.z = grow(this.z); this.r = grow(this.r); this.seen = grow(this.seen); }
    this.items.push(t);
    this.x[i] = x; this.z[i] = z; this.r[i] = r;
    const k = 1 / this.cell, x0 = Math.floor((x - r) * k), x1 = Math.floor((x + r) * k), z0 = Math.floor((z - r) * k), z1 = Math.floor((z + r) * k);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const n = this.nodes++;
      if (n === this.next.length) { this.next = grow(this.next); this.nodeX = grow(this.nodeX); this.nodeZ = grow(this.nodeZ); this.item = grow(this.item); }
      const b = bucket(cx, cz);
      this.nodeX[n] = cx; this.nodeZ[n] = cz; this.item[n] = i;
      this.next[n] = this.head[b]; this.head[b] = n;
    }
  }

  /** the things whose square holds (x, z) (each once: one cell holds the point); none: one shared empty list */
  at(x: number, z: number): readonly T[] {
    const k = 1 / this.cell, cx = Math.floor(x * k), cz = Math.floor(z * k);
    let out: T[] | null = null;
    for (let n = this.head[bucket(cx, cz)]; n !== -1; n = this.next[n]) {
      if (this.nodeX[n] !== cx || this.nodeZ[n] !== cz) continue;
      const i = this.item[n], r = this.r[i];
      if (Math.abs(this.x[i] - x) < r && Math.abs(this.z[i] - z) < r) (out ??= []).push(this.items[i]);
    }
    return out ?? NONE;
  }

  /** each thing whose middle is within r of (x, z), once, to fn */
  near(x: number, z: number, r: number, fn: (t: T) => void) {
    const k = 1 / this.cell, x0 = Math.floor((x - r) * k), x1 = Math.floor((x + r) * k), z0 = Math.floor((z - r) * k), z1 = Math.floor((z + r) * k);
    const q = ++this.query, r2 = r * r;
    // (a wide ask over few things: each thing once instead of every cell; an ask from within fn too, which would
    // overwrite the marks of the ask it is in)
    if (this.asking || (x1 - x0 + 1) * (z1 - z0 + 1) > this.items.length) {
      for (let i = 0, n = this.items.length; i < n; i++) if ((this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 <= r2) fn(this.items[i]);
      return;
    }
    this.asking = true;
    try {
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
        for (let n = this.head[bucket(cx, cz)]; n !== -1; n = this.next[n]) {
          const i = this.item[n];
          if (this.nodeX[n] !== cx || this.nodeZ[n] !== cz || this.seen[i] === q) continue;
          this.seen[i] = q;
          if ((this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 <= r2) fn(this.items[i]);
        }
      }
    } finally { this.asking = false; }
  }
}

const NONE: readonly never[] = Object.freeze([]);

function grow<A extends Float64Array | Int32Array>(a: A): A {
  const b = new (a.constructor as new (n: number) => A)(a.length * 2);
  b.set(a);
  return b;
}
