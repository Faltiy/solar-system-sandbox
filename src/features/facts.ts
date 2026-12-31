import type { App } from '../app';
import { FACTS, MOONS_AS_OF, type Facts } from '../data/facts';
import { $ } from '../ui/dom';

const number = (x: number) => x.toLocaleString('en', { maximumFractionDigits: 1 });
const minus = (x: number) => number(x).replace('-', '−');

/** The facts as label and value pairs. */
export function describeFacts(f: Facts): [string, string][] {
  const day = f.dayHours < 48 ? `${number(f.dayHours)} hours` : `${number(f.dayHours / 24)} Earth days`;
  const rows: [string, string][] = [
    ['Diameter at equator', `${number(f.diameterKm)} km`],
    [f.yearDays === null ? 'One turn' : 'Length of day', day],
  ];
  if (f.yearDays !== null) {
    rows.push(['Length of year', f.yearDays < 1000 ? `${number(f.yearDays)} days` : `${number(f.yearDays / 365.25)} Earth years`]);
  }
  if (f.moons !== null) rows.push([`Known moons (${MOONS_AS_OF})`, String(f.moons)]);
  rows.push([f.yearDays === null ? 'Surface temperature' : 'Average temperature', `${minus(f.celsius)} °C`]);
  return rows;
}

/** A section of the details card, closed at first, with facts about the real body. */
export function facts(app: App): void {
  const details = document.createElement('details');
  details.id = 'facts';
  details.className = 'extra';
  const summary = document.createElement('summary');
  summary.textContent = 'Real-world facts';
  const list = document.createElement('dl');
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = 'These are for the real body. Your changes here do not affect them.';
  details.append(summary, list, note);
  $('panel').append(details);
  app.onSelect.push((i) => {
    const found = Object.hasOwn(FACTS, app.sim.bodies[i]?.name ?? '') ? FACTS[app.sim.bodies[i].name] : null;
    details.hidden = found === null;
    list.replaceChildren(...(found ? describeFacts(found) : []).flatMap(([name, value]) => {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      return [dt, dd];
    }));
  });
}
