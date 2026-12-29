import { expect, test } from 'vitest';
import { Clock, MAX_DAYS_PER_SECOND } from '../src/sim/clock';
import { Simulation } from '../src/sim/simulation';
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
