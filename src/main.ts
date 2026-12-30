import './style.css';
import { createSolarSystem } from './data/bodies';
import { Clock, MAX_DAYS_PER_SECOND, MIN_DAYS_PER_SECOND } from './sim/clock';
import { Simulation } from './sim/simulation';
import { DAYS_PER_YEAR, KG_PER_SOLAR_MASS, KM_S_PER_AU_YEAR } from './sim/units';
import { View } from './view/view';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const START = Date.UTC(2000, 0, 1, 12);
const SUN = 0;

function start(): void {
  const sim = new Simulation(createSolarSystem());
  const clock = new Clock(sim);
  const view = new View($<HTMLCanvasElement>('view'), $('labels'), { above: [$('bodies'), $('panel')], below: $('controls') }, sim);
  const names = sim.bodies.map((b) => b.name);
  const named = (i: number) => (i === SUN ? 'the Sun' : names[i]);
  const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

  // Selection
  const rows = sim.bodies.map((b, i) => {
    const button = document.createElement('button');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = b.color;
    const note = document.createElement('small');
    button.append(dot, b.name, note);
    button.addEventListener('click', () => select(i));
    const li = document.createElement('li');
    li.append(button);
    $('body-list').append(li);
    return { button, note };
  });

  function select(i: number): void {
    if (i !== view.selected) view.follow(false);
    view.selected = i;
    rows.forEach((r, k) => r.button.setAttribute('aria-pressed', String(k === i)));
    $('panel').hidden = i < 0;
    if (i < 0) return;
    $('name').textContent = names[i];
    showMass();
    updatePanel();
  }
  view.onPick = select;
  $('close').addEventListener('click', () => select(-1));

  // Mass
  const massSlider = $<HTMLInputElement>('mass');
  function showMass(): void {
    const i = view.selected;
    if (i < 0) return;
    const multiple = sim.mass[i] / sim.bodies[i].mass;
    massSlider.value = String(Math.log10(multiple));
    const text = `${formatMultiple(multiple)} real`;
    $('mass-multiple').textContent = text;
    massSlider.setAttribute('aria-valuetext', text);
    const ofSun = Math.round((100 * sim.mass[i]) / sim.mass[SUN]);
    $('mass-note').textContent = i === SUN
      ? 'The Sun holds every orbit together, so changing its mass changes all of them.'
      : ofSun >= 5 && sim.state[SUN] !== 'merged'
        ? `${names[i]} now has ${ofSun}% of the Sun's mass, enough to pull the Sun around and upset every orbit.`
        : `Making ${names[i]} heavier barely changes its own orbit; it changes everyone else's.`;
    $('mass-kg').textContent = formatKg(sim.mass[i] * KG_PER_SOLAR_MASS);
  }
  function setMass(multiple: number): void {
    sim.setMass(view.selected, sim.bodies[view.selected].mass * multiple);
    showMass();
  }
  massSlider.addEventListener('input', () => setMass(10 ** Number(massSlider.value)));
  $('mass-reset').addEventListener('click', () => setMass(1));

  // Gravity
  const gravitySlider = $<HTMLInputElement>('gravity');
  function setGravity(multiple: number): void {
    sim.setGravity(multiple);
    showGravity();
  }
  function showGravity(): void {
    const text = `${sim.gravity.toFixed(2)}×`;
    gravitySlider.value = String(sim.gravity);
    $('gravity-value').textContent = text;
    gravitySlider.setAttribute('aria-valuetext', text);
  }
  gravitySlider.addEventListener('input', () => setGravity(Number(gravitySlider.value)));
  $('gravity-reset').addEventListener('click', () => setGravity(1));

  // Time. The slider is logarithmic, from 1 day to 10 years per second.
  const speedSlider = $<HTMLInputElement>('speed-slider');
  const range = Math.log(MAX_DAYS_PER_SECOND / MIN_DAYS_PER_SECOND);
  speedSlider.value = String(Math.log(clock.daysPerSecond / MIN_DAYS_PER_SECOND) / range);
  function showSpeed(): void {
    const asked = speedParts(clock.daysPerSecond);
    const askedText = `${asked.number} ${asked.unit} per second`;
    let text = askedText;
    if (clock.actual !== null) {
      const actual = speedParts(clock.actual);
      const unit = actual.unit === asked.unit ? '' : ` ${asked.unit}`;
      text = `${actual.number} ${actual.unit} per second (asked for ${Number(asked.number)}${unit})`;
    }
    $('speed-value').textContent = text;
    speedSlider.setAttribute('aria-valuetext', askedText);
  }
  speedSlider.addEventListener('input', () => {
    clock.daysPerSecond = MIN_DAYS_PER_SECOND * Math.exp(Number(speedSlider.value) * range);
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
  const trails = $<HTMLInputElement>('show-trails');
  trails.addEventListener('change', () => view.setTrailsVisible(trails.checked));
  $('clear-trails').addEventListener('click', () => view.clearTrails());

  $('reset').addEventListener('click', () => {
    sim.reset();
    clock.reset();
    view.clearTrails();
    $('messages').replaceChildren();
    showMass();
    showGravity();
    refresh();
  });

  // After a mouse click, drop focus so the space bar pauses instead of pressing the button again.
  document.addEventListener('click', (e) => {
    const control = (e.target as Element).closest<HTMLElement>('button, input[type=checkbox]');
    if (control && e.detail > 0) control.blur();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') select(-1);
    if (e.key === ' ' && !e.repeat && !(e.target as Element).closest('button, input[type=checkbox]')) {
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
    for (const e of sim.events.splice(0)) {
      if (e.type === 'merge') {
        say(`${capital(named(e.absorbed))} hit ${named(e.survivor)} and they merged.`);
        if (view.selected === e.absorbed) select(e.survivor);
        else if (view.selected === e.survivor) showMass();
      } else if (e.type === 'escape') {
        say(`${names[e.body]} escaped the system.`);
      } else {
        say(`${names[e.body]} is back in orbit.`);
      }
    }
  }

  function updatePanel(): void {
    const i = view.selected;
    if (i < 0) return;
    const { pos, vel } = sim;
    const center = sim.center();
    // The Sun, or any body once the Sun is gone, is measured from the system's center of mass.
    const fromSun = i !== SUN && sim.state[SUN] !== 'merged';
    const length = (a: ArrayLike<number>, center: ArrayLike<number>) =>
      Math.hypot(...[0, 1, 2].map((k) => a[3 * i + k] - (fromSun ? a[k] : center[k])));
    $('distance-label').textContent = fromSun ? 'Distance from Sun' : 'Distance from center of mass';
    $('speed-label').textContent = fromSun ? 'Speed relative to Sun' : 'Speed';
    $('distance').textContent = `${length(pos, center.position).toFixed(3)} AU`;
    $('speed').textContent = `${(length(vel, center.velocity) * KM_S_PER_AU_YEAR).toFixed(2)} km/s`;
    follow.checked = view.following;
  }

  /** Text that changes as time passes. */
  function refresh(): void {
    const date = new Date(START + sim.time * DAYS_PER_YEAR * 86_400_000);
    const day = Number.isNaN(date.getTime()) ? '' : ` · ${date.toLocaleDateString('en', { dateStyle: 'medium', timeZone: 'UTC' })}`;
    $('time').textContent = `${sim.time.toFixed(2)} years${day}`;
    rows.forEach((r, i) => {
      const state = sim.state[i];
      r.note.textContent = state === 'merged' ? `in ${names[sim.mergedInto[i]]}` : state === 'escaped' ? 'escaped' : '';
      r.button.disabled = state === 'merged';
    });
    showSpeed();
    updatePanel();
  }

  let last = performance.now();
  let lastRefresh = -Infinity;
  function frame(now: number): void {
    clock.tick(Math.max(0, now - last) / 1000, view.recordTrails);
    last = now;
    handleEvents();
    if (now - lastRefresh > 100) {
      lastRefresh = now;
      refresh();
    }
    view.render(clock.sinceSubstep);
    requestAnimationFrame(frame);
  }
  select(-1);
  showGravity();
  requestAnimationFrame(frame);
}

function speedParts(days: number): { number: string; unit: 'days' | 'years' } {
  return days < DAYS_PER_YEAR
    ? { number: days.toFixed(days < 10 ? 1 : 0), unit: 'days' }
    : { number: (days / DAYS_PER_YEAR).toFixed(1), unit: 'years' };
}

function formatMultiple(x: number): string {
  return `${x >= 100 ? Math.round(x).toLocaleString('en') : Number(x.toPrecision(3))}×`;
}

function formatKg(kg: number): string {
  const power = Math.floor(Math.log10(kg));
  const digits = [...String(power)].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('');
  return `${(kg / 10 ** power).toFixed(3)} × 10${digits} kg`;
}

try {
  start();
} catch (error) {
  console.error(error);
  $('ui').innerHTML = '<p class="card">This app needs WebGL 2, which this browser could not start.</p>';
}
