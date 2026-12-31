import * as THREE from 'three';
import type { App } from '../app';
import { reference, velocityFrom } from '../sim/orbit';
import { KM_S_PER_AU_YEAR } from '../sim/units';

const STUB = 18; // pixels, the length at no speed, so there is still a tip to drag
const GROWTH = 13; // pixels per square root of km/s: 47 km/s and 5 km/s both stay easy to see
const HEAD = 13; // pixels
const LONGEST = 1200; // pixels, about 8,000 km/s

/** Pixels from the edge of a body to the tip of its arrow, and back. */
export const arrowLength = (kmPerS: number): number => Math.min(LONGEST, STUB + GROWTH * Math.sqrt(kmPerS));
export const arrowSpeed = (pixels: number): number => (Math.max(0, Math.min(LONGEST, pixels) - STUB) / GROWTH) ** 2;

/** Where the arrow is on screen, for dragging its tip. */
export const tip = { shown: false, x: 0, y: 0 };

/** AU per pixel at a point in the scene. */
export function auPerPixel(camera: THREE.PerspectiveCamera, height: number, at: THREE.Vector3): number {
  const m = camera.matrixWorldInverse.elements;
  const depth = -(m[2] * at.x + m[6] * at.y + m[10] * at.z + m[14]);
  return (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth) / height;
}

/** An arrow from the selected body along its motion as seen from the Sun. */
export function arrow(app: App): void {
  const { view, sim } = app;
  const material = new THREE.MeshBasicMaterial({ color: '#ffcc4d', depthTest: false, transparent: true });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0), material);
  const head = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 16).translate(0, -0.5, 0), material);
  const group = new THREE.Group();
  group.add(shaft, head);
  for (const part of group.children) {
    part.renderOrder = 5;
    part.frustumCulled = false;
  }
  view.scene.add(group);

  let on = true;
  app.display.add({ id: 'arrow', what: 'arrow', key: 'a', change: (show) => { on = show; view.invalidate(); } });

  const up = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3(1, 0, 0), end = new THREE.Vector3();
  let body = -1;
  view.layers.push(() => {
    const i = view.selected;
    group.visible = tip.shown = on && !view.closeup && i >= 0 && sim.present(i) && view.drawn[i].onScreen;
    if (!group.visible) return;
    if (i !== body) direction.set(1, 0, 0);
    body = i;
    const v = velocityFrom(sim, i, reference(sim, i).velocity), speed = Math.hypot(...v);
    if (speed > 1e-9) direction.set(v[0], v[2], -v[1]).divideScalar(speed); // a stopped body keeps its arrow's direction
    const { mesh } = view.drawn[i];
    const canvas = view.controls.domElement as HTMLElement;
    const pixel = auPerPixel(view.camera, canvas.clientHeight, mesh.position);
    const from = mesh.scale.x, length = arrowLength(speed * KM_S_PER_AU_YEAR) * pixel;
    group.position.copy(mesh.position);
    group.quaternion.setFromUnitVectors(up, direction);
    shaft.position.y = from;
    shaft.scale.set(1.3 * pixel, length - 0.8 * HEAD * pixel, 1.3 * pixel);
    head.position.y = from + length;
    head.scale.set(0.4 * HEAD * pixel, HEAD * pixel, 0.4 * HEAD * pixel);
    end.copy(mesh.position).addScaledVector(direction, from + length).project(view.camera);
    tip.shown = Math.abs(end.z) <= 1;
    tip.x = ((end.x + 1) / 2) * canvas.clientWidth;
    tip.y = ((1 - end.y) / 2) * canvas.clientHeight;
  });
}
