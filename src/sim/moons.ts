import type { MoonData, MoonSystem } from '../data/moons';
import { pole, SPIN } from '../data/spin';
import { solveKepler, type Vec3 } from './elements';
import type { Simulation } from './simulation';
import { DAYS_PER_YEAR, G, KM_PER_AU, KM_S_PER_AU_YEAR, SUN_GM } from './units';

const LONGEST_STEP = 0.0005; // years
// A step covers at most this fraction of the time in which any pair's geometry changes.
const FINE = 0.05;
// The same fourth-order method as in simulation.ts, from Omelyan, Mryglod and Folk (2002).
const XI = 0.1644986515575760;
const LAMBDA = -0.02094333910398989;
const CHI = 1.235692651138917;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Turn `v` around the unit vector `axis`. */
function turn(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle), s = Math.sin(angle);
  return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)));
}

/** A direction in the sky, in degrees of right ascension and declination, as an ecliptic unit vector. */
export const eclipticPole = ([poleRa, poleDec]: [number, number]): Vec3 => pole({ poleRa, poleDec });

/** The axis the planet turns counterclockwise around. Its moons mostly go around the same way. */
export function spinAxis({ planet }: MoonSystem): Vec3 {
  const spin = SPIN[planet];
  return scale(pole(spin), Math.sign(spin.rate));
}

/**
 * Where a moon really is on a date, in AU and AU per year from its planet's center. Its ellipse on
 * 1 January 2000 is moved on by the mean orbit time, while the orbit itself slowly swings around.
 */
export function moonState(system: MoonSystem, moon: MoonData, years: number): { position: Vec3; velocity: Vec3 } {
  const r0 = scale(moon.position, 1 / KM_PER_AU), v0 = scale(moon.velocity, 1 / KM_S_PER_AU_YEAR);
  const mu = (G * (system.gm + moon.gm)) / SUN_GM;
  const r = Math.hypot(...r0);
  const h = cross(r0, v0), normal = scale(h, 1 / Math.hypot(...h));
  const a = 1 / (2 / r - dot(v0, v0) / mu);
  const toPericenter = add(scale(cross(v0, h), 1 / mu), scale(r0, -1 / r));
  const e = Math.hypot(...toPericenter);
  const p = scale(toPericenter, 1 / e), q = cross(normal, p);
  const b = a * Math.sqrt(1 - e * e);
  const E0 = Math.atan2(dot(r0, q) / b, dot(r0, p) / a + e);

  const swing = moon.laplace ? eclipticPole(moon.laplace) : system.laplace ? [0, 0, 1] as Vec3 : eclipticPole(system.pole);
  const perYear = (period: number) => (period === 0 ? 0 : (2 * Math.PI) / period);
  // An orbit's tilt swings against the moon's own direction.
  const node = -Math.sign(dot(normal, swing)) * perYear(moon.node);
  const apsis = perYear(moon.apsis) - (moon.apsis === 0 ? 0 : perYear(moon.node));
  const M = E0 - e * Math.sin(E0) + (((2 * Math.PI * DAYS_PER_YEAR) / moon.period - apsis) * years) % (2 * Math.PI);
  const E = solveKepler(M, e);
  const rate = Math.sqrt(mu / a ** 3) / (1 - e * Math.cos(E));
  const place = (x: number, y: number) =>
    turn(turn(add(scale(p, x), scale(q, y)), normal, apsis * years - node * dot(normal, swing) * years), swing, node * years);
  return {
    position: place(a * (Math.cos(E) - e), b * Math.sin(E)),
    velocity: place(-a * Math.sin(E) * rate, b * Math.cos(E) * rate),
  };
}

export type MoonEvent = { type: 'merge'; survivor: number; absorbed: number } | { type: 'escape' | 'return'; body: number };

/**
 * One planet and its moons, falling freely around the Sun together. Body 0 is the planet. Every body pulls
 * on every other, the planet's flattening is included, and the Sun's pull is what is left of it after the
 * shared fall. It reads the main simulation through `follow` and never changes it.
 */
export class MoonSimulation {
  readonly count: number;
  readonly pos: Float64Array;
  readonly vel: Float64Array;
  readonly acc: Float64Array;
  /** Solar masses. */
  readonly mass: Float64Array;
  readonly realMass: Float64Array;
  readonly radius: Float64Array;
  readonly state: ('active' | 'escaped' | 'merged')[] = [];
  readonly mergedInto: number[] = [];
  /** Events since the caller last emptied this list. */
  readonly events: MoonEvent[] = [];
  gravity = 1;
  /** Years since 1 January 2000. */
  time = 0;
  /** Whether anything differs from the real system, so that the real orbit times no longer hold. */
  changed = false;
  private readonly sun = { mass: 0, time: 0, position: [0, 0, 0] as Vec3, velocity: [0, 0, 0] as Vec3 };
  private readonly pole: Vec3;
  /** Mass the planet took in from moons that hit it. */
  private absorbed = 0;
  private planetMultiple = 1;
  private readonly far: number;
  private step = LONGEST_STEP;
  private rate2 = 0;
  private contact = false;

