import * as THREE from 'three';
import { expect, test } from 'vitest';
import { createSolarSystem } from '../src/data/bodies';
import { dayLength, pole, SPIN } from '../src/data/spin';
import { isSlowed, orient, tilt, toScene, turns } from '../src/view/spin';

const bodies = createSolarSystem();
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Degrees between the axis a planet turns around (by the right-hand rule) and that of its orbit. */
function obliquity(name: string): number {
  const planet = bodies.find((b) => b.name === name)!;
  const relative = (key: 'position' | 'velocity') => planet[key].map((x, k) => x - bodies[0][key][k]);
  const orbit = cross(relative('position'), relative('velocity'));
  const axis = pole(SPIN[name]).map((x) => x * Math.sign(SPIN[name].rate));
  const dot = axis.reduce((s, x, k) => s + x * orbit[k], 0);
  return (Math.acos(dot / Math.hypot(...orbit)) * 180) / Math.PI;
}

test('every body has a spin', () => {
  expect(Object.keys(SPIN)).toEqual(bodies.map((b) => b.name));
});

// Obliquity to orbit and sidereal day in hours (NASA planetary fact sheets). Neptune's day there is the 16.11 hours
// of Voyager 2, while the IAU has used 15.966 hours since its 2015 report.
test.each([
  ['Mercury', 0.034, 1407.6], ['Venus', 177.36, 5832.6], ['Earth', 23.44, 23.9345], ['Mars', 25.19, 24.6229],
  ['Jupiter', 3.13, 9.925], ['Saturn', 26.73, 10.656], ['Uranus', 97.77, 17.24], ['Neptune', 28.32, 15.966],
])('%s has its real tilt and day', (name, degrees, hours) => {
  expect(Math.abs(obliquity(name) - degrees)).toBeLessThan(0.1);
  expect(Math.abs((dayLength(SPIN[name]) * 24) / hours - 1)).toBeLessThan(0.001);
});

/** How a point on the equator moves on screen for a camera above the ecliptic: positive is counterclockwise. */
function turning(name: string): number {
  const spin = SPIN[name], q = new THREE.Quaternion();
  const point = (angle: number) => {
    orient(tilt(spin), angle, q);
    return new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  };
  return Math.sign(point(0).cross(point(turns(spin, 0.01, 1))).y);
}

test('Venus turns backward and Uranus is tipped on its side', () => {
  expect(turning('Earth')).toBe(1);
  expect(turning('Mars')).toBe(1);
  expect(turning('Venus')).toBe(-1);
  // Uranus's axis lies within 10 degrees of flat in the drawn scene.
  const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(tilt(SPIN.Uranus));
  expect(Math.abs(axis.y)).toBeLessThan(Math.sin((10 * Math.PI) / 180));
});

test('the drawn north pole goes through the same axis change as positions', () => {
  for (const spin of Object.values(SPIN)) {
    const drawn = new THREE.Vector3(0, 1, 0).applyQuaternion(tilt(spin));
    expect(drawn.distanceTo(toScene(pole(spin)))).toBeLessThan(1e-12);
  }
});

test('noon at the start is over the right part of Earth', () => {
  // On 1 January 2000 at 12:00 the Sun stood almost over Greenwich, about 23 degrees south.
  const q = new THREE.Quaternion();
  orient(tilt(SPIN.Earth), SPIN.Earth.meridian / 360, q);
  const earth = bodies.find((b) => b.name === 'Earth')!;
  const sun = toScene(earth.position.map((x, k) => bodies[0].position[k] - x) as [number, number, number]).normalize().applyQuaternion(q.invert());
  // Three.js maps: longitude 0 on +x, and 90 degrees east on -z.
  expect((Math.atan2(-sun.z, sun.x) * 180) / Math.PI).toBeCloseTo(0.8, 0);
  expect((Math.asin(sun.y) * 180) / Math.PI).toBeCloseTo(-23, 0);
});

test('Earth turns once a second at 1 day per second, and nothing turns faster', () => {
  expect(turns(SPIN.Earth, 1, 1)).toBeCloseTo(1, 2);
  expect(isSlowed(SPIN.Earth, 1)).toBe(false);
  expect(isSlowed(SPIN.Earth, 20)).toBe(true);
  for (const spin of Object.values(SPIN)) {
    expect(turns(spin, 3652.5 / 60, 1 / 60)).toBeCloseTo(Math.sign(spin.rate) / 60, 12);
    expect(turns(spin, 0, 1)).toBeCloseTo(0, 12);
  }
});
