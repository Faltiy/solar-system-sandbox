import './path.css';
import type { App } from '../app';
import { copySimulation, Prediction } from '../sim/predict';
import type { Simulation } from '../sim/simulation';
import { DAYS_PER_YEAR } from '../sim/units';
import { $, setText } from '../ui/dom';
import { PathLine } from '../view/path';

const FRAME_SHARE = 0.45; // of each frame may be over once the path has had its turn, which leaves the rest for drawing
const DRAG_MS = 3; // per frame while dragging, when the path starts over in every frame
const LEAST_MS = 2; // per frame spent on the path, however busy the frame is

let restart: (from?: Simulation) => void = () => {};

/**
 * Work the selected body's path out again, a slice per frame. Changes made through the simulation's own
 * methods are noticed without this. While dragging, pass a copy of the simulation (`copySimulation`) with
 * the body moved to show the path from there. Call it with nothing to go back to the real one.
 */
export const refreshPath = (from?: Simulation): void => restart(from);

/** Shows where the selected body is heading, one orbit ahead. */
export function path({ sim, view, display, onRefresh, onDrag }: App): void {
  let on = false;
  let source = sim;
  let changes = -1;
  let prediction: Prediction | null = null;
  let line: PathLine | null = null;
  let frameStart = 0;
  let frameLength = 16;

  /** Milliseconds this frame can spare, after what the simulation has used of it. */
  function spare(): number {
    const now = Number(document.timeline.currentTime);
    const took = now - frameStart;
    frameStart = now;
    // Learn the screen's own rate, without letting a few odd frames mislead.
    frameLength += 0.05 * (Math.min(17, Math.max(4, took)) - frameLength);
    if (took > 1.5 * frameLength) return LEAST_MS; // the last frame was late, so don't add to it
    if (source !== sim) return DRAG_MS;
    return Math.max(LEAST_MS, now + FRAME_SHARE * frameLength - performance.now());
  }

  const note = document.createElement('p');
  note.id = 'path-note';
  note.className = 'note';
  $('panel').append(note);

  restart = (from = sim) => {
    prediction?.cancel();
    prediction = null;
    source = from;
    view.invalidate();
  };

  // While dragging, start over from where the body is now, at most once per frame. Short paths are finished in
  // that frame, and long ones fill in as soon as the pointer rests.
  let dragged = false;
  onDrag.push((drag) => {
    dragged = drag !== null;
    if (dragged) view.invalidate();
    else restart(sim);
  });

  // Runs with each drawn frame, after time has moved on. Asks for another frame until the path is finished.
  view.layers.push(() => {
    const body = view.selected;
    if (dragged && on) {
      dragged = false;
      const copy = copySimulation(sim);
      copy.settle();
      restart(copy);
    }
    if (!on || view.closeup || body < 0 || !source.present(body)) {
      line?.hide();
      prediction = null;
      return;
    }
    if (!prediction || prediction.body !== body || changes !== source.changes || source.time > prediction.time) {
      prediction = new Prediction(source, body);
      changes = source.changes;
      line ??= new PathLine(view, $('labels'), prediction.room);
    }
    prediction.follow(source.steps);
    if (!prediction.run(spare())) view.invalidate();
    const p = view.drawn[body].mesh.position, { pos, origin } = source, a = 3 * body;
    if (source === sim) line!.show(prediction, p.x, -p.z, p.y);
    else line!.show(prediction, pos[a] - origin[0], pos[a + 1] - origin[1], pos[a + 2] - origin[2]);
  });

  function describe(): string {
    if (!prediction) return '';
    const { end, hit } = prediction;
    if (end === 'orbit') return 'The dashed line shows one orbit ahead.';
    if (end === 'escape') return 'On its way out of the system.';
    if (end === 'limit') return 'The dashed line shows 500 years ahead.';
    if (end === null) return 'Working out the path ahead…';
    const years = Math.max(0, prediction.time - source.time);
    const days = years * DAYS_PER_YEAR;
    const when = days < 2 ? `${Math.ceil(days * 24)} hours` : years < 2 ? `${Math.round(days)} days` : `${years.toFixed(1)} years`;
    return `Will collide with ${hit === 0 ? 'the Sun' : sim.bodies[hit].name} in ${when}.`;
  }
  onRefresh.push(() => {
    if (prediction && changes !== source.changes) view.invalidate();
    setText(note, describe());
    note.hidden = !prediction;
  });

  display.add({ id: 'path', what: 'path ahead', key: 'p', change: (shown) => { on = shown; restart(source); } });
}
