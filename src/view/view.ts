import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Body } from '../data/bodies';
import { isPresent, type Simulation } from '../sim/simulation';
import { Trail, type TrailMark } from '../sim/trail';
import { TrailLine } from './trails';

const LABEL_HEIGHT = 18; // pixels, a little more than one line of a name
const TRAIL_POINTS = 1500;
const INNER_RADIUS = 1.75; // AU, just outside Mars
const WHOLE_RADIUS = 31; // AU, just outside Neptune
const TOUCH_RADIUS = 22; // pixels, the smallest click area around a body
const DRAG_LIMIT = 6; // pixels a click may wander before it counts as a drag
const CLOSEST = 0.02; // AU from the camera to what it looks at
const ROOM = 2.6; // drawn radii to stay away from a large body: outside Saturn's rings, with its edge in view
const SMALL_ROOM = 7; // the same for a small body, which may fill a third of the picture
const KEY_TURN = 0.08; // radians per key press

interface Drawn {
  body: Body;
  mesh: THREE.Mesh;
  /** Smallest size on screen, in pixels. */
  pixels: number;
  /** Drawn radius in AU when zoomed in far enough to pass the smallest size. */
  size: number;
  trail: Trail;
  line: TrailLine;
  label: HTMLElement;
  labelWidth: number;
  labelX: number;
  labelY: number;
  labelShown: boolean;
  x: number;
  y: number;
  radius: number;
  onScreen: boolean;
}

/** Takes the camera to one planet at its true size, without changing what the rest of the view knows. */
export interface Closeup {
  readonly planet: number;
  /** From 0, with bodies drawn as large as usual, to 1, with true sizes. */
  readonly depth: number;
  /** Called for every drawn frame once the planet is in place. Moves the camera and the moons. */
  move(planet: THREE.Vector3, ahead: number): void;
  /** Whether the camera has moved since the last drawn frame, however little. */
  moved(): boolean;
  /** Whether something is at a point on screen. With `chosen`, select it. */
  pick(x: number, y: number, chosen: boolean): boolean;
}

/** Draws the simulation. It reads positions and never changes them. */
export class View {
  selected = -1;
  following = false;
  /** Told which body was clicked, or -1, and where. Returns true if it used the click for something else. */
  onPick: (body: number, x: number, y: number) => boolean | void = () => {};

  /** Holds what is laid out in ecliptic coordinates, relative to the drifting center. */
  readonly ecliptic = new THREE.Group();
  /** Called before every drawn frame, after the camera and bodies have been placed. */
  readonly layers: (() => void)[] = [];
  /** Called after the bodies' names have been placed, to add names where there is room left in `taken`. */
  readonly overlays: (() => void)[] = [];
  /** Asked what is at a point where no body is, and told whether it was clicked. Returns whether something is there. */
  readonly behind: ((x: number, y: number, clicked: boolean) => boolean)[] = [];
  /** What lies beyond the solar system. Show stars and Hide stars switch it. */
  readonly sky = new THREE.Group();

  closeup: Closeup | null = null;

