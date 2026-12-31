import type { Vec3 } from '../sim/elements';

/*
 * Sources
 * - Poles, prime meridians and turning rates: IAU Working Group on Cartographic Coordinates and Rotational
 *   Elements 2015 (Archinal et al. 2018, https://doi.org/10.1007/s10569-017-9805-5), as published in NASA NAIF's
 *   pck00011.tpc. https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc
 *   Values are for 1 January 2000, 12:00 TDB, with the small periodic terms added in.
 * - Jupiter, Saturn, Uranus and Neptune turn at the rate of their magnetic fields. Their clouds differ a little.
 * - Venus is the solid planet. Its cloud tops really circle it in about 4 days.
 */

export interface Spin {
  /** Direction of the IAU north pole, in degrees of right ascension and declination (J2000 equator). */
  poleRa: number;
  poleDec: number;
  /** Angle of the prime meridian at the start, in degrees. */
  meridian: number;
  /** Degrees per day, measured against the stars. Negative turns backward, seen from above the north pole. */
  rate: number;
}

export const SPIN: Readonly<Record<string, Spin>> = {
  Sun: { poleRa: 286.13, poleDec: 63.87, meridian: 84.176, rate: 14.1844 },
  Mercury: { poleRa: 281.0103, poleDec: 61.4155, meridian: 329.5999, rate: 6.1385108 },
  Venus: { poleRa: 272.76, poleDec: 67.16, meridian: 160.2, rate: -1.4813688 },
  Earth: { poleRa: 0, poleDec: 90, meridian: 190.147, rate: 360.9856235 },
  Mars: { poleRa: 317.6809, poleDec: 52.8864, meridian: 176.6321, rate: 350.891982443 },
  Jupiter: { poleRa: 268.0572, poleDec: 64.4958, meridian: 284.95, rate: 870.536 },
  Saturn: { poleRa: 40.589, poleDec: 83.537, meridian: 38.9, rate: 810.7939024 },
  Uranus: { poleRa: 257.311, poleDec: -15.175, meridian: 203.81, rate: -501.1600928 },
  Neptune: { poleRa: 299.3337, poleDec: 42.9504, meridian: 249.996, rate: 541.1397757 },
};

const RADIANS = Math.PI / 180;
/** Tilt of Earth's equator to the ecliptic at J2000 (IAU 1976, as used by JPL Horizons): 84381.448 arcseconds. */
const OBLIQUITY = (84381.448 / 3600) * RADIANS;

/** Turn a direction from J2000 equator coordinates to the J2000 ecliptic coordinates the simulation uses. */
export function toEcliptic([x, y, z]: Vec3): Vec3 {
  const c = Math.cos(OBLIQUITY), s = Math.sin(OBLIQUITY);
  return [x, c * y + s * z, c * z - s * y];
}

/** Unit vector along a body's IAU north pole, in ecliptic coordinates. */
export function pole({ poleRa, poleDec }: Pick<Spin, 'poleRa' | 'poleDec'>): Vec3 {
  const a = poleRa * RADIANS, d = poleDec * RADIANS;
  return toEcliptic([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]);
}

/** Unit vector to where the body's equator rises through Earth's, from which its meridian is measured. */
export function node({ poleRa }: Spin): Vec3 {
  const a = poleRa * RADIANS;
  return toEcliptic([-Math.sin(a), Math.cos(a), 0]);
}

/** Days for one turn against the stars. */
export const dayLength = (spin: Spin): number => 360 / Math.abs(spin.rate);
