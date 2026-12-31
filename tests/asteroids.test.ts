import { describe, expect, test } from 'vitest';
import { createAsteroids } from '../src/data/asteroids';
import { createSolarSystem } from '../src/data/bodies';
import { Asteroids } from '../src/sim/asteroids';
import { Simulation, STEP } from '../src/sim/simulation';
import { G } from '../src/sim/units';
import { body, circular, index, snapshot } from './helpers';

const YEAR = 1 / STEP;

function belt(count = 1000) {
  const sim = new Simulation(createSolarSystem());
  const rocks = new Asteroids(sim, createAsteroids(count, sim.bodies[0]));
  rocks.run(true);
  return { sim, rocks };
}
const state = (r: Asteroids) => [r.x, r.y, r.z, r.vx, r.vy, r.vz].map((a) => [...a.subarray(0, r.left)]);

/** Average distance from the Sun of an asteroid's orbit, from its speed. Good to about 0.05 AU. */
function orbitSize(sim: Simulation, r: Asteroids, i: number): number {
  const distance = Math.hypot(r.x[i] - sim.pos[0], r.y[i] - sim.pos[1], r.z[i] - sim.pos[2]);
  const speed = Math.hypot(r.vx[i] - sim.vel[0], r.vy[i] - sim.vel[1], r.vz[i] - sim.vel[2]);
  return 1 / (2 / distance - speed ** 2 / (G * sim.mass[0]));
}

test('asteroids leave the planets exactly as they were, also while bodies merge and escape', () => {
  const play = (withRocks: boolean) => {
    const sim = new Simulation(createSolarSystem());
    if (withRocks) new Asteroids(sim, createAsteroids(200, sim.bodies[0])).run(true);
    sim.run(2 * YEAR);
    const quiet = snapshot(sim);
    sim.setMass(index(sim, 'Jupiter'), sim.mass[index(sim, 'Jupiter')] * 1000);
    sim.run(10 * YEAR);
    sim.setGravity(3);
    sim.run(5 * YEAR);
    return [quiet, snapshot(sim)];
  };
  const without = play(false);
  expect(without[1].events.length).toBeGreaterThan(0);
  expect(play(true)).toEqual(without);
});

test('a circular orbit at 2.7 AU stays within 1% of that distance for 100 years', () => {
  const sim = new Simulation(createSolarSystem());
  const [p, v] = [sim.bodies[0].position, sim.bodies[0].velocity];
  const start = new Float64Array([p[0] + 2.7, p[1], p[2], v[0], v[1] + Math.sqrt(G / 2.7), v[2]]);
  // Alone with the Sun, so that what is measured is the method and not Jupiter's pull.
  const alone = new Simulation([sim.bodies[0]]);
  for (const s of [alone, sim]) {
    const rocks = new Asteroids(s, start);
    rocks.run(true);
    let worst = 0;
    for (let i = 0; i < 100 * YEAR; i += 32) {
      s.run(32);
      const r = Math.hypot(rocks.x[0] - s.pos[0], rocks.y[0] - s.pos[1], rocks.z[0] - s.pos[2]);
      worst = Math.max(worst, Math.abs(r / 2.7 - 1));
    }
    expect(worst).toBeLessThan(s === alone ? 5e-4 : 0.01);
  }
});

test('an asteroid follows the same path as a very light body in the full simulation', () => {
  const bodies = createSolarSystem();
  const [p, v] = [bodies[0].position, bodies[0].velocity];
  const speed = Math.sqrt(G / 2.7);
  const probe = body('Probe', 1e-20, 1e-9, [p[0], p[1] + 2.7, p[2]], [v[0] - speed, v[1], v[2] + 0.1 * speed]);
  const sim = new Simulation([...bodies, probe]);
  const other = new Simulation(bodies); // or the asteroid would hit the body it is compared with
  const rocks = new Asteroids(other, new Float64Array([...probe.position, ...probe.velocity]));
  rocks.run(true);
  for (const s of [sim, other]) s.run(20 * YEAR);
  const a = 3 * bodies.length;
  const off = Math.hypot(rocks.x[0] - sim.pos[a], rocks.y[0] - sim.pos[a + 1], rocks.z[0] - sim.pos[a + 2]);
  expect(off).toBeLessThan(0.02);
});

test('a close pass by a heavy planet bends the path as in the full simulation', () => {
  const planet = body('Planet', 0.01, 1e-4, [0, 0, 0]);
  const probe = body('Probe', 1e-20, 1e-9, [-0.3, 0.02, 0], [6, 0, 0]);
  const sim = new Simulation([planet, probe]);
  const other = new Simulation([planet]);
  const rocks = new Asteroids(other, new Float64Array([...probe.position, ...probe.velocity]));
  rocks.run(true);
  for (const s of [sim, other]) s.run(320);
  expect(Math.abs(sim.vel[4])).toBeGreaterThan(1); // it did turn
  expect(Math.hypot(rocks.x[0] - sim.pos[3], rocks.y[0] - sim.pos[4])).toBeLessThan(0.02);
});

