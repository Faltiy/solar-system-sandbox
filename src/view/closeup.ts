import * as THREE from 'three';
import type { MoonSimulation } from '../sim/moons';
import { Trail } from '../sim/trail';
import { TrailLine } from './trails';
import type { Closeup, View } from './view';

const SECONDS = 1.6; // of camera flight in, and half of that back out
const LINE_POINTS = 170; // points come when a path has turned 3 degrees, so a line is a bit over one orbit long
const SMALLEST = 1.5; // pixels, the radius of a moon too small to see
const TOUCH_RADIUS = 22; // pixels
const SHOWN = 0.6; // how far into the flight names appear

interface DrawnMoon {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshLambertMaterial>;
  trail: Trail;
  line: TrailLine;
}
interface Name {
  label: HTMLElement;
  width: number;
  shown: boolean;
  x: number;
  y: number;
  /** Where the name starts. */
  textX: number;
  radius: number;
  onScreen: boolean;
}

/** One planet and its moons at their true sizes. Everything is placed from the planet, so nothing shakes. */
export class CloseupView implements Closeup {
  depth = 0;
  selected = -1;
  /** Runs before the moons are drawn, with the time since the last completed substep. */
  beforeDraw: (ahead: number) => void = () => {};
  /** Years since the moons' last step. */
  sinceStep = 0;
  onPick: (body: number) => void = () => {};

  private readonly group = new THREE.Group();
  private readonly lines = new THREE.Group();
  private readonly sphere = new THREE.SphereGeometry(1, 32, 24);
  private readonly moons: DrawnMoon[];
  private readonly names: Name[];
  private readonly marker = document.createElement('div');
  private readonly labels = document.getElementById('labels')!;
  private readonly v = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly lastCamera = new THREE.Vector3();
  private readonly planetAt = new THREE.Vector3();
  private readonly layer = () => this.draw();
  /** The camera flight: offsets from the planet of the camera and what it looks at, at either end. */
  private readonly from = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private started = -1;
  private leaving = false;
  private done: () => void = () => {};

  constructor(private readonly view: View, readonly planet: number, private readonly sim: MoonSimulation) {
    const { system } = sim;
    this.lines.rotation.x = -Math.PI / 2;
    this.group.add(this.lines);
    view.scene.add(this.group);
    this.moons = system.moons.map((m) => {
      const mesh = new THREE.Mesh(this.sphere, new THREE.MeshLambertMaterial({ color: m.color, emissive: m.color, emissiveIntensity: 0.25 }));
      const trail = new Trail(LINE_POINTS, Infinity);
      const line = new TrailLine(trail, m.color);
      this.group.add(mesh);
      this.lines.add(line);
      return { mesh, trail, line };
    });
    this.names = [system.planet, ...system.moons.map((m) => m.name)].map((name) => {
      const label = document.createElement('span');
      label.className = 'label moon-label';
      label.textContent = name;
      label.style.visibility = 'hidden';
      this.labels.append(label);
      return { label, width: label.offsetWidth, shown: false, x: 0, y: 0, textX: 0, radius: 0, onScreen: false };
    });
    this.marker.className = 'moon-marker';
    this.marker.style.visibility = 'hidden';
    this.labels.append(this.marker);
    this.labels.classList.add('closeup');
    view.layers.push(this.layer);
    this.planetAt.copy(view.drawn[planet].mesh.position);
  }

  /** Fill each line with the orbit up to now, so it shows from the start. `at` gives a moon's place some orbits ago. */
  drawOrbits(at: (moon: number, orbitsAgo: number) => readonly number[]): void {
    this.moons.forEach(({ trail }, k) => {
      trail.clear();
      for (let step = 360; step > 0; step--) {
        const [x, y, z] = at(k, step / 360);
        trail.offer(x, y, z);
      }
    });
    this.view.invalidate();
  }

  clearLines(): void {
    for (const m of this.moons) m.trail.clear();
    this.view.invalidate();
  }

  /** Save where the moons are. Call after every step. */
  readonly record = (): void => {
    const { sim, moons } = this;
    for (let k = 0; k < moons.length; k++) {
      if (sim.state[k + 1] !== 'merged') moons[k].trail.offer(sim.fromPlanet(k + 1, 0), sim.fromPlanet(k + 1, 1), sim.fromPlanet(k + 1, 2));
    }
  };

