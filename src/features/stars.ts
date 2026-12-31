import * as THREE from 'three';
import type { App } from '../app';
import { CONSTELLATIONS } from '../data/constellations';
import { STAR_NAMES, type StarName } from '../data/star-names';
import { STARS } from '../data/stars';
import { $ } from '../ui/dom';
import { makeConstellations, makeStars, STAR_ROWS, starDirection, starSize } from '../view/sky';
import './stars.css';

const ON_PHONES = 20; // names on a small screen
const REACH = 14; // pixels a click may miss a star by
const LINE = 14; // height of a name, in pixels

interface Label {
  element: HTMLElement;
  direction: THREE.Vector3;
  /** Pixels between the star and its name, or -1 to center the name. */
  gap: number;
  shown: boolean;
  /** Whether its direction is in the picture, and where. */
  inView: boolean;
  atX: number;
  atY: number;
  /** The space the name takes. */
  box: { x: number; y: number; w: number };
}

/** The real stars, their names, the constellations, and a card about any named star. */
export function stars(app: App): void {
  const { view, display } = app;
  const canvas = $('view');
  const small = matchMedia('(max-width: 720px), (max-height: 620px)');
  const sky = makeStars();
  const figures = makeConstellations();
  view.sky.add(sky.points, figures.lines);

  const makeLabel = (className: string, text: string, direction: THREE.Vector3, gap: number): Label => {
    const element = document.createElement('span');
    element.className = className;
    element.textContent = text;
    $('labels').append(element);
    return { element, direction, gap, shown: false, inView: false, atX: 0, atY: 0, box: { x: 0, y: 0, w: 0 } };
  };
  const magnitude = (star: StarName) => STARS[STAR_ROWS.get(star.hip)! + 3];
  const starLabels = STAR_NAMES.map((s) => makeLabel('star-label', s.name, starDirection(s.hip), starSize(magnitude(s)) / 2 + 4));
  const figureLabels = CONSTELLATIONS.map((c, i) => makeLabel('constellation-label', c.name, figures.middles[i], -1));
  for (const l of [...starLabels, ...figureLabels]) l.box.w = l.element.offsetWidth;
  const marker = document.createElement('div');
  marker.id = 'star-marker';
  $('labels').append(marker);

  let showNames = true;
  let showFigures = false;
  let picked = -1;
  display.add({ id: 'star-names', what: 'star names', key: 't', change: (on) => { showNames = on; view.invalidate(); } });
  display.add({
    id: 'constellations', what: 'constellations', key: 'c', on: false,
    change: (on) => { showFigures = figures.lines.visible = on; view.invalidate(); },
  });
  const buttons = ['show-star-names', 'show-constellations'].map((id) => $<HTMLButtonElement>(id));

  // Names
  const v = new THREE.Vector3();
  function locate(l: Label): void {
    v.copy(l.direction).transformDirection(view.camera.matrixWorldInverse);
    l.inView = v.z < 0;
    if (!l.inView) return;
    v.applyMatrix4(view.camera.projectionMatrix);
    l.inView = Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
    l.atX = ((v.x + 1) / 2) * canvas.clientWidth;
    l.atY = ((1 - v.y) / 2) * canvas.clientHeight;
  }
  function behindBody(x: number, y: number): boolean {
    for (const d of view.drawn) if (d.onScreen && Math.hypot(d.x - x, d.y - y) < d.radius) return true;
    return false;
  }
  function hasRoom({ x, y, w }: Label['box']): boolean {
    for (const t of view.taken) if (x < t.x + t.w && t.x < x + w && Math.abs(y - t.y) < LINE + 1) return false;
    return true;
  }
  /** Show a name if it is wanted, its place is in the picture, and no name before it is there. */
  function place(l: Label, wanted: boolean): void {
    const { box, element } = l;
    let show = wanted && l.inView && !behindBody(l.atX, l.atY);
    if (show) {
      const x = l.gap < 0 ? l.atX - box.w / 2 : l.atX + l.gap, y = l.atY - LINE / 2;
      const moved = x !== box.x || y !== box.y;
      box.x = x;
      box.y = y;
      show = hasRoom(box);
      if (show && moved) element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    if (show !== l.shown) element.style.visibility = show ? 'visible' : 'hidden';
    l.shown = show;
    if (show) view.taken.push(box);
  }
  view.layers.push(() => { sky.pixelRatio.value = Math.min(devicePixelRatio, 2); });
  view.overlays.push(() => {
    const on = view.sky.visible;
    for (const b of buttons) if (b.disabled === on) b.disabled = !on;
    if (!on && picked >= 0) close();
    // The lists are in order of importance: brighter stars first, and constellations after every star.
    for (let i = 0; i < starLabels.length; i++) {
      locate(starLabels[i]);
      place(starLabels[i], on && showNames && (i < ON_PHONES || !small.matches));
    }
    for (const l of figureLabels) {
      if (on && showFigures) locate(l);
      place(l, on && showFigures);
    }
    const star = starLabels[picked];
    const mark = star?.inView && !behindBody(star.atX, star.atY);
    marker.style.visibility = mark ? 'visible' : 'hidden';
    if (mark) marker.style.transform = `translate(${star.atX.toFixed(1)}px, ${star.atY.toFixed(1)}px)`;
  });

  // The card
  const card = document.createElement('section');
  card.id = 'star-card';
  card.className = 'card';
  card.hidden = true;
  card.setAttribute('aria-label', 'Selected star');
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = ''): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  const header = add(card, 'header');
  const title = add(header, 'h2');
  const closer = add(header, 'button', 'Close');
  closer.className = 'small';
  const list = add(card, 'dl');
  const [constellation, distance, brightness] = ['Constellation', 'Distance', 'Brightness'].map((name) => {
    add(list, 'dt', name);
    return add(list, 'dd');
  });
  const note = add(card, 'p');
  note.className = 'note';
  $('panel').after(card);

  function open(i: number): void {
    const star = STAR_NAMES[i];
    picked = i;
    title.textContent = star.name;
    constellation.textContent = CONSTELLATIONS.find((c) => c.id === star.in)?.name ?? star.in;
    distance.textContent = `${star.lightYears.toLocaleString('en')} light-years`;
    brightness.textContent = `magnitude ${magnitude(star).toFixed(2).replace('-', '−')}`;
    note.textContent = `Brighter stars have lower magnitudes. Distance from the parallax in ${star.source}.`;
    card.hidden = false;
    view.invalidate();
  }
  function close(): void {
    if (card.contains(document.activeElement)) canvas.focus();
    picked = -1;
    card.hidden = true;
    view.invalidate();
  }
  closer.addEventListener('click', close);
  app.onEscape.push(() => {
    if (picked < 0) return false;
    close();
    return true;
  });
  app.onSelect.push(() => { if (picked >= 0) close(); });

  /** The named star at a point, by the star itself or by its name, or -1. */
  function starAt(x: number, y: number): number {
    let best = -1, closest = REACH;
    if (!view.sky.visible || behindBody(x, y)) return best;
    for (let i = 0; i < starLabels.length; i++) {
      const { inView, atX, atY, shown, box } = starLabels[i];
      const away = Math.hypot(atX - x, atY - y);
      if (inView && away < closest) {
        best = i;
        closest = away;
      } else if (best < 0 && shown && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + LINE) best = i;
    }
    return best;
  }
  view.behind.push((x, y, clicked) => {
    const star = starAt(x, y);
    if (star >= 0 && clicked) open(star);
    return star >= 0;
  });
}
