import { STEP, type Simulation } from './simulation';
import { DAYS_PER_YEAR } from './units';

export const MIN_DAYS_PER_SECOND = 1;
export const MAX_DAYS_PER_SECOND = 10 * DAYS_PER_YEAR;

const MEASURE_SECONDS = 1; // how much real time each speed measurement covers

/** Turns real time into simulation steps. Going faster means more steps, never bigger ones. */
export class Clock {
  paused = false;
  /** The slowest and fastest speed on offer, in days per second. */
  limits = { min: MIN_DAYS_PER_SECOND, max: MAX_DAYS_PER_SECOND };
  /** Set while something is dragged. Time holds still, and goes on afterwards unless it was paused. */
  held = false;
  /** The speed really reached, in days per second, or null while it matches the speed asked for. */
  actual: number | null = null;
  private asked = 20;
  /** The measurement in progress: real seconds covered, and how many of them were not simulated. */
  private measured = 0;
  private lost = 0;
  /** Steps asked for but not yet run. What is too short for the next substep is carried to the next frame. */
  private owed = 0;

  constructor(
    private readonly sim: Simulation,
    private readonly now: () => number = () => performance.now(),
    private readonly budgetMs = 8,
  ) {}

  /** The speed asked for. */
  get daysPerSecond(): number {
    return this.asked;
  }
  set daysPerSecond(days: number) {
    this.asked = days;
    this.forgetSpeed();
  }

  reset(): void {
    this.owed = 0;
    this.forgetSpeed();
  }

  /** Years since the last completed substep, for drawing smooth motion at slow speeds. */
  get sinceSubstep(): number {
    return this.owed * STEP;
  }

  /** Advance by a frame's worth of real time. `onStep` runs after each whole step. */
  tick(seconds: number, onStep: () => void): void {
    if (this.paused || this.held) {
      this.forgetSpeed();
      return;
    }
    const stepsPerSecond = this.asked / DAYS_PER_YEAR / STEP;
    // After a long gap, such as a hidden tab, carry on rather than trying to catch up.
    const counted = Math.min(seconds, 0.1);
    let lost = seconds - counted;
    this.owed += counted * stepsPerSecond;
    const deadline = this.now() + this.budgetMs;
    for (let i = 1; ; i++) {
      const done = this.sim.substep(this.owed);
      if (done === 0) break; // the next substep isn't due yet
      this.owed -= done;
      if (!this.sim.midStep) onStep();
      if (i % 32 === 0 && this.now() > deadline && this.owed >= this.sim.nextSubstep) {
        lost += this.owed / stepsPerSecond;
        this.owed = 0; // drop the backlog, so time slows down instead of the page
        break;
      }
    }
    this.measure(seconds, lost);
  }

  private measure(seconds: number, lost: number): void {
    // The page was hidden or frozen, which says nothing about how fast it runs otherwise.
    if (seconds > MEASURE_SECONDS) return;
    this.measured += seconds;
    this.lost += lost;
    if (this.measured < MEASURE_SECONDS) return;
    const kept = 1 - this.lost / this.measured;
    // Two limits, so a speed close to one of them doesn't switch back and forth.
    this.actual = kept < (this.actual === null ? 0.9 : 0.95) ? kept * this.asked : null;
    this.measured = this.lost = 0;
  }

  private forgetSpeed(): void {
    this.actual = null;
    this.measured = this.lost = 0;
  }
}
