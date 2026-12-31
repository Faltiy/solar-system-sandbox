import type { App } from '../app';
import { $ } from '../ui/dom';

/** The Undo button, and Ctrl+Z or Cmd+Z. */
export function undo({ history }: App): void {
  const button = document.createElement('button');
  button.id = 'undo';
  button.textContent = 'Undo';
  button.title = 'Go back to just before the last change. Key: Ctrl+Z or ⌘Z';
  button.setAttribute('aria-keyshortcuts', 'Control+Z Meta+Z');
  history.onChange = () => { button.disabled = history.length === 0; };
  history.onChange();
  button.addEventListener('click', () => history.undo());
  $('reset').after(button);

  // A slider reports `change` when it is let go. Pressing anything new is also the end of what came before.
  document.addEventListener('change', () => history.end(), true);
  document.addEventListener('pointerdown', () => history.end(), true);
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
    if ((e.target as Element).closest('input:not([type=range], [type=checkbox]), select, textarea')) return;
    e.preventDefault();
    history.undo();
  });
}
