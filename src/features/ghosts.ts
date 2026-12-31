import * as THREE from 'three';
import type { App } from '../app';
import { REAL_ORBITS, TABLE_END, TABLE_START, realOrbit, realPlaces } from '../data/orbits';
import { orbitPoint } from '../sim/elements';
import { $ } from '../ui/dom';

const DASHES = 180; // per orbit

/** The real orbits as faint dashes, with a dot where each planet would be had nothing been changed. */
export function ghosts({ sim, view, display, onRefresh }: App): void {
  // Laid out from the real Sun, so nothing done to the simulation moves them.
  const group = new THREE.Group();
  view.ecliptic.add(group);
  REAL_ORBITS.forEach(({ color }, i) => {
    const points = new Float32Array(6 * DASHES);
    const orbit = realOrbit(i, 0);
    for (let p = 0; p < 2 * DASHES; p++) orbitPoint(orbit, (Math.PI * p) / DASHES, points, 3 * p);
    const line = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(points, 3)),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    line.renderOrder = -0.5; // after the stars and before everything else that is see-through
    group.add(line);
  });

  const places = new Float32Array(3 * REAL_ORBITS.length);
  const where = new THREE.BufferAttribute(places, 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new Float32Array(REAL_ORBITS.flatMap(({ color }) => new THREE.Color(color).toArray()));
  const dots = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', where).setAttribute('color', new THREE.BufferAttribute(colors, 3)),
    new THREE.PointsMaterial({
      size: 9, sizeAttenuation: false, vertexColors: true, map: ringTexture(), transparent: true, opacity: 0.75, depthWrite: false,
    }),
  );
  dots.frustumCulled = false;
  group.add(dots);

  const note = document.createElement('p');
  note.id = 'ghost-note';
  note.className = 'note';
  note.textContent = "The dots for the planets' real places are hidden: JPL's table only covers 1800 to 2050.";
  $('show-list').after(note);

  const sun = [0, 0, 0];
  const covered = () => sim.time >= TABLE_START && sim.time <= TABLE_END;
  view.layers.push(() => {
    if (!group.visible) return;
    dots.visible = covered();
    realPlaces(Math.min(TABLE_END, Math.max(TABLE_START, sim.time)), places, sun);
    group.position.set(sun[0], sun[1], sun[2]);
    where.needsUpdate = dots.visible;
  });

  const explain = () => {
    note.hidden = !group.visible || covered();
  };
  onRefresh.push(explain);
  display.add({
    id: 'ghosts', what: 'real orbits', key: 'o', on: false,
    change: (on) => { group.visible = on; explain(); view.invalidate(); },
  });
}

/** A small ring, so a dot doesn't pass for a planet. */
function ringTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const c = canvas.getContext('2d')!;
  c.strokeStyle = c.fillStyle = '#fff';
  c.lineWidth = 5;
  c.beginPath();
  c.arc(16, 16, 12, 0, 2 * Math.PI);
  c.stroke();
  c.globalAlpha = 0.4;
  c.fill();
  return new THREE.CanvasTexture(canvas);
}
