import './edit.css';
import type { App } from '../app';
import type { Vec3 } from '../sim/elements';
import { launch, reference, velocityFrom } from '../sim/orbit';
import { KM_S_PER_AU_YEAR } from '../sim/units';
import { $, setText } from '../ui/dom';
import { formatMultiple } from '../ui/format';

/** A slider in the details card. The body it changes stays the same until it is let go. */
function addSlider(app: App, id: string, name: string, min: number, max: number, begin: (body: number) => void, change: (body: number, value: number) => void) {
  const box = document.createElement('div');
  box.className = 'extra';
  const head = document.createElement('div');
  head.className = 'slider-head';
  const label = document.createElement('label');
  label.htmlFor = id;
  const output = document.createElement('output');
  output.htmlFor.add(id);
  output.setAttribute('aria-live', 'off'); // the speed changes all the time
  label.append(`${name} `, output);
  head.append(label);
  const input = document.createElement('input');
  Object.assign(input, { id, type: 'range', min: String(min), max: String(max), step: '0.01' });
  input.setAttribute('aria-label', name);
  box.append(head, input);
  $('mass-note').after(box);

  let body = -1;
  const release = () => { body = -1; };
  input.addEventListener('pointerdown', release);
  input.addEventListener('input', () => {
    if (body < 0) begin(body = app.view.selected);
    // If the body merged while the slider was held, leave alone the one that took it in.
    if (body < 0 || body !== app.view.selected) return;
    app.history.begin(id);
    change(body, Number(input.value));
    app.sync();
  });
  for (const type of ['change', 'pointerup', 'pointercancel']) {
    input.addEventListener(type, () => {
      release();
      app.sync();
    });
  }
  return {
    box, head, input,
    get held() { return body >= 0; },
    show(text: string) {
      setText(output, text);
      input.setAttribute('aria-valuetext', text);
    },
  };
}

/** Sliders for a body's speed and size. */
export function edit(app: App): void {
  const { sim, view, history } = app;

  const size = addSlider(app, 'size', 'Size', -1, 2, () => {}, (i, value) => sim.setRadius(i, sim.bodies[i].radius * 10 ** value));
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = 'Size does not change gravity, but a bigger body hits things sooner.';
  size.box.append(note);
  const real = document.createElement('button');
  Object.assign(real, { id: 'size-reset', className: 'small', textContent: 'Real size' });
  real.addEventListener('click', () => {
    const i = view.selected;
    if (sim.radius[i] === sim.bodies[i].radius) return;
    history.begin();
    sim.setRadius(i, sim.bodies[i].radius);
    app.sync();
  });
  size.head.append(real);

  let start = 0; // the speed that counts as 1×
  let direction: Vec3 = [0, 0, 0];
  const speed = addSlider(app, 'speed-change', 'Speed', 0, 2, (i) => {
    direction = velocityFrom(sim, i, reference(sim, i).velocity);
    start = Math.hypot(...direction);
  }, (i, value) => {
    const from = reference(sim, i).velocity, now = velocityFrom(sim, i, from);
    if (Math.hypot(...now) > 1e-9) direction = now; // a stopped body keeps the direction it had
    launch(sim, i, from, direction, start * value);
  });

  const show = () => {
    const i = view.selected;
    if (i < 0) return;
    const multiple = sim.radius[i] / sim.bodies[i].radius;
    if (!size.held) size.input.value = String(Math.log10(multiple));
    size.show(`${formatMultiple(multiple)} real`);
    if (!speed.held) speed.input.value = '1';
    const now = Math.hypot(...velocityFrom(sim, i, reference(sim, i).velocity)) * KM_S_PER_AU_YEAR;
    speed.show(`${Number(speed.input.value).toFixed(2)}× · ${now.toFixed(1)} km/s`);
  };
  app.onRefresh.push(show);
  app.onSelect.push(show);
}
