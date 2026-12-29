import { elementsToState, type OrbitalElements, type Vec3 } from '../sim/elements';
import { KM_PER_AU } from '../sim/units';

/*
 * Sources
 * - Orbital elements: JPL "Approximate Positions of the Planets", Table 1, at epoch J2000
 *   (1 January 2000, 12:00). https://ssd.jpl.nasa.gov/planets/approx_pos.html
 * - Masses: GM values from JPL DE440, as a ratio to the Sun's GM. Planets with moons use the
 *   whole system; Earth is the Earth and Moon combined, matching JPL's elements.
 *   https://ssd.jpl.nasa.gov/astro_par.html
 * - Planet radii: JPL mean radii. https://ssd.jpl.nasa.gov/planets/phys_par.html
 * - Sun radius: IAU 2015 Resolution B3 nominal value, 695,700 km.
 * - Colors: chosen for this app to be easy to tell apart. They are not measurements.
 */

export interface Body {
  name: string;
  color: string;
  /** Solar masses. */
  mass: number;
  /** AU. */
  radius: number;
  /** AU, relative to the system's center of mass. */
  position: Vec3;
  /** AU per year. */
  velocity: Vec3;
}

interface PlanetData {
  name: string;
  color: string;
  /** km^3/s^2 */
  gm: number;
  radiusKm: number;
  elements: OrbitalElements;
}

const SUN_GM = 132_712_440_041.279419;

const el = (
  a: number,
  e: number,
  inclination: number,
  meanLongitude: number,
  perihelionLongitude: number,
  nodeLongitude: number,
): OrbitalElements => ({ a, e, inclination, meanLongitude, perihelionLongitude, nodeLongitude });

const PLANETS: PlanetData[] = [
  { name: 'Mercury', color: '#b8aca0', gm: 22031.868551, radiusKm: 2439.4,
    elements: el(0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593) },
  { name: 'Venus', color: '#f2d48a', gm: 324858.592, radiusKm: 6051.8,
    elements: el(0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255) },
  { name: 'Earth', color: '#4f9dff', gm: 398600.435507 + 4902.800118, radiusKm: 6371.0084,
    elements: el(1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0) },
  { name: 'Mars', color: '#f0623c', gm: 42828.375816, radiusKm: 3389.5,
    elements: el(1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891) },
  { name: 'Jupiter', color: '#d99a6c', gm: 126712764.1, radiusKm: 69911,
    elements: el(5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909) },
  { name: 'Saturn', color: '#e8dc9c', gm: 37940584.8418, radiusKm: 58232,
    elements: el(9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448) },
  { name: 'Uranus', color: '#7fe3dc', gm: 5794556.4, radiusKm: 25362,
    elements: el(19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503) },
  { name: 'Neptune', color: '#7a7dff', gm: 6836527.10058, radiusKm: 24622,
    elements: el(30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574) },
];

/** The Sun and eight planets on 1 January 2000, shifted so the system has no net drift. */
export function createSolarSystem(): Body[] {
  const bodies: Body[] = [
    { name: 'Sun', color: '#ffcc4d', mass: 1, radius: 695_700 / KM_PER_AU, position: [0, 0, 0], velocity: [0, 0, 0] },
    ...PLANETS.map((p) => {
      const mass = p.gm / SUN_GM;
      return { name: p.name, color: p.color, mass, radius: p.radiusKm / KM_PER_AU, ...elementsToState(p.elements, mass) };
    }),
  ];
  const total = bodies.reduce((sum, b) => sum + b.mass, 0);
  for (const key of ['position', 'velocity'] as const) {
    for (let axis = 0; axis < 3; axis++) {
      const mean = bodies.reduce((sum, b) => sum + b.mass * b[key][axis], 0) / total;
      for (const b of bodies) b[key][axis] -= mean;
    }
  }
  return bodies;
}
