import type { App } from '../app';
import { createSolarSystem, type Body } from '../data/bodies';
import type { Vec3 } from '../sim/elements';
import { circularVelocity } from '../sim/orbit';
import { MAX_BODIES, type Simulation } from '../sim/simulation';
import { $ } from '../ui/dom';
import { planePicker } from './drag';

const COLORS = [
  '#ff7ac8', '#7dff6b', '#c04dff', '#00d0ff', '#ff3b3b', '#b8ff3d', '#ff9f1c', '#00c48c', '#ffb3c7', '#5a6bff',
  '#d6d6ff', '#a86b32', '#e000a0', '#8fb8a0', '#fff36b', '#6b8e23', '#c98bff', '#ff8f70', '#2fa4a4', '#ffffff',
  '#9a4f6e', '#b0d8ff', '#7f8c00', '#d0ffd9',
];

/** A planet like Earth on a circular orbit, with a name and color that nothing else has. */
export function newPlanet(sim: Simulation, position: Vec3): Body {
  const earth = createSolarSystem().find((b) => b.name === 'Earth')!;
  let n = 1;
  while (sim.bodies.some((b) => b.name === `Planet ${n}`)) n++;
  return {
    name: `Planet ${n}`,
    color: COLORS.find((c) => sim.bodies.every((b) => b.color.toLowerCase() !== c)) ?? '#ffffff',
    mass: earth.mass, radius: earth.radius,
    position, velocity: circularVelocity(sim, position, earth.mass),
  };
}

/** The Add planet button. The next click in the view places the planet. */
export function addPlanet(app: App): void {
  const { sim, view } = app;
  const toPlane = planePicker(app);
  const button = document.createElement('button');
  button.id = 'add-planet';
  $('undo').after(button);
  let placing = false;
  const show = () => {
    const full = sim.count >= MAX_BODIES;
    if (full) placing = false;
    button.disabled = full;
    button.textContent = full ? `Limit: ${MAX_BODIES} bodies` : placing ? 'Cancel adding' : 'Add planet';
    button.title = full ? `There can be at most ${MAX_BODIES} bodies. Reset planets takes the added ones away.` : 'Then click where it should go';
  };
  let hint: Element | null = null;
  const setPlacing = (on: boolean) => {
    placing = on;
    hint?.remove();
    hint = null;
    show();
  };
  button.addEventListener('click', () => {
    setPlacing(!placing);
    if (!placing) return;
    app.select(-1); // so its arrow is not in the way
    app.say('Click where the new planet should go. Escape cancels.');
    hint = $('messages').lastElementChild;
  });
  show();
  app.onRefresh.push(show);
  app.onReset.push(() => setPlacing(false));
  app.onEscape.unshift(() => {
    const was = placing;
    setPlacing(false);
    return was;
  });
  view.controls.domElement!.addEventListener('pointermove', () => {
    if (placing) (view.controls.domElement as HTMLElement).style.cursor = 'crosshair';
  });

  const pick = view.onPick;
  view.onPick = (body, x, y) => {
    if (!placing) return pick(body, x, y);
    const position = toPlane(x, y, sim.present(0) ? sim.pos[2] : sim.origin[2]);
    if (!position || Math.hypot(position[0] - sim.origin[0], position[1] - sim.origin[1]) > 100) {
      app.say('That spot is too far away. Click closer to the Sun.');
      return true;
    }
    app.history.begin();
    const added = sim.addBody(newPlanet(sim, position));
    setPlacing(false);
    app.sync();
    if (!sim.present(added)) return true; // it hit something at once
    app.select(added);
    $('body-list').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  };
}
