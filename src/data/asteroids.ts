import { elementsToState } from '../sim/elements';
import type { Body } from './bodies';

/*
 * Made-up asteroids, spread out the way the real belt is. None of them is a real, named asteroid.
 *
 * Source: the NASA/JPL Small-Body Database (https://ssd-api.jpl.nasa.gov/doc/sbdb_query.html), read on
 * 30 December 2026. The tables count the 5,712 main-belt and outer-belt asteroids brighter than absolute
 * magnitude 13 whose average distance is 2.1 to 3.3 AU. That limit leaves out the small ones, which are
 * only well known in the near part of the belt. The dips in the first table are the Kirkwood gaps, which
 * Jupiter keeps clear.
 *
 * Distance, stretch and tilt are picked separately, so families of asteroids that share all three don't
 * show up. Directions are picked evenly, which is close to the truth but not exact.
 */

/** Average distance from the Sun: 2.1 AU and up, 0.025 AU per entry. */
const DISTANCES = [
  0, 0, 7, 37, 63, 125, 38, 27, 22, 39, 74, 70, 65, 59, 52, 16, 7, 95, 140, 169, 198, 145, 183, 135,
  80, 133, 136, 175, 60, 55, 136, 102, 99, 63, 26, 191, 477, 173, 138, 161, 271, 348, 438, 334, 226, 112, 11, 1,
];
/** Stretch (eccentricity): 0 and up, 0.05 per entry. The 2 above 0.4 are left out. */
const STRETCHES = [543, 1480, 1563, 1296, 561, 198, 59, 10];
/** Tilt to Earth's orbit: 0 degrees and up, 2 per entry. The 1 above 36 is left out. */
const TILTS = [395, 687, 494, 475, 734, 878, 672, 554, 298, 129, 137, 121, 77, 28, 10, 8, 6, 8];
/** Asteroids that come closer to the Sun than this count as Mars-crossers, not as part of the belt. */
const CLOSEST = 1.666; // AU

/** Random numbers from 0 to 1 that are the same every time (the "mulberry32" generator). */
function repeatable(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Pick a value that follows a table of counts, evenly spread within each entry. */
function pick(random: () => number, counts: readonly number[], first: number, width: number): number {
  let left = random() * counts.reduce((sum, n) => sum + n, 0);
  let k = 0;
  while (k < counts.length - 1 && left >= counts[k]) left -= counts[k++];
  return first + (k + Math.min(1, left / counts[k])) * width;
}

/** Starting positions and velocities: x, y, z, then vx, vy, vz for each asteroid. The same every time. */
export function createAsteroids(count: number, sun: Body): Float64Array {
  const random = repeatable(2000);
  const states = new Float64Array(6 * count);
  for (let i = 0; i < count; i++) {
    let a: number, e: number;
    do {
      a = pick(random, DISTANCES, 2.1, 0.025);
      e = pick(random, STRETCHES, 0, 0.05);
    } while (a * (1 - e) < CLOSEST);
    const { position, velocity } = elementsToState({
      a, e,
      inclination: pick(random, TILTS, 0, 2),
      meanLongitude: 360 * random(),
      perihelionLongitude: 360 * random(),
      nodeLongitude: 360 * random(),
    }, 0);
    for (let k = 0; k < 3; k++) {
      states[6 * i + k] = sun.position[k] + position[k];
      states[6 * i + 3 + k] = sun.velocity[k] + velocity[k];
    }
  }
  return states;
}
