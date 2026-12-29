import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';

// Closest and farthest distance from the Sun in AU (NASA planetary fact sheets, 10^6 km / 149.598).
const RANGE: Record<string, [number, number]> = {
  Mercury: [0.3075, 0.4667],
  Venus: [0.7184, 0.7282],
  Earth: [0.9833, 1.0167],
  Mars: [1.3813, 1.666],
  Jupiter: [4.9501, 5.4581],
  Saturn: [9.0481, 10.1238],
  Uranus: [18.33, 20.11],
  Neptune: [29.81, 30.33],
};

test('the Sun and eight planets load in order', () => {
  expect(createSolarSystem().map((b) => b.name)).toEqual(['Sun', ...Object.keys(RANGE)]);
});

test.each(Object.entries(RANGE))('%s starts between its closest and farthest distance', (name, [min, max]) => {
  const bodies = createSolarSystem();
  const planet = bodies.find((b) => b.name === name)!;
  const r = Math.hypot(...planet.position.map((x, k) => x - bodies[0].position[k]));
  expect(r).toBeGreaterThan(min * 0.9995); // allow for rounding in the published range
  expect(r).toBeLessThan(max * 1.0005);
});

test('the system has no net drift and is centered', () => {
  const bodies = createSolarSystem();
  for (const key of ['position', 'velocity'] as const) {
    for (const k of [0, 1, 2]) expect(Math.abs(bodies.reduce((s, b) => s + b.mass * b[key][k], 0))).toBeLessThan(1e-15);
  }
});
