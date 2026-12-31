import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { formatDay } from '../src/features/looks';
import { glowAt, GLOW_RADIUS } from '../src/view/glow';
import { ringGeometry } from '../src/view/rings';
import { RINGS, SURFACES } from '../src/view/textures';

const size = (names: string[]) => names.reduce((sum, name) => sum + statSync(fileURLToPath(SURFACES[name])).size, 0);

test('every body has a surface, and the images stay small', () => {
  expect(Object.keys(SURFACES)).toEqual(createSolarSystem().map((b) => b.name));
  expect(existsSync(fileURLToPath(RINGS))).toBe(true);
  expect(size(['Earth'])).toBeLessThan(500_000);
  expect(size(['Mercury', 'Venus', 'Mars'])).toBeLessThan(1_000_000);
  expect(size(['Jupiter', 'Saturn', 'Uranus', 'Neptune'])).toBeLessThan(1_000_000);
});

test('the ring texture runs from the inner edge to the outer edge', () => {
  const { position, uv } = ringGeometry().attributes;
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getZ(i));
    expect(position.getY(i)).toBeCloseTo(0, 6);
    expect(1.24 + uv.getX(i) * (2.27 - 1.24)).toBeCloseTo(r, 5);
  }
});

test('the glow fades smoothly to nothing, well inside the orbit of Mercury', () => {
  for (let r = 1; r < GLOW_RADIUS; r += 0.1) expect(glowAt(r + 0.1)).toBeLessThan(glowAt(r));
  expect(glowAt(GLOW_RADIUS)).toBe(0);
  const sun = createSolarSystem()[0];
  expect(GLOW_RADIUS * 10 * sun.radius).toBeLessThan(0.3075 / 2);
});

test('day lengths are written in hours or days', () => {
  expect(formatDay(0.99727)).toBe('23.93 hours');
  expect(formatDay(243.0185)).toBe('243.0 days');
});
