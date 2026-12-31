import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { elementsToState } from '../src/sim/elements';
import { Simulation } from '../src/sim/simulation';
import { worstEnergyError } from './helpers';

// JPL "Approximate Positions of the Planets", Table 1: a, e, inclination, mean longitude, longitude of
// perihelion and longitude of the node, each at J2000 and as a rate per century.
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
const TABLE: Record<string, [number[], number[]]> = {
  Mercury: [[0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  Venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
  Earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
  Mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  Jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  Saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
  Uranus: [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503], [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
  Neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]],
};

test('after 50 years every planet is within 1 degree of its real place', () => {
  const sim = new Simulation(createSolarSystem());
  sim.run(100_000);
  for (const [i, [name, [start, rate]]] of Object.entries(TABLE).entries()) {
    const [a, e, inclination, meanLongitude, perihelionLongitude, nodeLongitude] = start.map((x, k) => x + rate[k] / 2);
    const real = elementsToState({ a, e, inclination, meanLongitude, perihelionLongitude, nodeLongitude }, sim.mass[i + 1]).position;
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
