import type { Body } from '../data/bodies';
import type { Vec3 } from './elements';
import { G } from './units';

/** The fixed time step, in years (about 4.4 hours). */
export const STEP = 0.0005;

// A step is cut in half up to this many times during close passes.
const MAX_HALVINGS = 24;
const TICKS_PER_STEP = 2 ** MAX_HALVINGS;
// A step is a fraction of the time in which any pair's geometry changes. Whole steps are used while
// that fraction is under CLOSE_PASS, which the real solar system always is. Past it, steps are cut
// until the fraction is under FINE, because errors made in repeated close passes add up.
const CLOSE_PASS = 0.025;
const FINE = 0.01;
const ESCAPE_DISTANCE = 60; // AU, about twice Neptune's distance
const ESCAPE_CHECK_STEPS = 64;

export type BodyState = 'active' | 'escaped' | 'merged';
export type SimEvent =
  | { type: 'merge'; survivor: number; absorbed: number }
  | { type: 'escape'; body: number }
  | { type: 'return'; body: number };

/**
 * Every body pulls on every other body. Velocity Verlet with a fixed step, cut into halves,
 * quarters and so on while two bodies are close. Nothing here depends on frame rate or drawing.
 */
export class Simulation {
  readonly count: number;
  readonly pos: Float64Array;
  readonly vel: Float64Array;
  readonly acc: Float64Array;
  readonly mass: Float64Array;
  readonly radius: Float64Array;
  readonly state: BodyState[] = [];
  /** For a merged body, the index of the body that absorbed it. Otherwise -1. */
  readonly mergedInto: number[] = [];
  /** A point drifting as fast as the center of mass, but never jumping when a mass changes. Views draw relative to it. */
  readonly origin: Vec3 = [0, 0, 0];
  readonly originVel: Vec3 = [0, 0, 0];
  /** Events since the caller last emptied this list. */
  readonly events: SimEvent[] = [];
  gravity = 1;
  /** Whole steps completed. */
  steps = 0;
  /** Progress through the current step, in units of STEP / TICKS_PER_STEP. */
  private ticks = 0;
  /** Inverse cubed distance for each pair, saved by the force calculation. */
  private readonly invR3: Float64Array;
  private contact = false;

  constructor(readonly bodies: readonly Body[]) {
    const n = (this.count = bodies.length);
    this.pos = new Float64Array(3 * n);
    this.vel = new Float64Array(3 * n);
    this.acc = new Float64Array(3 * n);
    this.mass = new Float64Array(n);
    this.radius = new Float64Array(n);
    this.invR3 = new Float64Array(n * n);
    this.reset();
  }

  /** Elapsed simulated time in years. */
  get time(): number {
    return (this.steps + this.ticks / TICKS_PER_STEP) * STEP;
  }

  get midStep(): boolean {
    return this.ticks !== 0;
  }

  reset(): void {
    this.bodies.forEach((b, i) => {
      this.pos.set(b.position, 3 * i);
      this.vel.set(b.velocity, 3 * i);
      this.mass[i] = b.mass;
      this.radius[i] = b.radius;
      this.state[i] = 'active';
      this.mergedInto[i] = -1;
    });
    this.gravity = 1;
    this.steps = 0;
    this.ticks = 0;
    this.origin.fill(0);
    this.events.length = 0;
    this.settingsChanged();
  }

  setMass(i: number, mass: number): void {
    if (this.state[i] === 'merged' || !(mass > 0)) return;
    this.mass[i] = mass;
    this.settingsChanged();
  }

  setGravity(multiple: number): void {
    this.gravity = multiple;
    this.settingsChanged();
  }

  /** Run whole steps. */
  run(steps: number): void {
    const target = this.steps + steps;
    while (this.steps < target) this.substep();
  }

  /** Size of the next substep, as a fraction of a whole step. */
  get nextSubstep(): number {
    return this.nextTicks() / TICKS_PER_STEP;
  }

  private nextTicks(): number {
    let size = TICKS_PER_STEP / 2 ** this.halvings();
    while (this.ticks % size !== 0) size /= 2; // stay on the grid so a step always ends exactly
    return size;
  }

