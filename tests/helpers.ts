import type { Body } from '../src/data/bodies';
import type { Vec3 } from '../src/sim/elements';
import type { Simulation } from '../src/sim/simulation';
import { G } from '../src/sim/units';

export const body = (name: string, mass: number, radius: number, position: Vec3, velocity: Vec3 = [0, 0, 0]): Body => ({
  name, color: '#fff', mass, radius, position, velocity,
});

/** A light planet on a circular orbit 1 AU from a Sun-sized star. */
export const circular = (): Body[] => [
  body('Star', 1, 0.00465, [0, 0, 0]),
  body('Planet', 1e-9, 1e-5, [1, 0, 0], [0, Math.sqrt(G), 0]),
];

export const index = (sim: Simulation, name: string): number => sim.bodies.findIndex((b) => b.name === name);

export const snapshot = (sim: Simulation) => ({
  pos: [...sim.pos], vel: [...sim.vel], acc: [...sim.acc], mass: [...sim.mass], radius: [...sim.radius],
  state: [...sim.state], mergedInto: [...sim.mergedInto], origin: [...sim.origin], originVel: [...sim.originVel],
  gravity: sim.gravity, time: sim.time, events: [...sim.events],
});

/** Run and return the worst relative energy error, starting a new baseline after each merge. */
export function worstEnergyError(sim: Simulation, years: number, stepsPerSample = 20): number {
  let start = sim.energy();
  let worst = 0;
  let merges = 0;
  const target = sim.steps + Math.round(years / 0.0005);
  while (sim.steps < target) {
    sim.run(stepsPerSample);
    const now = sim.events.filter((e) => e.type === 'merge').length;
    if (now !== merges) {
      merges = now;
      start = sim.energy();
    }
    worst = Math.max(worst, Math.abs((sim.energy() - start) / start));
  }
  return worst;
}