  constructor(readonly system: MoonSystem, years = 0) {
    const n = (this.count = system.moons.length + 1);
    this.pos = new Float64Array(3 * n);
    this.vel = new Float64Array(3 * n);
    this.acc = new Float64Array(3 * n);
    this.realMass = Float64Array.from([system, ...system.moons], (b) => b.gm / SUN_GM);
    this.mass = new Float64Array(n);
    this.radius = new Float64Array(n);
    this.pole = eclipticPole(system.pole);
    this.far = 3 * Math.max(...system.moons.map((m) => Math.hypot(...m.position))) / KM_PER_AU;
    this.start(years);
  }

  /** Remember everything that changes. The function returned puts it back. */
  save(): () => void {
    const arrays = [this.pos, this.vel, this.acc, this.mass, this.radius], copies = arrays.map((a) => a.slice());
    const { gravity, time, changed, absorbed, planetMultiple, step, rate2, contact } = this;
    const state = [...this.state], mergedInto = [...this.mergedInto];
    const sun = structuredClone(this.sun);
    return () => {
      arrays.forEach((a, k) => a.set(copies[k]));
      Object.assign(this, { gravity, time, changed, absorbed, planetMultiple, step, rate2, contact });
      Object.assign(this.state, state);
      Object.assign(this.mergedInto, mergedInto);
      Object.assign(this.sun, structuredClone(sun));
      this.events.length = 0;
    };
  }

  /** Put every moon on its real orbit for a date. */
  start(years: number): void {
    this.time = years;
    this.mass.set(this.realMass);
    this.radius.fill(0);
    this.pos.fill(0);
    this.vel.fill(0);
    this.system.moons.forEach((moon, k) => {
      const { position, velocity } = moonState(this.system, moon, years);
      this.pos.set(position, 3 * k + 3);
      this.vel.set(velocity, 3 * k + 3);
      this.radius[k + 1] = moon.radiusKm / KM_PER_AU;
    });
    for (let i = 0; i < this.count; i++) {
      this.state[i] = 'active';
      this.mergedInto[i] = -1;
    }
    this.gravity = this.planetMultiple = 1;
    this.absorbed = this.sun.mass = 0;
    this.events.length = 0;
    this.changed = false;
    this.settingsChanged();
  }

  setMass(i: number, mass: number): void {
    if (i === 0 || this.state[i] === 'merged' || !(mass > 0 && mass < Infinity) || mass === this.mass[i]) return;
    this.mass[i] = mass;
    this.changed = true;
    this.settingsChanged();
  }

  /** Set the planet's mass as a multiple of its real one, its radius in AU, and the strength of gravity. */
  setPlanet(multiple: number, radius: number, gravity: number): void {
    this.radius[0] = radius;
    if (multiple === this.planetMultiple && gravity === this.gravity) return;
    this.planetMultiple = multiple;
    this.mass[0] = multiple * this.realMass[0] + this.absorbed;
    this.gravity = gravity;
    this.changed = true;
    this.settingsChanged();
  }

  /** Take over gravity, the planet's mass and the Sun's place from the main simulation, `ahead` years past its last substep. */
  follow(sim: Simulation, planet: number, ahead: number): void {
    const { sun } = this;
    let from = 0; // whatever took the Sun in stands in for it
    while (sim.state[from] === 'merged') from = sim.mergedInto[from];
    if (!sim.present(from)) from = planet; // taken away, so nothing pulls from there
    sun.mass = from === planet ? 0 : sim.mass[from];
    sun.time = sim.time + ahead;
    for (let k = 0; k < 3; k++) {
      const a = 3 * from + k, b = 3 * planet + k;
      sun.velocity[k] = sim.vel[a] - sim.vel[b];
      sun.position[k] = sim.pos[a] - sim.pos[b] + ahead * sun.velocity[k];
    }
    this.setPlanet(sim.mass[planet] / sim.bodies[planet].mass, sim.radius[planet], sim.gravity);
  }

