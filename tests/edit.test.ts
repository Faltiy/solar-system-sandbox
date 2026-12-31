import { describe, expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { FACTS } from '../src/data/facts';
import { arrowLength, arrowSpeed } from '../src/features/arrow';
import { newPlanet } from '../src/features/add-planet';
import { describeFacts } from '../src/features/facts';
import { History } from '../src/sim/history';
import { launch, reference, velocityFrom } from '../src/sim/orbit';
import { MAX_BODIES, Simulation } from '../src/sim/simulation';
import { body, circular, snapshot } from './helpers';

const heliocentric = (sim: Simulation, i: number) => velocityFrom(sim, i, reference(sim, i).velocity);

describe('speed', () => {
  test('setVelocity changes nothing else about the body', () => {
    const sim = new Simulation(createSolarSystem());
    sim.run(100);
    const before = snapshot(sim);
    sim.setVelocity(3, [1, 2, 3]);
    const vel = [...before.vel];
    vel.splice(9, 3, 1, 2, 3);
    expect(snapshot(sim)).toEqual({ ...before, vel, originVel: [...sim.originVel] });
    sim.setVelocity(3, [NaN, 0, 0]);
    expect([...sim.vel]).toEqual(vel);
  });

  test('changing the speed keeps the direction', () => {
    const sim = new Simulation(createSolarSystem());
    const before = heliocentric(sim, 3);
    launch(sim, 3, reference(sim, 3).velocity, before, 1.5 * Math.hypot(...before));
    heliocentric(sim, 3).forEach((v, k) => expect(v).toBeCloseTo(1.5 * before[k], 12));
  });

  test.each([[1.42, 'escaped'], [1.4, 'active']])('a circular orbit at %s times its speed ends up %s', (times, state) => {
    const sim = new Simulation(circular());
    const v = heliocentric(sim, 1);
    launch(sim, 1, reference(sim, 1).velocity, v, times * Math.hypot(...v));
    sim.run(200_000); // the escape distance is 60 AU, and the bound orbit reaches 49
    expect(sim.state[1]).toBe(state);
  });

  test('the length of the arrow grows with speed and can be read back', () => {
    for (const v of [0, 5, 30, 47, 500]) expect(arrowSpeed(arrowLength(v))).toBeCloseTo(v, 8);
    expect(arrowLength(47)).toBeGreaterThan(arrowLength(5));
    expect(arrowSpeed(-50)).toBe(0);
  });
});

test('a near miss becomes a merge when one body is made larger', () => {
  const pass = (size: number) => {
    const sim = new Simulation([body('Star', 1, 0.001, [0, 0, 0]), body('Rock', 1e-9, 1e-5, [-1, 0.2, 0], [10, 0, 0])]);
    sim.setRadius(0, 0.001 * size);
    sim.run(1000);
    return sim.events.length;
  };
  expect(pass(1)).toBe(0);
  expect(pass(100)).toBe(1);
});

test('growing a body until it touches another merges them at once, and reset undoes it', () => {
  const sim = new Simulation(createSolarSystem());
  sim.setRadius(0, 0.5);
  expect(sim.events).toEqual([{ type: 'merge', survivor: 0, absorbed: 1 }]);
  sim.reset();
  expect(snapshot(sim)).toEqual(snapshot(new Simulation(createSolarSystem())));
});

describe('moving', () => {
  test('dropping a body on the exact spot of another merges them, with finite numbers', () => {
    const sim = new Simulation(createSolarSystem());
    const total = sim.mass[5] + sim.mass[3];
    sim.hold(3, [sim.pos[15], sim.pos[16], sim.pos[17]]);
    sim.settle();
    expect(sim.events).toEqual([{ type: 'merge', survivor: 5, absorbed: 3 }]);
    expect(sim.mass[5]).toBeCloseTo(total, 15);
    sim.run(500);
    expect([...sim.pos, ...sim.vel, ...sim.acc].every(Number.isFinite)).toBe(true);
  });

  test('a moved body keeps its velocity, and passes over others until it is dropped', () => {
    const sim = new Simulation(createSolarSystem());
    const velocity = [...sim.vel];
    sim.hold(3, [sim.pos[0], sim.pos[1], sim.pos[2]]);
    sim.setPosition(3, [2, 0, 0]);
    expect([...sim.vel]).toEqual(velocity);
    expect(sim.events).toEqual([]);
  });
});

describe('removing', () => {
  test('without the Sun, the planets leave in nearly straight lines', () => {
    const sim = new Simulation(createSolarSystem());
    sim.removeBody(0);
    const start = snapshot(sim);
    sim.run(2000);
    for (let i = 1; i < 9; i++) {
      const off = [0, 1, 2].map((k) => sim.pos[3 * i + k] - start.pos[3 * i + k] - start.vel[3 * i + k] * sim.time);
      const gone = Math.hypot(...start.vel.slice(3 * i, 3 * i + 3)) * sim.time;
      expect(Math.hypot(...off) / gone).toBeLessThan(0.05);
    }
  });

  test('a removed body stops pulling, and putting it back at once restores everything', () => {
    const sim = new Simulation(createSolarSystem());
    sim.run(100);
    const before = snapshot(sim);
    sim.removeBody(5);
    const rest = new Simulation(createSolarSystem().filter((b) => b.name !== 'Jupiter'));
    rest.pos.set(sim.pos.filter((_, k) => Math.floor(k / 3) !== 5));
    rest.settle();
    expect([...sim.acc.slice(0, 15)]).toEqual([...rest.acc.slice(0, 15)]);
    sim.putBack(5);
    const after = snapshot(sim);
    after.vel.forEach((v, k) => expect(v).toBeCloseTo(before.vel[k], 14));
    expect({ ...after, vel: 0, originVel: 0 }).toEqual({ ...before, vel: 0, originVel: 0 });
  });

  test('a planet put back later is as far from the Sun as when it was removed', () => {
    const sim = new Simulation(createSolarSystem());
    const distance = sim.distance(0, 3);
    sim.removeBody(3);
    sim.setVelocity(0, [5, 0, 0]);
    sim.run(500);
    sim.putBack(3);
    expect(sim.distance(0, 3)).toBeCloseTo(distance, 12);
  });

  test('removing every body breaks nothing', () => {
    const sim = new Simulation(createSolarSystem());
    for (let i = 0; i < 9; i++) sim.removeBody(i);
    sim.setGravity(2);
    sim.run(200);
    expect([...sim.pos, ...sim.vel, ...sim.origin, ...sim.originVel].every(Number.isFinite)).toBe(true);
    expect(sim.heaviest()).toBe(-1);
    sim.putBack(3);
    sim.run(200);
    expect(sim.state[3]).toBe('active');
    sim.reset();
    expect(snapshot(sim)).toEqual(snapshot(new Simulation(createSolarSystem())));
  });
});

describe('adding', () => {
  test.each([1, 0.5, 3])('a new planet has a circular orbit at %s times normal gravity', (gravity) => {
    const sim = new Simulation(circular());
    sim.setGravity(gravity);
    const i = sim.addBody(newPlanet(sim, [0, -3, 0]));
    let min = Infinity, max = 0;
    for (let n = 0; n < 400; n++) {
      sim.run(50);
      min = Math.min(min, sim.distance(0, i));
      max = Math.max(max, sim.distance(0, i));
    }
    expect(max / min).toBeLessThan(1.001);
  });

  test('without a Sun it starts at rest', () => {
    const sim = new Simulation([body('Star', 1, 0.005, [0, 0, 0])]);
    sim.removeBody(0);
    expect(newPlanet(sim, [1, 0, 0]).velocity).toEqual([0, 0, 0]);
  });

  test('every planet up to the limit has its own name and color', () => {
    const sim = new Simulation(createSolarSystem());
    while (sim.count < MAX_BODIES) sim.addBody(newPlanet(sim, [sim.count * 2, 0, 0]));
    expect(new Set(sim.bodies.map((b) => b.name)).size).toBe(MAX_BODIES);
    expect(new Set(sim.bodies.map((b) => b.color.toLowerCase())).size).toBe(MAX_BODIES);
  });
});

test('undo returns to exactly the state before each kind of change, for more than 10 changes', () => {
  const sim = new Simulation(createSolarSystem());
  const history = new History(() => sim.save(), (saved) => sim.load(saved));
  const changes = [
    () => sim.setMass(5, 1), () => sim.setGravity(2), () => sim.setVelocity(3, [1, 1, 1]), () => sim.setRadius(4, 0.01),
    () => sim.setPosition(2, [3, 0, 0]), () => sim.removeBody(6), () => sim.putBack(6), () => sim.addBody(newPlanet(sim, [2, 2, 0])),
    () => sim.setPosition(1, [sim.pos[0], sim.pos[1], sim.pos[2]]), () => sim.reset(), () => sim.removeBody(0), () => sim.setGravity(0),
  ];
  const before: unknown[] = [];
  for (const change of changes) {
    sim.run(137);
    before.push(sim.save());
    history.begin();
    change();
    sim.run(50);
  }
  while (before.length > 0) {
    expect(history.undo()).toBe(true);
    expect(sim.save()).toEqual(before.pop());
  }
  expect(history.undo()).toBe(false);
});

test('one drag of a slider is one change', () => {
  let value = 0;
  const history = new History(() => value, (saved) => { value = saved; });
  for (let i = 1; i <= 5; i++) { history.begin('mass'); value = i; }
  history.end();
  history.begin('mass');
  value = 9;
  expect(history.length).toBe(2);
  history.undo();
  expect(value).toBe(5);
  history.undo();
  expect(value).toBe(0);
});

test('the Sun and all eight planets have facts', () => {
  for (const b of createSolarSystem()) expect(describeFacts(FACTS[b.name]).length, b.name).toBeGreaterThanOrEqual(3);
  expect(describeFacts(FACTS.Jupiter)).toContainEqual(['Length of year', '11.9 Earth years']);
  const moons = Object.values(FACTS).reduce((sum, f) => sum + (f.moons ?? 0), 0);
  expect(moons + 5).toBe(461); // NASA's total, which counts Pluto's five
});
