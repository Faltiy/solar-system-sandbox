import { orbitPoint, solveKepler, type OrbitalElements } from '../sim/elements';
import { DAYS_PER_YEAR } from '../sim/units';
import { createSolarSystem } from './bodies';

/*
 * Source: JPL "Approximate Positions of the Planets", Table 1, fitted to the years 1800 to 2050.
 * a, e, inclination, mean longitude, longitude of perihelion and longitude of the node, each on
 * 1 January 2000, 12:00 TDB, and as a change per century. J2000 ecliptic frame, measured from the Sun.
 * "Earth" is the center of the Earth and Moon, as in bodies.ts. https://ssd.jpl.nasa.gov/planets/approx_pos.html
 */
type Six = [number, number, number, number, number, number];
const TABLE: Record<string, [start: Six, perCentury: Six]> = {
  Mercury: [[0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  Venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
  Earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
  Mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  Jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  Saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
  Uranus: [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503], [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
  Neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]],
};

/** The years the table covers, counted from 1 January 2000 like the simulation's time. */
export const TABLE_START = -200;
export const TABLE_END = 50;

const real = createSolarSystem();
const total = real.reduce((sum, b) => sum + b.mass, 0);
/** The planets in the table, with their real masses as a share of everything's. */
export const REAL_ORBITS = real.filter((b) => b.name in TABLE).map((b) => ({ name: b.name, color: b.color, share: b.mass / total }));

/** A planet's real orbit at a time in years since 2000. Fills in and returns `out`. */
export function realOrbit(planet: number, years: number, out = {} as OrbitalElements): OrbitalElements {
  const [start, rate] = TABLE[REAL_ORBITS[planet].name];
  const centuries = (years * DAYS_PER_YEAR) / 36525;
  out.a = start[0] + centuries * rate[0];
  out.e = start[1] + centuries * rate[1];
  out.inclination = start[2] + centuries * rate[2];
  out.meanLongitude = start[3] + centuries * rate[3];
  out.perihelionLongitude = start[4] + centuries * rate[4];
  out.nodeLongitude = start[5] + centuries * rate[5];
  return out;
}

const orbit = {} as OrbitalElements;

/**
 * Where every planet really is at a time in years since 2000, from the Sun: x, y and z for each in turn.
 * Fills `sun` with the Sun's place from the center of mass. The planets' pull moves it about.
 */
export function realPlaces(years: number, out: Float32Array | Float64Array, sun: number[]): void {
  sun[0] = sun[1] = sun[2] = 0;
  for (let i = 0; i < REAL_ORBITS.length; i++) {
    realOrbit(i, years, orbit);
    const M = (((orbit.meanLongitude - orbit.perihelionLongitude) % 360) * Math.PI) / 180;
    orbitPoint(orbit, solveKepler(M, orbit.e), out, 3 * i);
    for (let k = 0; k < 3; k++) sun[k] -= REAL_ORBITS[i].share * out[3 * i + k];
  }
}
