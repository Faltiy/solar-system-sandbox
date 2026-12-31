import { createSolarSystem } from '../data/bodies';
import type { Simulation } from './simulation';

// The ranges of the sliders on the page.
export const MAX_GRAVITY = 5;
export const MIN_MASS = 0.01;
export const MAX_MASS = 1000;

/** What a setup changes about one body. Speed, place and size can be added here later. */
export interface BodySetup {
  /** As a multiple of the real mass. */
  readonly mass?: number;
}

/** An experiment as data: only what differs from the real solar system on 1 January 2000. */
export interface Setup {
  /** As a multiple of real gravity. */
  readonly gravity?: number;
  /** By name, as in `bodies.ts`. */
  readonly bodies?: Readonly<Record<string, BodySetup>>;
}

/** The bodies a setup can change. */
export const REAL_NAMES: readonly string[] = createSolarSystem().map((b) => b.name);

const within = (x: unknown, min: number, max: number) => typeof x === 'number' && x >= min && x <= max;

/** Whether every value is one the sliders could have set, and every name is known. */
export function isValidSetup({ gravity, bodies = {} }: Setup): boolean {
  return (gravity === undefined || within(gravity, 0, MAX_GRAVITY))
    && Object.entries(bodies).every(([name, { mass }]) =>
      REAL_NAMES.includes(name) && (mass === undefined || within(mass, MIN_MASS, MAX_MASS)));
}

/** Go back to 1 January 2000 and apply a setup. A setup that isn't valid changes nothing and returns false. */
export function applySetup(sim: Simulation, setup: Setup): boolean {
  if (!isValidSetup(setup)) return false;
  sim.reset();
  if (setup.gravity !== undefined) sim.setGravity(setup.gravity);
  for (const [name, { mass }] of Object.entries(setup.bodies ?? {})) {
    const i = sim.bodies.findIndex((b) => b.name === name);
    if (mass !== undefined) sim.setMass(i, sim.bodies[i].mass * mass);
  }
  return true;
}

/** Drop the last digits, which only hold rounding errors. */
const tidy = (x: number) => Number(x.toPrecision(12));

/** The current gravity and masses as a setup. Masses are the ones people chose, not what merging made of them. */
export function readSetup(sim: Simulation): Setup {
  const bodies: Record<string, BodySetup> = {};
  for (const name of REAL_NAMES) {
    const i = sim.bodies.findIndex((b) => b.name === name);
    if (i < 0) continue;
    // The slider of a body that grew by merging reaches past the usual end.
    const mass = Math.min(MAX_MASS, Math.max(MIN_MASS, tidy(sim.chosenMass[i] / sim.bodies[i].mass)));
    if (mass !== 1) bodies[name] = { mass };
  }
  const gravity = tidy(sim.gravity);
  return { ...(gravity !== 1 && { gravity }), ...(Object.keys(bodies).length > 0 && { bodies }) };
}
