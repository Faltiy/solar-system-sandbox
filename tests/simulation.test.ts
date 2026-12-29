import { describe, expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { Clock } from '../src/sim/clock';
import { Simulation, STEP } from '../src/sim/simulation';
import { body, circular, index, snapshot } from './helpers';

test("Earth's year is within 1% of a real year", () => {
  const sim = new Simulation(createSolarSystem());
  const e = 3 * index(sim, 'Earth');
  const angle = () => Math.atan2(sim.pos[e + 1] - sim.pos[1], sim.pos[e] - sim.pos[0]);
  let turned = 0;
  let last = angle();
  while (turned < 2 * Math.PI) {
    sim.run(1);
    const now = angle();
    turned += Math.atan2(Math.sin(now - last), Math.cos(now - last));
    last = now;
  }
  expect(sim.time).toBeGreaterThan(0.99);
  expect(sim.time).toBeLessThan(1.01);
});

test('energy changes by less than 0.01% over 100 years, with no step ever cut', () => {
  const sim = new Simulation(createSolarSystem());
  let halved = 0;
  const start = sim.energy();
  let worst = 0;
  for (let i = 0; i < 100 / STEP; i++) {
    halved = Math.max(halved, sim.halvings());
    sim.run(1);
    if (i % 50 === 0) worst = Math.max(worst, Math.abs((sim.energy() - start) / start));
  }
  expect(worst).toBeLessThan(1e-4);
  expect(halved).toBe(0);
});

test('changing mass or gravity mid-run moves nothing and restarts nothing', () => {
  const sim = new Simulation(createSolarSystem());
  sim.run(500);
  const before = snapshot(sim);
  sim.setMass(5, sim.mass[5] * 1000);
  sim.setGravity(3);
  const after = snapshot(sim);
  expect(after.pos).toEqual(before.pos);
  expect(after.vel).toEqual(before.vel);
  expect(after.time).toBe(before.time);
  expect(after.acc).not.toEqual(before.acc);
});

test('the result does not depend on the frame rate', () => {
  const play = (fps: number) => {
    const sim = new Simulation(createSolarSystem());
    sim.setMass(5, sim.mass[5] * 1000);
    const clock = new Clock(sim, () => 0);
    clock.daysPerSecond = 365.25;
    while (sim.steps < 6000) clock.tick(1 / fps, () => {});
    return { sim, extra: sim.steps };
  };
  const slow = play(24);
  const fast = play(144);
  const target = Math.max(slow.extra, fast.extra);
  slow.sim.run(target - slow.sim.steps);
  fast.sim.run(target - fast.sim.steps);
  expect(snapshot(slow.sim)).toEqual(snapshot(fast.sim));
});

describe('gravity strength', () => {
  test('at 0 every body travels in a straight line', () => {
    const sim = new Simulation(createSolarSystem());
    sim.setGravity(0);
    const start = snapshot(sim);
    sim.run(4000);
    start.pos.forEach((p, k) => expect(sim.pos[k]).toBeCloseTo(p + start.vel[k] * sim.time, 9));
  });

  test('at 2 times normal a circular orbit becomes tighter and stretched', () => {
    const sim = new Simulation(circular());
    sim.setGravity(2);
    let min = Infinity, max = 0;
    for (let i = 0; i < 2000; i++) {
      sim.run(1);
      min = Math.min(min, sim.distance(0, 1));
      max = Math.max(max, sim.distance(0, 1));
    }
    expect(max).toBeLessThan(1.001);
    expect(min).toBeCloseTo(1 / 3, 2); // theory: a = 2/3, e = 1/2
  });

  test('a circular orbit stays bound at 0.6 times normal and escapes at 0.4', () => {
    const farthest = (gravity: number) => {
      const sim = new Simulation(circular());
      sim.setGravity(gravity);
      let max = 0;
      for (let i = 0; i < 1000; i++) {
        sim.run(200);
        max = Math.max(max, sim.distance(0, 1));
      }
      return { max, state: sim.state[1] };
    };
    const bound = farthest(0.6);
    expect(bound.max).toBeCloseTo(5, 1); // theory: a = 3, so the farthest point is 2a - 1 = 5 AU
    expect(bound.state).toBe('active');
    const free = farthest(0.4);
    expect(free.max).toBeGreaterThan(60);
    expect(free.state).toBe('escaped');
  });
});

describe('mass', () => {
  test('doubling the Sun tightens every orbit', () => {
    const normal = new Simulation(createSolarSystem());
    const heavy = new Simulation(createSolarSystem());
    heavy.setMass(0, 2);
    const mean = (sim: Simulation) => {
      const sum = new Array(9).fill(0);
      for (let i = 0; i < 2000; i++) {
        sim.run(200);
        for (let p = 1; p < 9; p++) sum[p] += sim.distance(0, p) / 2000;
      }
      return sum;
    };
    const a = mean(normal), b = mean(heavy);
    for (let p = 1; p < 9; p++) expect(b[p]).toBeLessThan(0.9 * a[p]);
  });

  test('Jupiter at 1,000 times its mass moves the Sun by AU, not thousandths', () => {
    const sim = new Simulation(createSolarSystem());
    sim.setMass(5, sim.mass[5] * 1000);
    let far = 0;
    for (let i = 0; i < 200; i++) {
      sim.run(50);
      const { position } = sim.center();
      far = Math.max(far, Math.hypot(...position.map((c, k) => sim.pos[k] - c)));
    }
    expect(far).toBeGreaterThan(1);
  });
});

test('reset is identical to a fresh start, even after merges and escapes', () => {
  const sim = new Simulation(createSolarSystem());
  sim.setGravity(5);
  sim.setMass(0, 10);
  sim.run(5000);
  sim.setGravity(0);
  sim.setMass(3, 1);
  sim.run(40000);
  sim.substep();
  expect(sim.state).toContain('escaped');
  sim.reset();
  expect(snapshot(sim)).toEqual(snapshot(new Simulation(createSolarSystem())));
});

test('a head-on hit merges, keeping mass and momentum', () => {
  const sim = new Simulation([
    body('Light', 1e-6, 1e-4, [0.01, 0, 0], [-2, 0.001, 0]),
    body('Heavy', 3e-6, 1e-4, [0, 0, 0], [1, 0, 0]),
  ]);
  sim.run(40);
  expect(sim.events).toEqual([{ type: 'merge', survivor: 1, absorbed: 0 }]);
  expect(sim.state).toEqual(['merged', 'active']);
  expect(sim.mergedInto[0]).toBe(1);
  expect(sim.mass[1]).toBeCloseTo(4e-6, 15);
  expect(sim.vel[3]).toBeCloseTo((-2 + 3) / 4, 9);
  expect(sim.vel[4]).toBeCloseTo(0.001 / 4, 9);
});

test('a near miss does not merge', () => {
  const sim = new Simulation([
    body('A', 1e-9, 1e-4, [0.01, 0, 0], [-10, 0, 0]),
    body('B', 1e-9, 1e-4, [0, 0.0003, 0]),
  ]);
  sim.run(10);
  expect(sim.events).toEqual([]);
});

