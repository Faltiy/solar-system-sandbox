import { expect, test } from 'vitest';
import { Clock, MAX_DAYS_PER_SECOND } from '../src/sim/clock';
import { Simulation } from '../src/sim/simulation';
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
