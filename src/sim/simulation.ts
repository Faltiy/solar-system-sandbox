import type { Body } from '../data/bodies';
import type { Vec3 } from './elements';
import { G } from './units';

/** The fixed time step, in years (about 4.4 hours). */
export const STEP = 0.0005;

// A step is cut in half up to this many times during close passes.
const MAX_HALVINGS = 24;
const TICKS_PER_STEP = 2 ** MAX_HALVINGS;
// A step is a fraction of the time in which any pair's geometry changes. While that fraction is under
// CLOSE_PASS, which the real solar system always is, whole steps of corrected Verlet are accurate enough.
// Past it, a fourth-order method takes over, and steps are cut until the fraction is under FINE.
const CLOSE_PASS = 0.025;
const FINE = 0.05;
// Omelyan, Mryglod and Folk (2002), "Optimized Forest-Ruth- and Suzuki-like algorithms", velocity form.
// Four force calculations per substep. The last one is reused by the next substep.
const XI = 0.1644986515575760;
const LAMBDA = -0.02094333910398989;
const CHI = 1.235692651138917;
export const ESCAPE_DISTANCE = 60; // AU, about twice Neptune's distance
const RETURN_DISTANCE = 45; // AU. Well inside the limit above, so nothing flips back and forth across it
const ESCAPE_CHECK_STEPS = 64;

export type BodyState = 'active' | 'escaped' | 'merged';
export type SimEvent =
  | { type: 'merge'; survivor: number; absorbed: number }
  | { type: 'escape'; body: number }
  | { type: 'return'; body: number };

/**
 * Every body pulls on every other body. Velocity Verlet with a fixed step, or a fourth-order method in
 * halves, quarters and so on while two bodies are close. Nothing here depends on frame rate or drawing.
 */
export class Simulation {
  readonly count: number;
  readonly pos: Float64Array;
  readonly vel: Float64Array;
  readonly acc: Float64Array;
  readonly mass: Float64Array;
  readonly radius: Float64Array;
  /** The mass last chosen for each body, which merging leaves alone. */
  readonly chosenMass: number[] = [];
  readonly state: BodyState[] = [];
  /** For a merged body, the index of the body that absorbed it. Otherwise -1. */
  readonly mergedInto: number[] = [];
  /**
   * A point drifting as fast as the center of mass of the active bodies, but never jumping when a mass
   * changes or a body escapes. Views draw relative to it.
   */
  readonly origin: Vec3 = [0, 0, 0];
  readonly originVel: Vec3 = [0, 0, 0];
  /** Events since the caller last emptied this list. */
  readonly events: SimEvent[] = [];
  /** Called after each whole step. They may read the bodies but never change them. */
  readonly onStep: (() => void)[] = [];
  gravity = 1;
  /** Goes up whenever the simulation is changed from outside, so what was worked out before is out of date. */
  changes = 0;
  /** Whole steps completed. */
  steps = 0;
  /** Progress through the current step, in units of STEP / TICKS_PER_STEP. */
  private ticks = 0;
  /** Bodies that have not merged, in order: the first `live` entries. */
  private readonly alive: Int32Array;
  private live = 0;
  /** Inverse squared distance for each pair of live bodies, in loop order, saved by the force calculation. */
  private readonly invR2: Float64Array;
  /** The fastest squared orbit rate of any pair, saved by the force calculation. */
  private orbitRate2 = 0;
  /** Size of the next substep in ticks, or 0 when it has to be worked out again. */
  private next = 0;
  /**
   * Whether the fourth-order method is in use. Once on, it stays on until a setting changes or bodies
   * merge, because going back and forth on every orbit adds a little energy error each time.
   */
  private fine = false;
  private contact = false;
  /** Correction to the acceleration used by whole steps, and whether it matches the current positions. */
  private readonly tide: Float64Array;
  private tideKnown = false;

