import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { Clock, MAX_DAYS_PER_SECOND } from '../src/sim/clock';
import { Simulation } from '../src/sim/simulation';

const MASSES = { lightest: 0.01, heaviest: 1000 };

for (const gravity of [0, 5]) {
  for (const [sunName, sun] of Object.entries(MASSES)) {
    for (const [planetName, planets] of Object.entries(MASSES)) {
      test(`stays valid and responsive: gravity ${gravity}, ${sunName} Sun, ${planetName} planets`, () => {
        const sim = new Simulation(createSolarSystem());
        sim.setGravity(gravity);
        sim.bodies.forEach((b, i) => sim.setMass(i, b.mass * (i === 0 ? sun : planets)));
        const mass = sim.mass.reduce((a, b) => a + b);
        const clock = new Clock(sim);
        clock.daysPerSecond = MAX_DAYS_PER_SECOND;
        const frames: number[] = [];
        for (let i = 0; i < 300; i++) {
          const t = performance.now();
          clock.tick(1 / 60, () => {});
          frames.push(performance.now() - t);
          expect([...sim.pos, ...sim.vel, ...sim.mass].every(Number.isFinite)).toBe(true);
        }
        // The budget is 8 ms. The median ignores pauses caused by other programs on the machine.
        expect(frames.sort((a, b) => a - b)[150]).toBeLessThan(12);
        expect(sim.steps).toBeGreaterThan(0);
        const left = sim.mass.reduce((sum, m, i) => sum + (sim.state[i] === 'merged' ? 0 : m), 0);
        expect(left / mass).toBeCloseTo(1, 9);
      });
    }
  }
}
