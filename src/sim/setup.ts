import { createSolarSystem } from '../data/bodies';
import { MAX_SPEED, type Simulation } from './simulation';

// The ranges of the sliders on the page.
export const MAX_GRAVITY = 5;
export const MIN_MASS = 0.01;
export const MAX_MASS = 1000;
export const MIN_SIZE = 0.1;
export const MAX_SIZE = 100;
const FARTHEST = 1000; // AU, well past anywhere the page can put a body

type Three = readonly [number, number, number];

/** What a setup changes about one body. */
export interface BodySetup {
  /** As a multiple of the real mass. */
  readonly mass?: number;
  /** As a multiple of the real radius. */
  readonly size?: number;
  /** Place on 1 January 2000, in AU. */
  readonly place?: Three;
  /** Velocity on 1 January 2000, in AU per year. */
  readonly velocity?: Three;
}

/** An experiment as data: only what differs from the real solar system on 1 January 2000. */
export interface Setup {
  /** As a multiple of real gravity. */
  readonly gravity?: number;
  /** By name, as in `bodies.ts`. */
  readonly bodies?: Readonly<Record<string, BodySetup>>;
  /** Names of bodies that are not there. */
  readonly removed?: readonly string[];
}

/** The bodies a setup can change. */
export const REAL_NAMES: readonly string[] = createSolarSystem().map((b) => b.name);

const within = (x: unknown, min: number, max: number) => typeof x === 'number' && x >= min && x <= max;

/** Whether every value is one the sliders could have set, and every name is known. */
const three = (x: unknown, most: number) => x === undefined || (Array.isArray(x) && x.length === 3 && x.every((n) => within(n, -most, most)));

export function isValidSetup({ gravity, bodies = {}, removed = [] }: Setup): boolean {
  return (gravity === undefined || within(gravity, 0, MAX_GRAVITY))
    && removed.length <= REAL_NAMES.length && new Set(removed).size === removed.length && removed.every((name) => REAL_NAMES.includes(name))
    && Object.entries(bodies).every(([name, { mass, size, place, velocity }]) =>
      REAL_NAMES.includes(name) && three(place, FARTHEST) && three(velocity, MAX_SPEED)
      && (size === undefined || within(size, MIN_SIZE, MAX_SIZE)) && (mass === undefined || within(mass, MIN_MASS, MAX_MASS)));
}

const find = (sim: Simulation, name: string) => sim.bodies.findIndex((b) => b.name === name);

/** Go back to 1 January 2000 and apply a setup. A setup that isn't valid changes nothing and returns false. */
export function applySetup(sim: Simulation, setup: Setup): boolean {
  if (!isValidSetup(setup)) return false;
  sim.reset();
  if (setup.gravity !== undefined) sim.setGravity(setup.gravity);
  for (const name of setup.removed ?? []) sim.removeBody(find(sim, name));
  const changed = Object.entries(setup.bodies ?? {}).map(([name, change]) => ({ i: find(sim, name), ...change }));
  for (const { i, mass } of changed) if (mass !== undefined) sim.setMass(i, sim.bodies[i].mass * mass);
  // All in place before anything is checked for touching, or two that swap places would merge.
  for (const { i, place } of changed) if (place) sim.hold(i, [...place]);
  for (const { i, velocity } of changed) if (velocity) sim.setVelocity(i, [...velocity]);
  for (const { i, size } of changed) if (size !== undefined) sim.setRadius(i, sim.bodies[i].radius * size, false);
  sim.settle();
  return true;
}

/** Drop the last digits, which only hold rounding errors. */
const tidy = (x: number, digits = 12) => Number(x.toPrecision(digits));

/** The three numbers of body `i` where they differ from the real ones, or nothing. */
function changedFrom(real: readonly number[], now: readonly number[], i: number): Three | undefined {
  const at = 3 * i, size = Math.hypot(real[0], real[1], real[2]);
  const apart = Math.hypot(now[at] - real[0], now[at + 1] - real[1], now[at + 2] - real[2]);
  return apart > 1e-9 * size ? [tidy(now[at], 9), tidy(now[at + 1], 9), tidy(now[at + 2], 9)] : undefined;
}

/**
 * The current changes as a setup. Masses and sizes are the ones people chose, not what merging made of
 * them, except that bodies which met before time moved on count as one from the start.
 * Places and speeds are those from before time moved on; see `sim.late` for whether others were changed later.
 */
export function readSetup(sim: Simulation): Setup {
  const bodies: Record<string, BodySetup> = {};
  const removed: string[] = [];
  for (const name of REAL_NAMES) {
    const i = find(sim, name);
    if (i < 0) continue;
    if (sim.state[i] === 'removed' || sim.goneAtStart[i]) {
      removed.push(name);
      continue;
    }
    const real = sim.bodies[i];
    // The slider of a body that grew by merging reaches past the usual end.
    const mass = Math.min(MAX_MASS, Math.max(MIN_MASS, tidy(sim.chosenMass[i] / real.mass)));
    const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, tidy(sim.chosenRadius[i] / real.radius)));
    const place = changedFrom(real.position, sim.startPos, i), velocity = changedFrom(real.velocity, sim.startVel, i);
    const change: BodySetup = { ...(mass !== 1 && { mass }), ...(size !== 1 && { size }), ...(place && { place }), ...(velocity && { velocity }) };
    if (Object.keys(change).length > 0) bodies[name] = change;
  }
  const gravity = tidy(sim.gravity);
  return {
    ...(gravity !== 1 && { gravity }), ...(Object.keys(bodies).length > 0 && { bodies }), ...(removed.length > 0 && { removed }),
  };
}
