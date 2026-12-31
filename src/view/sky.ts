import * as THREE from 'three';
import { CONSTELLATIONS, type LineEnd } from '../data/constellations';
import { STARS, STAR_FIELDS } from '../data/stars';
import type { Vec3 } from '../sim/elements';

const RADIANS = Math.PI / 180;
const TILT = 23.4393 * RADIANS; // between Earth's equator and the ecliptic, J2000

/** Turn right ascension and declination in degrees into a direction in the ecliptic frame the planets use. */
export function eclipticDirection(ra: number, dec: number): Vec3 {
  const a = ra * RADIANS, d = dec * RADIANS;
  const x = Math.cos(d) * Math.cos(a), y = Math.cos(d) * Math.sin(a), z = Math.sin(d);
  return [x, y * Math.cos(TILT) + z * Math.sin(TILT), z * Math.cos(TILT) - y * Math.sin(TILT)];
}

/** The same direction in the scene, where the ecliptic lies flat. */
export function sceneDirection(ra: number, dec: number): THREE.Vector3 {
  const [x, y, z] = eclipticDirection(ra, dec);
  return new THREE.Vector3(x, z, -y);
}

/** Red, green and blue from 0 to 1 for a star's B-V color. A star with no B-V is white. */
export function starColor(bv: number): Vec3 {
  if (Number.isNaN(bv)) return [1, 1, 1];
  // Temperature from Ballesteros 2012, then Tanner Helland's fit to the color of a glowing body.
  const c = 0.92 * Math.min(Math.max(bv, -0.4), 2);
  const t = 46 * (1 / (c + 1.7) + 1 / (c + 0.62));
  const rgb = t > 66
    ? [329.7 * (t - 60) ** -0.1332, 288.12 * (t - 60) ** -0.0755, 255]
    : [255, 99.47 * Math.log(t) - 161.12, 138.52 * Math.log(t - 10) - 305.04];
  return rgb.map((v) => Math.min(Math.max(v / 255, 0), 1)) as Vec3;
}

/** Width in pixels. The brightest star stays smaller than Mercury, the smallest planet on screen. */
export const starSize = (magnitude: number) => 1.6 + 0.6 * (5 - magnitude);
export const starOpacity = (magnitude: number) => Math.min(1, 0.45 + 0.15 * (5 - magnitude));

/** Where each star is in STARS, by Hipparcos number. */
export const STAR_ROWS: ReadonlyMap<number, number> = new Map(
  Array.from({ length: STARS.length / STAR_FIELDS }, (_, i) => [STARS[i * STAR_FIELDS], i * STAR_FIELDS]),
);

export function starDirection(hip: number): THREE.Vector3 {
  const row = STAR_ROWS.get(hip);
  if (row === undefined) throw new Error(`No star with Hipparcos number ${hip}`);
  return sceneDirection(STARS[row + 1], STARS[row + 2]);
}

const endDirection = (end: LineEnd) => (typeof end === 'number' ? starDirection(end) : sceneDirection(end[0], end[1]));

// The sky has directions but no distance: it turns with the camera, never moves, and is behind everything.
const PLACE = `
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = gl_Position.w;`;

export function makeStars(): { points: THREE.Points; pixelRatio: { value: number } } {
  const count = STARS.length / STAR_FIELDS;
  const position = new Float32Array(3 * count), tint = new Float32Array(4 * count), size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [, ra, dec, magnitude, bv] = STARS.slice(i * STAR_FIELDS, (i + 1) * STAR_FIELDS);
    sceneDirection(ra, dec).toArray(position, 3 * i);
    tint.set([...starColor(bv), starOpacity(magnitude)], 4 * i);
    size[i] = starSize(magnitude);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
  geometry.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const pixelRatio = { value: 1 };
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { pixelRatio },
    vertexShader: `
      attribute vec4 tint;
      attribute float size;
      uniform float pixelRatio;
      varying vec4 color;
      varying float across;
      void main() {
        color = tint;
        across = size * pixelRatio;
        gl_PointSize = across + 1.0;${PLACE}
      }`,
    fragmentShader: `
      varying vec4 color;
      varying float across;
      void main() {
        float fromCenter = length(gl_PointCoord - 0.5) * (across + 1.0);
        gl_FragColor = vec4(color.rgb, color.a * clamp(across / 2.0 + 0.5 - fromCenter, 0.0, 1.0));
      }`,
    transparent: true, depthWrite: false,
  }));
  points.renderOrder = -1;
  points.frustumCulled = false;
  return { points, pixelRatio };
}

/** The constellation lines, and the middle of each figure. */
export function makeConstellations(): { lines: THREE.LineSegments; middles: THREE.Vector3[] } {
  const position: number[] = [];
  const middles = CONSTELLATIONS.map((c) => {
    const middle = new THREE.Vector3();
    for (const line of c.lines) {
      const ends = line.map(endDirection);
      for (const e of ends) middle.add(e);
      for (let i = 1; i < ends.length; i++) position.push(...ends[i - 1], ...ends[i]);
    }
    return middle.normalize();
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  const lines = new THREE.LineSegments(geometry, new THREE.ShaderMaterial({
    vertexShader: `void main() {${PLACE} }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(0.5, 0.6, 0.9, 0.3); }',
    transparent: true, depthWrite: false,
  }));
  lines.renderOrder = -2;
  lines.frustumCulled = false;
  return { lines, middles };
}
