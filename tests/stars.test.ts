import { expect, test } from 'vitest';
import { CONSTELLATIONS } from '../src/data/constellations';
import { STAR_NAMES } from '../src/data/star-names';
import { STARS, STAR_FIELDS } from '../src/data/stars';
import { eclipticDirection, sceneDirection, starColor, starDirection, starOpacity, starSize, STAR_ROWS } from '../src/view/sky';

const rows = Array.from({ length: STARS.length / STAR_FIELDS }, (_, i) => STARS.slice(i * STAR_FIELDS, (i + 1) * STAR_FIELDS));
const star = (name: string) => rows.find((r) => r[0] === STAR_NAMES.find((s) => s.name === name)!.hip)!;
const degrees = 180 / Math.PI;

test('the stars have unique numbers and values in range', () => {
  expect(rows.length).toBeGreaterThan(1500);
  expect(new Set(rows.map((r) => r[0])).size).toBe(rows.length);
  for (const [hip, ra, dec, magnitude, bv] of rows) {
    expect(Number.isInteger(hip) && hip > 0 && hip <= 120_404, `${hip}`).toBe(true);
    expect(ra >= 0 && ra < 360 && Math.abs(dec) <= 90 && magnitude <= 5, `${hip}`).toBe(true);
    expect(Number.isNaN(bv) || (bv >= -0.5 && bv < 3), `${hip}`).toBe(true);
  }
});

test('Sirius is the brightest star', () => {
  expect(rows.reduce((a, b) => (b[3] < a[3] ? b : a))).toBe(star('Sirius'));
});

test.each([['Sirius', 104.08, -39.61], ['Polaris', 88.57, 66.1], ['Regulus', 149.83, 0.46]])('%s is in its real place in the ecliptic frame', (name, longitude, latitude) => {
  const [, ra, dec] = star(name);
  const [x, y, z] = eclipticDirection(ra, dec);
  expect(Math.abs(Math.atan2(y, x) * degrees - longitude)).toBeLessThan(0.1);
  expect(Math.abs(Math.asin(z) * degrees - latitude)).toBeLessThan(0.1);
  // The scene has the ecliptic flat, with its north up.
  expect(sceneDirection(ra, dec).toArray()).toEqual([x, z, -y]);
});

test('the sky is not mirrored', () => {
  // With north up, east is to the left in the sky: Betelgeuse is upper left of Rigel, and left of Bellatrix.
  const [rigel, betelgeuse, bellatrix] = ['Rigel', 'Betelgeuse', 'Bellatrix'].map((n) => starDirection(star(n)[0]));
  const north = sceneDirection(0, 90);
  const right = rigel.clone().cross(north); // looking at Rigel with north up
  expect(betelgeuse.dot(right)).toBeLessThan(0);
  expect(betelgeuse.dot(right)).toBeLessThan(bellatrix.dot(right));
  expect(betelgeuse.dot(north)).toBeGreaterThan(rigel.dot(north));
});

test('B-V becomes a subtle color', () => {
  const [r, , b] = starColor(-0.2);
  expect(b).toBe(1);
  expect(r).toBeLessThan(0.8);
  for (const c of starColor(0.35)) expect(c).toBeGreaterThan(0.93);
  const orange = starColor(1.85);
  expect(orange[0]).toBe(1);
  expect(orange[1]).toBeLessThan(0.85);
  expect(orange[2]).toBeLessThan(orange[1]);
  expect(starColor(NaN)).toEqual([1, 1, 1]);
});

test('brighter stars are drawn larger, but smaller than any planet', () => {
  expect(starSize(star('Vega')[3])).toBeGreaterThan(1.8 * starSize(4));
  expect(starSize(star('Sirius')[3])).toBeLessThan(7); // Mercury is drawn at least 7.7 pixels wide
  expect(starSize(5)).toBeGreaterThan(1);
  expect(starOpacity(5)).toBeGreaterThan(0.3);
});

test('every named star is in the data, brightest first, starting with the 20 brightest of all', () => {
  for (const s of STAR_NAMES) expect(STAR_ROWS.has(s.hip), s.name).toBe(true);
  expect(STAR_NAMES.length).toBe(60);
  const magnitudes = STAR_NAMES.map((s) => STARS[STAR_ROWS.get(s.hip)! + 3]);
  expect(magnitudes).toEqual([...magnitudes].sort((a, b) => a - b));
  expect(magnitudes.slice(0, 20)).toEqual(rows.map((r) => r[3]).sort((a, b) => a - b).slice(0, 20));
  const wanted = 'Polaris Dubhe Merak Phecda Megrez Alioth Mizar Alkaid Alnitak Alnilam Mintaka Castor Pollux Alcyone Thuban';
  expect(STAR_NAMES.map((s) => s.name)).toEqual(expect.arrayContaining(wanted.split(' ')));
  for (const s of STAR_NAMES) expect(CONSTELLATIONS.some((c) => c.id === s.in), s.name).toBe(true);
});

test('all 88 constellations have lines, and every star they use is in the data', () => {
  expect(new Set(CONSTELLATIONS.map((c) => c.id)).size).toBe(88);
  for (const c of CONSTELLATIONS) {
    expect(c.lines.length, c.name).toBeGreaterThan(0);
    for (const line of c.lines) {
      expect(line.length, c.name).toBeGreaterThan(1);
      for (const end of line) expect(typeof end !== 'number' || STAR_ROWS.has(end), `${c.name} ${end}`).toBe(true);
    }
  }
});
