import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { Simulation } from '../src/sim/simulation';
import { body } from './helpers';

const JUPITER = 5, SATURN = 6;

function setup(gravity: number, sun: number, heavy: number[]) {
  const sim = new Simulation(createSolarSystem());
  sim.setGravity(gravity);
  sim.setMass(0, sun);
  for (const i of heavy) sim.setMass(i, sim.mass[i] * 1000);
  return sim;
}
const PLANETS = [1, 2, 3, 4, 5, 6, 7, 8];

test('two heavy planets leaving together do not flip between escaped and back', () => {
  const sim = setup(5, 0.1, PLANETS);
  sim.run(600_000);
  const changes = new Array(9).fill(0);
  for (const e of sim.events) if (e.type !== 'merge') changes[e.body]++;
  expect(Math.max(...changes)).toBeLessThanOrEqual(5);
  expect(sim.state).toContain('active');
});

test('a light Sun thrown out by heavy planets is reported as escaped', () => {
  const sim = setup(1, 0.01, [JUPITER, SATURN]);
  sim.run(600_000);
  expect(sim.events).toContainEqual({ type: 'escape', body: 0 });
});

test('a Sun that outweighs the planets is never the one that escapes', () => {
  const sim = setup(0, 1, []);
  sim.run(200_000);
  expect(sim.state[0]).toBe('active');
  expect(sim.state.slice(1).every((s) => s === 'escaped')).toBe(true);
});

test('a body that comes back is reported once it is well inside the limit', () => {
  const sim = new Simulation([body('Star', 1, 0.005, [0, 0, 0]), body('Planet', 1e-6, 1e-5, [59, 0, 0], [2, 0, 0])]);
  sim.run(20_000);
  expect(sim.state[1]).toBe('escaped');
  sim.setGravity(1000);
  while (sim.state[1] === 'escaped' && sim.time < 100) sim.run(64);
  expect(sim.events.map((e) => e.type)).toEqual(['escape', 'return']);
  expect(sim.distance(0, 1)).toBeLessThan(45);
});

test('the view keeps up with the bodies that stay after heavy planets escape', () => {
  const sim = setup(1, 1, [JUPITER, SATURN]);
  const offset = () => sim.center().position.map((c, k) => c - sim.origin[k]);
  let from = offset(), since = 0, before = [...sim.origin];
  while (sim.time < 400 && !(sim.events.length > 0 && sim.time - since >= 50)) {
    const seen = sim.events.length;
    sim.run(64);
    expect(Math.hypot(...sim.origin.map((o, k) => o - before[k]))).toBeLessThan(0.5); // no jumps
    before = [...sim.origin];
    if (sim.events.length !== seen) { from = offset(); since = sim.time; }
  }
  expect(sim.state).toContain('escaped');
  expect(Math.hypot(...offset().map((c, k) => c - from[k]))).toBeLessThan(1);
});

test('an escaped body that takes in the last active one keeps the system going', () => {
  const sim = new Simulation([body('A', 1, 0.01, [0, 0, 0]), body('B', 2, 0.01, [1, 0, 0], [-20, 0, 0])]);
  sim.setGravity(0); // too fast to be pulled back
  sim.state[1] = 'escaped';
  while (sim.events.length === 0) sim.run(1);
  expect(sim.state).toEqual(['merged', 'active']);
  expect(sim.center().position.every(Number.isFinite)).toBe(true);
});
