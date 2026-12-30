import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Simulation } from '../sim/simulation';
import { Trail } from '../sim/trail';

const TRAIL_POINTS = 1500;
const INNER_RADIUS = 1.75; // AU, just outside Mars
const WHOLE_RADIUS = 31; // AU, just outside Neptune
const TOUCH_RADIUS = 22; // pixels, the smallest click area around a body
const DRAG_LIMIT = 6; // pixels a click may wander before it counts as a drag

interface Drawn {
  mesh: THREE.Mesh;
  /** Smallest size on screen, in pixels. */
  pixels: number;
  /** Drawn radius in AU when zoomed in far enough to pass the smallest size. */
  size: number;
  trail: Trail;
  line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  label: HTMLElement;
  labelWidth: number;
  x: number;
  y: number;
  radius: number;
  onScreen: boolean;
}

/** Draws the simulation. It reads positions and never changes them. */
export class View {
  selected = -1;
  following = false;
  onPick: (body: number) => void = () => {};

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 0.001, 1e7);
  private readonly controls: OrbitControls;
  private readonly drawn: Drawn[];
  private readonly light = new THREE.PointLight('#fff4dd', 3, 0, 0);
  private readonly stars = makeStars();
  private readonly ring: THREE.Mesh;
  private readonly followed = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private showTrails = true;

  constructor(private readonly canvas: HTMLCanvasElement, labels: HTMLElement, private readonly cards: { above: HTMLElement[]; below: HTMLElement }, private readonly sim: Simulation) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    this.scene.background = new THREE.Color('#05070f');
    this.scene.add(this.stars, this.light, new THREE.AmbientLight('#ffffff', 0.55));

    const sphere = new THREE.SphereGeometry(1, 48, 32);
    this.drawn = sim.bodies.map((b, i) => {
      const material = i === 0
        ? new THREE.MeshBasicMaterial({ color: b.color })
        : new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.9 });
      const mesh = new THREE.Mesh(sphere, material);
      const line = makeTrailLine(b.color);
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = b.name;
      labels.append(label);
      this.scene.add(mesh, line);
      // About one saved point per 200th of an orbit, unless the path curves faster than that.
      const orbit = i === 0 ? 12 : Math.hypot(...b.position) ** 1.5;
      return {
        mesh, line, label, labelWidth: label.offsetWidth,
        pixels: i === 0 ? 7 : 2.2 + 1.4 * Math.log10(b.radius * 1e6),
        size: b.radius * (i === 0 ? 10 : 300),
        trail: new Trail(TRAIL_POINTS, Math.max(1, Math.round(orbit * 10))),
        x: 0, y: 0, radius: 0, onScreen: false,
      };
    });

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(1.3, 2.1, 64),
      new THREE.MeshBasicMaterial({ color: '#cbbd86', side: THREE.DoubleSide, transparent: true, opacity: 0.6 }),
    );
    this.ring.rotation.x = -1.1;
    this.drawn[sim.bodies.findIndex((b) => b.name === 'Saturn')]?.mesh.add(this.ring);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.02;
    this.controls.maxDistance = 5000;
    this.listenForPicks();
    const observer = new ResizeObserver(() => this.resize());
    observer.observe(canvas);
    for (const card of [...cards.above, cards.below]) observer.observe(card);
    this.resize();
    this.frame('inner');
  }

  frame(which: 'inner' | 'whole'): void {
    this.following = false;
    const radius = which === 'inner' ? INNER_RADIUS : WHOLE_RADIUS;
    const { width, height, top, bottom } = this.area();
    const perHeight = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / height;
    const half = Math.atan(perHeight * Math.min(bottom - top, width));
    const { position: c } = this.sim.center();
    const o = this.sim.origin;
    this.controls.target.set(c[0] - o[0], c[2] - o[2], o[1] - c[1]);
    this.camera.position.set(0, 0.8, 0.6).setLength((radius / Math.sin(half)) * 1.05).add(this.controls.target);
    this.controls.update();
  }

  /** Center the camera on the selected body and keep it there. */
  follow(on: boolean): void {
    this.following = on && this.selected >= 0;
    if (!this.following) return;
    this.place(this.selected, 0, this.followed);
    this.camera.position.add(this.followed).sub(this.controls.target);
    this.controls.target.copy(this.followed);
  }

  recordTrails = (): void => {
    const { pos, origin: o, state } = this.sim;
    for (let i = 0; i < this.drawn.length; i++) {
      if (state[i] !== 'merged') this.drawn[i].trail.offer(pos[3 * i] - o[0], pos[3 * i + 1] - o[1], pos[3 * i + 2] - o[2]);
    }
  };

  setTrailsVisible(on: boolean): void {
    this.showTrails = on;
  }

  clearTrails(): void {
    for (const d of this.drawn) d.trail.clear();
  }

  /** Draw a frame. `ahead` is the time in years since the last completed substep. */
  render(ahead: number): void {
    const { sim, camera, controls, drawn } = this;
    drawn.forEach((d, i) => {
      if (sim.state[i] !== 'merged') this.place(i, ahead, d.mesh.position);
    });
    if (this.following) {
      const p = drawn[this.selected].mesh.position;
      this.v.copy(p).sub(this.followed);
      camera.position.add(this.v);
      controls.target.add(this.v);
      this.followed.copy(p);
    }
    controls.update();
    camera.updateMatrixWorld();
    this.stars.position.copy(camera.position);
    this.light.position.copy(drawn[0].mesh.position);
    this.light.visible = sim.state[0] !== 'merged';

    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    const perPixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height;
    drawn.forEach((d, i) => {
      const present = sim.state[i] !== 'merged';
      d.mesh.visible = present;
      const depth = -this.v.copy(d.mesh.position).applyMatrix4(camera.matrixWorldInverse).z;
      const grown = Math.max(1, sim.radius[i] / sim.bodies[i].radius);
      const scale = Math.max(d.size * grown, d.pixels * perPixel * depth);
      d.mesh.scale.setScalar(Math.max(scale, 1e-6));
      this.v.copy(d.mesh.position).project(camera);
      d.x = ((this.v.x + 1) / 2) * width;
      d.y = ((1 - this.v.y) / 2) * height;
      d.radius = scale / (perPixel * Math.max(depth, 1e-6));
      d.onScreen = present && depth > 0 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;

      d.line.visible = this.showTrails && d.trail.length > 0;
      if (!d.line.visible) return;
      const points = d.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const array = points.array as Float32Array;
      const end = 3 * TRAIL_POINTS;
      const start = d.trail.copyTo(array, end) / 3;
      toScene(array, 3 * start, end);
      if (present) d.mesh.position.toArray(array, end);
      else array.copyWithin(end, end - 3, end);
      points.needsUpdate = true;
      d.line.geometry.setDrawRange(start, TRAIL_POINTS + 1 - start);
    });
    this.placeLabels();
    this.renderer.render(this.scene, camera);
  }

  /** A body's position in the scene: relative to the drifting center, with the ecliptic lying flat. */
  private place(i: number, ahead: number, out: THREE.Vector3): void {
    const { pos, vel, acc, origin, originVel } = this.sim;
    const at = (k: number) =>
      pos[3 * i + k] - origin[k] + ahead * (vel[3 * i + k] - originVel[k] + 0.5 * ahead * acc[3 * i + k]);
    out.set(at(0), at(2), -at(1));
  }

  /** Show every name that fits. The selected body and the Sun win when names would overlap. */
  private placeLabels(): void {
    const taken: { x: number; y: number; w: number }[] = [];
    const order = this.drawn.map((_, i) => i);
    if (this.selected > 0) order.unshift(...order.splice(this.selected, 1));
    for (const i of order) {
      const d = this.drawn[i];
      const x = d.x + d.radius + 5, y = d.y - 9;
      const clash = taken.some((t) => x < t.x + t.w && t.x < x + d.labelWidth && Math.abs(y - t.y) < 15);
      const show = d.onScreen && !clash;
      d.label.style.visibility = show ? 'visible' : 'hidden';
      d.label.classList.toggle('selected', i === this.selected);
      if (!show) continue;
      d.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      taken.push({ x, y, w: d.labelWidth });
    }
    const s = this.drawn[this.selected];
    this.marker.style.visibility = s?.onScreen ? 'visible' : 'hidden';
    if (s?.onScreen) {
      const size = 2 * Math.max(s.radius + 6, 12);
      this.marker.style.width = this.marker.style.height = `${size}px`;
      this.marker.style.transform = `translate(${s.x - size / 2}px, ${s.y - size / 2}px)`;
    }
  }

  private readonly marker = (() => {
    const m = document.createElement('div');
    m.id = 'marker';
    document.getElementById('labels')!.append(m);
    return m;
  })();

  /** The body at a point on screen, or -1. Small bodies get a generous invisible click area. */
  private bodyAt(x: number, y: number): number {
    let best = -1, bestDistance = Infinity;
    this.drawn.forEach((d, i) => {
      const distance = Math.hypot(d.x - x, d.y - y);
      if (d.onScreen && distance < Math.max(d.radius + 4, TOUCH_RADIUS) && distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    });
    return best;
  }

  private listenForPicks(): void {
    const { canvas } = this;
    const down = new Set<number>();
    let start: { x: number; y: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => {
      down.add(e.pointerId);
      // A second finger means a pinch, and other buttons move the camera.
      start = down.size === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > DRAG_LIMIT) start = null;
      if (down.size === 0) canvas.style.cursor = this.bodyAt(e.clientX, e.clientY) >= 0 ? 'pointer' : 'grab';
    });
    canvas.addEventListener('pointerup', (e) => {
      down.delete(e.pointerId);
      if (start) this.onPick(this.bodyAt(e.clientX, e.clientY));
      start = null;
    });
    canvas.addEventListener('pointercancel', (e) => {
      down.delete(e.pointerId);
      start = null;
    });
  }

  /** Canvas size, and the top and bottom of the part no card covers. */
  private area(): { width: number; height: number; top: number; bottom: number } {
    const width = this.canvas.clientWidth || 1, height = this.canvas.clientHeight || 1;
    // Cards that span the screen, as on a phone, cover the top. On wider screens they sit at the sides.
    const covering = this.cards.above.map((c) => c.getBoundingClientRect()).filter((r) => r.width > width * 0.6);
    const top = Math.max(0, ...covering.map((r) => r.bottom));
    const bottom = Math.min(height, this.cards.below.getBoundingClientRect().top);
    return bottom - top > 80 ? { width, height, top, bottom } : { width, height, top: 0, bottom: height };
  }

  private resize(): void {
    const { width, height, top, bottom } = this.area();
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Shift the picture so its center sits in the middle of the clear area.
    this.camera.setViewOffset(width, height, 0, (height - top - bottom) / 2, width, height);
  }
}

/** Convert ecliptic coordinates to scene coordinates in place. */
function toScene(a: Float32Array, from: number, to: number): void {
  for (let k = from; k < to; k += 3) {
    const y = a[k + 1];
    a[k + 1] = a[k + 2];
    a[k + 2] = -y;
  }
}

function makeTrailLine(color: string): Drawn['line'] {
  const n = TRAIL_POINTS + 1; // the last point is the body itself
  const colors = new Float32Array(4 * n);
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b, (i / n) ** 1.5], 4 * i);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  line.frustumCulled = false;
  return line;
}

function makeStars(): THREE.Points {
  const points = new Float32Array(3 * 1500);
  const v = new THREE.Vector3();
  for (let i = 0; i < points.length; i += 3) v.randomDirection().multiplyScalar(1000).toArray(points, i);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const stars = new THREE.Points(geometry, new THREE.PointsMaterial({
    color: '#8f9bc4', size: 1.4, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true, opacity: 0.7,
  }));
  stars.renderOrder = -1;
  stars.frustumCulled = false;
  return stars;
}
