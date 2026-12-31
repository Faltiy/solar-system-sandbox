import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { REAL_ORBITS, realOrbit, realPlaces } from '../src/data/orbits';
import { elementsToState, orbitPoint } from '../src/sim/elements';
import { Simulation } from '../src/sim/simulation';

const planets = REAL_ORBITS.map((p, i) => [p.name, i] as const);

test('there is a real orbit for each planet, in order', () => {
  expect(REAL_ORBITS.map((p) => p.name)).toEqual(createSolarSystem().slice(1).map((b) => b.name));
});

test.each(planets)("points on %s's ghost line are the right distance from the Sun", (_, i) => {
  const orbit = realOrbit(i, 0), p = new Float64Array(3);
  for (let E = 0; E < 6.3; E += 0.1) {
    orbitPoint(orbit, E, p, 0);
    expect(Math.hypot(...p)).toBeCloseTo(orbit.a * (1 - orbit.e * Math.cos(E)), 12);
  }
});

test('places agree with the orbit calculation used to check the physics', () => {
  const places = new Float64Array(24), sun = [0, 0, 0];
  for (const years of [-200, 0, 33.3, 50]) {
    realPlaces(years, places, sun);
    for (const [, i] of planets) {
      const { position } = elementsToState(realOrbit(i, years), 0);
      for (let k = 0; k < 3; k++) expect(places[3 * i + k]).toBeCloseTo(position[k], 10);
    }
  }
});

test('with real settings every planet stays by its dot for 50 years, and on its ghost line for 10', () => {
  const sim = new Simulation(createSolarSystem());
  const places = new Float64Array(24), sun = [0, 0, 0], p = new Float64Array(3);
  for (let year = 0; year <= 50; year++) {
    realPlaces(sim.time, places, sun);
    for (const [name, i] of planets) {
      const at = [0, 1, 2].map((k) => sim.pos[3 * i + 3 + k] - sim.origin[k]);
      const orbit = realOrbit(i, 0);
      const off = Math.hypot(...at.map((x, k) => x - sun[k] - places[3 * i + k]));
      expect(off / orbit.a, `${name} from its dot in year ${year}`).toBeLessThan(0.0175); // one degree
      if (year > 10) continue;
      let nearest = Infinity;
      for (let E = 0; E < 6.2832; E += 0.002) {
        orbitPoint(orbit, E, p, 0);
        nearest = Math.min(nearest, Math.hypot(...at.map((x, k) => x - sun[k] - p[k])));
      }
      expect(nearest / orbit.a, `${name} from its line in year ${year}`).toBeLessThan(0.004); // a pixel or so
    }
    sim.run(2000);
  }
});
