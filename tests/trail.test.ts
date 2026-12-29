import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { Simulation } from '../src/sim/simulation';
import { Trail } from '../src/sim/trail';

test('points come out oldest first, and memory stays fixed when full', () => {
  const trail = new Trail(4, 1);
  for (let i = 0; i < 10; i++) trail.offer(i, 0, 0);
  expect(trail.length).toBe(4);
  const out = new Float32Array(15);
  expect(trail.copyTo(out, 12)).toBe(0);
  expect([0, 3, 6, 9].map((k) => out[k])).toEqual([6, 7, 8, 9]);
  trail.clear();
  expect(trail.length).toBe(0);
});

test('an inner planet trail holds more than one full orbit', () => {
  const sim = new Simulation(createSolarSystem());
  const trail = new Trail(1500, 50);
  let steps = 0;
  while (trail.length < trail.capacity) {
    sim.run(1);
    steps++;
    trail.offer(sim.pos[12], sim.pos[13], sim.pos[14]); // Mars, the longest inner orbit
  }
  expect(steps * 0.0005).toBeGreaterThan(1.88);
});