test('the same belt every time, laid out like the real one', () => {
  const sun = createSolarSystem()[0];
  const start = createAsteroids(1000, sun);
  expect(createAsteroids(1000, sun)).toEqual(start);
  const { sim, rocks } = belt();
  const sizes = Array.from({ length: 1000 }, (_, i) => orbitSize(sim, rocks, i));
  expect(Math.min(...sizes)).toBeGreaterThan(2.1);
  expect(Math.max(...sizes)).toBeLessThan(3.3);
  // The averages of the JPL data are 2.87 AU and 10.2 degrees.
  expect(sizes.reduce((a, b) => a + b) / 1000).toBeCloseTo(2.87, 1);
  const tilt = (i: number) => {
    const [x, y, z] = [rocks.x[i] - sim.pos[0], rocks.y[i] - sim.pos[1], rocks.z[i] - sim.pos[2]];
    const [u, v, w] = [rocks.vx[i] - sim.vel[0], rocks.vy[i] - sim.vel[1], rocks.vz[i] - sim.vel[2]];
    const n = [y * w - z * v, z * u - x * w, x * v - y * u];
    return (Math.acos(n[2] / Math.hypot(...n)) * 180) / Math.PI;
  };
  const mean = sizes.reduce((sum, _, i) => sum + tilt(i), 0) / 1000;
  expect(mean).toBeGreaterThan(9.2);
  expect(mean).toBeLessThan(11.2);
});

test('at least 95% are still in the belt after 100 years', () => {
  const { sim, rocks } = belt();
  sim.run(100 * YEAR);
  let still = 0;
  for (let i = 0; i < rocks.left; i++) {
    const a = orbitSize(sim, rocks, i);
    if (a > 2.05 && a < 3.35) still++;
  }
  expect(still).toBeGreaterThanOrEqual(950);
}, 60_000);

test('reset puts every asteroid back exactly, and the next run is the same', () => {
  const { sim, rocks } = belt(300);
  const before = state(rocks);
  sim.run(3 * YEAR);
  const later = state(rocks);
  expect(later).not.toEqual(before);
  sim.setMass(5, sim.mass[5] * 1000);
  sim.setGravity(3);
  sim.run(20 * YEAR);
  expect(rocks.left).toBeLessThan(300);
  sim.reset();
  rocks.reset();
  expect(rocks.left).toBe(300);
  expect(state(rocks)).toEqual(before);
  sim.run(3 * YEAR);
  expect(state(rocks)).toEqual(later);
});

test('stopped asteroids do nothing, then carry on around the Sun where they were', () => {
  const { sim, rocks } = belt(50);
  sim.run(YEAR);
  const at = () => Array.from(rocks.x.subarray(0, 50), (x, i) => [x - sim.pos[0], rocks.y[i] - sim.pos[1]]);
  sim.run(32 - (sim.steps % 32));
  const before = at();
  rocks.run(false);
  expect(sim.onStep.length).toBe(0);
  const version = rocks.version;
  sim.run(3 * YEAR + 5);
  expect(rocks.version).toBe(version);
  rocks.run(true);
  at().forEach((p, i) => p.forEach((c, k) => expect(c).toBeCloseTo(before[i][k], 10)));
  sim.run(10 * YEAR);
  expect(rocks.left).toBe(50);
});

describe('asteroids are taken away', () => {
  test('when they hit a body, which keeps its mass', () => {
    const sim = new Simulation(circular());
    const mass = [...sim.mass];
    const v = Math.sqrt(G);
    // One falls into the star, one is in the path of the planet, and one stays in orbit.
    const rocks = new Asteroids(sim, new Float64Array([
      0, 2, 0, 0, 0, 0,
      Math.cos(0.05), Math.sin(0.05), 0, v * Math.sin(0.05), -v * Math.cos(0.05), 0,
      0, -2, 0, Math.sqrt(G / 2), 0, 0,
    ]));
    rocks.run(true);
    sim.run(0.1 * YEAR);
    expect(rocks.left).toBe(2);
    sim.run(2 * YEAR);
    expect(rocks.left).toBe(1);
    expect(Math.hypot(rocks.x[0], rocks.y[0])).toBeCloseTo(2, 2);
    expect([...sim.mass]).toEqual(mass);
    expect(sim.events).toEqual([]);
  });

  test('when far away and too fast to come back, but not when they will', () => {
    const sim = new Simulation(circular());
    const back = 0.9 * Math.sqrt((2 * G) / 70);
    const rocks = new Asteroids(sim, new Float64Array([
      30, 0, 0, 30, 0, 0,
      70, 0, 0, back, 0, 0,
    ]));
    rocks.run(true);
    sim.run(0.5 * YEAR);
    expect(rocks.left).toBe(2); // fast, but still inside
    sim.run(YEAR);
    expect(rocks.left).toBe(1);
    expect(rocks.x[0]).toBeGreaterThan(70);
  });

  test('when bodies merge and their number changes, the rest carry on', () => {
    const { sim, rocks } = belt(200);
    sim.setMass(0, 1000);
    sim.setGravity(5);
    sim.run(5 * YEAR);
    expect(sim.state).toContain('merged');
    for (const a of state(rocks)) expect(a.every(Number.isFinite)).toBe(true);
  });
});

test('undo brings back asteroids lost since', () => {
  const { sim, rocks } = belt(200);
  sim.run(40);
  const before = state(rocks), saved = sim.save(), restore = rocks.save();
  sim.setMass(0, sim.mass[0] * 300);
  sim.run(3000);
  expect(rocks.left).toBeLessThan(200);
  sim.load(saved);
  restore();
  expect(state(rocks)).toEqual(before);
  sim.run(400);
  expect(rocks.left).toBeGreaterThan(190);
});
