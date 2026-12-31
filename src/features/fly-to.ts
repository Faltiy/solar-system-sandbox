import * as THREE from 'three';
import type { App } from '../app';

const DOUBLE_MS = 400; // time between two clicks that count as one double-click
const DOUBLE_PIXELS = 24;
const FLIGHT_MS = 1000;
const SHARE = 1 / 3; // of the view's height that the body fills in the end

/** Double-click or double-tap a body to fly to it and follow it. */
export function flyTo({ view, select }: App): void {
  const canvas = view.controls.domElement as HTMLElement;
  const { camera, controls } = view;
  let flight = 0;
  const stop = () => {
    if (flight === 0) return;
    cancelAnimationFrame(flight);
    flight = 0;
    view.follow(false);
  };
  for (const type of ['pointerdown', 'wheel', 'keydown']) canvas.addEventListener(type, stop, { capture: true, passive: true });

  function fly(body: number): void {
    select(body);
    view.track();
    const off = controls.target.clone().sub(view.followed); // how far off center the body is
    const away = camera.position.clone().sub(controls.target);
    const from = away.length();
    away.normalize();
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const begin = performance.now();
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FLIGHT_MS;
    const move = () => {
      flight = 0;
      if (!view.following || view.selected !== body) return; // something else took over the camera
      const t = time === 0 ? 1 : Math.min(1, (performance.now() - begin) / time);
      const k = t * t * (3 - 2 * t);
      const to = view.drawnRadius(body) / (half * SHARE);
      controls.target.copy(view.followed).addScaledVector(off, (1 - k) ** 3);
      camera.position.copy(controls.target).addScaledVector(away, from * (to / from) ** k);
      view.invalidate();
      if (t < 1) flight = requestAnimationFrame(move);
    };
    move();
  }

  const pick = view.onPick;
  let last = { body: -1, x: 0, y: 0, time: -Infinity };
  view.onPick = (body, x, y) => {
    const now = performance.now();
    // A fast body may have left by the second click, so go by where the first one was.
    if (last.body >= 0 && view.selected >= 0 && now - last.time < DOUBLE_MS && Math.hypot(x - last.x, y - last.y) < DOUBLE_PIXELS) {
      last.body = -1;
      fly(view.selected);
      return true;
    }
    last = { body, x, y, time: now };
    return pick(body, x, y);
  };
}
