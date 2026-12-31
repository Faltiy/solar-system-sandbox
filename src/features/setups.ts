import './setups.css';
import type { App } from '../app';
import { EXPERIMENTS, type Experiment } from '../data/experiments';
import { setupFromHash, setupToHash } from '../sim/link';
import { applySetup, readSetup, REAL_NAMES, type Setup } from '../sim/setup';
import { $ } from '../ui/dom';

/** Start again from 1 January 2000 with a setup, and show it on the page. Returns false if it isn't valid. */
export function loadSetup(app: App, setup: Setup): boolean {
  for (const run of app.onLoad) run();
  app.reset(); // also clears lines and messages
  const valid = applySetup(app.sim, setup);
  app.sync();
  return valid;
}

/** A box above the controls that Escape or a click elsewhere closes. */
function popup(app: App, id: string, opener: HTMLElement): { box: HTMLElement; open(on: boolean): void } {
  const box = document.createElement('div');
  box.id = id;
  box.className = 'popup';
  box.hidden = true;
  $('controls').append(box);
  opener.setAttribute('aria-controls', id);
  opener.setAttribute('aria-expanded', 'false');
  const open = (on: boolean) => {
    if (!on && box.contains(document.activeElement)) opener.focus();
    // Stay inside the window: the controls may leave little room above them.
    if (on) box.style.maxHeight = `${Math.min(480, $('controls').getBoundingClientRect().top - 14)}px`;
    box.hidden = !on;
    opener.setAttribute('aria-expanded', String(on));
  };
  app.onEscape.unshift(() => {
    if (box.hidden) return false;
    open(false);
    return true;
  });
  document.addEventListener('pointerdown', (e) => {
    const target = e.target as Element;
    if (!box.hidden && !box.contains(target) && !opener.contains(target)) open(false);
  });
  return { box, open };
}

function addButton(id: string, text: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.id = id;
  button.textContent = text;
  $('show').before(button);
  return button;
}

/** The Experiments menu. */
export function experiments(app: App): void {
  const { clock, view } = app;
  const opener = addButton('experiments', 'Experiments');
  const menu = popup(app, 'experiment-list', opener);
  menu.box.setAttribute('role', 'group');
  menu.box.setAttribute('aria-label', 'Experiments');
  opener.addEventListener('click', () => menu.open(menu.box.hidden !== false));

  const watch = document.createElement('p');
  watch.id = 'watch';
  watch.setAttribute('role', 'status');
  watch.hidden = true;
  $('controls').prepend(watch);

  let running: Experiment | null = null;
  let speedBefore = 0;
  app.onReset.push(() => {
    if (!running) return;
    // Undo the experiment's view and speed too, unless the speed was changed since.
    if (clock.daysPerSecond === running.daysPerSecond) clock.daysPerSecond = speedBefore;
    running = null;
    watch.hidden = true;
    if (!view.closeup) view.frame('inner');
  });

  app.remember.push(() => {
    const was = running, speed = clock.daysPerSecond, before = speedBefore;
    return () => {
      if (was === running) return;
      for (const run of app.onLoad) run(); // leave any close-up, which has a speed and view of its own
      running = was;
      speedBefore = before;
      clock.daysPerSecond = speed;
      describe();
      view.frame(was?.radius ?? 'inner');
    };
  });
  function describe(): void {
    watch.textContent = running ? `${running.name}: ${running.watch}` : '';
    watch.hidden = !running;
  }

  function start(experiment: Experiment): void {
    if (!loadSetup(app, experiment.setup)) return;
    running = experiment;
    speedBefore = clock.daysPerSecond;
    clock.daysPerSecond = experiment.daysPerSecond;
    if (clock.paused) $('pause').click(); // so the button's text changes too
    describe();
    view.frame(experiment.radius); // last, because the text above takes room from the picture
    app.sync();
  }

  for (const experiment of EXPERIMENTS) {
    const button = document.createElement('button');
    const sentence = document.createElement('small');
    sentence.textContent = experiment.watch;
    button.append(experiment.name, sentence);
    button.addEventListener('click', () => {
      menu.open(false);
      start(experiment);
    });
    menu.box.append(button);
  }
}

/** Open setups from links, and make links of them. */
export function links(app: App): void {
  function openLink(): void {
    const result = setupFromHash(location.hash);
    loadSetup(app, 'setup' in result ? result.setup : {});
    if ('setup' in result) return;
    app.say(result.problem === 'newer'
      ? 'This link needs a newer version of this page. Reload to try again. This is the real solar system.'
      : 'This link is damaged, so this is the real solar system.');
  }
  // The address stops describing what is on the page once something else is loaded.
  let opening = false;
  const open = () => {
    opening = true;
    openLink();
    opening = false;
  };
  app.onReset.push(() => {
    if (!opening && location.hash) history.replaceState(null, '', location.pathname + location.search);
  });
  window.addEventListener('hashchange', open);
  // Once every other part of the page is ready, and before the first frame.
  if (location.hash.length > 1) queueMicrotask(open);

  const copy = addButton('copy-link', 'Copy link');
  const byHand = popup(app, 'copy-by-hand', copy);
  const label = document.createElement('label');
  label.htmlFor = 'link';
  label.textContent = 'Your browser did not allow copying. Copy this link yourself. It starts again from 1 January 2000.';
  const field = document.createElement('input');
  field.id = 'link';
  field.readOnly = true;
  const close = document.createElement('button');
  close.className = 'small';
  close.textContent = 'Close';
  close.addEventListener('click', () => byHand.open(false));
  byHand.box.append(label, field, close);

  /** What the link will and won't repeat. */
  function contents(): string {
    const { sim } = app;
    let text = 'It starts again from 1 January 2000 with your changes.';
    if (sim.late) text += ' Speeds and places you changed after that date are left out.';
    if (sim.bodies.length > REAL_NAMES.length) text += ' Planets you added are left out.';
    return text;
  }

  copy.addEventListener('click', async () => {
    const link = location.origin + location.pathname + setupToHash(readSetup(app.sim));
    try {
      await navigator.clipboard.writeText(link);
      byHand.open(false);
      app.say(`Link copied. ${contents()}`);
    } catch { // refused, or not offered at all
      field.value = link;
      label.textContent = `Your browser did not allow copying. Copy this link yourself. ${contents()}`;
      byHand.open(true);
      field.focus();
      field.select();
    }
  });
}
