import * as THREE from 'three';

/** Radius of the glow, in drawn Sun radii. Less than half the way to Mercury. */
export const GLOW_RADIUS = 3;
const SIZE = 128;

/** Brightness of the glow at a distance from the Sun's center, in Sun radii. It is 0, and flat, at the outer edge. */
export function glowAt(distance: number): number {
  const out = Math.max(0, Math.min(1, (GLOW_RADIUS - distance) / (GLOW_RADIUS - 1)));
  return 0.55 * out ** 3;
}

/** A soft light around the Sun. As a child of the Sun it comes and goes with it, and it only ever adds light. */
export function makeGlow(): THREE.Sprite {
  const data = new Uint8Array(4 * SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const distance = Math.hypot(x + 0.5 - SIZE / 2, y + 0.5 - SIZE / 2) / (SIZE / 2) * GLOW_RADIUS;
      data.fill(255, 4 * (y * SIZE + x), 4 * (y * SIZE + x) + 3);
      data[4 * (y * SIZE + x) + 3] = Math.round(255 * glowAt(distance));
    }
  }
  const map = new THREE.DataTexture(data, SIZE, SIZE);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: '#ffb347', blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(2 * GLOW_RADIUS);
  return glow;
}
