const TURN_COS = Math.cos((3 * Math.PI) / 180);

/** Recent positions of one body in a fixed amount of memory. */
export class Trail {
  readonly capacity: number;
  length = 0;
  private readonly data: Float32Array;
  private next = 0;
  private skipped = 0;
  private readonly last = [0, 0, 0];
  private readonly dir = [0, 0, 0];

  /** `interval` is the most steps between saved points. Curves are saved more often. */
  constructor(capacity: number, private readonly interval: number) {
    this.capacity = capacity;
    this.data = new Float32Array(3 * capacity);
  }

  clear(): void {
    this.length = this.next = this.skipped = 0;
    this.dir.fill(0);
  }

  /** Offer the body's position after a step. It is kept if the path has turned or enough time passed. */
  offer(x: number, y: number, z: number): void {
    const [lx, ly, lz] = this.last;
    this.last[0] = x; this.last[1] = y; this.last[2] = z;
    if (this.length === 0) return this.push(x, y, z);
    let dx = x - lx, dy = y - ly, dz = z - lz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > 0) { dx /= d; dy /= d; dz /= d; }
    const [ox, oy, oz] = this.dir;
    const turned = dx * ox + dy * oy + dz * oz < TURN_COS;
    if (!turned && ++this.skipped < this.interval) return;
    this.dir[0] = dx; this.dir[1] = dy; this.dir[2] = dz;
    this.push(x, y, z);
  }

  /** Copy points, oldest first, so that the newest ends at float index `end`. Returns the first index. */
  copyTo(target: Float32Array, end: number): number {
    const start = end - 3 * this.length;
    if (this.length < this.capacity) {
      target.set(this.data.subarray(0, 3 * this.length), start);
    } else {
      const split = 3 * this.next;
      target.set(this.data.subarray(split), start);
      target.set(this.data.subarray(0, split), start + this.data.length - split);
    }
    return start;
  }

  private push(x: number, y: number, z: number): void {
    this.data[3 * this.next] = x;
    this.data[3 * this.next + 1] = y;
    this.data[3 * this.next + 2] = z;
    this.next = (this.next + 1) % this.capacity;
    this.length = Math.min(this.length + 1, this.capacity);
    this.skipped = 0;
  }
}
