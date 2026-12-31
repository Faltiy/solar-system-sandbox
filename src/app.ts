import type { Clock } from './sim/clock';
import type { History } from './sim/history';
import type { Simulation, SimEvent } from './sim/simulation';
import type { Display } from './ui/display';
import type { View } from './view/view';

/** A body being moved, or launched by its arrow, with the pointer still down. */
export interface Drag {
  readonly kind: 'move' | 'launch';
  readonly body: number;
}

/** What a feature needs from the rest of the page. Each feature is a function that takes this once. */
export interface App {
  readonly sim: Simulation;
  readonly clock: Clock;
  readonly view: View;
  readonly display: Display;
  /** Select a body, or -1 for none. */
  select(body: number): void;
  say(text: string): void;
  /** Bring every control and readout up to date after changing the simulation. */
  sync(): void;
  /** Back to 1 January 2000 with real settings. */
  reset(): void;
  /** Runs about ten times a second, and after `sync`. */
  readonly onRefresh: (() => void)[];
  readonly onSelect: ((body: number) => void)[];
  readonly onReset: (() => void)[];
  /** Call `history.begin()` just before people change the simulation, so they can undo it. */
  readonly history: Pick<History, keyof History>;
  /** What else to undo besides the simulation: each returns a function that brings back how things are now. */
  readonly remember: (() => () => void)[];
  /** Runs just before an experiment or a link replaces everything. */
  readonly onLoad: (() => void)[];
  /** Runs after an undo or a cancelled drag has put the simulation back to an earlier moment. */
  readonly onRestore: (() => void)[];
  /** The drag in progress, or null. Time holds still meanwhile, and `sim.pos` and `sim.vel` show the result so far. */
  drag: Drag | null;
  /** Runs when a drag starts, each time it changes something, and with null when it ends. */
  readonly onDrag: ((drag: Drag | null) => void)[];
  readonly onEvent: ((event: SimEvent) => void)[];
  /** Asked in order when Escape is pressed. The first to return true has used it. */
  readonly onEscape: (() => boolean)[];
}
