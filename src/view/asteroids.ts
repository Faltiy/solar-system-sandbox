import * as THREE from 'three';
import type { Asteroids } from '../sim/asteroids';
import { STEP, type Simulation } from '../sim/simulation';

const PIXELS = 1.6;

/**
 * Draws every asteroid as one set of points. Positions are copied only after the asteroids have moved, and
 * the graphics chip carries them along in between, so slow speeds look smooth and cost next to nothing.
 */
export class AsteroidPoints extends THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  private readonly place: THREE.BufferAttribute;
  private readonly velocity: THREE.BufferAttribute;
  /** The simulation's origin when positions were last copied. */
  private readonly from = new Float64Array(3);
  private copied = -1;

  constructor(private readonly sim: Simulation, private readonly rocks: Asteroids) {
    super(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: {
        ahead: { value: 0 },
        size: { value: PIXELS },
        color: { value: new THREE.Color('#94714f') },
      },
      vertexShader: `
        attribute vec3 velocity;
        uniform float ahead, size;
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position + ahead * velocity, 1.0);
          gl_PointSize = size;
        }`,
      fragmentShader: `
        uniform vec3 color;
        void main() {
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }`,
      depthTest: false,
      depthWrite: false,
    }));
    const buffer = () => new THREE.BufferAttribute(new Float32Array(3 * rocks.total), 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', (this.place = buffer()));
    this.geometry.setAttribute('velocity', (this.velocity = buffer()));
    this.frustumCulled = false;
    this.renderOrder = -1; // before the planets, so that they always end up on top
  }

  /** Bring the picture up to date. `sinceSubstep` is the time in years since the last completed substep. */
  refresh(sinceSubstep: number): void {
    const { sim, rocks, from } = this;
    const { origin, originVel } = sim;
    if (this.copied !== rocks.version) this.upload();
    const { ahead, size } = this.material.uniforms;
    ahead.value = sim.time - rocks.at * STEP + sinceSubstep;
    size.value = PIXELS * Math.min(devicePixelRatio, 2);
    this.position.set(
      from[0] - origin[0] - sinceSubstep * originVel[0],
      from[1] - origin[1] - sinceSubstep * originVel[1],
      from[2] - origin[2] - sinceSubstep * originVel[2],
    );
  }

  private upload(): void {
    const { rocks, from } = this;
    const { x, y, z, vx, vy, vz, left } = rocks;
    const place = this.place.array, velocity = this.velocity.array;
    // Relative to a nearby origin, so nothing is lost to rounding when the system has drifted far.
    const ox = (from[0] = this.sim.origin[0]), oy = (from[1] = this.sim.origin[1]), oz = (from[2] = this.sim.origin[2]);
    for (let i = 0, k = 0; i < left; i++, k += 3) {
      place[k] = x[i] - ox; place[k + 1] = y[i] - oy; place[k + 2] = z[i] - oz;
      velocity[k] = vx[i]; velocity[k + 1] = vy[i]; velocity[k + 2] = vz[i];
    }
    this.place.needsUpdate = this.velocity.needsUpdate = true;
    this.geometry.setDrawRange(0, left);
    this.copied = rocks.version;
  }
}