  constructor(readonly bodies: readonly Body[]) {
    const n = (this.count = bodies.length);
    this.pos = new Float64Array(3 * n);
    this.vel = new Float64Array(3 * n);
    this.acc = new Float64Array(3 * n);
    this.mass = new Float64Array(n);
    this.radius = new Float64Array(n);
    this.tide = new Float64Array(3 * n);
    this.alive = new Int32Array(n);
    this.invR2 = new Float64Array((n * (n - 1)) / 2);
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
      this.mass[i] = this.chosenMass[i] = b.mass;
      this.radius[i] = b.radius;
      this.state[i] = 'active';
      this.mergedInto[i] = -1;
      this.alive[i] = i;
    });
    this.live = this.count;
    this.gravity = 1;
    this.steps = 0;
    this.ticks = 0;
    this.origin.fill(0);
    this.events.length = 0;
    this.settingsChanged();
  }

  setMass(i: number, mass: number): void {
    if (this.state[i] === 'merged' || !(mass > 0 && mass < Infinity)) return;
    this.mass[i] = this.chosenMass[i] = mass;
    this.settingsChanged();
  }

  setGravity(multiple: number): void {
    if (!(multiple >= 0 && multiple < Infinity)) return;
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
    if (this.next === 0) {
      let size = TICKS_PER_STEP / 2 ** this.halvings();
      while (this.ticks % size !== 0) size /= 2; // stay on the grid so a step always ends exactly
      this.next = size;
    }
    return this.next;
  }

  /**
   * Advance by one substep: a whole step normally, a fraction of one during close passes.
   * Does nothing if that is more than `limit`. Returns the fraction of a step that was run.
   */
  substep(limit = 1): number {
    const size = this.nextTicks();
    if (size > limit * TICKS_PER_STEP) return 0;
    const dt = (STEP * size) / TICKS_PER_STEP;
    if (this.fine) {
      const drift = (0.5 - LAMBDA) * dt;
      this.kick(XI * dt);
      this.drift(drift);
      this.computeForces();
      this.kick(CHI * dt);
      this.drift(LAMBDA * dt);
      this.computeForces();
      this.kick((1 - 2 * (CHI + XI)) * dt);
      this.drift(LAMBDA * dt);
      this.computeForces();
      this.kick(CHI * dt);
      this.drift(drift);
      this.computeForces();
      this.kick(XI * dt);
    } else {
      this.correctedKick(0.5 * dt, dt);
      this.drift(dt);
      this.computeForces();
      this.correctedKick(0.5 * dt, dt);
    }
    for (let k = 0; k < 3; k++) this.origin[k] += dt * this.originVel[k];
    while (this.contact) this.mergeTouching();

    this.ticks += size;
    if (this.ticks === TICKS_PER_STEP) {
      this.ticks = 0;
      this.steps++;
      if (this.steps % ESCAPE_CHECK_STEPS === 0) this.checkEscapes();
      for (let k = 0; k < this.onStep.length; k++) this.onStep[k]();
    }
    return size / TICKS_PER_STEP;
  }

  private kick(dt: number): void {
    const { vel, acc } = this;
    for (let k = 0; k < vel.length; k++) vel[k] += dt * acc[k];
  }

  /**
   * A kick with Takahashi and Imada's correction (1984) for steps of `step` years. Plain Verlet runs a
   * little slow, which left Mercury 3.5 degrees behind after 50 years. This takes that away for one extra
   * pass over the pairs, which is far cheaper than smaller steps.
   */
  private correctedKick(dt: number, step: number): void {
    if (!this.tideKnown) this.computeTide();
    const { vel, acc, tide } = this;
    const c = (step * step) / 12;
    for (let k = 0; k < vel.length; k++) vel[k] += dt * (acc[k] + c * tide[k]);
  }

  /** How each body's acceleration would change if every body moved along its own acceleration. */
  private computeTide(): void {
    const { pos, acc, tide, mass, alive, live, invR2 } = this;
    const g = G * this.gravity;
    tide.fill(0);
    for (let p = 0, pair = 0; p < live; p++) {
      const i = alive[p], a = 3 * i;
      for (let q = p + 1; q < live; q++) {
        const j = alive[q], b = 3 * j;
        const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2];
        const u = acc[b] - acc[a], v = acc[b + 1] - acc[a + 1], w = acc[b + 2] - acc[a + 2];
        const inv2 = invR2[pair++], f = g * inv2 * Math.sqrt(inv2);
        const along = 3 * (x * u + y * v + z * w) * inv2;
        const tx = f * (u - along * x), ty = f * (v - along * y), tz = f * (w - along * z);
        tide[a] += mass[j] * tx; tide[a + 1] += mass[j] * ty; tide[a + 2] += mass[j] * tz;
        tide[b] -= mass[i] * tx; tide[b + 1] -= mass[i] * ty; tide[b + 2] -= mass[i] * tz;
      }
    }
    this.tideKnown = true;
  }

  private drift(dt: number): void {
    const { pos, vel } = this;
    for (let k = 0; k < pos.length; k++) pos[k] += dt * vel[k];
  }

  /** How many times the next step must be halved to stay accurate. 0 when nothing is close. */
  halvings(): number {
    const { vel, alive, live, invR2 } = this;
    let rate2 = this.orbitRate2;
    for (let p = 0, pair = 0; p < live; p++) {
      const a = 3 * alive[p];
      const va = vel[a], vb = vel[a + 1], vc = vel[a + 2];
      for (let q = p + 1; q < live; q++) {
        const b = 3 * alive[q];
        const u = vel[b] - va, v = vel[b + 1] - vb, w = vel[b + 2] - vc;
        const flyby = (u * u + v * v + w * w) * invR2[pair++];
        if (flyby > rate2) rate2 = flyby;
      }
    }
    const fraction = STEP * Math.sqrt(rate2);
    if (fraction > CLOSE_PASS) this.fine = true;
    return fraction <= FINE ? 0 : Math.min(MAX_HALVINGS, Math.ceil(Math.log2(fraction / FINE)));
  }

  /** Total energy as seen from the center of mass. */
  energy(): number {
    const { pos, vel, mass, state, count: n } = this;
    const o = this.meanVelocity((s) => s !== 'merged');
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

  /** The heaviest active body, which the others go around. */
  heaviest(): number {
    let best = -1;
    for (let i = 0; i < this.count; i++) {
      if (this.state[i] === 'active' && (best < 0 || this.mass[i] > this.mass[best])) best = i;
    }
    return best;
  }

  distance(i: number, j: number): number {
    const { pos } = this;
    return Math.hypot(pos[3 * i] - pos[3 * j], pos[3 * i + 1] - pos[3 * j + 1], pos[3 * i + 2] - pos[3 * j + 2]);
  }

  private settingsChanged(): void {
    this.changes++;
    this.fine = false;
    this.steerOrigin();
    this.computeForces();
  }

  /** Let the origin drift with the bodies still in the system. Only its velocity changes, so nothing jumps. */
  private steerOrigin(): void {
    const v = this.meanVelocity((s) => s === 'active');
    for (let k = 0; k < 3; k++) this.originVel[k] = v[k];
  }

  /** Velocity of the center of mass of the bodies whose state passes. */
  private meanVelocity(counts: (state: BodyState) => boolean): Vec3 {
    const sum: Vec3 = [0, 0, 0];
    let total = 0;
    for (let i = 0; i < this.count; i++) {
      if (!counts(this.state[i])) continue;
      total += this.mass[i];
      for (let k = 0; k < 3; k++) sum[k] += this.mass[i] * this.vel[3 * i + k];
    }
    return [sum[0] / total, sum[1] / total, sum[2] / total];
  }

  private computeForces(): void {
    const { pos, acc, mass, radius, alive, live, invR2 } = this;
    const g = G * this.gravity;
    let contact = false, fastest = 0;
    acc.fill(0);
    for (let p = 0, pair = 0; p < live; p++) {
      const i = alive[p], a = 3 * i;
      const px = pos[a], py = pos[a + 1], pz = pos[a + 2], mi = mass[i], ri = radius[i];
      let ax = acc[a], ay = acc[a + 1], az = acc[a + 2];
      for (let q = p + 1; q < live; q++) {
        const j = alive[q], b = 3 * j;
        const x = pos[b] - px, y = pos[b + 1] - py, z = pos[b + 2] - pz;
        const r2 = x * x + y * y + z * z;
        const touch = ri + radius[j];
        if (r2 <= touch * touch) contact = true;
        const inv2 = 1 / r2, inv3 = inv2 * Math.sqrt(inv2), mj = mass[j];
        invR2[pair++] = inv2;
        const orbit = (mi + mj) * inv3;
        if (orbit > fastest) fastest = orbit;
        const toI = g * mj * inv3, toJ = g * mi * inv3;
        ax += toI * x; ay += toI * y; az += toI * z;
        acc[b] -= toJ * x; acc[b + 1] -= toJ * y; acc[b + 2] -= toJ * z;
      }
      acc[a] = ax; acc[a + 1] = ay; acc[a + 2] = az;
    }
    this.contact = contact;
    this.orbitRate2 = g * fastest;
    this.next = 0;
    this.tideKnown = false;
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
        // An escaped body that takes in an active one stands in for it, so the system is never empty.
        if (state[gone] === 'active') state[keep] = 'active';
        state[gone] = 'merged';
        this.alive.copyWithin(this.alive.indexOf(gone), this.alive.indexOf(gone) + 1, this.live--);
        this.mergedInto[gone] = keep;
        this.events.push({ type: 'merge', survivor: keep, absorbed: gone });
        this.fine = false;
        this.computeForces();
        return;
      }
    }
    this.contact = false;
  }

  /**
   * A body has escaped once it is far out and too fast for the active bodies to pull back. Every body is
   * judged against the same set, taken before any state changes. The heaviest active body is the one the
   * others escape from, so it always stays.
   */
  private checkEscapes(): void {
    const { pos, vel, mass, state } = this;
    const anchor = this.heaviest();
    let total = 0;
    const p = [0, 0, 0], v = [0, 0, 0];
    for (let i = 0; i < this.count; i++) {
      if (state[i] !== 'active') continue;
      total += mass[i];
      for (let k = 0; k < 3; k++) {
        p[k] += mass[i] * pos[3 * i + k];
        v[k] += mass[i] * vel[3 * i + k];
      }
    }
    for (let i = 0; i < this.count; i++) {
      if (state[i] === 'merged' || i === anchor) continue;
      const own = state[i] === 'active' ? mass[i] : 0; // leave the body out of what it is compared with
      const others = total - own;
      let r2 = 0, v2 = 0;
      for (let k = 0; k < 3; k++) {
        r2 += (pos[3 * i + k] - (p[k] - own * pos[3 * i + k]) / others) ** 2;
        v2 += (vel[3 * i + k] - (v[k] - own * vel[3 * i + k]) / others) ** 2;
      }
      const r = Math.sqrt(r2);
      const unbound = v2 / 2 > (G * this.gravity * (others + mass[i])) / r;
      if (state[i] === 'active' && unbound && r > ESCAPE_DISTANCE) {
        state[i] = 'escaped';
        this.events.push({ type: 'escape', body: i });
      } else if (state[i] === 'escaped' && !unbound && r < RETURN_DISTANCE) {
        state[i] = 'active';
        this.events.push({ type: 'return', body: i });
      }
    }
    this.steerOrigin();
  }
}
