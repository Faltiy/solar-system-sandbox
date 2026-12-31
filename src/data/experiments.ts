import type { Setup } from '../sim/setup';

export interface Experiment {
  name: string;
  /** One sentence on what to watch for. `tests/experiments.test.ts` checks that each one comes true. */
  watch: string;
  setup: Setup;
  /** How far to see around the center of mass, in AU. */
  radius: number;
  /** Chosen so the effect shows within about ten seconds. */
  daysPerSecond: number;
}

export const EXPERIMENTS: readonly Experiment[] = [
  {
    name: 'Jupiter becomes a star',
    watch: 'Jupiter and the Sun circle each other, and within three years Earth falls into the Sun.',
    setup: { bodies: { Jupiter: { mass: 1000 } } },
    radius: 4, daysPerSecond: 120,
  },
  {
    name: 'The Sun fades',
    watch: 'With a tenth of its mass, the Sun loses every planet, and Mercury gets away first.',
    setup: { bodies: { Sun: { mass: 0.1 } } },
    radius: 31, daysPerSecond: 365,
  },
  {
    name: 'No gravity',
    watch: 'Nothing bends the planets’ paths any more, so each one leaves in a straight line.',
    setup: { gravity: 0 },
    radius: 10, daysPerSecond: 60,
  },
  {
    name: 'A monster Sun',
    watch: 'At 300 times its mass, the Sun swallows Mercury, Venus, Earth and Mars within two months.',
    setup: { bodies: { Sun: { mass: 300 } } },
    radius: 1.75, daysPerSecond: 6,
  },
  {
    name: 'Just under half gravity',
    watch: 'Mercury keeps circling the Sun, while every other planet drifts away for good.',
    setup: { gravity: 0.45 },
    radius: 6, daysPerSecond: 60,
  },
  {
    name: 'Five times gravity',
    watch: 'The planets dive close to the Sun and swing back out again, but none of them hits it.',
    setup: { gravity: 5 },
    radius: 1.75, daysPerSecond: 20,
  },
  {
    name: 'The Sun orbits Jupiter',
    watch: 'Jupiter is now the heavy one, so the Sun goes around it, and Mercury, Venus and Earth fly off.',
    setup: { bodies: { Sun: { mass: 0.01 }, Jupiter: { mass: 1000 } } },
    radius: 8, daysPerSecond: 450,
  },
  {
    name: 'The Sun wobbles',
    watch: 'Jupiter at 50 times its mass swings the Sun around in a small circle, and the inner planets go with it.',
    setup: { bodies: { Jupiter: { mass: 50 } } },
    radius: 1.75, daysPerSecond: 365,
  },
];
