const LIMIT = 50; // changes that can be undone

/** Remembers the moment before each change, so that it can be undone. */
export class History<T = unknown> {
  onChange: () => void = () => {};
  private readonly saved: T[] = [];
  /** The change in progress, such as the drag of one slider. */
  private open: string | null = null;

  constructor(private readonly save: () => T, private readonly load: (saved: T) => void) {}

  get length(): number {
    return this.saved.length;
  }

  /**
   * Call just before a change. Several calls in a row with the same name count as one change, until `end`.
   * Without a name, every call is a change of its own.
   */
  begin(name: string | null = null): void {
    if (name !== null && name === this.open) return;
    this.open = name;
    this.saved.push(this.save());
    if (this.saved.length > LIMIT) this.saved.shift();
    this.onChange();
  }

  /** The change in progress is complete. */
  end(): void {
    this.open = null;
  }

  /** Go back to just before the last change. Returns whether there was one. */
  undo(): boolean {
    this.open = null;
    const last = this.saved.pop();
    if (last === undefined) return false;
    this.load(last);
    this.onChange();
    return true;
  }
}
