import { G } from './units';

export type Vec3 = [number, number, number];

/** Orbital elements in the form JPL publishes them. Distances in AU, angles in degrees. */
export interface OrbitalElements {
  a: number;
  e: number;
  inclination: number;
  meanLongitude: number;
  perihelionLongitude: number;
  nodeLongitude: number;
}

const RAD = Math.PI / 180;

export function solveKepler(meanAnomaly: number, e: number): number {
  let E = meanAnomaly + e * Math.sin(meanAnomaly);
  for (let i = 0; i < 50; i++) {
    const dE = (meanAnomaly - (E - e * Math.sin(E))) / (1 - e * Math.cos(E));
    E += dE;
    if (Math.abs(dE) < 1e-14) break;
  }
  return E;
}

/** Position and velocity relative to the Sun, in the J2000 ecliptic frame. */
export function elementsToState(el: OrbitalElements, mass: number): { position: Vec3; velocity: Vec3 } {
  const { a, e } = el;
  const I = el.inclination * RAD;
  const node = el.nodeLongitude * RAD;
  const w = (el.perihelionLongitude - el.nodeLongitude) * RAD;
  let M = ((el.meanLongitude - el.perihelionLongitude) % 360) * RAD;
  if (M > Math.PI) M -= 2 * Math.PI;
  if (M < -Math.PI) M += 2 * Math.PI;
  const E = solveKepler(M, e);

  const b = a * Math.sqrt(1 - e * e);
  const rate = Math.sqrt((G * (1 + mass)) / a ** 3) / (1 - e * Math.cos(E));
  const toEcliptic = (x: number, y: number): Vec3 => [
    (Math.cos(w) * Math.cos(node) - Math.sin(w) * Math.sin(node) * Math.cos(I)) * x +
      (-Math.sin(w) * Math.cos(node) - Math.cos(w) * Math.sin(node) * Math.cos(I)) * y,
    (Math.cos(w) * Math.sin(node) + Math.sin(w) * Math.cos(node) * Math.cos(I)) * x +
      (-Math.sin(w) * Math.sin(node) + Math.cos(w) * Math.cos(node) * Math.cos(I)) * y,
    Math.sin(w) * Math.sin(I) * x + Math.cos(w) * Math.sin(I) * y,
  ];
  return {
    position: toEcliptic(a * (Math.cos(E) - e), b * Math.sin(E)),
    velocity: toEcliptic(-a * Math.sin(E) * rate, b * Math.cos(E) * rate),
  };
}

/** Write the point at eccentric anomaly `E` (radians) on an orbit to `out`, starting at index `at`. */
export function orbitPoint(el: OrbitalElements, E: number, out: Float32Array | Float64Array, at: number): void {
  const I = el.inclination * RAD, node = el.nodeLongitude * RAD, w = (el.perihelionLongitude - el.nodeLongitude) * RAD;
  const x = el.a * (Math.cos(E) - el.e), y = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
  // Turn by the argument of perihelion, tilt by the inclination, then turn by the node.
  const along = Math.cos(w) * x - Math.sin(w) * y, across = Math.sin(w) * x + Math.cos(w) * y;
  out[at] = Math.cos(node) * along - Math.sin(node) * Math.cos(I) * across;
  out[at + 1] = Math.sin(node) * along + Math.cos(node) * Math.cos(I) * across;
  out[at + 2] = Math.sin(I) * across;
}
