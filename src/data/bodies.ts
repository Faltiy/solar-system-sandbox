import type { Vec3 } from '../sim/elements';
import { DAYS_PER_YEAR, KM_PER_AU, SUN_GM } from '../sim/units';

/*
 * Sources
 * - Positions and velocities: JPL Horizons (DE441) on 1 January 2000, 12:00 TDB, in the J2000 ecliptic
 *   frame, from the solar system's barycenter. Each planet is the center of its whole moon system, to
 *   match the masses. https://ssd.jpl.nasa.gov/horizons/
 * - Masses: GM values from JPL DE440, as a ratio to the Sun's GM. Planets with moons use the
 *   whole system; Earth is the Earth and Moon combined.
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

interface BodyData {
  name: string;
  color: string;
  /** km^3/s^2 */
  gm: number;
  radiusKm: number;
  /** AU */
  position: Vec3;
  /** AU per day */
  velocity: Vec3;
}

const BODIES: BodyData[] = [
  { name: 'Sun', color: '#ffcc4d', gm: SUN_GM, radiusKm: 695_700,
    position: [-0.007137179161607904, -0.002795997495567612, 0.0002062985061910257],
    velocity: [5.378460339618783e-06, -7.406916207973516e-06, -9.43429343213747e-08] },
  { name: 'Mercury', color: '#b8aca0', gm: 22031.868551, radiusKm: 2439.4,
    position: [-0.1372307845370601, -0.450083615630924, -0.02439200845186075],
    velocity: [0.02137177412835578, -0.006455396660044872, -0.002487957757771483] },
  { name: 'Venus', color: '#f2d48a', gm: 324858.592, radiusKm: 6051.8,
    position: [-0.725439475506997, -0.03545030569537367, 0.04122048053303724],
    velocity: [0.0008034959761149407, -0.02030262561844178, -0.0003235458586621571] },
  { name: 'Earth', color: '#4f9dff', gm: 398600.435507 + 4902.800118, radiusKm: 6371.0084,
    position: [-0.1842959633455135, 0.9644233549653828, 0.0002051592306825703],
    velocity: [-0.01719773059488726, -0.003171318776957088, -7.01012629730178e-08] },
  { name: 'Mars', color: '#f0623c', gm: 42828.375816, radiusKm: 3389.5,
    position: [1.383578742584679, -0.01621231564790753, -0.03426136426966323],
    velocity: [0.0006768779813732038, 0.01517984117494233, 0.0003015574196696519] },
  { name: 'Jupiter', color: '#d99a6c', gm: 126712764.1, radiusKm: 69911,
    position: [3.994039981964449, 2.935780109470535, -0.1015789781275531],
    velocity: [-0.004562935066413099, 0.006435799094013335, 7.548517732342305e-05] },
  { name: 'Saturn', color: '#e8dc9c', gm: 37940584.8418, radiusKm: 58232,
    position: [6.399271680371201, 6.567193619416989, -0.3688701277386623],
    velocity: [-0.004286973413503631, 0.003882908781806891, 0.0001028535064646593] },
  { name: 'Uranus', color: '#7fe3dc', gm: 5794556.4, radiusKm: 25362,
    position: [14.42471943522018, -13.73711746626653, -0.2379353892930592],
    velocity: [0.002683484051759769, 0.002665288979504713, -2.486640648937235e-05] },
  { name: 'Neptune', color: '#7a7dff', gm: 6836527.10058, radiusKm: 24622,
    position: [16.80490978889128, -24.99455888678026, 0.1274291784264387],
    velocity: [0.002584652719387356, 0.001769493903808153, -9.600395792023743e-05] },
];

/** The Sun and eight planets on 1 January 2000, shifted so the system has no net drift. */
export function createSolarSystem(): Body[] {
  const bodies: Body[] = BODIES.map((b) => ({
    name: b.name,
    color: b.color,
    mass: b.gm / SUN_GM,
    radius: b.radiusKm / KM_PER_AU,
    position: [...b.position],
    velocity: b.velocity.map((v) => v * DAYS_PER_YEAR) as Vec3,
  }));
  const total = bodies.reduce((sum, b) => sum + b.mass, 0);
  for (const key of ['position', 'velocity'] as const) {
    for (let axis = 0; axis < 3; axis++) {
      const mean = bodies.reduce((sum, b) => sum + b.mass * b[key][axis], 0) / total;
      for (const b of bodies) b[key][axis] -= mean;
    }
  }
  return bodies;
}
