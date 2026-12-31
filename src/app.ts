import type { Clock } from './sim/clock';
import type { Simulation, SimEvent } from './sim/simulation';
import type { Display } from './ui/display';
import type { View } from './view/view';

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
  readonly onEvent: ((event: SimEvent) => void)[];
  /** Asked in order when Escape is pressed. The first to return true has used it. */
  readonly onEscape: (() => boolean)[];
}
