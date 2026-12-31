import { describe, expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { Prediction } from '../src/sim/predict';
import { Simulation, STEP } from '../src/sim/simulation';
import { G } from '../src/sim/units';
import { body, circular, index, snapshot } from './helpers';

const place = (sim: Simulation, i: number) => [0, 1, 2].map((k) => sim.pos[3 * i + k] - sim.origin[k]);
const end = (path: Prediction) => [0, 1, 2].map((k) => path.place(k));
/** The points of a path after its start, as text so they can be looked up. */
function written(path: Prediction): string[] {
  const places = new Float32Array(3 * path.room), lengths = new Float32Array(path.room);
  const n = path.write(0, 0, 0, places, lengths, 1);
  return Array.from({ length: n - 1 }, (_, i) => places.slice(3 * i + 3, 3 * i + 6).join());
}
const key = (sim: Simulation, i: number) => new Float32Array(place(sim, i)).join();

test.each([['the real system', 1, 1], ['a heavy Jupiter and strong gravity', 1000, 2]])('the path is exactly what the simulation then does: %s', (_, jupiter, gravity) => {
  const sim = new Simulation(createSolarSystem());
  sim.run(777);
  sim.setMass(5, sim.mass[5] * jupiter);
  sim.setGravity(gravity);
  sim.substep();
  const earth = index(sim, 'Earth');
  const path = new Prediction(sim, earth, { years: 3 });
  path.run(Infinity);
  expect(path.end).not.toBeNull();
  const visited = new Set<string>();
  while (sim.time < path.time) {
    sim.substep();
    visited.add(key(sim, earth));
  }
  expect(sim.time).toBe(path.time);
  expect(place(sim, earth)).toEqual(end(path));
  const points = written(path);
  expect(points.length).toBeGreaterThan(20);
  for (const point of points) expect(visited).toContain(point);
});

test('predicting changes nothing in the running simulation', () => {
  const sim = new Simulation(createSolarSystem());
  sim.setGravity(3);
  sim.run(100);
  const before = structuredClone({ ...sim, bodies: sim.bodies });
  new Prediction(sim, 1).run(Infinity);
  expect({ ...sim }).toEqual(before);
  expect(snapshot(sim).time).toBe(100 * STEP);
});

test('it works in slices of the time given, and can be cancelled', () => {
  const sim = new Simulation(createSolarSystem());
  const whole = new Prediction(sim, 8);
  whole.run(Infinity);
  expect(whole.end).toBe('orbit');
  expect(whole.time).toBeGreaterThan(160);
  expect(whole.time).toBeLessThan(170);

  let clock = 0;
  const path = new Prediction(sim, 8);
  let slices = 1;
  while (!path.run(10, () => clock++)) slices++;
  expect(slices).toBeGreaterThan(100);
  expect(end(path)).toEqual(end(whole));
  expect(written(path)).toEqual(written(whole));

  const stopped = new Prediction(sim, 8);
  expect(stopped.run(10, () => clock++)).toBe(false);
  const reached = stopped.time;
  stopped.cancel();
  expect(stopped.run(Infinity)).toBe(true);
  expect(stopped.time).toBe(reached);
  expect(stopped.end).toBeNull();
});

describe('why it stops', () => {
  test('one orbit', () => {
    const path = new Prediction(new Simulation(circular()), 1);
    path.run(Infinity);
    expect(path.end).toBe('orbit');
    expect(path.time).toBeCloseTo(1, 2);
  });

  test('a collision, for the body that is absorbed and the one that is not', () => {
    const bodies = () => [body('Star', 1, 0.00465, [0, 0, 0]), body('Faller', 1e-9, 1e-5, [1, 0, 0])];
    for (const [i, other] of [[1, 0], [0, 1]]) {
      const sim = new Simulation(bodies());
      const path = new Prediction(sim, i);
      path.run(Infinity);
      expect([path.end, path.hit]).toEqual(['collision', other]);
      expect(path.time).toBeCloseTo(0.177, 2); // free fall takes 1 / (4 sqrt 2) years
      while (sim.events.length === 0) sim.substep();
      expect(sim.time).toBe(path.time);
      expect(place(sim, i)).toEqual(end(path));
    }
  });

  test('an escape', () => {
    const path = new Prediction(new Simulation([body('Star', 1, 0.00465, [0, 0, 0]), body('Runaway', 1e-9, 1e-5, [1, 0, 0], [0, 2 * Math.sqrt(G), 0])]), 1);
    path.run(Infinity);
    expect(path.end).toBe('escape');
  });

  test('the time limit', () => {
    const path = new Prediction(new Simulation(createSolarSystem()), 8, { years: 2 });
    path.run(Infinity);
    expect(path.end).toBe('limit');
    expect(path.time).toBeCloseTo(2, 9);
  });
});

test('the number of points is limited, whatever the length', () => {
  const path = new Prediction(new Simulation(createSolarSystem()), 0, { points: 40 }); // the Sun's path is all loops
  path.run(Infinity);
  expect(written(path).length).toBeLessThanOrEqual(41);
  expect(written(path).length).toBeGreaterThan(10);
});

test('it stays one orbit ahead as time passes, without starting again', () => {
  const sim = new Simulation(createSolarSystem());
  const path = new Prediction(sim, 1);
  path.run(Infinity);
  const year = path.time;
  for (let frame = 0; frame < 500; frame++) {
    sim.run(333);
    path.follow(sim.steps);
    path.run(Infinity);
    expect(Math.abs(path.time - sim.time - year)).toBeLessThan(0.02 * year);
    expect(written(path).length).toBeLessThan(path.room);
  }
  sim.run(Math.round((path.time - sim.time) / STEP));
  expect(place(sim, 1)).toEqual(end(path));
});

test('every change to the simulation is counted, and running it is not', () => {
  const sim = new Simulation(createSolarSystem());
  let last = sim.changes;
  for (const change of [() => sim.setMass(5, 1), () => sim.setGravity(2), () => sim.reset()]) {
    change();
    expect(sim.changes).toBeGreaterThan(last);
    last = sim.changes;
  }
  sim.run(200);
  expect(sim.changes).toBe(last);
});
