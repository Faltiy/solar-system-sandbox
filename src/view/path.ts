import * as THREE from 'three';
import type { Prediction } from '../sim/predict';
import type { View } from './view';

const DASH = 7; // pixels, about
const GAP = 0.9; // of a dash

/** The dashed line for where a body is heading, and a mark where it will hit something. */
export class PathLine {
  private readonly line: THREE.Line<THREE.BufferGeometry, THREE.LineDashedMaterial>;
  private readonly places: THREE.BufferAttribute;
  private readonly lengths: THREE.BufferAttribute;
  private readonly mark = document.createElement('div');
  private readonly v = new THREE.Vector3();

  constructor(private readonly view: View, labels: HTMLElement, room: number) {
    const geometry = new THREE.BufferGeometry();
    this.places = new THREE.BufferAttribute(new Float32Array(3 * room), 3).setUsage(THREE.DynamicDrawUsage);
    this.lengths = new THREE.BufferAttribute(new Float32Array(room), 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.places);
    geometry.setAttribute('lineDistance', this.lengths);
    this.line = new THREE.Line(geometry, new THREE.LineDashedMaterial({
      color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false,
    }));
    this.line.frustumCulled = false;
    this.line.renderOrder = 1; // over the line behind the planet
    view.ecliptic.add(this.line);
    this.mark.className = 'path-hit';
    labels.append(this.mark);
    this.hide();
  }

  hide(): void {
    this.line.visible = false;
    this.mark.hidden = true;
  }

  /** Draw a path from a starting place, in ecliptic coordinates. */
  show(path: Prediction, x: number, y: number, z: number): void {
    const { line, places, lengths, view: { camera }, v } = this;
    // Dashes keep about the same size on screen. Going up in doublings stops them creeping while zooming.
    const height = camera.view?.fullHeight ?? innerHeight;
    const perPixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(v.set(x, z, -y))) / height;
    const dash = 2 ** Math.round(Math.log2(DASH * perPixel));
    line.material.dashSize = dash;
    line.material.gapSize = GAP * dash;
    const count = path.write(x, y, z, places.array as Float32Array, lengths.array as Float32Array, (1 + GAP) * dash);
    places.clearUpdateRanges();
    lengths.clearUpdateRanges();
    places.addUpdateRange(0, 3 * count);
    lengths.addUpdateRange(0, count);
    places.needsUpdate = lengths.needsUpdate = true;
    line.geometry.setDrawRange(0, count);
    line.visible = true;

    v.set(path.place(0), path.place(2), -path.place(1)).project(camera);
    this.mark.hidden = path.end !== 'collision' || v.z > 1;
    if (this.mark.hidden) return;
    const left = ((v.x + 1) / 2) * (camera.view?.fullWidth ?? innerWidth), top = ((1 - v.y) / 2) * height;
    this.mark.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
  }
}
