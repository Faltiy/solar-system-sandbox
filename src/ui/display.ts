const STORAGE_KEY = 'solar-system-sandbox:display';

/** Read saved settings, ignoring anything that is damaged. */
export function parseSettings(text: string | null): Record<string, boolean> {
  try {
    const value: unknown = JSON.parse(text ?? '{}');
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, on]) => typeof on === 'boolean'));
  } catch {
    return {};
  }
}

interface Toggle {
  /** Name to save the setting under. */
  id: string;
  /** What is shown or hidden, as in "Hide lines". */
  what: string;
  key: string;
  on?: boolean;
  change: (on: boolean) => void;
}

/** The "Show" group: buttons that show or hide parts of the picture, with a key each, remembered between visits. */
export class Display {
  private readonly saved: Record<string, boolean>;
  private readonly keys = new Map<string, () => void>();

  constructor(private readonly group: HTMLElement, private readonly opener: HTMLElement) {
    let text: string | null = null;
    try { text = localStorage.getItem(STORAGE_KEY); } catch { /* storage is blocked */ }
    this.saved = parseSettings(text);
    opener.addEventListener('click', () => this.open(group.classList.contains('closed')));
    this.open(false);
  }

  add({ id, what, key, on = true, change }: Toggle): void {
    let shown = this.saved[id] ?? on;
    const button = document.createElement('button');
    button.id = `show-${id}`;
    button.title = `Key: ${key.toUpperCase()}`;
    button.setAttribute('aria-keyshortcuts', key.toUpperCase());
    const apply = () => {
      button.textContent = `${shown ? 'Hide' : 'Show'} ${what}`;
      change(shown);
    };
    const flip = () => {
      if (button.disabled) return;
      shown = !shown;
      this.saved[id] = shown;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.saved)); } catch { /* storage is blocked */ }
      apply();
    };
    button.addEventListener('click', flip);
    this.keys.set(key.toLowerCase(), flip);
    this.group.append(button);
    apply();
  }

  /** Press a shortcut. Returns whether the key belongs to a button. */
  press(key: string): boolean {
    const flip = this.keys.get(key.toLowerCase());
    flip?.();
    return flip !== undefined;
  }

  /** Close the list on small screens. Returns whether it was open there. */
  close(): boolean {
    if (this.opener.offsetParent === null || this.group.classList.contains('closed')) return false;
    if (this.group.contains(document.activeElement)) this.opener.focus();
    this.open(false);
    return true;
  }

  private open(on: boolean): void {
    this.group.classList.toggle('closed', !on);
    this.opener.setAttribute('aria-expanded', String(on));
  }
}
