import type { Vec3 } from './elements';
import type { Simulation } from './simulation';
import { G } from './units';

const SUN = 0;

/** What a body's distance and speed are measured from: the Sun, or the center of mass for the Sun itself or without a Sun. */
export function reference(sim: Simulation, i: number): { position: Vec3; velocity: Vec3; sun: boolean } {
  if (i === SUN || sim.state[SUN] !== 'active') return { ...sim.center(), sun: false };
  const { pos, vel } = sim;
  return { position: [pos[0], pos[1], pos[2]], velocity: [vel[0], vel[1], vel[2]], sun: true };
}

/** A body's velocity as seen from `from`. */
export function velocityFrom(sim: Simulation, i: number, from: Readonly<Vec3>): Vec3 {
  const { vel } = sim;
  return [vel[3 * i] - from[0], vel[3 * i + 1] - from[1], vel[3 * i + 2] - from[2]];
}

/** Give a body this speed and direction as seen from something moving at `from`. */
export function launch(sim: Simulation, i: number, from: Readonly<Vec3>, direction: Readonly<Vec3>, speed: number): void {
  const size = Math.hypot(...direction);
  if (!(size > 0)) return;
  sim.setVelocity(i, [0, 1, 2].map((k) => from[k] + (direction[k] / size) * speed) as Vec3);
}

/**
 * The velocity that puts a new body of this mass on a circular orbit around the Sun, going the way the
 * planets go, in the plane of their orbits. Without a Sun, it is at rest among the bodies that are left.
 */
export function circularVelocity(sim: Simulation, position: Readonly<Vec3>, mass: number): Vec3 {
  if (!sim.present(SUN)) return sim.center().velocity;
  const { pos, vel } = sim;
  const x = position[0] - pos[0], y = position[1] - pos[1], r = Math.hypot(x, y);
  if (r === 0) return [vel[0], vel[1], vel[2]];
  const speed = Math.sqrt((G * sim.gravity * (sim.mass[SUN] + mass)) / r);
  return [vel[0] - (speed * y) / r, vel[1] + (speed * x) / r, vel[2]];
}
