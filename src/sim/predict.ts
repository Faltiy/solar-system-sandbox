import { Simulation, STEP } from './simulation';

/** Why a path stops: one turn around the main body, a merge, an escape, or the longest time allowed. */
export type PathEnd = 'orbit' | 'collision' | 'escape' | 'limit';

const TURN = 2 * Math.PI;
const BEND = Math.cos((2 * Math.PI) / 180) ** 2; // save a point for every 2 degrees the path bends
const STRIDE = 6; // numbers per point: x, y, z, whole steps, angle turned, length of the path so far

/** A separate simulation in exactly the same state. Running it does nothing to the original. */
export function copySimulation(sim: Simulation): Simulation {
  const copy = new Simulation(sim.bodies);
  // Every field, private ones included, so the copy takes the same substeps as the original will.
  for (const [key, value] of Object.entries(sim)) {
    const own = Array.isArray(value) || ArrayBuffer.isView(value) ? (value as Float64Array).slice() : value;
    (copy as unknown as Record<string, unknown>)[key] = own;
  }
  copy.events.length = 0;
  return copy;
}

/**
 * Works out where one body is heading by running a copy of the simulation ahead, a slice at a time.
 * Positions are relative to the simulation's drifting origin, like the lines behind the bodies. The path
 * stays right as time passes, until something changes the simulation: `follow` drops what has been passed,
 * and `run` then adds as much at the far end.
 */
export class Prediction {
  /** Why the path stops where it does, or null while there is more to work out. */
  end: PathEnd | null = null;
  /** The other body in a collision, or -1. */
  hit = -1;
  private cancelled = false;
  private readonly ahead: Simulation;
  private readonly points: Float64Array;
  private readonly limit: number;
  /** The points still ahead are those from `first` up to `last`. */
  private first = 0;
  private last = 0;
  /** The fewest steps between points. It grows when a path needs more points than there is room for. */
  private spacing = 1;
  private savedStep: number;
  private readonly savedPlace = [0, 0, 0];
  private readonly heading = [0, 0, 0];
  private length = 0;
  /** What the body goes around, the direction from there, and the axis the orbit turns about. */
  private anchor = -1;
  private readonly from = [0, 0, 0];
  private readonly axis = [0, 0, 0];
  private turned = 0;
  /** Angle and step of the original simulation, which the path is measured from. */
  private passedAngle = 0;
  private passedStep: number;

  constructor(sim: Simulation, readonly body: number, { points = 600, years = 500 } = {}) {
    this.ahead = copySimulation(sim);
    this.points = new Float64Array(STRIDE * Math.max(4, points));
    this.limit = Math.round(years / STEP);
    this.savedStep = this.passedStep = this.ahead.steps;
    if (this.ahead.state[body] === 'escaped') this.end = 'escape';
    this.aim();
    for (let k = 0; k < 3; k++) {
      this.heading[k] = this.ahead.vel[3 * body + k] - this.ahead.originVel[k];
      this.savedPlace[k] = this.place(k);
    }
  }

  /** The simulated time the path reaches, in years. */
  get time(): number {
    return this.ahead.time;
  }

  /** The most points `write` gives. */
  get room(): number {
    return this.points.length / STRIDE + 2;
  }

  get done(): boolean {
    return this.end !== null || this.cancelled;
  }

  /** Stop for good. */
  cancel(): void {
    this.cancelled = true;
  }

  /** Work for about `ms` milliseconds. Returns whether the path is finished. */
  run(ms: number, now: () => number = () => performance.now()): boolean {
    const deadline = now() + ms;
    for (let i = 1; !this.done; i++) {
      this.advance();
      if (i % 32 === 0 && now() >= deadline) break;
    }
    return this.done;
  }

  /** Tell the prediction how many whole steps the original has completed. */
  follow(steps: number): void {
    const { points } = this;
    while (this.first < this.last && points[STRIDE * this.first + 3] <= steps) {
      this.passedAngle = points[STRIDE * this.first + 4];
      this.first++;
    }
    this.passedStep = steps;
    if ((this.end === 'orbit' && this.turned < this.passedAngle + TURN)
      || (this.end === 'limit' && this.ahead.steps - steps < this.limit)) this.end = null;
  }

  /** A coordinate of the far end of the path. */
  place(axis: number): number {
    return this.ahead.pos[3 * this.body + axis] - this.ahead.origin[axis];
  }

  /**
   * Write the path from a starting place, and how far along the path each point is, less a whole number
   * of `period`s to keep the numbers small. Returns the number of points.
   */
  write(x: number, y: number, z: number, places: Float32Array, lengths: Float32Array, period: number): number {
    const { points, first, last, savedPlace: s } = this;
    const a = STRIDE * first;
    const ex = this.place(0), ey = this.place(1), ez = this.place(2);
    const end = this.length + Math.hypot(ex - s[0], ey - s[1], ez - s[2]);
    const start = first < last
      ? points[a + 5] - Math.hypot(points[a] - x, points[a + 1] - y, points[a + 2] - z)
      : end - Math.hypot(ex - x, ey - y, ez - z);
    const base = Math.floor(start / period) * period;
    let n = 0;
    const put = (px: number, py: number, pz: number, length: number) => {
      places[3 * n] = px; places[3 * n + 1] = py; places[3 * n + 2] = pz;
      lengths[n++] = length - base;
    };
    put(x, y, z, start);
    for (let p = a; p < STRIDE * last; p += STRIDE) put(points[p], points[p + 1], points[p + 2], points[p + 5]);
    put(ex, ey, ez, end);
    return n;
  }

