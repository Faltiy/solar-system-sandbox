import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { EXPERIMENTS } from '../src/data/experiments';
import { applySetup } from '../src/sim/setup';
import { Simulation, STEP } from '../src/sim/simulation';
import { DAYS_PER_YEAR } from '../src/sim/units';
import { index } from './helpers';

const PLANETS = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const OTHERS = PLANETS.slice(1);

/** An experiment in progress, with what happened so far. */
class Run {
  readonly sim = new Simulation(createSolarSystem());
  readonly log: string[] = [];
  constructor(readonly name: string) {
    const { setup } = EXPERIMENTS.find((e) => e.name === name)!;
    expect(applySetup(this.sim, setup)).toBe(true);
  }
  /** Run until a time in years, looking in on every hundredth of a year. */
  until(years: number, look: () => void = () => {}): this {
    while (this.sim.time < years - STEP / 2) {
      this.sim.run(20);
      for (const e of this.sim.events.splice(0)) {
        const name = (i: number) => this.sim.bodies[i].name;
        this.log.push(e.type === 'merge' ? `${name(e.absorbed)} into ${name(e.survivor)}` : `${name(e.body)} ${e.type}`);
      }
      look();
    }
    return this;
  }
  distance(a: string, b: string): number {
    return this.sim.distance(index(this.sim, a), index(this.sim, b));
  }
  place(name: string): number[] {
    const i = 3 * index(this.sim, name);
    return [...this.sim.pos.slice(i, i + 3)];
  }
  /** The time shown in the first ten seconds, in years. */
  get tenSeconds(): number {
    return (10 * EXPERIMENTS.find((e) => e.name === this.name)!.daysPerSecond) / DAYS_PER_YEAR;
  }
}

/** Total angle, in turns, that a body goes around another while the experiment runs to a time. */
function turns(run: Run, body: string, around: string, years: number): number {
  let total = 0, last: number | null = null;
  run.until(years, () => {
    const a = run.place(body), b = run.place(around);
    const angle = Math.atan2(a[1] - b[1], a[0] - b[0]);
    if (last !== null) total += Math.atan2(Math.sin(angle - last), Math.cos(angle - last));
    last = angle;
  });
  return total / (2 * Math.PI);
}

/** What each sentence promises. */
const PROMISES: Record<string, (run: Run) => void> = {
  'Jupiter becomes a star': (run) => {
    const start = run.place('Sun');
    run.until(3);
    expect(run.tenSeconds).toBeGreaterThan(3);
    expect(run.log).toEqual(['Earth into Sun']);
    expect(Math.hypot(...run.place('Sun').map((x, k) => x - start[k]))).toBeGreaterThan(1);
    expect(turns(new Run(run.name), 'Sun', 'Jupiter', 30)).toBeGreaterThan(2);
  },
  'The Sun fades': (run) => {
    run.until(run.tenSeconds);
    expect(run.log[0]).toBe('Mercury escape');
    run.until(60);
    expect([...run.log].sort()).toEqual(PLANETS.map((p) => `${p} escape`).sort());
  },
  'No gravity': (run) => {
    const start = PLANETS.map((p) => run.place(p));
    run.until(run.tenSeconds / 2);
    const middle = PLANETS.map((p) => run.place(p));
    run.until(2 * run.sim.time);
    PLANETS.forEach((p, i) => run.place(p).forEach((x, k) => expect(x).toBeCloseTo(2 * middle[i][k] - start[i][k], 8)));
    expect(run.distance('Sun', 'Mercury')).toBeGreaterThan(10);
    run.until(60);
    expect(run.log).toHaveLength(PLANETS.length);
  },
  'A monster Sun': (run) => {
    run.until(2 / 12);
    expect(run.tenSeconds).toBeGreaterThan(0.15);
    expect([...run.log].sort()).toEqual(['Earth into Sun', 'Mars into Sun', 'Mercury into Sun', 'Venus into Sun']);
  },
  'Just under half gravity': (run) => {
    run.until(run.tenSeconds);
    for (const p of ['Venus', 'Earth', 'Mars']) expect(run.distance('Sun', p), p).toBeGreaterThan(4);
    expect(turns(run, 'Mercury', 'Sun', 100)).toBeGreaterThan(10);
    expect([...run.log].sort()).toEqual(OTHERS.map((p) => `${p} escape`).sort());
    expect(run.distance('Sun', 'Mercury')).toBeLessThan(4);
  },
  'Five times gravity': (run) => {
    for (const [p, close, far] of [['Mercury', 0.1, 0.4], ['Venus', 0.15, 0.65], ['Earth', 0.2, 0.9], ['Mars', 0.3, 1.2]] as const) {
      let nearest = Infinity, back = 0;
      const own = new Run(run.name);
      own.until(own.tenSeconds, () => {
        const d = own.distance('Sun', p);
        nearest = Math.min(nearest, d);
        if (nearest < close) back = Math.max(back, d);
      });
      expect(nearest, p).toBeLessThan(close);
      expect(back, p).toBeGreaterThan(far);
    }
    run.until(60);
    expect(run.log).toEqual([]);
  },
  'The Sun orbits Jupiter': (run) => {
    expect(turns(run, 'Sun', 'Jupiter', run.tenSeconds)).toBeGreaterThan(0.75);
    for (const p of ['Mercury', 'Venus', 'Earth']) expect(run.distance('Jupiter', p), p).toBeGreaterThan(40);
    let farthest = 0;
    run.until(60, () => { farthest = Math.max(farthest, run.distance('Sun', 'Jupiter')); });
    expect(farthest).toBeLessThan(7);
    for (const p of ['Mercury', 'Venus', 'Earth']) expect(run.log).toContain(`${p} escape`);
  },
  'The Sun wobbles': (run) => {
    let low = Infinity, high = -Infinity;
    const farthest = { Mercury: 0, Venus: 0, Earth: 0, Mars: 0 };
    run.until(run.tenSeconds, () => {
      const x = run.place('Sun')[0] - run.sim.origin[0];
      low = Math.min(low, x);
      high = Math.max(high, x);
    });
    expect(high - low).toBeGreaterThan(0.35); // about as wide as Mercury's orbit is far
    expect(high - low).toBeLessThan(0.7);
    run.until(60, () => {
      for (const p of Object.keys(farthest) as (keyof typeof farthest)[]) farthest[p] = Math.max(farthest[p], run.distance('Sun', p));
    });
    expect(farthest.Mercury).toBeLessThan(0.5);
    expect(farthest.Venus).toBeLessThan(0.8);
    expect(farthest.Earth).toBeLessThan(1.1);
    expect(farthest.Mars).toBeLessThan(1.8);
    expect(run.log).toEqual([]);
  },
};

test('there are at least eight experiments, all different and all checked', () => {
  expect(EXPERIMENTS.length).toBeGreaterThanOrEqual(8);
  expect(new Set(EXPERIMENTS.map((e) => JSON.stringify(e.setup))).size).toBe(EXPERIMENTS.length);
  expect(Object.keys(PROMISES).sort()).toEqual(EXPERIMENTS.map((e) => e.name).sort());
});

for (const { name, watch } of EXPERIMENTS) {
  test(`${name}: ${watch}`, () => PROMISES[name](new Run(name)));

  test(`${name} does not flood the page with messages`, () => {
    // At most one message per planet, even over a long run.
    const { log } = new Run(name).until(100);
    expect(log.length, log.join(', ')).toBeLessThanOrEqual(PLANETS.length);
  });
}
