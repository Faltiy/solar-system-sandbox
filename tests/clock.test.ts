import { expect, test } from 'vitest';
import { Clock, MAX_DAYS_PER_SECOND } from '../src/sim/clock';
import { createSolarSystem } from '../src/data/bodies';
import { STEP, Simulation } from '../src/sim/simulation';
import { DAYS_PER_YEAR } from '../src/sim/units';
import { circular } from './helpers';

/** A clock whose computer is fast enough to run every step, unless `now` says otherwise. */
function makeClock(daysPerSecond: number, now = () => 0) {
  const sim = new Simulation(circular());
  const clock = new Clock(sim, now);
  clock.daysPerSecond = daysPerSecond;
  const run = (seconds: number, fps: number) => {
    for (let i = 0; i < Math.round(seconds * fps); i++) clock.tick(1 / fps, () => {});
  };
  return { sim, clock, run };
}

/** Every look at the time is past the deadline, so each frame runs only a few steps. */
function overloaded() {
  let ms = 0;
  return makeClock(MAX_DAYS_PER_SECOND, () => (ms += 100));
}

test.each([20, 30, 60, 144])('at %i frames a second, no slowdown is reported', (fps) => {
  const { clock, run } = makeClock(DAYS_PER_YEAR);
  for (let i = 0; i < 5 * fps; i++) {
    run(1 / fps, fps);
    expect(clock.actual).toBeNull();
  }
});

test.each([5, 8])('at %i frames a second, the reported speed is the real one', (fps) => {
  const { sim, clock, run } = makeClock(DAYS_PER_YEAR);
  run(5, fps);
  const real = (sim.time * DAYS_PER_YEAR) / 5;
  expect(real).toBeLessThan(0.85 * DAYS_PER_YEAR);
  expect(clock.actual! / real).toBeCloseTo(1, 1);
});

test('when the steps take too long, the reported speed is the real one', () => {
  const { sim, clock, run } = overloaded();
  run(5, 30);
  const real = (sim.time * DAYS_PER_YEAR) / 5;
  expect(real).toBeLessThan(0.5 * MAX_DAYS_PER_SECOND);
  expect(clock.actual! / real).toBeCloseTo(1, 1);
});

test('the reported speed changes at most once a second', () => {
  const { clock, run } = overloaded();
  let changes = 0, last = clock.actual;
  for (let i = 0; i < 300; i++) {
    run(1 / 30, 30);
    if (clock.actual !== last) changes++;
    last = clock.actual;
  }
  expect(changes).toBeLessThanOrEqual(10);
});

test.each([0.5, 0.9, 5, 3600])('after a gap of %d seconds, any slowdown note is gone within a second', (gap) => {
  const { clock, run } = makeClock(DAYS_PER_YEAR);
  run(0.5, 60);
  clock.tick(gap, () => {});
  let shown = 0;
  for (let i = 0; i < 180; i++) {
    run(1 / 60, 60);
    if (clock.actual !== null) shown++;
  }
  expect(shown / 60).toBeLessThanOrEqual(1.02); // up to one frame of rounding
});

test('one very long frame does not hide that time is slowed', () => {
  const { clock, run } = overloaded();
  run(2, 30);
  clock.tick(1.1, () => {});
  expect(clock.actual).not.toBeNull();
});

test('a slowdown from before the tab was hidden is gone within a second of coming back', () => {
  const { clock, run } = makeClock(DAYS_PER_YEAR);
  run(2, 5);
  expect(clock.actual).not.toBeNull();
  clock.tick(3600, () => {});
  run(1.02, 60);
  expect(clock.actual).toBeNull();
});

test('pausing, resetting or choosing another speed stops reporting that time is slowed', () => {
  const changes: ((clock: Clock) => void)[] = [
    (clock) => { clock.paused = true; clock.tick(0.1, () => {}); },
    (clock) => clock.reset(),
    (clock) => { clock.daysPerSecond = 20; },
  ];
  for (const change of changes) {
    const { clock, run } = overloaded();
    run(2, 30);
    expect(clock.actual).not.toBeNull();
    change(clock);
    expect(clock.actual).toBeNull();
  }
});

for (const [gravity, sun] of [[1, 1], [3, 1], [5, 1], [1, 4], [1, 10]]) {
  for (const daysPerSecond of [1, 5, 20]) {
    test(`moves forward in every frame: gravity ${gravity}, Sun ${sun}, ${daysPerSecond} days per second`, () => {
      const sim = new Simulation(createSolarSystem());
      sim.setGravity(gravity);
      sim.setMass(0, sim.mass[0] * sun);
      const clock = new Clock(sim, () => 0);
      clock.daysPerSecond = daysPerSecond;
      const perFrame = daysPerSecond / 60 / 365.25;
      let drawn = 0;
      for (let i = 0; i < 600; i++) {
        clock.tick(1 / 60, () => {});
        const now = sim.time + clock.sinceSubstep;
        expect(now - drawn).toBeCloseTo(perFrame, 12); // the same amount each time, so motion is even
        // Drawing ahead is only accurate within the next substep.
        expect(clock.sinceSubstep).toBeLessThan(sim.nextSubstep * STEP);
        drawn = now;
      }
    });
  }
}

test('the drawn time never goes back when the computer cannot keep up or settings change', () => {
  const sim = new Simulation(createSolarSystem());
  let ms = 0;
  const clock = new Clock(sim, () => (ms += 5)); // out of time at the second look, after 64 substeps
  let drawn = 0;
  let slowed = 0;
  for (let i = 0; i < 600; i++) {
    clock.daysPerSecond = i % 100 < 50 ? 1 : MAX_DAYS_PER_SECOND;
    if (i % 30 === 0) sim.setGravity(i % 60 === 0 ? 5 : 0.5);
    if (i % 70 === 0) sim.setMass(0, i % 140 === 0 ? 1000 : 1);
    clock.paused = i % 90 > 80;
    clock.tick(1 / 60, () => {});
    const now = sim.time + clock.sinceSubstep;
    if (!clock.paused && now - drawn < (0.9 * clock.daysPerSecond) / 60 / DAYS_PER_YEAR) slowed++;
    if (clock.paused) expect(now).toBe(drawn);
    else expect(now).toBeGreaterThan(drawn);
    drawn = now;
  }
  expect(slowed).toBeGreaterThan(0);
});