  /** Fly from where the camera is to a view that fits `radius` AU around the planet. `sunward` points to the Sun and `pole` along the orbits' axis. */
  enter(radius: number, pole: THREE.Vector3, sunward: THREE.Vector3): void {
    // Look down on the orbits at a slant, from the sunny side.
    const slant = this.to.copy(sunward).addScaledVector(pole, -sunward.dot(pole)).normalize().applyAxisAngle(pole, 0.9);
    const up = pole.y < 0 ? -1 : 1;
    slant.multiplyScalar(0.8).addScaledVector(pole, 0.6 * up).normalize();
    this.fly(slant.multiplyScalar(this.fit(radius)));
    this.leaving = false;
  }

  /** Change how much fits, keeping the direction. */
  frame(radius: number): void {
    this.to.copy(this.view.camera.position).sub(this.view.controls.target).setLength(this.fit(radius));
    this.fly(this.to);
  }

  /** Fly back out to a camera and target given from the planet, then call `done`. */
  leave(camera: THREE.Vector3, target: THREE.Vector3, done: () => void): void {
    this.fly(camera);
    this.aim.copy(target);
    this.leaving = true;
    this.done = done;
    this.labels.classList.remove('closeup');
  }

  dispose(): void {
    const { view, labels } = this;
    view.layers.splice(view.layers.indexOf(this.layer), 1);
    view.scene.remove(this.group);
    this.sphere.dispose();
    for (const { mesh, line } of this.moons) {
      mesh.material.dispose();
      line.geometry.dispose();
      line.material.dispose();
    }
    for (const n of this.names) n.label.remove();
    this.marker.remove();
    labels.classList.remove('closeup');
    view.controls.enabled = true;
    view.controls.maxDistance = 5000;
    view.camera.near = 0.001;
    view.camera.updateProjectionMatrix();
    view.invalidate();
  }

  /** Distance from which a sphere fits in the part of the view no card covers. */
  private fit(radius: number): number {
    const { view } = this;
    const { width, height, top, bottom } = view.area();
    const perHeight = Math.tan(THREE.MathUtils.degToRad(view.camera.fov / 2)) / height;
    const distance = (radius / Math.sin(Math.atan(perHeight * Math.min(bottom - top, width)))) * 1.08;
    view.controls.maxDistance = Math.max(distance * 30, 0.2);
    return distance;
  }

  private fly(to: THREE.Vector3): void {
    const { camera, controls } = this.view;
    this.stopGlide();
    this.from.copy(camera.position).sub(this.planetAt);
    this.aim.copy(controls.target).sub(this.planetAt);
    this.to.copy(to);
    this.started = performance.now();
    controls.enabled = false;
    this.view.invalidate();
  }

  /** End any turn still easing to a stop, or it would carry on after the flight. */
  private stopGlide(): void {
    const { camera, controls } = this.view;
    const { x, y, z } = camera.position;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    camera.position.set(x, y, z);
  }

  move(planet: THREE.Vector3, ahead: number): void {
    const { camera, controls } = this.view;
    this.beforeDraw(ahead);
    // Keep the camera where it is seen from the planet.
    this.offset.copy(planet).sub(this.planetAt);
    camera.position.add(this.offset);
    controls.target.add(this.offset);
    this.planetAt.copy(planet);
    if (this.started >= 0) this.glide(planet);
    // Depth in the usual logarithmic buffer is far too coarse this close to a planet. Three.js uses the
    // ordinary kind when the matrix isn't in its plain form, and a scaled one gives the same picture.
    camera.near = Math.max(1e-9, camera.position.distanceTo(controls.target) * 0.002);
    camera.updateProjectionMatrix();
    if (this.depth > 0) camera.projectionMatrix.multiplyScalar(2);
    this.group.position.copy(planet);
  }

  moved(): boolean {
    // Small moves at this scale are below what the camera controls report.
    const { position } = this.view.camera;
    return position.distanceToSquared(this.lastCamera) > 1e-10 * position.distanceToSquared(this.planetAt);
  }

  private glide(planet: THREE.Vector3): void {
    const { camera, controls } = this.view;
    const seconds = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : this.leaving ? SECONDS / 2 : SECONDS;
    const t = seconds === 0 ? 1 : Math.min(1, (performance.now() - this.started) / 1000 / seconds);
    const s = t * t * (3 - 2 * t);
    const { from, to, aim, v } = this;
    const a = from.length(), b = to.length();
    const distance = a * (b / a) ** s;
    v.copy(from).multiplyScalar((1 - s) / a).addScaledVector(to, s / b);
    if (v.lengthSq() < 1e-6) v.copy(to);
    camera.position.copy(planet).addScaledVector(v.normalize(), distance);
    // What the camera looks at closes in on the planet as fast as the camera does, or a bit faster.
    const share = this.leaving ? s * Math.min(1, distance / b) : (1 - s) * Math.min(1, distance / a);
    controls.target.copy(planet).addScaledVector(aim, share);
    camera.lookAt(controls.target);
    this.depth = this.leaving ? Math.min(this.depth, 1 - s) : Math.max(this.depth, s);
    if (t < 1) {
      this.view.invalidate(); // the next frame is needed even while time is paused
      return;
    }
    this.started = -1;
    controls.enabled = true;
    if (this.leaving) queueMicrotask(this.done);
  }

