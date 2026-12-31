import { describe, expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { setupFromHash, setupToHash } from '../src/sim/link';
import { applySetup, readSetup, type Setup } from '../src/sim/setup';
import { Simulation } from '../src/sim/simulation';
import { index, snapshot } from './helpers';

const create = () => new Simulation(createSolarSystem());
const SETUP: Setup = { gravity: 0.35, bodies: { Sun: { mass: 0.5 }, Jupiter: { mass: 10 ** 2.37 }, Neptune: { mass: 0.01 } } };

test('a setup gives exactly what the same changes by hand give', () => {
  const loaded = create(), byHand = create();
  loaded.setGravity(3);
  loaded.setMass(3, 0.5);
  loaded.run(5000);
  expect(applySetup(loaded, SETUP)).toBe(true);
  for (const [name, { mass }] of Object.entries(SETUP.bodies!)) {
    const i = index(byHand, name);
    byHand.setMass(i, byHand.bodies[i].mass * mass!);
  }
  byHand.setGravity(0.35);
  expect(snapshot(loaded)).toEqual(snapshot(byHand));
  loaded.run(5000);
  byHand.run(5000);
  expect(snapshot(loaded)).toEqual(snapshot(byHand));
});

test('settings read back as a setup that loads the same settings', () => {
  const a = create(), b = create();
  expect(readSetup(a)).toEqual({});
  applySetup(a, SETUP);
  applySetup(b, readSetup(a));
  expect(b.gravity).toBe(a.gravity);
  b.mass.forEach((m, i) => expect(m / a.mass[i]).toBeCloseTo(1, 11));
  expect(readSetup(b)).toEqual(readSetup(a));
});

test('a merge does not change the masses that were chosen', () => {
  const sim = create();
  const setup: Setup = { gravity: 5, bodies: { Sun: { mass: 1000 }, Mercury: { mass: 20 } } };
  applySetup(sim, setup);
  sim.run(1000);
  expect(sim.state[index(sim, 'Mercury')]).toBe('merged');
  expect(readSetup(sim)).toEqual(setup);
  sim.setMass(0, 1500); // the slider of a body that grew reaches further than a setup may
  expect(readSetup(sim).bodies!.Sun).toEqual({ mass: 1000 });
});

test('values out of range and unknown names change nothing', () => {
  const sim = create();
  sim.setGravity(2);
  sim.run(100);
  const before = snapshot(sim);
  const bad: Setup[] = [
    { gravity: -1 }, { gravity: 5.01 }, { gravity: NaN }, { gravity: Infinity }, { gravity: '2' as unknown as number },
    { bodies: { Jupiter: { mass: 0 } } }, { bodies: { Jupiter: { mass: 1001 } } }, { bodies: { Jupiter: { mass: NaN } } },
    { bodies: { Pluto: { mass: 2 } } }, { bodies: { constructor: { mass: 2 } } }, { gravity: 1, bodies: { Earth: { mass: 2 }, jupiter: { mass: 2 } } },
  ];
  for (const setup of bad) {
    expect(applySetup(sim, setup), JSON.stringify(setup)).toBe(false);
    expect(snapshot(sim)).toEqual(before);
  }
});

test('a setup survives being made into a link and back', () => {
  expect(setupToHash({ gravity: 2, bodies: { Jupiter: { mass: 1000 } } })).toBe('#v=1&g=2&jupiter=1000');
  expect(setupFromHash(setupToHash(SETUP))).toEqual({ setup: SETUP });
  const tiny: Setup = { gravity: 1e-7 };
  expect(setupFromHash(setupToHash(tiny))).toEqual({ setup: tiny });
  expect(setupFromHash('#g=2&jupiter=1000')).toEqual({ setup: { gravity: 2, bodies: { Jupiter: { mass: 1000 } } } });
});

test('real values are left out of links', () => {
  expect(setupToHash({})).toBe('');
  expect(setupToHash({ gravity: 1, bodies: { Earth: { mass: 1 }, Mars: {} } })).toBe('');
  expect(setupFromHash('')).toEqual({ setup: {} });
  expect(setupFromHash('#')).toEqual({ setup: {} });
});

test('damaged and made-up links are refused without an error', () => {
  const bad = [
    '#g', '#g=', '#g=-1', '#g=6', '#g=NaN', '#g=Infinity', '#g=1e999', '#g=0x2', '#g=2,5', '#g= 2', '#g=%', '#%E0%A4%A', '#g=2&g=3',
    '#jupiter=0', '#jupiter=1001', '#jupiter=', '#pluto=2', '#Jupiter=2', '#__proto__=2', '#constructor=2', '#toString=1',
    '#v=0&g=2', '#v=1.5&g=2', '#v=x&g=2', '#v=1&v=1', '#jupiter.speed=2', '#removed=earth', '#<img src=x onerror=alert(1)>', '#&&==&',
    `#g=${'1'.repeat(5000)}`, '#\u0000\ud800', '#g=2&jupiter=<b>',
  ];
  for (const hash of bad) expect(setupFromHash(hash), hash.slice(0, 40)).toEqual({ problem: 'damaged' });
  expect(setupFromHash('#v=3&removed=earth&jupiter.speed=1,2,3')).toEqual({ problem: 'newer' });
  expect(setupFromHash('#removed=earth&v=3')).toEqual({ problem: 'newer' });
});

describe('links with more than masses', () => {
  const change = (sim: Simulation) => {
    sim.removeBody(4);
    sim.setVelocity(3, [1, 5, 0.25]);
    sim.setPosition(5, [-5.5, 1, 0]);
    sim.setRadius(6, sim.radius[6] * 3);
  };

  test('bring back speeds, sizes, places and removed planets', () => {
    const sim = new Simulation(createSolarSystem()), copy = new Simulation(createSolarSystem());
    change(sim);
    const result = setupFromHash(setupToHash(readSetup(sim)));
    expect('setup' in result && applySetup(copy, result.setup)).toBe(true);
    expect(copy.present(4)).toBe(false);
    expect(copy.radius[6]).toBeCloseTo(sim.radius[6], 12);
    for (let k = 0; k < sim.pos.length; k++) {
      expect(copy.pos[k]).toBeCloseTo(sim.pos[k], 6);
      expect(copy.vel[k]).toBeCloseTo(sim.vel[k], 6);
    }
  });

  test('stay under 2,000 characters with every planet changed', () => {
    const sim = new Simulation(createSolarSystem());
    for (let i = 1; i < sim.bodies.length; i++) {
      const at = (a: Float64Array) => [0, 1, 2].map((k) => a[3 * i + k] * -1.0123456789) as [number, number, number];
      sim.setMass(i, sim.mass[i] * 1.23456789012);
      sim.setRadius(i, sim.radius[i] * 1.23456789012);
      sim.setVelocity(i, at(sim.vel));
      sim.setPosition(i, at(sim.pos));
    }
    expect(setupToHash(readSetup(sim)).length).toBeLessThan(1900); // leaves room for the address
  });

  test('keep the start, and know when something was changed later', () => {
    const sim = new Simulation(createSolarSystem());
    change(sim);
    const before = readSetup(sim);
    sim.run(100);
    expect(sim.late).toBe(false);
    sim.setVelocity(1, [1, 1, 0]);
    expect(sim.late).toBe(true);
    expect(readSetup(sim)).toEqual(before);
    sim.reset();
    expect(sim.late).toBe(false);
  });

  test('refuse anything else', () => {
    for (const bad of ['v=1&earth.size=2', 'v=2&earth.size=1e9', 'v=2&earth.place=1,2', 'v=2&earth.place=1,2,x', 'v=2&earth.color=1',
      'v=2&removed=vulcan', 'v=2&removed=earth,earth', 'v=2&earth.velocity=--1,0,0', 'v=2&earth.size.x=1']) {
      expect(setupFromHash(`#${bad}`), bad).toEqual({ problem: 'damaged' });
    }
  });
});

describe('links after bodies met or were removed', () => {
  const twice = (sim: Simulation) => {
    const copy = new Simulation(createSolarSystem()), result = setupFromHash(setupToHash(readSetup(sim)));
    expect('setup' in result && applySetup(copy, result.setup)).toBe(true);
    return copy;
  };
  const place = (sim: Simulation, i: number) => [...sim.pos.subarray(3 * i, 3 * i + 3)] as [number, number, number];
  const same = (a: Simulation, b: Simulation) => {
    for (let i = 0; i < a.count; i++) {
      expect(b.present(i)).toBe(a.present(i));
      if (!a.present(i)) continue;
      expect(b.mass[i] / a.mass[i]).toBeCloseTo(1, 9);
      expect(b.radius[i] / a.radius[i]).toBeCloseTo(1, 9);
      for (let k = 3 * i; k < 3 * i + 3; k++) expect(b.vel[k]).toBeCloseTo(a.vel[k], 6);
    }
  };

  test('before time moves on, a merger is part of the start', () => {
    const sim = new Simulation(createSolarSystem());
    sim.setRadius(4, sim.radius[4] * 100);
    sim.setPosition(4, place(sim, 3));
    sim.setGravity(1.5);
    sim.setMass(3, sim.bodies[3].mass * 5);
    same(sim, twice(sim));
    sim.removeBody(3);
    same(sim, twice(sim));
  });

  test('a planet put back later still starts on its orbit', () => {
    const sim = new Simulation(createSolarSystem());
    sim.removeBody(3);
    sim.run(200);
    sim.putBack(3);
    expect(sim.late).toBe(true);
    same(new Simulation(createSolarSystem()), twice(sim));
  });

  test('the fastest speed and an empty system can be shared', () => {
    const sim = new Simulation(createSolarSystem());
    sim.setVelocity(3, [1e9, 1e9, 1e9]);
    same(sim, twice(sim));
    for (let i = 0; i < 9; i++) sim.removeBody(i);
    same(sim, twice(sim));
  });
});
