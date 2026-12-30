import { expect, test } from 'vitest';
import { Clock, MAX_DAYS_PER_SECOND } from '../src/sim/clock';
import { createSolarSystem } from '../src/data/bodies';
import { STEP, Simulation } from '../src/sim/simulation';
import { circular } from './helpers';

test('pausing while behind stops reporting that time is slowed', () => {
  let ms = 0;
  const clock = new Clock(new Simulation(circular()), () => (ms += 100)); // every look at the time is past the deadline
  clock.daysPerSecond = MAX_DAYS_PER_SECOND;
  clock.tick(0.1, () => {});
  expect(clock.behind).toBe(true);
  clock.paused = true;
  clock.tick(0.1, () => {});
  expect(clock.behind).toBe(false);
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
    if (clock.behind) slowed++;
    const now = sim.time + clock.sinceSubstep;
    if (clock.paused) expect(now).toBe(drawn);
    else expect(now).toBeGreaterThan(drawn);
    drawn = now;
  }
  expect(slowed).toBeGreaterThan(0);
});