  private draw(): void {
    const { view, sim, moons, names, v } = this;
    const { camera } = view;
    this.lastCamera.copy(camera.position);
    const width = view.canvas.clientWidth, height = view.canvas.clientHeight;
    const perPixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height;
    this.group.visible = this.depth > 0;
    for (let i = 0; i <= moons.length; i++) {
      const n = names[i];
      const there = sim.state[i] !== 'merged';
      let size = view.drawnRadius(this.planet);
      if (i > 0) {
        const { mesh, line, trail } = moons[i - 1];
        const at = mesh.position;
        if (there) at.set(sim.fromPlanet(i, 0, this.sinceStep), sim.fromPlanet(i, 2, this.sinceStep), -sim.fromPlanet(i, 1, this.sinceStep));
        size = sim.radius[i];
        const away = -v.copy(at).add(this.planetAt).applyMatrix4(camera.matrixWorldInverse).z;
        size = Math.max(size, SMALLEST * perPixel * away);
        mesh.visible = there;
        mesh.scale.setScalar(Math.max(size, 1e-12));
        line.visible = view.showTrails && trail.length > 0;
        if (line.visible) line.refresh(there ? at : null);
        v.copy(at).add(this.planetAt);
      } else {
        v.copy(this.planetAt);
      }
      const away = -this.offset.copy(v).applyMatrix4(camera.matrixWorldInverse).z;
      v.project(camera);
      n.x = ((v.x + 1) / 2) * width;
      n.y = ((1 - v.y) / 2) * height;
      n.radius = i === 0 ? view.drawn[this.planet].radius : size / (perPixel * Math.max(away, 1e-12));
      n.onScreen = there && away > 0 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    }
    this.placeNames();
  }

  /** Show every name that fits. The selected moon wins, then the planet, then the outer moons, which are easier to tell apart. */
  private placeNames(): void {
    const { names, selected } = this;
    const show = this.view.showNames && this.depth > SHOWN && !this.leaving;
    for (const n of names) n.shown = false;
    for (let turn = -1; turn <= names.length; turn++) {
      const i = turn === -1 ? selected : turn === 0 ? 0 : names.length - turn;
      const n = names[i];
      if (!n || n.shown || (turn > 0 && i === 0)) continue;
      // The selected body has a ring around it.
      n.textX = n.x + (i === selected ? Math.max(n.radius + 6, 12) + 4 : n.radius + 5);
      const x = n.textX, y = n.y - 9;
      n.shown = show && n.onScreen && !names.some((o) => {
        const ox = o.textX;
        return o.shown && x < ox + o.width && ox < x + n.width && Math.abs(n.y - o.y) < 15;
      });
      if (n.shown) n.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    names.forEach((n, i) => {
      n.label.style.visibility = n.shown ? 'visible' : 'hidden';
      n.label.classList.toggle('selected', i === selected);
    });
    const s = names[selected];
    const marked = selected > 0 && s.onScreen && !this.leaving;
    this.marker.style.visibility = marked ? 'visible' : 'hidden';
    if (!marked) return;
    const size = 2 * Math.max(s.radius + 6, 12);
    this.marker.style.width = this.marker.style.height = `${size}px`;
    this.marker.style.transform = `translate(${s.x - size / 2}px, ${s.y - size / 2}px)`;
  }

  pick(x: number, y: number, chosen: boolean): boolean {
    const nearest = (reach: (n: Name) => number) => {
      let best = -1, least = Infinity;
      this.names.forEach((n, i) => {
        const distance = Math.hypot(n.x - x, n.y - y);
        if (n.onScreen && distance < reach(n) && distance < least) {
          best = i;
          least = distance;
        }
      });
      return best;
    };
    let found = nearest((n) => n.radius + 4);
    if (found < 0) found = this.names.findIndex((n) => n.shown && x >= n.textX && x <= n.textX + n.width && Math.abs(y - n.y) <= 9);
    if (found < 0) found = nearest(() => TOUCH_RADIUS);
    if (chosen && !this.leaving) this.onPick(found);
    return found >= 0;
  }
}
