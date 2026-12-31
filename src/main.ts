import './style.css';
import { createSolarSystem, type Body } from './data/bodies';
import { Clock } from './sim/clock';
import { History } from './sim/history';
import { Simulation } from './sim/simulation';
import { KG_PER_SOLAR_MASS, KM_S_PER_AU_YEAR } from './sim/units';
import type { App } from './app';
import { experiments, links } from './features/setups';
import { looks } from './features/looks';
import { ghosts } from './features/ghosts';
import { path } from './features/path';
import { moons } from './features/moons';
import { asteroids } from './features/asteroids';
import { Display } from './ui/display';
import { $, setText } from './ui/dom';
import { stars } from './features/stars';
import { formatKg, formatMultiple, formatTime, massNote, massSliderMax, speedParts } from './ui/format';
import { View } from './view/view';
import { addPlanet } from './features/add-planet';
import { arrow } from './features/arrow';
import { drag } from './features/drag';
import { edit } from './features/edit';
import { facts } from './features/facts';
import { flyTo } from './features/fly-to';
import { remove } from './features/remove';
import { undo } from './features/undo';

/** Parts of the page that stand on their own. Each is installed once, in this order. */
const FEATURES: ((app: App) => void)[] = [
  undo,
  facts,
  edit,
  remove,
  arrow,
  drag,
  addPlanet,
  flyTo,
  experiments,
  links,
  looks,
  path,
  ghosts,
  stars,
  moons,
  asteroids,
];

const SUN = 0;