  /**
   * Advance by one substep: a whole step normally, a fraction of one during close passes.
   * Does nothing if that is more than `limit`. Returns the fraction of a step that was run.
   */
  substep(limit = 1): number {
    const size = this.nextTicks();
    if (size > limit * TICKS_PER_STEP) return 0;
    const dt = (STEP * size) / TICKS_PER_STEP;
    const { pos, vel, acc } = this;

    for (let k = 0; k < pos.length; k++) {
      vel[k] += 0.5 * dt * acc[k];
      pos[k] += dt * vel[k];
    }
    for (let k = 0; k < 3; k++) this.origin[k] += dt * this.originVel[k];
    this.computeForces();
    for (let k = 0; k < pos.length; k++) vel[k] += 0.5 * dt * acc[k];
    while (this.contact) this.mergeTouching();

    this.ticks += size;
    if (this.ticks === TICKS_PER_STEP) {
      this.ticks = 0;
      this.steps++;
      if (this.steps % ESCAPE_CHECK_STEPS === 0) this.checkEscapes();
    }
    return size / TICKS_PER_STEP;
  }

  /** How many times the next step must be halved to stay accurate. 0 when nothing is close. */
  halvings(): number {
    const { pos, vel, mass, state, count: n } = this;
    const g = G * this.gravity;
    let rate2 = 0;
    for (let i = 0; i < n; i++) {
      if (state[i] === 'merged') continue;
      for (let j = i + 1; j < n; j++) {
        if (state[j] === 'merged') continue;
        const a = 3 * i, b = 3 * j;
        const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2];
        const u = vel[b] - vel[a], v = vel[b + 1] - vel[a + 1], w = vel[b + 2] - vel[a + 2];
        const orbit = g * (mass[i] + mass[j]) * this.invR3[i * n + j];
        const flyby = (u * u + v * v + w * w) / (x * x + y * y + z * z);
        if (orbit > rate2) rate2 = orbit;
        if (flyby > rate2) rate2 = flyby;
      }
    }
    const fraction = STEP * Math.sqrt(rate2);
    return fraction <= CLOSE_PASS ? 0 : Math.min(MAX_HALVINGS, Math.ceil(Math.log2(fraction / FINE)));
  }

  /** Total energy as seen from the center of mass. */
  energy(): number {
    const { pos, vel, mass, state, count: n, originVel: o } = this;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      if (state[i] === 'merged') continue;
      const a = 3 * i;
      sum += 0.5 * mass[i] * ((vel[a] - o[0]) ** 2 + (vel[a + 1] - o[1]) ** 2 + (vel[a + 2] - o[2]) ** 2);
      for (let j = i + 1; j < n; j++) {
        if (state[j] === 'merged') continue;
        const b = 3 * j;
        const r = Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]);
        sum -= (G * this.gravity * mass[i] * mass[j]) / r;
      }
    }
    return sum;
  }

  /** Center of mass of the bodies still in the system, and its velocity. */
  center(): { position: Vec3; velocity: Vec3 } {
    const position: Vec3 = [0, 0, 0], velocity: Vec3 = [0, 0, 0];
    let total = 0;
    for (let i = 0; i < this.count; i++) if (this.state[i] === 'active') total += this.mass[i];
    for (let i = 0; i < this.count; i++) {
      if (this.state[i] !== 'active') continue;
      for (let k = 0; k < 3; k++) {
        position[k] += (this.mass[i] / total) * this.pos[3 * i + k];
        velocity[k] += (this.mass[i] / total) * this.vel[3 * i + k];
      }
    }
    return { position, velocity };
  }

  distance(i: number, j: number): number {
    const { pos } = this;
    return Math.hypot(pos[3 * i] - pos[3 * j], pos[3 * i + 1] - pos[3 * j + 1], pos[3 * i + 2] - pos[3 * j + 2]);
  }

  private settingsChanged(): void {
    const { vel, mass, state, count: n } = this;
    let total = 0;
    this.originVel.fill(0);
    for (let i = 0; i < n; i++) {
      if (state[i] === 'merged') continue;
      total += mass[i];
      for (let k = 0; k < 3; k++) this.originVel[k] += mass[i] * vel[3 * i + k];
    }
    for (let k = 0; k < 3; k++) this.originVel[k] /= total;
    this.computeForces();
  }

  private computeForces(): void {
    const { pos, acc, mass, radius, state, count: n } = this;
    const g = G * this.gravity;
    acc.fill(0);
    this.contact = false;
    for (let i = 0; i < n; i++) {
      if (state[i] === 'merged') continue;
      const a = 3 * i;
      for (let j = i + 1; j < n; j++) {
        if (state[j] === 'merged') continue;
        const b = 3 * j;
        const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2];
        const r2 = x * x + y * y + z * z;
        const touch = radius[i] + radius[j];
        if (r2 <= touch * touch) this.contact = true;
        const inv = 1 / (r2 * Math.sqrt(r2));
        this.invR3[i * n + j] = inv;
        const toI = g * mass[j] * inv, toJ = g * mass[i] * inv;
        acc[a] += toI * x; acc[a + 1] += toI * y; acc[a + 2] += toI * z;
        acc[b] -= toJ * x; acc[b + 1] -= toJ * y; acc[b + 2] -= toJ * z;
      }
    }
  }

  /** Merge the first touching pair, keeping total mass and momentum. The heavier body survives. */
  private mergeTouching(): void {
    const { pos, vel, mass, radius, state, count: n } = this;
    for (let i = 0; i < n; i++) {
      if (state[i] === 'merged') continue;
      for (let j = i + 1; j < n; j++) {
        if (state[j] === 'merged' || this.distance(i, j) > radius[i] + radius[j]) continue;
        const [keep, gone] = mass[i] >= mass[j] ? [i, j] : [j, i];
        const total = mass[i] + mass[j];
        for (let k = 0; k < 3; k++) {
          const a = 3 * keep + k, b = 3 * gone + k;
          pos[a] = (mass[keep] * pos[a] + mass[gone] * pos[b]) / total;
          vel[a] = (mass[keep] * vel[a] + mass[gone] * vel[b]) / total;
          vel[b] = 0;
        }
        mass[keep] = total;
        radius[keep] = Math.cbrt(radius[i] ** 3 + radius[j] ** 3);
        state[gone] = 'merged';
        this.mergedInto[gone] = keep;
        this.events.push({ type: 'merge', survivor: keep, absorbed: gone });
        this.computeForces();
        return;
      }
    }
    this.contact = false;
  }

  /** A planet has escaped once it is far out and too fast for the rest of the system to pull back. */
  private checkEscapes(): void {
    const { pos, vel, mass, state, count: n } = this;
    for (let i = 1; i < n; i++) {
      if (state[i] === 'merged') continue;
      let others = 0;
      const p = [0, 0, 0], v = [0, 0, 0];
      for (let j = 0; j < n; j++) {
        if (j === i || state[j] !== 'active') continue;
        others += mass[j];
        for (let k = 0; k < 3; k++) {
          p[k] += mass[j] * pos[3 * j + k];
          v[k] += mass[j] * vel[3 * j + k];
        }
      }
      if (others === 0) continue;
      let r2 = 0, v2 = 0;
      for (let k = 0; k < 3; k++) {
        r2 += (pos[3 * i + k] - p[k] / others) ** 2;
        v2 += (vel[3 * i + k] - v[k] / others) ** 2;
      }
      const r = Math.sqrt(r2);
      const unbound = v2 / 2 > (G * this.gravity * (others + mass[i])) / r;
      const escaped = unbound && r > ESCAPE_DISTANCE;
      if (escaped && state[i] === 'active') {
        state[i] = 'escaped';
        this.events.push({ type: 'escape', body: i });
      } else if (!unbound && state[i] === 'escaped') {
        state[i] = 'active';
        this.events.push({ type: 'return', body: i });
      }
    }
  }
}
