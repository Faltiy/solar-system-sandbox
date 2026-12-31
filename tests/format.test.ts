import { expect, test } from 'vitest';
import { formatKg, massNote, massSliderMax } from '../src/ui/format';

test('a mass that rounds up to the next power of ten is written properly', () => {
  expect(formatKg(9.99996e24)).toBe('1.000 × 10²⁵ kg');
  expect(formatKg(5.972e24)).toBe('5.972 × 10²⁴ kg');
});

test('the mass note follows the body that holds the orbits together', () => {
  const names = ['Sun', 'Earth', 'Jupiter'];
  expect(massNote(0, 0, names, [1, 1e-6, 1e-3])).toMatch(/^The Sun holds every orbit/);
  expect(massNote(1, 0, names, [1, 1e-6, 1e-3])).toMatch(/barely changes its own orbit/);
  expect(massNote(2, 0, names, [1, 1e-6, 0.95])).toMatch(/95% of the Sun's mass/);
  expect(massNote(2, 2, names, [0.01, 1e-6, 0.95])).toMatch(/^Jupiter holds every orbit/);
  expect(massNote(1, 2, names, [0.01, 0.1, 0.95])).not.toMatch(/Sun/);
});

test('the mass slider reaches a merged planet, and one notch down changes it by less than 3%', () => {
  expect(massSliderMax(1)).toBe(3);
  expect(massSliderMax(1000)).toBe(3);
  const max = massSliderMax(1299);
  expect(10 ** max).toBeGreaterThanOrEqual(1299);
  expect(Math.abs(10 ** (max - 0.01) / 1299 - 1)).toBeLessThan(0.03);
});
