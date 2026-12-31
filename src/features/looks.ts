import * as THREE from 'three';
import type { App } from '../app';
import { dayLength, SPIN, type Spin } from '../data/spin';
import { DAYS_PER_YEAR } from '../sim/units';
import { $, setText } from '../ui/dom';
import { makeGlow } from '../view/glow';
import { Rings } from '../view/rings';
import { isSlowed, orient, tilt, turns } from '../view/spin';
import { Surface } from '../view/surface';
import { SURFACES } from '../view/textures';

const SUN = 0;

interface Look {
  mesh: THREE.Mesh;
  surface: Surface;
  rings: Rings | null;
  spin: Spin | undefined;
  tilted: THREE.Quaternion;
  /** Turns from the node to the prime meridian. */
  angle: number;
}

/** "23.93 hours" or "243.0 days". */
export function formatDay(days: number): string {
  return days < 3 ? `${(days * 24).toFixed(2)} hours` : `${days.toFixed(1)} days`;
}

/** Real surfaces, Saturn's rings, the Sun's glow, and planets that turn on their axes. */
export function looks(app: App): void {
  const { sim, clock, view } = app;
  const all: Look[] = [];
  const redraw = () => view.invalidate();

  function dress(i: number): Look {
    const { mesh } = view.drawn[i];
    const { name, color } = sim.bodies[i];
    // Bodies added later may have any name, but only the first is the real Sun.
    const known = i === SUN || name !== 'Sun';
    const spin = known && Object.hasOwn(SPIN, name) ? SPIN[name] : undefined;
    const surface = new Surface(color, i === SUN, known && Object.hasOwn(SURFACES, name) ? SURFACES[name] : undefined, redraw);
    for (const old of [mesh.material].flat()) old.dispose();
    mesh.material = surface.material;
    mesh.renderOrder = -0.5; // after the stars (-1), so none shine through the night side, and before the lines (0)
    const rings = name === 'Saturn' ? new Rings(redraw) : null;
    if (rings) mesh.add(rings.mesh);
    if (i === SUN) mesh.add(makeGlow());
    const look = { mesh, surface, rings, spin, tilted: spin ? tilt(spin) : new THREE.Quaternion(), angle: 0 };
    start(look);
    return look;
  }

  function undress(look: Look): void {
    look.surface.dispose();
    look.rings?.dispose();
  }

  function start(look: Look): void {
    look.angle = look.spin ? look.spin.meridian / 360 : 0;
  }

  let lastTime = sim.time;
  let last = performance.now();
  view.layers.push(() => {
    const time = sim.time + clock.sinceSubstep;
    const now = performance.now();
    const days = (time - lastTime) * DAYS_PER_YEAR, seconds = Math.min(0.1, (now - last) / 1000); // no leap after a pause
    lastTime = time;
    last = now;
    const lit = sim.present(SUN);
    const { drawn } = view;
    while (all.length > drawn.length) undress(all.pop()!);
    for (let i = 0; i < drawn.length; i++) {
      const d = drawn[i];
      if (all[i]?.mesh !== d.mesh) {
        if (all[i]) undress(all[i]);
        all[i] = dress(i);
      }
      const look = all[i];
      look.surface.update(d.radius, d.onScreen, lit);
      if (look.surface.seen) look.rings?.load();
      if (!look.spin) continue;
      look.angle = (look.angle + turns(look.spin, days, seconds)) % 1;
      orient(look.tilted, look.angle, d.mesh.quaternion);
    }
  });
  app.onReset.push(() => {
    lastTime = sim.time + clock.sinceSubstep;
    all.forEach(start);
  });

  // The day length in the details card, and a note while any spin is held back.
  const term = document.createElement('dt');
  term.textContent = 'Turns once in';
  const value = document.createElement('dd');
  value.id = 'day-length';
  $('distance-label').parentElement!.append(term, value);
  const note = document.createElement('span');
  note.id = 'spin-note';
  $('scale-note').append(note);
  // Small screens have no room for it there, so the list of display buttons says it.
  const brief = document.createElement('p');
  brief.id = 'spin-note-brief';
  brief.className = 'note';
  $('show-list').append(brief);

  function showSpin(): void {
    const speed = clock.actual ?? clock.daysPerSecond;
    let slowed = false;
    for (let i = 0; i < all.length && !slowed; i++) {
      const { spin } = all[i];
      slowed = spin !== undefined && sim.present(i) && isSlowed(spin, speed);
    }
    const text = slowed ? 'Planets that would turn more than once a second are shown turning slower.' : '';
    setText(note, text && ` ${text}`);
    setText(brief, text);
    const spin = all[view.selected]?.spin;
    term.hidden = value.hidden = !spin;
    if (spin) setText(value, `${formatDay(dayLength(spin))}${spin.rate < 0 ? ', backward' : ''}`);
  }
  app.onRefresh.push(showSpin);
  app.onSelect.push(showSpin);
}
