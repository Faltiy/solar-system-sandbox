import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { Simulation } from '../src/sim/simulation';
import { worstEnergyError } from './helpers';

test('1,000 times Jupiter keeps energy within 1%', () => {
  const sim = new Simulation(createSolarSystem());
  sim.setMass(5, sim.mass[5] * 1000);
  expect(worstEnergyError(sim, 100)).toBeLessThan(0.01);
});

test('5 times gravity with a Sun 10 times heavier keeps energy within 1%', () => {
  const sim = new Simulation(createSolarSystem());
  sim.setGravity(5);
  sim.setMass(0, 10);
  expect(worstEnergyError(sim, 100)).toBeLessThan(0.01);
});
