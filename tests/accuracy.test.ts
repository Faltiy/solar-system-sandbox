import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { REAL_ORBITS, realOrbit } from '../src/data/orbits';
import { elementsToState } from '../src/sim/elements';
import { Simulation } from '../src/sim/simulation';
import { worstEnergyError } from './helpers';

test('after 50 years every planet is within 1 degree of its real place', () => {
  const sim = new Simulation(createSolarSystem());
  sim.run(100_000);
  for (const [i, { name }] of REAL_ORBITS.entries()) {
    const real = elementsToState(realOrbit(i, 50), sim.mass[i + 1]).position;
    const p = [0, 1, 2].map((k) => sim.pos[3 * (i + 1) + k] - sim.pos[k]);
    const angle = Math.atan2(p[1], p[0]) - Math.atan2(real[1], real[0]);
    const off = (Math.atan2(Math.sin(angle), Math.cos(angle)) * 180) / Math.PI;
    expect(Math.abs(off), `${name} is off by ${off.toFixed(2)} degrees`).toBeLessThan(1);
  }
});

test.each([[1, 1000], [2, 1000], [1, 100], [5, 100]])('energy stays within 1%% over 100 years: gravity %d, Sun %d times heavier', (gravity, sun) => {
  const sim = new Simulation(createSolarSystem());
  sim.setGravity(gravity);
  sim.setMass(0, sun);
  expect(worstEnergyError(sim, 100)).toBeLessThan(0.01);
});