function start(): void {
  const sim = new Simulation(createSolarSystem());
  const clock = new Clock(sim);
  const view = new View($<HTMLCanvasElement>('view'), $('labels'), { above: [$('bodies'), $('panel')], below: $('controls') }, sim);
  const display = new Display($('show-list'), $('show'));
  const history = new History(
    () => ({ sim: sim.save(), lines: view.markTrails(), rest: app.remember.map((save) => save()) }),
    (saved) => {
      sim.load(saved.sim);
      clock.reset();
      matchBodies();
      view.rewindTrails(saved.lines);
      if (view.selected >= 0 && !sim.present(view.selected)) select(-1);
      for (const restore of saved.rest) restore();
      for (const run of app.onRestore) run();
      sync();
    },
  );
  const app: App = {
    sim, clock, view, display, select, say, sync, reset,
    onRefresh: [], onSelect: [], onReset: [], onEvent: [], onEscape: [() => display.close()],
    history, onRestore: [], remember: [], onLoad: [], drag: null, onDrag: [],
  };
  const names: string[] = [];
  const named = (i: number) => (i === SUN ? 'the Sun' : names[i]);
  const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

  // Selection
  const rows: { body: Body; li: HTMLElement; button: HTMLButtonElement; note: HTMLElement }[] = [];
  const makeRow = (b: Body, i: number) => {
    const button = document.createElement('button');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = b.color;
    const note = document.createElement('small');
    button.append(dot, b.name, note);
    button.addEventListener('click', () => {
      if (sim.state[i] === 'removed') {
        history.begin();
        sim.putBack(i);
        sync();
      }
      select(i);
    });
    const li = document.createElement('li');
    li.append(button);
    $('body-list').append(li);
    return { body: b, li, button, note };
  };
  let bodiesVersion = -1;
  /** Keep the list and the picture in step with the simulation's bodies. */
  function matchBodies(): void {
    if (bodiesVersion === sim.bodiesVersion) return;
    bodiesVersion = sim.bodiesVersion;
    const gone = view.selected >= sim.count;
    view.matchBodies();
    names.splice(0, Infinity, ...sim.bodies.map((b) => b.name));
    let same = 0;
    while (same < rows.length && rows[same].body === sim.bodies[same]) same++;
    for (const r of rows.splice(same)) r.li.remove();
    for (let i = same; i < sim.count; i++) rows.push(makeRow(sim.bodies[i], i));
    if (gone) select(-1);
  }

  function select(i: number): void {
    if (i !== view.selected) view.follow(false);
    view.selected = i;
    view.invalidate();
    rows.forEach((r, k) => r.button.setAttribute('aria-pressed', String(k === i)));
    $('panel').hidden = i < 0;
    for (const run of app.onSelect) run(i);
    if (i < 0) return;
    $('name').textContent = names[i];
    showMass();
    updatePanel();
  }
  view.onPick = select;
  /** Close the details card. Keyboard users carry on from that body's button in the list. */
  function closePanel(moveFocus: boolean): void {
    const button = rows[view.selected]?.button;
    const inside = $('panel').contains(document.activeElement);
    select(-1);
    if (moveFocus && inside) button?.focus();
  }
  $('close').addEventListener('click', (e) => closePanel(e.detail === 0));
  $('more').addEventListener('click', () => {
    const open = $('panel').classList.toggle('open');
    $('more').setAttribute('aria-expanded', String(open));
    setText($('more'), open ? 'Less' : 'More');
  });

  // Mass
  const massSlider = $<HTMLInputElement>('mass');
  /** `fit` is off while the slider is being dragged, so its range doesn't change under the pointer. */
  function showMass(fit = true): void {
    const i = view.selected;
    if (i < 0) return;
    const multiple = sim.mass[i] / sim.bodies[i].mass;
    const max = massSliderMax(multiple);
    if (fit) massSlider.max = String(max);
    massSlider.value = String(max > 3 && fit ? max : Math.log10(multiple));
    const text = `${formatMultiple(multiple)} real`;
    setText($('mass-multiple'), text);
    massSlider.setAttribute('aria-valuetext', text);
    setText($('mass-note'), massNote(i, sim.heaviest(), names, sim.mass));
    setText($('mass-kg'), formatKg(sim.mass[i] * KG_PER_SOLAR_MASS));
  }
  function setMass(multiple: number, fit = true): void {
    if (fit) history.begin();
    else history.begin('mass');
    sim.setMass(view.selected, sim.bodies[view.selected].mass * multiple);
    view.invalidate();
    showMass(fit);
  }
  let massOf = -1; // the body whose mass is being dragged
  const releaseMass = () => { massOf = -1; };
  massSlider.addEventListener('pointerdown', releaseMass);
  massSlider.addEventListener('input', () => {
    if (massOf < 0) massOf = view.selected;
    // If the body merged while the slider was held, leave alone the one that took it in.
    if (massOf === view.selected) setMass(10 ** Number(massSlider.value), false);
  });
  massSlider.addEventListener('change', () => {
    releaseMass();
    showMass();
  });
  $('mass-reset').addEventListener('click', () => { if (sim.mass[view.selected] !== sim.bodies[view.selected].mass) setMass(1); });

  // Gravity
  const gravitySlider = $<HTMLInputElement>('gravity');
  function setGravity(multiple: number): void {
    sim.setGravity(multiple);
    view.invalidate();
    showGravity();
  }
  function showGravity(): void {
    const text = `${sim.gravity.toFixed(2)}×`;
    gravitySlider.value = String(sim.gravity);
    setText($('gravity-value'), text);
    gravitySlider.setAttribute('aria-valuetext', text);
  }
  gravitySlider.addEventListener('input', () => {
    history.begin('gravity');
    setGravity(Number(gravitySlider.value));
  });
  $('gravity-reset').addEventListener('click', () => {
    if (sim.gravity !== 1) history.begin();
    setGravity(1);
  });

  // Time. The slider is logarithmic, normally from 1 day to 10 years per second.
  const speedSlider = $<HTMLInputElement>('speed-slider');
  const small = matchMedia('(max-width: 720px)');
  const range = () => Math.log(clock.limits.max / clock.limits.min);
  function showSpeed(): void {
    speedSlider.value = String(Math.log(clock.daysPerSecond / clock.limits.min) / range());
    const asked = speedParts(clock.daysPerSecond);
    const askedText = `${asked.number} ${asked.unit} per second`;
    // Short on a phone, where every extra line takes room from the picture and the details card.
    const per = small.matches ? '/s' : ' per second';
    let text = `${asked.number} ${asked.unit}${per}`;
    if (clock.actual !== null) {
      const actual = speedParts(clock.actual);
      const unit = actual.unit === asked.unit ? '' : ` ${asked.unit}`;
      text = `${actual.number} ${actual.unit}${per} (asked for ${Number(asked.number)}${unit})`;
    }
    setText($('speed-value'), text);
    speedSlider.setAttribute('aria-valuetext', askedText);
  }
  speedSlider.addEventListener('input', () => {
    clock.daysPerSecond = clock.limits.min * Math.exp(Number(speedSlider.value) * range());
    showSpeed();
  });
  function togglePause(): void {
    clock.paused = !clock.paused;
    $('pause').textContent = clock.paused ? 'Resume' : 'Pause';
  }
  $('pause').addEventListener('click', togglePause);

  // View
  const follow = $<HTMLInputElement>('follow');
  follow.addEventListener('change', () => view.follow(follow.checked));
  $('inner').addEventListener('click', () => view.frame('inner'));
  $('whole').addEventListener('click', () => view.frame('whole'));
  display.add({ id: 'lines', what: 'lines', key: 'l', change: (on) => view.setTrailsVisible(on) });
  display.add({ id: 'names', what: 'names', key: 'n', change: (on) => view.setNamesVisible(on) });
  display.add({ id: 'stars', what: 'stars', key: 's', change: (on) => view.setStarsVisible(on) });
  $('clear-trails').addEventListener('click', () => view.clearTrails());

  function reset(): void {
    history.begin();
    sim.reset();
    clock.reset();
    view.clearTrails();
    $('messages').replaceChildren();
    for (const run of app.onReset) run();
    sync();
  }
  $('reset').addEventListener('click', reset);

  function sync(): void {
    matchBodies();
    view.invalidate();
    showMass();
    showGravity();
    refresh();
  }

  // After a mouse click, drop focus so the space bar pauses instead of pressing the button again.
  document.addEventListener('click', (e) => {
    const control = (e.target as Element).closest<HTMLElement>('button, input[type=checkbox]');
    if (control && e.detail > 0) control.blur();
  });
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape' && !app.onEscape.some((use) => use())) closePanel(true);
    if (!e.repeat && !(e.target as Element).closest('input:not([type=range], [type=checkbox]), select, textarea')) display.press(e.key);
    if (e.key === ' ' && !e.repeat && !(e.target as Element).closest('button, input:not([type=range]), select, textarea, a, summary')) {
      e.preventDefault();
      togglePause();
    }
  });

  function say(text: string): void {
    const p = document.createElement('p');
    p.textContent = text;
    $('messages').append(p);
    while ($('messages').childElementCount > 3) $('messages').firstElementChild!.remove();
    setTimeout(() => p.remove(), 8000);
  }

  function handleEvents(): void {
    if (sim.events.length === 0) return;
    for (const e of sim.events.splice(0)) {
      if (e.type === 'merge') {
        say(`${capital(named(e.absorbed))} hit ${named(e.survivor)} and they merged.`);
        if (view.selected === e.absorbed) {
          const following = view.following;
          select(e.survivor);
          view.follow(following);
        }
      } else if (e.type === 'escape') {
        say(`${capital(named(e.body))} escaped the system.`);
      } else {
        say(`${capital(named(e.body))} is back in orbit.`);
      }
      for (const run of app.onEvent) run(e);
    }
    showMass();
  }

  function updatePanel(): void {
    const i = view.selected;
    if (i < 0) return;
    const { pos, vel } = sim;
    const center = sim.center();
    // The Sun, or any body once the Sun has merged or escaped, is measured from the system's center of mass.
    const fromSun = i !== SUN && sim.state[SUN] === 'active';
    const length = (a: ArrayLike<number>, center: ArrayLike<number>) =>
      Math.hypot(...[0, 1, 2].map((k) => a[3 * i + k] - (fromSun ? a[k] : center[k])));
    setText($('distance-label'), fromSun ? 'Distance from Sun' : 'Distance from center of mass');
    setText($('speed-label'), fromSun ? 'Speed relative to Sun' : 'Speed');
    setText($('distance'), `${length(pos, center.position).toFixed(3)} AU`);
    setText($('speed'), `${(length(vel, center.velocity) * KM_S_PER_AU_YEAR).toFixed(2)} km/s`);
    follow.checked = view.following;
  }

  /** Text that changes as time passes. */
  function refresh(): void {
    setText($('time'), formatTime(sim.time));
    rows.forEach((r, i) => {
      const state = sim.state[i];
      setText(r.note, state === 'merged' ? `in ${names[sim.mergedInto[i]]}` : state === 'active' ? '' : state);
      r.button.disabled = state === 'merged';
    });
    showSpeed();
    updatePanel();
    for (const run of app.onRefresh) run();
  }

  matchBodies();
  for (const install of FEATURES) install(app);

  let last = performance.now();
  let lastRefresh = -Infinity;
  function frame(now: number): void {
    matchBodies();
    clock.tick(Math.max(0, now - last) / 1000, view.recordTrails);
    last = now;
    handleEvents();
    if (now - lastRefresh > 100) {
      lastRefresh = now;
      refresh();
    }
    view.render(clock.sinceSubstep, !clock.paused && !clock.held);
    requestAnimationFrame(frame);
  }
  select(-1);
  showGravity();
  requestAnimationFrame(frame);
}

try {
  start();
} catch (error) {
  console.error(error);
  $('ui').innerHTML = '<p class="card">This app needs WebGL 2, which this browser could not start.</p>';
}
