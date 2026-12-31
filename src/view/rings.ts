import * as THREE from 'three';
import { loadTexture, RINGS } from './textures';

// The main rings, from the C ring's inner edge to the A ring's outer edge, in Saturn radii.
const INNER = 1.24;
const OUTER = 2.27;

/** A flat ring around the equator, whose texture runs from the inner edge (u = 0) to the outer edge (u = 1). */
export function ringGeometry(inner = INNER, outer = OUTER): THREE.BufferGeometry {
  const geometry = new THREE.RingGeometry(inner, outer, 128);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (Math.hypot(position.getX(i), position.getY(i)) - inner) / (outer - inner), 0.5);
  }
  return geometry.rotateX(-Math.PI / 2);
}

/** Saturn's rings, plain until `load` has brought in their bands. */
export class Rings {
  private readonly material = new THREE.MeshBasicMaterial({
    color: '#cbbd86', side: THREE.DoubleSide, transparent: true, opacity: 0.6, depthWrite: false,
  });
  readonly mesh = new THREE.Mesh(ringGeometry(), this.material);
  private asked = false;

  constructor(private readonly changed: () => void) {}

  load(): void {
    if (this.asked) return;
    this.asked = true;
    loadTexture(RINGS, (texture) => {
      this.material.map = texture;
      // The image is dark, for use on a black page. Lift it to about the brightness of Saturn.
      this.material.color.setRGB(2.6, 2.4, 2);
      this.material.opacity = 1;
      this.material.needsUpdate = true;
      this.changed();
    });
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
  }
}
