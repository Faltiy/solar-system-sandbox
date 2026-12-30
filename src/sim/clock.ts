import { STEP, type Simulation } from './simulation';
import { DAYS_PER_YEAR } from './units';

export const MIN_DAYS_PER_SECOND = 1;
export const MAX_DAYS_PER_SECOND = 10 * DAYS_PER_YEAR;

/** Turns real time into simulation steps. Going faster means more steps, never bigger ones. */
export class Clock {
  paused = false;
  daysPerSecond = 20;
  /** True when the computer could not run every step it was asked for. */
  behind = false;
  /** Steps asked for but not yet run. What is too short for the next substep is carried to the next frame. */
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

  /** Years since the last completed substep, for drawing smooth motion at slow speeds. */
  get sinceSubstep(): number {
    return this.owed * STEP;
  }

  /** Advance by a frame's worth of real time. `onStep` runs after each whole step. */
  tick(seconds: number, onStep: () => void): void {
    this.behind = false;
    if (this.paused) return;
    // After a long gap, such as a hidden tab, carry on rather than trying to catch up.
    this.owed += (Math.min(seconds, 0.1) * this.daysPerSecond) / DAYS_PER_YEAR / STEP;
    const deadline = this.now() + this.budgetMs;
    for (let i = 1; ; i++) {
      const done = this.sim.substep(this.owed);
      if (done === 0) break; // the next substep isn't due yet
      this.owed -= done;
      if (!this.sim.midStep) onStep();
      if (i % 32 === 0 && this.now() > deadline && this.owed >= this.sim.nextSubstep) {
        this.behind = true;
        this.owed = 0; // drop the backlog, so time slows down instead of the page
        break;
      }
    }
  }
}