  /** Run up to a time, except for a last bit shorter than one step. Returns false if `keepGoing` ended it early. */
  advance(to: number, keepGoing: () => boolean = () => true): boolean {
    for (let i = 1; ; i++) {
      this.chooseStep();
      if (this.time + this.step > to) return true;
      this.substep(this.step);
      if (i % 64 === 0 && !keepGoing()) return false;
    }
  }

  onStep: () => void = () => {};

  /** Position of body `i` from the planet, `ahead` years after the last step. Axis 0 to 2. */
  fromPlanet(i: number, k: number, ahead = 0): number {
    const { pos, vel, acc } = this, a = 3 * i + k;
    return pos[a] - pos[k] + ahead * (vel[a] - vel[k] + 0.5 * ahead * (acc[a] - acc[k]));
  }

  distance(i: number, j = 0): number {
    const { pos } = this, a = 3 * i, b = 3 * j;
    return Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]);
  }

  /** Speed relative to the planet, in AU per year. */
  speed(i: number): number {
    const { vel } = this, a = 3 * i;
    return Math.hypot(vel[a] - vel[0], vel[a + 1] - vel[1], vel[a + 2] - vel[2]);
  }

  /** Days moon `i` takes to go around, or Infinity if it isn't held. */
  period(i: number): number {
    if (!this.changed) return this.system.moons[i - 1].period;
    const mu = G * this.gravity * (this.mass[0] + this.mass[i]);
    const a = 1 / (2 / this.distance(i) - this.speed(i) ** 2 / mu);
    return a > 0 && a < Infinity ? 2 * Math.PI * Math.sqrt(a ** 3 / mu) * DAYS_PER_YEAR : Infinity;
  }

  /** Energy of the planet and moons, leaving out the Sun. */
  energy(): number {
    const { mass, vel, pos, pole, state, count: n } = this;
    const g = G * this.gravity;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      if (state[i] === 'merged') continue;
      sum += 0.5 * mass[i] * (vel[3 * i] ** 2 + vel[3 * i + 1] ** 2 + vel[3 * i + 2] ** 2);
      for (let j = i + 1; j < n; j++) {
        if (state[j] === 'merged') continue;
        const r = this.distance(i, j);
        let shape = 1;
        if (i === 0) {
          const z = [0, 1, 2].reduce((s, k) => s + (pos[3 * j + k] - pos[k]) * pole[k], 0) / r;
          shape -= (this.flattening / 3) * (3 * z * z - 1) / (r * r);
        }
        sum -= (g * mass[i] * mass[j] * shape) / r;
      }
    }
    return sum;
  }

  private get flattening(): number {
    return 1.5 * this.system.j2 * (this.system.equatorKm / KM_PER_AU) ** 2;
  }

  /** Keep the center of mass at rest at the origin, so the Sun's pull is measured from the right place. */
  private settingsChanged(): void {
    const { mass, state, count: n } = this;
    for (const a of [this.pos, this.vel]) {
      for (let k = 0; k < 3; k++) {
        let sum = 0, total = 0;
        for (let i = 0; i < n; i++) if (state[i] === 'active') { sum += mass[i] * a[3 * i + k]; total += mass[i]; }
        for (let i = 0; i < n; i++) a[3 * i + k] -= sum / total;
      }
    }
    this.step = LONGEST_STEP;
    this.computeForces();
  }

  /** Halve the step while it is too long, and double it once it is far too short. */
  private chooseStep(): void {
    const { vel, count: n } = this;
    let rate2 = this.rate2;
    for (let i = 1; i < n; i++) {
      if (this.state[i] === 'merged') continue;
      const v = Math.hypot(vel[3 * i] - vel[0], vel[3 * i + 1] - vel[1], vel[3 * i + 2] - vel[2]);
      rate2 = Math.max(rate2, (v / this.distance(i)) ** 2);
    }
    const rate = Math.sqrt(rate2);
    while (this.step * rate > FINE) this.step /= 2;
    if (this.step < LONGEST_STEP && this.step * rate < FINE / 4) this.step *= 2;
  }

  private substep(dt: number): void {
    const drift = (0.5 - LAMBDA) * dt;
    this.kick(XI * dt);
    this.drift(drift);
    this.kick(CHI * dt);
    this.drift(LAMBDA * dt);
    this.kick((1 - 2 * (CHI + XI)) * dt);
    this.drift(LAMBDA * dt);
    this.kick(CHI * dt);
    this.drift(drift);
    this.kick(XI * dt);
    while (this.contact) this.mergeTouching();
    this.checkEscapes();
    this.onStep();
  }

  private kick(dt: number): void {
    const { vel, acc } = this;
    for (let k = 0; k < vel.length; k++) vel[k] += dt * acc[k];
  }

  private drift(dt: number): void {
    const { pos, vel } = this;
    for (let k = 0; k < pos.length; k++) pos[k] += dt * vel[k];
    this.time += dt;
    this.computeForces();
  }

  private computeForces(): void {
    const { pos, acc, mass, radius, state, pole, sun, count: n } = this;
    const g = G * this.gravity;
    acc.fill(0);
    let fastest = 0;
    this.contact = false;
    for (let i = 0; i < n; i++) {
      if (state[i] === 'merged') continue;
      const a = 3 * i;
      for (let j = i + 1; j < n; j++) {
        if (state[j] === 'merged') continue;
        const b = 3 * j;
        const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2];
        const r2 = x * x + y * y + z * z, inv3 = 1 / (r2 * Math.sqrt(r2));
        if (r2 <= (radius[i] + radius[j]) ** 2) this.contact = true;
        fastest = Math.max(fastest, (mass[i] + mass[j]) * inv3);
        let along = g * inv3, poleward = 0;
        if (i === 0) {
          const up = x * pole[0] + y * pole[1] + z * pole[2];
          const f = (along * this.flattening) / r2;
          along += f * (1 - (5 * up * up) / r2);
          poleward = 2 * f * up;
        }
        for (let k = 0; k < 3; k++) {
          const pull = along * (k === 0 ? x : k === 1 ? y : z) + poleward * pole[k];
          acc[a + k] += mass[j] * pull;
          acc[b + k] -= mass[i] * pull;
        }
      }
    }
    this.rate2 = g * fastest;
    if (sun.mass === 0) return;
    const late = this.time - sun.time;
    const sx = sun.position[0] + late * sun.velocity[0], sy = sun.position[1] + late * sun.velocity[1], sz = sun.position[2] + late * sun.velocity[2];
    const shared = 1 / Math.hypot(sx, sy, sz) ** 3;
    for (let i = 0; i < n; i++) {
      if (state[i] === 'merged') continue;
      const a = 3 * i;
      const x = sx - pos[a], y = sy - pos[a + 1], z = sz - pos[a + 2];
      const own = 1 / Math.hypot(x, y, z) ** 3;
      acc[a] += g * sun.mass * (x * own - sx * shared);
      acc[a + 1] += g * sun.mass * (y * own - sy * shared);
      acc[a + 2] += g * sun.mass * (z * own - sz * shared);
    }
  }

  /** Merge the first touching pair, keeping mass and momentum. The planet always survives, then the heavier moon. */
  private mergeTouching(): void {
    const { pos, vel, mass, radius, state, count: n } = this;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (state[i] === 'merged' || state[j] === 'merged' || this.distance(i, j) > radius[i] + radius[j]) continue;
        const [keep, gone] = i === 0 || mass[i] >= mass[j] ? [i, j] : [j, i];
        const total = mass[i] + mass[j];
        for (const a of [pos, vel]) {
          for (let k = 0; k < 3; k++) a[3 * keep + k] = (mass[keep] * a[3 * keep + k] + mass[gone] * a[3 * gone + k]) / total;
        }
        if (keep === 0) this.absorbed += mass[gone];
        else radius[keep] = Math.cbrt(radius[i] ** 3 + radius[j] ** 3);
        mass[keep] = total;
        if (state[gone] === 'active') state[keep] = 'active';
        state[gone] = 'merged';
        this.mergedInto[gone] = keep;
        this.changed = true;
        this.events.push({ type: 'merge', survivor: keep, absorbed: gone });
        this.settingsChanged();
        return;
      }
    }
    this.contact = false;
  }

  /**
   * A moon has got away once it is too fast for its planet to pull back and three times as far out as the
   * outermost moon belongs, or where the Sun's pull wins, whichever is closer.
   */
  private checkEscapes(): void {
    const { state, mass, sun } = this;
    const limit = sun.mass > 0
      ? Math.min(this.far, Math.hypot(...sun.position) * Math.cbrt(mass[0] / (3 * sun.mass)))
      : this.far;
    for (let i = 1; i < this.count; i++) {
      if (state[i] === 'merged') continue;
      const r = this.distance(i);
      const free = this.speed(i) ** 2 / 2 >= (G * this.gravity * (mass[0] + mass[i])) / r;
      if (state[i] === 'active' && free && r > limit) {
        state[i] = 'escaped';
        this.events.push({ type: 'escape', body: i });
      } else if (state[i] === 'escaped' && !free && r < 0.7 * limit) {
        state[i] = 'active';
        this.events.push({ type: 'return', body: i });
      }
    }
  }
}
