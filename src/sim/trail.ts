const TURN_COS = Math.cos((3 * Math.PI) / 180);

/** A moment in a trail's life. */
export type TrailMark = Readonly<{ of: Trail; saved: number; length: number; skipped: number; last: number[]; dir: number[] }>;

/**
 * Recent positions of one body in a fixed amount of memory, laid out so the graphics chip can draw them
 * straight from it. Every point is stored twice, half the buffer apart, so the saved points followed by
 * the body's current position (the head) are always one unbroken run, and only new points are uploaded.
 */
export class Trail {
  readonly data: Float32Array;
  length = 0;
  private readonly slots: number;
  private next = 0;
  private fresh = 0;
  /** Points saved since the start, also those cleared or overwritten since. */
  private saved = 0;
  /** The highest `saved` has been. Rewinding lowers `saved`, but what was written over stays lost. */
  private written = 0;
  private skipped = 0;
  private readonly last = [0, 0, 0];
  private readonly dir = [0, 0, 0];

  /** `interval` is the most steps between saved points. Curves are saved more often. */
  constructor(readonly capacity: number, private readonly interval: number) {
    this.slots = capacity + 1; // one more for the head
    this.data = new Float32Array(6 * this.slots);
  }

  /** Index of the oldest saved point. The rest follow it, then the head. */
  get first(): number {
    return (this.next - this.length + this.slots) % this.slots;
  }

  clear(): void {
    this.length = this.skipped = 0;
    this.dir.fill(0);
  }

  mark(): TrailMark {
    return { of: this, saved: this.saved, length: this.length, skipped: this.skipped, last: [...this.last], dir: [...this.dir] };
  }

  /** Go back to how the line was at `mark`, even if it was cleared since, less what has been overwritten. */
  rewind(mark: TrailMark): void {
    if (mark.of !== this) return this.clear();
    const added = this.saved - mark.saved;
    this.length = Math.max(0, Math.min(mark.length, this.capacity - (this.written - mark.saved)));
    this.next = (this.next - (added % this.slots) + this.slots) % this.slots;
    this.saved = mark.saved;
    this.skipped = mark.skipped;
    this.fresh = this.capacity; // send everything again
    for (let k = 0; k < 3; k++) {
      this.last[k] = mark.last[k];
      this.dir[k] = mark.dir[k];
    }
  }

  /** Offer the body's position after a step. It is kept if the path has turned or enough time passed. */
  offer(x: number, y: number, z: number): void {
    const { last, dir } = this;
    let dx = x - last[0], dy = y - last[1], dz = z - last[2];
    last[0] = x; last[1] = y; last[2] = z;
    if (this.length > 0) {
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > 0) { dx /= d; dy /= d; dz /= d; }
      const turned = dx * dir[0] + dy * dir[1] + dz * dir[2] < TURN_COS;
      if (!turned && ++this.skipped < this.interval) return;
      dir[0] = dx; dir[1] = dy; dir[2] = dz;
    }
    this.setHead(x, y, z);
    this.next = (this.next + 1) % this.slots;
    this.length = Math.min(this.length + 1, this.capacity);
    this.fresh++;
    this.saved++;
    this.written = Math.max(this.written, this.saved);
    this.skipped = 0;
  }

  /** Where the body is now, which ends the line. */
  setHead(x: number, y: number, z: number): void {
    for (let k = 3 * this.next; k < this.data.length; k += 3 * this.slots) {
      this.data[k] = x;
      this.data[k + 1] = y;
      this.data[k + 2] = z;
    }
  }

  /** Report the parts of `data` changed since the last call, as float ranges. */
  takeChanges(range: (start: number, count: number) => void): void {
    const { slots } = this;
    const count = Math.min(this.fresh, this.capacity) + 1;
    const start = (this.next - count + 1 + slots) % slots;
    const wrapped = Math.max(0, start + count - slots);
    range(3 * start, 3 * count);
    range(3 * (start + slots), 3 * (count - wrapped));
    if (wrapped > 0) range(0, 3 * wrapped);
    this.fresh = 0;
  }
}
