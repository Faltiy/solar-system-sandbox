import './asteroids.css';
import type { App } from '../app';
import { createAsteroids } from '../data/asteroids';
import { Asteroids } from '../sim/asteroids';
import { $, setText } from '../ui/dom';
import { AsteroidPoints } from '../view/asteroids';

/**
 * At 10 years per second and 60 frames per second, the planets alone take about 0.4 ms of the 8 ms a frame
 * may use on a desktop computer, 1,000 asteroids bring that to 1.2 ms, and 5,000 to 4 ms. 10,000 don't fit.
 */
const COUNT = 1000;

/** The asteroid belt: a button that shows or hides it, and how many asteroids are left. */
export function asteroids({ sim, clock, view, display, onRefresh, onReset, remember }: App): void {
  const rocks = new Asteroids(sim, createAsteroids(COUNT, sim.bodies[0]));
  const points = new AsteroidPoints(sim, rocks);
  view.ecliptic.add(points);
  view.layers.push(() => {
    if (points.visible) points.refresh(clock.sinceSubstep);
  });

  const count = document.createElement('p');
  count.id = 'asteroid-count';
  count.title = 'Made-up asteroids on realistic orbits, not real, named ones.';
  $('time').before(count);
  // Small screens have no room for the long note, so the list of display buttons says it there.
  const long = document.createElement('span'), brief = document.createElement('p');
  long.className = 'asteroid-note-long';
  long.textContent = ' The asteroids are made up, with orbits like those of the real belt. They are not real, named asteroids.';
  brief.className = 'asteroid-note-brief note';
  brief.textContent = 'Asteroids are made up, not real, named ones.';
  $('scale-note').append(long);
  let shown = -1;
  const showCount = () => {
    if (rocks.left === shown) return;
    shown = rocks.left;
    setText(count, `${shown.toLocaleString('en-US')} of ${COUNT.toLocaleString('en-US')} asteroids left`);
  };
  onRefresh.push(showCount);
  onReset.push(() => rocks.reset());
  remember.push(() => rocks.save());

  display.add({
    id: 'asteroids', what: 'asteroids', key: 'b',
    change: (on) => {
      rocks.run(on); // hidden asteroids stand still, and carry on from there when shown again
      points.visible = on;
      count.hidden = !on;
      view.invalidate();
    },
  });
  $('show-list').append(brief);
}
