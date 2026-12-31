import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { Simulation } from '../src/sim/simulation';
import { Trail } from '../src/sim/trail';

/** The x of every point the line is drawn through, from a buffer. */
const xs = (trail: Trail, data = trail.data) => Array.from({ length: trail.length + 1 }, (_, i) => data[3 * (trail.first + i)]);

test('points come out oldest first and end at the head, and memory stays fixed when full', () => {
  const trail = new Trail(4, 1);
  for (let i = 0; i < 10; i++) trail.offer(i, 0, 0);
  trail.setHead(9.5, 0, 0);
  expect(trail.length).toBe(4);
  expect(xs(trail)).toEqual([6, 7, 8, 9, 9.5]);
  trail.clear();
  expect(trail.length).toBe(0);
});

test('uploading only the reported changes keeps a copy complete', () => {
  const trail = new Trail(7, 1);
  const copy = new Float32Array(trail.data.length);
  let x = 0;
  for (let frame = 0; frame < 200; frame++) {
    for (let i = 0; i < (frame * 5) % 12; i++) trail.offer(++x, 0, 0);
    trail.setHead(x + 0.5, 0, 0);
    trail.takeChanges((start, count) => copy.set(trail.data.subarray(start, start + count), start));
    expect(xs(trail, copy)).toEqual(xs(trail));
  }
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
