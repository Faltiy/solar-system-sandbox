import * as THREE from 'three';
import type { Trail } from '../sim/trail';

const vertexShader = `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float last;
uniform float capacity;
varying float strength;
void main() {
  strength = pow(max(0.0, 1.0 - (last - float(gl_VertexID)) / capacity), 1.5);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
const fragmentShader = `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
varying float strength;
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(color, strength);
  #include <colorspace_fragment>
}`;

/** A line drawn straight from a trail's own memory, fading toward its oldest point. Ecliptic coordinates. */
export class TrailLine extends THREE.Line<THREE.BufferGeometry, THREE.ShaderMaterial> {
  private readonly points: THREE.BufferAttribute;

  constructor(private readonly trail: Trail, color: string) {
    const geometry = new THREE.BufferGeometry();
    const points = new THREE.BufferAttribute(trail.data, 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', points);
    super(geometry, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false,
      uniforms: { color: { value: new THREE.Color(color) }, last: { value: 0 }, capacity: { value: trail.capacity + 1 } },
    }));
    this.points = points;
    this.frustumCulled = false;
  }

  /** Send what changed to the graphics chip. Without a `head` the line ends at its last saved point. */
  refresh(head: THREE.Vector3 | null): void {
    const { trail, points } = this;
    if (head) trail.setHead(head.x, -head.z, head.y);
    trail.takeChanges((start, count) => points.addUpdateRange(start, count));
    points.needsUpdate = true;
    this.geometry.setDrawRange(trail.first, trail.length + (head ? 1 : 0));
    this.material.uniforms.last.value = trail.first + trail.length;
  }
}
