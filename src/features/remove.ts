import type { App } from '../app';
import { $ } from '../ui/dom';

/** The row of buttons at the end of the details card. */
export function panelButtons(): HTMLElement {
  let row = document.getElementById('panel-buttons');
  if (!row) {
    row = document.createElement('div');
    row.id = 'panel-buttons';
    row.className = 'extra';
    $('panel').append(row);
  }
  return row;
}

/** A button that takes the selected body away. Its row in the list puts it back. */
export function remove(app: App): void {
  const button = document.createElement('button');
  button.id = 'remove';
  button.textContent = 'Remove';
  button.addEventListener('click', (e) => {
    const i = app.view.selected;
    if (i < 0) return;
    app.history.begin();
    app.sim.removeBody(i);
    app.select(-1);
    app.sync();
    if (e.detail === 0) document.querySelectorAll<HTMLElement>('#body-list button')[i]?.focus(); // pressed by keyboard
    app.say(`${app.sim.bodies[i].name} was removed. Click its name in the list to put it back.`);
  });
  panelButtons().append(button);
}
