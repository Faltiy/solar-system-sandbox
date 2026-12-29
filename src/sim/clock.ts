import { STEP, type Simulation } from './simulation';
import { DAYS_PER_YEAR } from './units';

export const MIN_DAYS_PER_SECOND = 1;
export const MAX_DAYS_PER_SECOND = 10 * DAYS_PER_YEAR;

/** Turns real time into whole simulation steps. Going faster means more steps, never bigger ones. */
export class Clock {
  paused = false;
  daysPerSecond = 20;
  /** True when the computer could not run every step it was asked for. */
  behind = false;
  /** Steps asked for but not yet run. The part below 1 is carried to the next frame. */
  private owed = 0;

  constructor(
    private readonly sim: Simulation,
    private readonly now: () => number = () => performance.now(),
    private readonly budgetMs = 8,
  ) {}

  reset(): void {
    this.owed = 0;
    this.behind = false;
  }

  /** Years since the last completed step, for drawing smooth motion at slow speeds. */
  get sinceStep(): number {
    return this.sim.midStep || this.sim.halvings() > 0 ? 0 : Math.min(1, this.owed) * STEP;
  }

  /** Advance by a frame's worth of real time. `onStep` runs after each whole step. */
  tick(seconds: number, onStep: () => void): void {
    if (this.paused) return;
    // After a long gap, such as a hidden tab, carry on rather than trying to catch up.
    this.owed += (Math.min(seconds, 0.1) * this.daysPerSecond) / DAYS_PER_YEAR / STEP;
    const deadline = this.now() + this.budgetMs;
    this.behind = false;
    for (let i = 1; this.owed >= 1; i++) {
      this.sim.substep();
      if (!this.sim.midStep) {
        this.owed--;
        onStep();
      }
      if (i % 32 === 0 && this.owed >= 1 && this.now() > deadline) {
        this.behind = true;
        this.owed = 1; // drop the backlog, so time slows down instead of the page
        break;
      }
    }
  }
}