  private stale = true;
  private width = 1;
  private height = 1;
  private pixelRatio = 0;
  private readonly order: number[] = [];
  readonly taken: { x: number; y: number; w: number }[] = [];
  showNames = true;
  private readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.001, 1e7);
  readonly controls: OrbitControls;
  readonly drawn: Drawn[] = [];
  private readonly draw: (body: Body, i: number) => Drawn;
  private bodiesVersion = -1;
  private readonly light = new THREE.PointLight('#fff4dd', 3, 0, 0);
  readonly followed = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  showTrails = true;

  constructor(readonly canvas: HTMLCanvasElement, labels: HTMLElement, private readonly cards: { above: HTMLElement[]; below: HTMLElement }, private readonly sim: Simulation) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    this.scene.background = new THREE.Color('#05070f');
    this.ecliptic.rotation.x = -Math.PI / 2;
    this.scene.add(this.ecliptic, this.sky, this.light, new THREE.AmbientLight('#ffffff', 0.55));

    const sphere = new THREE.SphereGeometry(1, 72, 48);
    this.draw = (b, i) => {
      const material = i === 0
        ? new THREE.MeshBasicMaterial({ color: b.color })
        : new THREE.MeshLambertMaterial({ color: b.color });
      const mesh = new THREE.Mesh(sphere, material);
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = b.name;
      label.style.visibility = 'hidden';
      labels.append(label);
      // About one saved point per 200th of an orbit, unless the path curves faster than that.
      const orbit = i === 0 ? 12 : Math.hypot(...b.position) ** 1.5;
      const trail = new Trail(TRAIL_POINTS, Math.max(1, Math.round(orbit * 10)));
      const line = new TrailLine(trail, b.color);
      this.scene.add(mesh);
      this.ecliptic.add(line);
      return {
        body: b, mesh, line, trail, label, labelWidth: label.offsetWidth,
        pixels: i === 0 ? 7 : 2.2 + 1.4 * Math.log10(b.radius * 1e6),
        size: b.radius * (i === 0 ? 10 : 300),
        labelX: 0, labelY: 0, labelShown: false, x: 0, y: 0, radius: 0, onScreen: false,
      };
    };
    this.matchBodies();

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.addEventListener('change', () => this.invalidate());
    canvas.addEventListener('keydown', this.moveByKey);
    canvas.addEventListener('webglcontextrestored', () => this.invalidate());
    this.controls.maxDistance = 5000;
    this.listenForPicks();
    const observer = new ResizeObserver(() => this.resize());
    observer.observe(canvas);
    for (const card of [...cards.above, cards.below]) observer.observe(card);
    this.resize();
    this.frame('inner');
  }

  /** Ask for a new picture even if time stands still. */
  invalidate(): void {
    this.stale = true;
  }

  /** Draw the bodies the simulation has now, after some were added or taken off the end of its list. */
  matchBodies(): void {
    const { drawn, sim } = this;
    if (this.bodiesVersion === sim.bodiesVersion) return;
    this.bodiesVersion = sim.bodiesVersion;
    let same = 0;
    while (same < drawn.length && drawn[same].body === sim.bodies[same]) same++;
    for (const d of drawn.splice(same)) {
      d.mesh.removeFromParent();
      (d.mesh.material as THREE.Material).dispose();
      d.line.removeFromParent();
      d.line.geometry.dispose();
      d.line.material.dispose();
      d.label.remove();
    }
    for (let i = same; i < sim.count; i++) drawn.push(this.draw(sim.bodies[i], i));
    if (this.selected >= sim.count) {
      this.selected = -1;
      this.following = false;
    }
    this.invalidate();
  }

  private readonly moveByKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const { controls } = this;
    if (e.key === 'ArrowLeft') controls.rotateLeft(-KEY_TURN);
    else if (e.key === 'ArrowRight') controls.rotateLeft(KEY_TURN);
    else if (e.key === 'ArrowUp') controls.rotateUp(KEY_TURN);
    else if (e.key === 'ArrowDown') controls.rotateUp(-KEY_TURN);
    else if (e.key === '+' || e.key === '=') controls.dollyIn(0.9);
    else if (e.key === '-' || e.key === '_') controls.dollyOut(0.9);
    else return;
    e.preventDefault();
  };

  /** Look at the center of mass from above. A number is how far to see around it, in AU. */
  frame(which: 'inner' | 'whole' | number): void {
    this.following = false;
    const radius = typeof which === 'number' ? which : which === 'inner' ? INNER_RADIUS : WHOLE_RADIUS;
    const { width, height, top, bottom } = this.area();
    const perHeight = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / height;
    const half = Math.atan(perHeight * Math.min(bottom - top, width));
    const { position: c } = this.sim.center();
    const o = this.sim.origin;
    this.invalidate();
    this.controls.target.set(c[0] - o[0], c[2] - o[2], o[1] - c[1]);
    this.camera.position.set(0, 0.8, 0.6).setLength((radius / Math.sin(half)) * 1.05).add(this.controls.target);
    this.controls.update();
  }

  /** Follow the selected body from where the camera is, without centering on it. */
  track(): void {
    this.following = this.selected >= 0;
    if (this.following) this.place(this.selected, 0, this.followed);
  }

  /** Center the camera on the selected body and keep it there. */
  follow(on: boolean): void {
    this.following = on && this.selected >= 0;
    if (!this.following) return;
    this.invalidate();
    this.place(this.selected, 0, this.followed);
    this.camera.position.add(this.followed).sub(this.controls.target);
    this.controls.target.copy(this.followed);
  }

  recordTrails = (): void => {
    const { pos, origin: o, state } = this.sim;
    for (let i = 0; i < this.drawn.length; i++) {
      if (isPresent(state[i])) this.drawn[i].trail.offer(pos[3 * i] - o[0], pos[3 * i + 1] - o[1], pos[3 * i + 2] - o[2]);
    }
  };

  setTrailsVisible(on: boolean): void {
    this.showTrails = on;
    this.invalidate();
  }

  setNamesVisible(on: boolean): void {
    this.showNames = on;
    this.invalidate();
  }

  setStarsVisible(on: boolean): void {
    this.sky.visible = on;
    this.invalidate();
  }

  clearTrails(): void {
    for (const d of this.drawn) d.trail.clear();
    this.invalidate();
  }

  /** Remember how far every line goes now, for `rewindTrails`. */
  markTrails(): TrailMark[] {
    return this.drawn.map((d) => d.trail.mark());
  }

  /** Take back everything that happened to the lines since `marks` was made. */
  rewindTrails(marks: readonly TrailMark[]): void {
    this.matchBodies();
    this.drawn.forEach((d, i) => (marks[i] ? d.trail.rewind(marks[i]) : d.trail.clear()));
    this.invalidate();
  }

  /** A body's drawn radius in AU when it is not enlarged to stay visible. It grows with every merge, and with its size. */
  drawnRadius(i: number): number {
    const size = (this.drawn[i].size * this.sim.radius[i]) / this.sim.bodies[i].radius;
    return this.closeup ? size * (this.sim.radius[i] / size) ** this.closeup.depth : size;
  }

  /**
   * Draw a frame, unless it would look the same as the last one. `ahead` is the time in years since the
   * last completed substep, and `running` is whether time is passing.
   */
  render(ahead: number, running: boolean): void {
    this.matchBodies();
    if (devicePixelRatio !== this.pixelRatio) this.resize();
    const near = this.drawnRadius(this.closeup?.planet ?? (this.following ? this.selected : 0));
    this.controls.minDistance = this.closeup || near * ROOM > CLOSEST ? near * ROOM : Math.min(CLOSEST, near * SMALL_ROOM);
    // Moving the camera marks the picture as stale, also while it glides to a stop.
    this.controls.update();
    if (this.closeup?.moved()) this.stale = true;
    if (!running && !this.stale) return;
    this.stale = false;
    const { sim, camera, controls, drawn } = this;
    drawn.forEach((d, i) => {
      if (sim.present(i)) this.place(i, ahead, d.mesh.position);
    });
    if (this.closeup) {
      this.closeup.move(drawn[this.closeup.planet].mesh.position, ahead);
    } else if (this.following) {
      const p = drawn[this.selected].mesh.position;
      this.v.copy(p).sub(this.followed);
      camera.position.add(this.v);
      controls.target.add(this.v);
      this.followed.copy(p);
    }
    camera.updateMatrixWorld();
    this.light.position.copy(drawn[0].mesh.position);
    this.light.visible = sim.present(0);

    const { width, height } = this;
    const depth = this.closeup?.depth ?? 0;
    this.ecliptic.visible = depth < 0.5;
    const perPixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height;
    drawn.forEach((d, i) => {
      const near = i === this.closeup?.planet || i === 0;
      const present = sim.present(i) && (near || depth < 1);
      d.mesh.visible = present;
      const away = -this.v.copy(d.mesh.position).applyMatrix4(camera.matrixWorldInverse).z;
      const scale = Math.max(this.drawnRadius(i), (d.pixels * (1 - depth) + (near ? depth : 0)) * perPixel * away);
      d.mesh.scale.setScalar(Math.max(scale, 1e-9));
      this.v.copy(d.mesh.position).project(camera);
      d.x = ((this.v.x + 1) / 2) * width;
      d.y = ((1 - this.v.y) / 2) * height;
      d.radius = scale / (perPixel * Math.max(away, 1e-9));
      d.onScreen = present && away > 0 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;

      d.line.visible = this.showTrails && d.trail.length > 0 && sim.state[i] !== 'removed';
      // Only lines that are really drawn: the parts waiting to be sent are not forgotten until then.
      if (d.line.visible && this.ecliptic.visible) d.line.refresh(present ? d.mesh.position : null);
    });
    for (const layer of this.layers) layer();
    this.placeLabels();
    for (const overlay of this.overlays) overlay();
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
    const { drawn, order, taken, selected } = this;
    order.length = taken.length = 0;
    if (selected >= 0) order.push(selected);
    for (let i = 0; i < drawn.length; i++) if (i !== selected) order.push(i);
    for (const i of order) {
      const d = drawn[i];
      const x = d.x + d.radius + 5, y = d.y - 9;
      const show = this.showNames && d.onScreen
        && !taken.some((t) => x < t.x + t.w && t.x < x + d.labelWidth && Math.abs(y - t.y) < LABEL_HEIGHT);
      if (show !== d.labelShown) d.label.style.visibility = show ? 'visible' : 'hidden';
      d.labelShown = show;
      d.label.classList.toggle('selected', i === selected);
      if (!show) continue;
      if (x !== d.labelX || y !== d.labelY) d.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      d.labelX = x;
      d.labelY = y;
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

  /** The body at a point on screen, or -1: the body itself first, then its name, then a generous area around it. */
  bodyAt(x: number, y: number): number {
    const nearest = (reach: (d: Drawn) => number) => {
      let best = -1, bestDistance = Infinity;
      this.drawn.forEach((d, i) => {
        const distance = Math.hypot(d.x - x, d.y - y);
        if (d.onScreen && distance < reach(d) && distance < bestDistance) {
          best = i;
          bestDistance = distance;
        }
      });
      return best;
    };
    const direct = nearest((d) => d.radius + 4);
    if (direct >= 0) return direct;
    const named = this.drawn.findIndex((d) => d.labelShown && x >= d.labelX && x <= d.labelX + d.labelWidth && y >= d.labelY && y <= d.labelY + 18);
    return named >= 0 ? named : nearest(() => TOUCH_RADIUS);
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
      if (down.size > 0) return;
      const { clientX: x, clientY: y } = e;
      const found = this.closeup ? this.closeup.pick(x, y, false) : this.bodyAt(x, y) >= 0 || this.behind.some((look) => look(x, y, false));
      canvas.style.cursor = found ? 'pointer' : 'grab';
    });
    canvas.addEventListener('pointerup', (e) => {
      down.delete(e.pointerId);
      const { clientX: x, clientY: y } = e;
      if (start && this.closeup) this.closeup.pick(x, y, true);
      else if (start) {
        const body = this.bodyAt(x, y);
        if (!this.onPick(body, x, y) && body < 0) this.behind.some((look) => look(x, y, true));
      }
      start = null;
    });
    canvas.addEventListener('pointercancel', (e) => {
      down.delete(e.pointerId);
      start = null;
    });
  }

  /** Canvas size, and the top and bottom of the part no card covers. */
  area(): { width: number; height: number; top: number; bottom: number } {
    const width = this.canvas.clientWidth || 1, height = this.canvas.clientHeight || 1;
    // Cards that span the screen, as on a phone, cover the top. On wider screens they sit at the sides.
    const covering = this.cards.above.map((c) => c.getBoundingClientRect()).filter((r) => r.width > width * 0.6);
    const top = Math.max(0, ...covering.map((r) => r.bottom));
    const bottom = Math.min(height, this.cards.below.getBoundingClientRect().top);
    return bottom - top > 80 ? { width, height, top, bottom } : { width, height, top: 0, bottom: height };
  }

  private resize(): void {
    const { width, height, top, bottom } = this.area();
    // Setting the size clears the picture and allocates a new one, so do it only when it changes.
    if (width !== this.width || height !== this.height || devicePixelRatio !== this.pixelRatio) {
      this.width = width;
      this.height = height;
      this.pixelRatio = devicePixelRatio;
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.setSize(width, height, false);
    }
    this.invalidate();
    this.camera.aspect = width / height;
    // Shift the picture so its center sits in the middle of the clear area.
    this.camera.setViewOffset(width, height, 0, (height - top - bottom) / 2, width, height);
  }
}