  private advance(): void {
    const { ahead } = this;
    ahead.substep();
    if (ahead.events.length > 0) this.handleEvents();
    if (this.end !== null || ahead.midStep) return;
    this.turn();
    this.savePoint();
    if (this.turned >= this.passedAngle + TURN) this.end = 'orbit';
    else if (ahead.steps - this.passedStep >= this.limit) this.end = 'limit';
  }

  private handleEvents(): void {
    const { body } = this;
    for (const e of this.ahead.events.splice(0)) {
      if (e.type === 'merge' && (e.absorbed === body || e.survivor === body)) {
        this.end = 'collision';
        this.hit = e.absorbed === body ? e.survivor : e.absorbed;
        return;
      }
      if (e.type === 'escape' && e.body === body) {
        this.end = 'escape';
        return;
      }
    }
    if (this.anchor >= 0 && this.ahead.state[this.anchor] !== 'active') this.aim();
  }

  /** Choose what the orbit goes around: the heaviest other active body. */
  private aim(): void {
    const { ahead, body, from, axis } = this;
    this.anchor = -1;
    for (let i = 0; i < ahead.count; i++) {
      if (i !== body && ahead.state[i] === 'active' && (this.anchor < 0 || ahead.mass[i] > ahead.mass[this.anchor])) this.anchor = i;
    }
    if (this.anchor < 0) return;
    const { pos, vel } = ahead, a = 3 * body, b = 3 * this.anchor;
    const v = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      from[k] = pos[a + k] - pos[b + k];
      v[k] = vel[a + k] - vel[b + k];
    }
    axis[0] = from[1] * v[2] - from[2] * v[1];
    axis[1] = from[2] * v[0] - from[0] * v[2];
    axis[2] = from[0] * v[1] - from[1] * v[0];
    const size = Math.hypot(...axis) || 1;
    for (let k = 0; k < 3; k++) axis[k] /= size;
  }

  /** Add the angle covered since the last step. */
  private turn(): void {
    if (this.anchor < 0) return;
    const { from, axis } = this, { pos } = this.ahead;
    const a = 3 * this.body, b = 3 * this.anchor;
    const x = pos[a] - pos[b], y = pos[a + 1] - pos[b + 1], z = pos[a + 2] - pos[b + 2];
    const u = from[0], v = from[1], w = from[2];
    const across = axis[0] * (v * z - w * y) + axis[1] * (w * x - u * z) + axis[2] * (u * y - v * x);
    this.turned += Math.atan2(across, u * x + v * y + w * z);
    from[0] = x; from[1] = y; from[2] = z;
  }

  /** Save where the body is, if its path has bent enough since the last point. */
  private savePoint(): void {
    const { ahead, heading: h, body, savedPlace: s } = this;
    if (ahead.steps - this.savedStep < this.spacing) return;
    const { vel, originVel } = ahead;
    const u = vel[3 * body] - originVel[0], v = vel[3 * body + 1] - originVel[1], w = vel[3 * body + 2] - originVel[2];
    const along = u * h[0] + v * h[1] + w * h[2];
    if (along > 0 && along * along >= BEND * (u * u + v * v + w * w) * (h[0] * h[0] + h[1] * h[1] + h[2] * h[2])) return;
    if (STRIDE * this.last === this.points.length) this.makeRoom();
    const x = this.place(0), y = this.place(1), z = this.place(2);
    this.length += Math.hypot(x - s[0], y - s[1], z - s[2]);
    s[0] = x; s[1] = y; s[2] = z;
    h[0] = u; h[1] = v; h[2] = w;
    const p = STRIDE * this.last++, { points } = this;
    points[p] = x; points[p + 1] = y; points[p + 2] = z;
    points[p + 3] = this.savedStep = ahead.steps;
    points[p + 4] = this.turned;
    points[p + 5] = this.length;
  }

  /** Move the points to the front. If most of the room is still in use, drop every other one and save fewer from now on. */
  private makeRoom(): void {
    const { points, first, last } = this;
    const count = last - first;
    const thin = 2 * count > points.length / STRIDE;
    if (thin) {
      const span = points[STRIDE * (last - 1) + 3] - points[STRIDE * first + 3];
      this.spacing = Math.max(2 * this.spacing, Math.ceil((2 * span) / count));
    }
    let to = 0;
    for (let from = first; from < last; from += thin ? 2 : 1) {
      points.copyWithin(STRIDE * to++, STRIDE * from, STRIDE * (from + 1));
    }
    this.first = 0;
    this.last = to;
  }
}
