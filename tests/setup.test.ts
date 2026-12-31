import { expect, test } from 'vitest';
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
  expect(setupFromHash('#v=2&removed=earth&jupiter.speed=1,2,3')).toEqual({ problem: 'newer' });
  expect(setupFromHash('#removed=earth&v=2')).toEqual({ problem: 'newer' });
});
