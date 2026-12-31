import * as THREE from 'three';
import type { App, Drag } from '../app';
import type { Vec3 } from '../sim/elements';
import { launch, reference, velocityFrom } from '../sim/orbit';
import { KM_S_PER_AU_YEAR } from '../sim/units';
import { $ } from '../ui/dom';
import { arrowSpeed, auPerPixel, tip } from './arrow';
import { panelButtons } from './remove';

const START = 3; // pixels to move before anything changes
const REACH = { mouse: 14, touch: 24 }; // pixels around the arrow's tip
const FARTHEST = 100; // AU from the Sun that a body can be dragged to

/** Finds where a point on screen lies in a plane parallel to the planets' orbits. */
export function planePicker(app: App): (x: number, y: number, z: number) => Vec3 | null {
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0)), hit = new THREE.Vector3();
  return (x, y, z) => {
    const { camera, controls } = app.view, { origin } = app.sim;
    const { clientWidth, clientHeight } = controls.domElement as HTMLElement;
    ray.setFromCamera(new THREE.Vector2((2 * x) / clientWidth - 1, 1 - (2 * y) / clientHeight), camera);
    plane.constant = origin[2] - z;
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return [hit.x + origin[0], origin[1] - hit.z, z];
  };
}

/** Drag the arrow's tip to launch a body, or the body itself while Move is on. */
export function drag(app: App): void {
  const { view, sim, clock, history } = app;
  const canvas = view.controls.domElement as HTMLElement;
  const toPlane = planePicker(app);

  const move = document.createElement('button');
  move.id = 'move';
  move.textContent = 'Move';
  move.title = 'Then drag the planet to a new place';
  const setMoving = (on: boolean) => move.setAttribute('aria-pressed', String(on));
  setMoving(false);
  const moving = () => move.getAttribute('aria-pressed') === 'true';
  move.addEventListener('click', () => setMoving(!moving()));
  panelButtons().prepend(move);
  let selected = -1;
  app.onSelect.push((i) => {
    if (i !== selected) setMoving(false);
    selected = i;
  });

  const note = document.createElement('div');
  note.className = 'drag-note';
  note.hidden = true;
  $('labels').append(note);

  let held: { kind: Drag['kind']; body: number; pointer: number; x: number; y: number; offX: number; offY: number; from: ReturnType<typeof reference>; following: boolean } | null = null;
  const tell = () => { for (const run of app.onDrag) run(app.drag); };

  /** Finish the drag. Returns whether anything had been changed. */
  function finish(): boolean {
    const was = held, changed = app.drag !== null;
    held = null;
    clock.held = false;
    note.hidden = true;
    app.drag = null;
    if (was && changed && was.kind === 'move' && view.selected === was.body) view.follow(was.following);
    if (changed) tell();
    return changed;
  }
  function cancel(): boolean {
    if (!held) return false;
    if (finish()) history.undo();
    return true;
  }

  function start(e: PointerEvent): void {
    const i = view.selected;
    if (view.closeup || i < 0 || !e.isPrimary || e.button !== 0 || !sim.present(i)) return;
    const d = view.drawn[i];
    let kind: Drag['kind'];
    if (moving() && view.bodyAt(e.clientX, e.clientY) === i) kind = 'move';
    else if (tip.shown && Math.hypot(e.clientX - tip.x, e.clientY - tip.y) < (e.pointerType === 'mouse' ? REACH.mouse : REACH.touch)) kind = 'launch';
    else return;
    const at = kind === 'move' ? d : tip;
    held = {
      kind, body: i, pointer: e.pointerId, x: e.clientX, y: e.clientY,
      offX: at.x - e.clientX, offY: at.y - e.clientY, from: reference(sim, i), following: view.following,
    };
    clock.held = true;
    canvas.setPointerCapture(e.pointerId);
  }

  function change(e: PointerEvent): void {
    const h = held!;
    if (!app.drag) {
      if (Math.hypot(e.clientX - h.x, e.clientY - h.y) < START) return;
      history.begin();
      app.drag = { kind: h.kind, body: h.body };
      if (h.kind === 'move') view.follow(false); // or the camera would run after the pointer
    }
    const i = h.body, { pos } = sim;
    const height = h.kind === 'move' ? h.from.position[2] : pos[3 * i + 2];
    const to = toPlane(e.clientX + h.offX, e.clientY + h.offY, height);
    if (!to) return; // above the horizon
    let text: string;
    if (h.kind === 'move') {
      const away = Math.hypot(to[0] - h.from.position[0], to[1] - h.from.position[1]);
      if (away > FARTHEST) return;
      sim.hold(i, to);
      view.drawn[i].trail.clear();
      text = `${away.toFixed(3)} AU from ${h.from.sun ? 'the Sun' : 'the center of mass'}`;
    } else {
      const aim: Vec3 = [to[0] - pos[3 * i], to[1] - pos[3 * i + 1], 0];
      const { mesh } = view.drawn[i];
      const pixels = (Math.hypot(aim[0], aim[1]) - mesh.scale.x) / auPerPixel(view.camera, canvas.clientHeight, mesh.position);
      launch(sim, i, h.from.velocity, aim, arrowSpeed(pixels) / KM_S_PER_AU_YEAR);
      text = `${(Math.hypot(...velocityFrom(sim, i, h.from.velocity)) * KM_S_PER_AU_YEAR).toFixed(1)} km/s`;
    }
    note.textContent = text;
    note.hidden = false;
    const x = Math.max(4, Math.min(e.clientX + 16, canvas.clientWidth - note.offsetWidth - 4));
    note.style.transform = `translate(${x}px, ${Math.max(4, e.clientY - 44)}px)`;
    app.sync();
    tell();
  }

  function drop(e: PointerEvent): void {
    const { kind, body } = held!;
    if (app.drag && kind === 'move') {
      // Bodies are drawn far larger than they are, so dropping one onto the picture of another counts as a hit.
      const x = view.drawn[body].x, y = view.drawn[body].y;
      const under = view.drawn.findIndex((d, k) => k !== body && d.onScreen && Math.hypot(d.x - x, d.y - y) < d.radius);
      if (under >= 0) sim.hold(body, [sim.pos[3 * under], sim.pos[3 * under + 1], sim.pos[3 * under + 2]]);
      sim.settle();
    }
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    finish();
    app.sync();
  }

  // These run before the listeners that turn the camera and pick bodies, and keep a drag's events from them.
  const listen = (type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', run: (e: PointerEvent) => void) =>
    canvas.addEventListener(type, (e) => {
      const before = held;
      if (!before && type === 'pointerdown') start(e);
      else if (before && e.pointerId === before.pointer) run(e);
      if (before || held) e.stopImmediatePropagation();
    }, true);
  listen('pointerdown', () => {});
  listen('pointermove', change);
  listen('pointerup', drop);
  listen('pointercancel', () => cancel());
  canvas.addEventListener('pointermove', (e) => {
    const overTip = tip.shown && Math.hypot(e.clientX - tip.x, e.clientY - tip.y) < REACH.mouse;
    if (overTip || (moving() && view.bodyAt(e.clientX, e.clientY) === view.selected)) canvas.style.cursor = 'move';
  });
  app.onEscape.unshift(cancel);
  // An undo or a reset in the middle of a drag also ends it.
  app.onRestore.push(() => finish());
  app.onReset.push(() => finish());
}
