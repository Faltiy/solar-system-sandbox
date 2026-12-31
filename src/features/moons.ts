import './moons.css';
import * as THREE from 'three';
import type { App } from '../app';
import { MOON_SYSTEMS, type MoonSystem } from '../data/moons';
import { MoonSimulation, moonState, spinAxis } from '../sim/moons';
import { DAYS_PER_YEAR, KG_PER_SOLAR_MASS, KM_PER_AU, KM_S_PER_AU_YEAR } from '../sim/units';
import { $, setText } from '../ui/dom';
import { formatKg, formatMultiple, massSliderMax } from '../ui/format';
import { CloseupView } from '../view/closeup';

const SLOWEST = 1 / 48; // days per second: 30 minutes
const FASTEST = 10;
const LAP_SECONDS = 20; // real time the innermost moon takes to go around at the opening speed
const JUMP = 60 / DAYS_PER_YEAR; // a change of date this large starts the moons afresh
const BUDGET_MS = 8; // per frame

interface Open {
  planet: number;
  system: MoonSystem;
  moons: MoonSimulation;
  view: CloseupView;
  rows: { li: HTMLLIElement; button: HTMLButtonElement; note: HTMLElement }[];
  /** Years the moons are behind the main simulation, because a frame ran out of time. */
  behind: number;
  /** What to go back to. The camera is measured from the planet if it was being followed. */
  speed: number;
  limits: { min: number; max: number };
  following: boolean;
  camera: THREE.Vector3;
  target: THREE.Vector3;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: object = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

const formatPeriod = (days: number) =>
  days === Infinity ? 'Not in orbit' : days < 2 ? `${(days * 24).toFixed(1)} hours` : `${days.toFixed(days < 100 ? 2 : 0)} days`;

/** A close-up of one planet with its moons, at their true sizes and in slower time. */
export function moons(app: App): void {
  const { sim, clock, view } = app;
  const ui = $('ui'), panel = $('panel');
  let open: Open | null = null;
  let leaving: Open | null = null;
  let moon = 0; // the selected moon, or 0
  let ownSelect = false;
  let lastRow: HTMLElement | undefined;

  const explore = make('button', { id: 'explore', className: 'extra', textContent: 'Explore moons' });
  const back = make('button', { id: 'back', className: 'closeup-only', textContent: 'Back to the solar system' });
  const nearMoons = make('button', { id: 'near-moons', className: 'closeup-only', textContent: 'Inner moons' });
  const allMoons = make('button', { id: 'all-moons', className: 'closeup-only', textContent: 'All moons' });
  $('inner').before(back, nearMoons, allMoons);

  // The moon's part of the details card
  const mass = make('dd', { id: 'moon-mass-kg' }), distance = make('dd', { id: 'moon-distance' });
  const speed = make('dd', { id: 'moon-speed' }), period = make('dd', { id: 'moon-period' });
  const distanceLabel = make('dt'), speedLabel = make('dt');
  const facts = make('dl', { className: 'moon-part' }, make('dt', {}, 'Mass'), mass, distanceLabel, distance,
    speedLabel, speed, make('dt', {}, 'Once around takes'), period);
  const multiple = make('output', { id: 'moon-mass-multiple' });
  const slider = make('input', { id: 'moon-mass', type: 'range', min: '-2', max: '3', step: '0.01' });
  const realMass = make('button', { id: 'moon-mass-reset', className: 'small', textContent: 'Real mass' });
  const label = make('label', { htmlFor: 'moon-mass' }, 'Mass ', multiple);
  const massPart = make('div', { className: 'moon-part' }, make('div', { className: 'slider-head' }, label, realMass), slider);
  const note = make('p', { id: 'moon-note', className: 'note closeup-only' });
  panel.append(facts, massPart, note, explore);

  const scaleNote = $('scale-text'), scaleText = scaleNote.textContent!;
  const list = $('bodies'), listLabel = list.getAttribute('aria-label')!;
  const systemOf = (i: number) => (i > 0 && sim.present(i) ? MOON_SYSTEMS.find((s) => s.planet === sim.bodies[i].name) : undefined);
  const nameOf = (o: Open, i: number) => (i === 0 ? o.system.planet : o.system.moons[i - 1].name);
  const named = (o: Open, i: number) => (nameOf(o, i) === 'Moon' ? 'the Moon' : nameOf(o, i));

  /** The farthest any of the first `count` moons gets from the planet, in AU. */
  function reach(system: MoonSystem, count: number): number {
    let far = 0;
    for (const m of system.moons.slice(0, count)) {
      for (let k = 0; k < 40; k++) far = Math.max(far, Math.hypot(...moonState(system, m, ((k / 40) * m.period) / DAYS_PER_YEAR).position));
    }
    return far;
  }

  function restart(o: Open, years: number): void {
    o.moons.start(years);
    o.behind = 0;
    o.view.drawOrbits((k, ago) => {
      const m = o.system.moons[k];
      return moonState(o.system, m, years - (ago * m.period) / DAYS_PER_YEAR).position;
    });
  }

  /** Bring the moons up to the main simulation's time. */
  function step(o: Open, ahead: number): void {
    const { moons } = o;
    const now = sim.time + ahead;
    if (Math.abs(now - o.behind - moons.time) > JUMP) restart(o, now);
    moons.follow(sim, o.planet, ahead);
    const deadline = performance.now() + BUDGET_MS;
    const inTime = moons.advance(now - o.behind, () => performance.now() < deadline);
    if (!inTime || now - o.behind < moons.time) o.behind = now - moons.time;
    o.view.sinceStep = now - o.behind - moons.time;
  }

  function enter(planet: number): void {
    const system = systemOf(planet);
    if (!system || open) return;
    if (leaving) finish(leaving);
    const { camera, controls } = view;
    const { position } = view.drawn[planet].mesh;
    const base = view.following ? position : new THREE.Vector3();
    const moonSim = new MoonSimulation(system, sim.time);
    const o: Open = open = {
      planet, system, moons: moonSim, view: new CloseupView(view, planet, moonSim), rows: [], behind: 0,
      speed: clock.daysPerSecond, limits: clock.limits, following: view.following,
      camera: camera.position.clone().sub(base), target: controls.target.clone().sub(base),
    };
    moonSim.onStep = o.view.record;
    o.view.beforeDraw = (ahead) => step(o, ahead);
    o.view.onPick = pick;
    view.closeup = o.view;

    clock.limits = { min: SLOWEST, max: FASTEST };
    clock.daysPerSecond = Math.max(SLOWEST, Math.min(FASTEST, system.moons[0].period / LAP_SECONDS));
    o.rows = [system.planet, ...system.moons.map((m) => m.name)].map((name, i) => {
      const dot = make('span', { className: 'dot' });
      dot.style.background = i === 0 ? sim.bodies[planet].color : system.moons[i - 1].color;
      const note = make('small');
      const button = make('button', {}, dot, name, note);
      button.addEventListener('click', () => pick(i));
      const li = make('li', { className: 'moon' }, button);
      $('body-list').append(li);
      return { li, button, note };
    });
    ui.classList.add('closeup');
    nearMoons.hidden = allMoons.hidden = system.framed === system.moons.length;
    list.setAttribute('aria-label', `${system.planet} and its moons`);
    setText(note, system.note);
    const them = system.moons.length === 1 ? `${system.planet} and ${named(o, 1)}` : `${system.planet} and its moons`;
    setText(scaleNote, `${them} are drawn at their true sizes and distances. Moons too small to see are drawn as dots.`);
    restart(o, sim.time);
    // On a phone the opened card would leave little room for the orbits.
    if (panel.classList.contains('open')) $('more').click();
    pick(0);
    const sun = view.drawn[0].mesh.position.clone().sub(position).normalize();
    const [x, y, z] = spinAxis(system);
    o.view.enter(reach(system, system.framed), new THREE.Vector3(x, z, -y), sun);
    app.sync();
  }

  /** Bring the page back at once, and let the camera fly out. */
  function leave(moveFocus: boolean): void {
    const o = open;
    if (!o) return;
    open = null;
    leaving = o;
    moon = 0;
    panel.classList.remove('moon');
    ui.classList.remove('closeup');
    for (const r of o.rows) r.li.remove();
    list.setAttribute('aria-label', listLabel);
    setText(scaleNote, scaleText);
    clock.limits = o.limits;
    clock.daysPerSecond = o.speed;
    if (!sim.present(o.planet)) {
      finish(o);
    } else {
      app.select(o.planet);
      if (moveFocus) explore.focus();
      const planetAt = o.following ? new THREE.Vector3() : view.drawn[o.planet].mesh.position;
      o.view.leave(o.camera.clone().sub(planetAt), o.target.clone().sub(planetAt), () => finish(o));
    }
    app.sync();
  }

  /** Put the camera exactly where it was. */
  function finish(o: Open): void {
    if (leaving !== o) return;
    leaving = null;
    view.closeup = null;
    o.view.dispose();
    const base = o.following ? view.drawn[o.planet].mesh.position : new THREE.Vector3();
    view.camera.position.copy(o.camera).add(base);
    view.controls.target.copy(o.target).add(base);
    if (o.following && view.selected === o.planet) view.follow(true);
    view.controls.update();
    refresh();
  }

  /** Select a body in the close-up: 0 for the planet, or -1 for none. */
  function pick(i: number): void {
    const o = open;
    if (!o) return;
    moon = Math.max(0, i);
    ownSelect = true;
    app.select(i === 0 ? o.planet : -1);
    ownSelect = false;
    o.view.selected = i;
    panel.classList.toggle('moon', i > 0);
    if (i > 0) {
      panel.hidden = false;
      setText($('name'), nameOf(o, i));
      setText(distanceLabel, `Distance from ${o.system.planet}`);
      setText(speedLabel, `Speed around ${o.system.planet}`);
      showMass();
    }
    o.rows.forEach((r, k) => r.button.setAttribute('aria-pressed', String(k === i)));
    view.invalidate();
    refresh();
  }

  function showMass(fit = true): void {
    if (!open || moon === 0) return;
    const { moons } = open;
    const times = moons.mass[moon] / moons.realMass[moon];
    const max = massSliderMax(times);
    if (fit) slider.max = String(max);
    slider.value = String(max > 3 && fit ? max : Math.log10(times));
    const text = `${formatMultiple(times)} real`;
    setText(multiple, text);
    slider.setAttribute('aria-valuetext', text);
    setText(mass, formatKg(moons.mass[moon] * KG_PER_SOLAR_MASS));
  }
  function setMass(times: number, fit = true): void {
    if (!open || moon === 0) return;
    app.history.begin(fit ? null : 'moon mass');
    open.moons.setMass(moon, open.moons.realMass[moon] * times);
    view.invalidate();
    showMass(fit);
  }

  function refresh(): void {
    explore.hidden = open !== null || systemOf(view.selected) === undefined;
    const o = open;
    if (!o) return;
    const { moons } = o;
    for (const e of moons.events.splice(0)) {
      const text = e.type === 'merge' ? `${named(o, e.absorbed)} hit ${named(o, e.survivor)} and they merged.`
        : e.type === 'escape' ? `${named(o, e.body)} got away from ${o.system.planet}.` : `${named(o, e.body)} is back in orbit.`;
      app.say(text[0].toUpperCase() + text.slice(1));
      if (e.type === 'merge' && moon === e.absorbed) pick(e.survivor);
      else showMass();
    }
    o.rows.forEach((r, i) => {
      const state = moons.state[i];
      setText(r.note, state === 'merged' ? `in ${nameOf(o, moons.mergedInto[i])}` : state === 'escaped' ? 'got away' : '');
      r.button.disabled = state === 'merged';
    });
    if (moon === 0) return;
    setText(distance, `${Math.round(moons.distance(moon) * KM_PER_AU).toLocaleString('en')} km`);
    setText(speed, `${(moons.speed(moon) * KM_S_PER_AU_YEAR).toFixed(2)} km/s`);
    setText(period, formatPeriod(moons.period(moon)));
  }

  explore.addEventListener('click', (e) => {
    enter(view.selected);
    if (e.detail === 0) back.focus();
  });
  back.addEventListener('click', (e) => leave(e.detail === 0));
  nearMoons.addEventListener('click', () => open?.view.frame(reach(open.system, open.system.framed)));
  allMoons.addEventListener('click', () => open?.view.frame(reach(open.system, open.system.moons.length)));
  $('clear-trails').addEventListener('click', () => open?.view.clearLines());
  let held = 0; // the moon whose mass is being dragged
  slider.addEventListener('pointerdown', () => { held = 0; });
  slider.addEventListener('input', () => {
    held ||= moon;
    if (held === moon) setMass(10 ** Number(slider.value), false); // not whatever it merged into meanwhile
  });
  slider.addEventListener('change', () => {
    held = 0;
    showMass();
  });
  realMass.addEventListener('click', () => setMass(1));
  $('close').addEventListener('click', (e) => {
    if (e.detail === 0 && open) lastRow?.focus();
  });

  app.onSelect.push((i) => {
    if (open && !ownSelect) {
      lastRow = open.rows[moon].button;
      if (i >= 0 && i !== open.planet) {
        // Something else on the page picked another body, so go back to where that body is.
        leave(false);
        app.select(i);
        return;
      }
      moon = 0;
      open.view.selected = i < 0 ? -1 : 0;
      panel.classList.remove('moon');
      open.rows.forEach((r, k) => r.button.setAttribute('aria-pressed', String(k === 0 && i >= 0)));
    }
    refresh();
  });
  app.onReset.push(() => {
    if (!open) return;
    restart(open, sim.time);
    showMass();
  });
  const leaveIfGone = () => {
    if (open && !sim.present(open.planet)) leave(false);
  };
  app.onEvent.push(leaveIfGone);
  app.onRestore.push(leaveIfGone);
  app.remember.push(() => {
    const o = open, moons = o?.moons.save(), behind = o?.behind ?? 0;
    return () => {
      if (!open) return;
      if (open === o) {
        moons!();
        o.behind = behind;
        o.view.clearLines();
      } else {
        restart(open, sim.time); // it was opened after the moment being brought back
      }
      showMass();
    };
  });
  app.onLoad.push(() => {
    leave(false);
    if (leaving) finish(leaving); // at once, or the flight out would move the new camera
  });
  app.onEscape.push(() => {
    if (!open) return false;
    leave(ui.contains(document.activeElement));
    return true;
  });
  app.onRefresh.push(refresh);
}
