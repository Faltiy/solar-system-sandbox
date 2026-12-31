import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { MAX_BODIES, Simulation } from '../src/sim/simulation';
import { Trail } from '../src/sim/trail';
import { body, circular, snapshot } from './helpers';

const extra = (x = 2.5) => body('Extra', 3e-6, 4e-5, [x, 0, 0], [0, 3, 0]);

test('the real solar system gives exactly the numbers it gave before bodies could be added', () => {
  const sim = new Simulation(createSolarSystem());
  sim.run(20_000);
  expect([1, 3, 8].map((i) => [...sim.pos.slice(3 * i, 3 * i + 3)])).toEqual([
    [0.046642539907668645, 0.3056996617635366, 0.020118106232620673],
    [-0.17976509927167109, 0.9703764554076463, -0.000016991608474586994],
    [24.813405792955066, -16.894652205263565, -0.22393706731297275],
  ]);
});

test('adding a body moves and changes none of the others', () => {
  const sim = new Simulation(createSolarSystem());
  sim.run(300);
  const before = snapshot(sim);
  const held = sim.pos;
  expect(sim.addBody(extra())).toBe(9);
  const after = snapshot(sim);
  for (const key of ['pos', 'vel', 'mass', 'radius', 'state'] as const) {
    expect(after[key].slice(0, before[key].length)).toEqual(before[key]);
  }
  expect(after.time).toBe(before.time);
  expect(sim.bodies[9].name).toBe('Extra');
  sim.run(10);
  expect([...held]).toEqual([...sim.pos.slice(0, 27)]); // older references stay in use
});

test('a body added at the start behaves as if it had always been there', () => {
  const added = new Simulation(createSolarSystem());
  added.addBody(extra());
  const always = new Simulation([...createSolarSystem(), extra()]);
  added.run(2000);
  always.run(2000);
  expect(snapshot(added)).toEqual(snapshot(always));
});

test('going over the limit, or adding nonsense, is refused and changes nothing', () => {
  const sim = new Simulation(createSolarSystem());
  expect(sim.addBody(body('Bad', NaN, 1e-5, [3, 0, 0]))).toBe(-1);
  expect(MAX_BODIES).toBeGreaterThanOrEqual(20);
  while (sim.count < MAX_BODIES) expect(sim.addBody(extra(2 + sim.count))).toBe(sim.count - 1);
  const before = sim.save();
  expect(sim.addBody(extra(50))).toBe(-1);
  expect(sim.save()).toEqual(before);
  sim.run(100);
  expect(sim.pos.every(Number.isFinite)).toBe(true);
});

test('reset takes added bodies away and is the same as a fresh start', () => {
  const sim = new Simulation(createSolarSystem());
  sim.addBody(extra());
  sim.run(500);
  sim.removeBody(0);
  sim.reset();
  const fresh = new Simulation(createSolarSystem());
  expect(snapshot(sim)).toEqual(snapshot(fresh));
  sim.run(1000);
  fresh.run(1000);
  expect(snapshot(sim)).toEqual(snapshot(fresh));
});

test('an added body can merge', () => {
  const sim = new Simulation(circular());
  sim.addBody(body('Falling', 1e-9, 1e-5, [0.3, 0, 0]));
  while (sim.events.length === 0 && sim.time < 1) sim.run(1);
  expect(sim.events).toEqual([{ type: 'merge', survivor: 0, absorbed: 2 }]);
});

test('an added body can escape', () => {
  const sim = new Simulation(circular());
  sim.addBody(body('Fast', 1e-9, 1e-5, [2, 0, 0], [0, 20, 0]));
  sim.run(20_000);
  expect(sim.events).toEqual([{ type: 'escape', body: 2 }]);
});

test('a loaded state is identical and carries on identically, also in the middle of a close pass', () => {
  const sim = new Simulation(createSolarSystem());
  sim.setMass(5, sim.mass[5] * 1000);
  sim.run(3000);
  sim.setGravity(5);
  while (!sim.midStep && sim.time < 20) sim.substep();
  const saved = sim.save();
  const go = () => { sim.run(3000); return sim.save(); };
  const first = go();
  sim.addBody(extra());
  sim.removeBody(0);
  sim.load(saved);
  expect(sim.save()).toEqual(saved);
  expect(go()).toEqual(first);
});

test('a trail goes back to a mark, also after being cleared', () => {
  const read = (t: Trail) => [...t.data.slice(3 * t.first, 3 * (t.first + t.length))];
  const trail = new Trail(10, 1);
  for (let i = 0; i < 25; i++) trail.offer(i, 0, 0);
  const mark = trail.mark(), before = read(trail);
  trail.clear();
  for (let i = 0; i < 4; i++) trail.offer(-i, 5, 0);
  trail.rewind(mark);
  expect(read(trail)).toEqual(before.slice(12)); // four points were written over
  trail.offer(25, 0, 0);
  expect(read(trail).slice(-6)).toEqual([24, 0, 0, 25, 0, 0]);
  for (let i = 0; i < 40; i++) trail.offer(i, 9, 0);
  trail.rewind(trail.mark());
  trail.rewind(mark);
  expect(trail.length).toBe(0);
  trail.offer(1, 2, 3);
  trail.rewind(new Trail(10, 1).mark()); // a mark from another line
  expect(trail.length).toBe(0);
});
