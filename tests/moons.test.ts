import { describe, expect, test } from 'vitest';
import { speedParts } from '../src/ui/format';
import { createSolarSystem } from '../src/data/bodies';
import { MOON_SYSTEMS } from '../src/data/moons';
import type { Vec3 } from '../src/sim/elements';
import { MoonSimulation, moonState, spinAxis } from '../src/sim/moons';
import { Simulation } from '../src/sim/simulation';
import { DAYS_PER_YEAR, KM_PER_AU, SUN_GM } from '../src/sim/units';
import { snapshot } from './helpers';

// Published orbit times in days (JPL and NASA fact sheets), and where JPL Horizons has each moon on
// 1 January 2020, 12:00 TDB, in km from its planet, in the J2000 ecliptic frame.
const REAL: Record<string, [number, number[]]> = {
  Moon: [27.32, [390186, -98341, -34450]],
  Phobos: [0.319, [-2219, 8987, 1607]],
  Deimos: [1.262, [12066, -18793, -7187]],
  Io: [1.769, [335831, -254694, -4388]],
  Europa: [3.551, [-665065, -41867, -15804]],
  Ganymede: [7.155, [-972572, -450279, -30248]],
  Callisto: [16.689, [1526149, -1084743, -13685]],
  Mimas: [0.942, [-186615, 26892, 1048]],
  Enceladus: [1.37, [34882, -209042, 106114]],
  Tethys: [1.888, [81759, 249412, -133840]],
  Dione: [2.737, [-34858, -330683, 176831]],
  Rhea: [4.518, [-490517, 186699, -53039]],
  Titan: [15.945, [-1237874, 216169, 11778]],
  Iapetus: [79.32, [-1582856, -3087550, 1034402]],
  Miranda: [1.413, [75817, -30693, -100748]],
  Ariel: [2.52, [23319, -31043, -186955]],
  Umbriel: [4.144, [53556, 24104, 258752]],
  Titania: [8.706, [-143103, -25984, -410334]],
  Oberon: [13.463, [563819, -131448, -61496]],
  Triton: [5.877, [-280072, -7609, 217569]],
};

const system = (planet: string) => MOON_SYSTEMS.find((s) => s.planet === planet)!;
const index = (sim: Simulation, name: string) => sim.bodies.findIndex((b) => b.name === name);
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const angle = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  const dot = (p: ArrayLike<number>, q: ArrayLike<number>) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  return (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b))))) * 180) / Math.PI;
};
const place = (moons: MoonSimulation, i: number) => [0, 1, 2].map((k) => moons.fromPlanet(i, k));
const orbitPole = (planet: string, name: string) => {
  const s = system(planet);
  const m = s.moons.find((x) => x.name === name)!;
  return cross(m.position, m.velocity);
};

/** A close-up next to the main simulation, as the page runs it, for some days. `each` runs after every step of the main one. */
function runTogether(planet: string, days: number, each: (moons: MoonSimulation) => void = () => {}): MoonSimulation {
  const sim = new Simulation(createSolarSystem());
  const moons = new MoonSimulation(system(planet));
  while (sim.time * DAYS_PER_YEAR < days) {
    sim.substep();
    moons.follow(sim, index(sim, planet), 0);
    moons.advance(sim.time);
    each(moons);
  }
  return moons;
}

describe.each(MOON_SYSTEMS)('$planet', (s) => {
  test('each moon takes its real time to go around', () => {
    const turned = s.moons.map(() => 0);
    const last = s.moons.map((m) => [...m.position]);
    let end = 0;
    // Three orbits of the outermost moon, or a year for the Moon, whose orbits vary in length.
    const days = s.planet === 'Earth' ? 13 * 27.32 : 3 * s.moons.at(-1)!.period;
    const moons = new MoonSimulation(s);
    const sim = new Simulation(createSolarSystem());
    moons.onStep = () => {
      s.moons.forEach((_, k) => {
        const now = place(moons, k + 1);
        turned[k] += angle(last[k], now);
        last[k] = now;
      });
      end = moons.time;
    };
    while (sim.time * DAYS_PER_YEAR < days) {
      sim.substep();
      moons.follow(sim, index(sim, s.planet), 0);
      moons.advance(sim.time);
    }
    s.moons.forEach((m, k) => {
      const period = (end * DAYS_PER_YEAR * 360) / turned[k];
      expect(Math.abs(period / REAL[m.name][0] - 1), `${m.name} takes ${period} days`).toBeLessThan(0.01);
    });
    expect(moons.events).toEqual([]);
  });

  test('moons start where they really are on a later date', () => {
    for (const m of s.moons) {
      const { position } = moonState(s, m, 7304.5 / DAYS_PER_YEAR);
      const off = angle(position, REAL[m.name][1]);
      expect(off, `${m.name} is off by ${off} degrees`).toBeLessThan(m.name === 'Mimas' ? 90 : 5);
      const start = moonState(s, m, 0).position;
      for (const k of [0, 1, 2]) expect(start[k] * KM_PER_AU).toBeCloseTo(m.position[k], 3);
    }
  });

  test('energy stays within 1% over 1,000 orbits of the fastest moon', () => {
    const moons = new MoonSimulation(s);
    moons.setPlanet(1, 0, 1);
    const start = moons.energy();
    const years = (1000 * s.moons[0].period) / DAYS_PER_YEAR;
    for (let k = 1; k <= 200; k++) {
      moons.advance((years * k) / 200);
      expect(Math.abs(moons.energy() / start - 1)).toBeLessThan(0.01);
    }
  });
});

test('every planet with moons is in the main simulation, moons come inside out, and masses add up', () => {
  const bodies = createSolarSystem();
  for (const s of MOON_SYSTEMS) {
    const planet = bodies.find((b) => b.name === s.planet)!;
    expect([s, ...s.moons].reduce((sum, b) => sum + b.gm, 0) / (planet.mass * SUN_GM)).toBeCloseTo(1, 5);
    const distances = s.moons.map((m) => Math.hypot(...m.position));
    expect([...distances].sort((a, b) => a - b)).toEqual(distances);
  }
});

test('orbits are tilted as they should be', () => {
  const ecliptic: Vec3 = [0, 0, 1];
  expect(Math.abs(angle(orbitPole('Earth', 'Moon'), ecliptic) - 5.15)).toBeLessThan(0.3);
  for (const name of ['Phobos', 'Deimos']) expect(angle(orbitPole('Mars', name), spinAxis(system('Mars')))).toBeLessThan(3);
  const sim = createSolarSystem();
  const uranus = sim.find((b) => b.name === 'Uranus')!;
  for (const m of system('Uranus').moons) {
    expect(Math.abs(angle(cross(m.position, m.velocity), cross(uranus.position, uranus.velocity)) - 98)).toBeLessThan(5);
  }
  // Triton goes around against Neptune's spin.
  expect(angle(orbitPole('Neptune', 'Triton'), spinAxis(system('Neptune')))).toBeGreaterThan(150);
});

test("Saturn's rings lie in the plane of the inner moons, inside every orbit", () => {
  const s = system('Saturn');
  const RING_EDGE = 136_780; // km, the outer edge of the A ring
  for (const m of s.moons) {
    const tilt = angle(cross(m.position, m.velocity), spinAxis(s));
    if (m.name === 'Iapetus') expect(tilt).toBeGreaterThan(10);
    else expect(tilt, m.name).toBeLessThan(2);
    expect(Math.hypot(...m.position) - m.radiusKm).toBeGreaterThan(RING_EDGE);
  }
});

test('Io, Europa and Ganymede keep their 4 : 2 : 1 rhythm for 100 orbits of Ganymede', () => {
  const s = system('Jupiter');
  const pole = spinAxis(s);
  const across = cross(pole, [1, 0, 0]);
  const along = cross(across, pole);
  const longitude = (moons: MoonSimulation, i: number) => {
    const p = place(moons, i);
    const on = (axis: number[]) => p.reduce((sum, x, k) => sum + x * axis[k], 0);
    return (Math.atan2(on(across), on(along)) * 180) / Math.PI;
  };
  let samples = 0;
  runTogether('Jupiter', 100 * 7.155, (moons) => {
    // Laplace's relation: this sum stays near 180 degrees.
    const sum = longitude(moons, 1) - 3 * longitude(moons, 2) + 2 * longitude(moons, 3);
    expect(Math.abs((((sum % 360) + 360) % 360) - 180)).toBeLessThan(10);
    samples++;
  });
  expect(samples).toBeGreaterThan(3000);
});

test('a heavier planet pulls orbits tighter, and one 100 times heavier pulls its moon in', () => {
  const nearest = (multiple: number) => {
    const moons = new MoonSimulation(system('Earth'));
    const before = moons.distance(1);
    moons.setPlanet(multiple, 6371 / KM_PER_AU, 1);
    const period = moons.period(1);
    let least = Infinity;
    moons.onStep = () => { least = Math.min(least, moons.distance(1) / before); };
    moons.advance(60 / DAYS_PER_YEAR);
    return { least, period, moons };
  };
  expect(nearest(1).least).toBeGreaterThan(0.85);
  const ten = nearest(10);
  expect(ten.least).toBeLessThan(0.1);
  expect(ten.period).toBeLessThan(5);
  expect(ten.moons.events).toEqual([]);
  // Without extra speed nothing can circle there, so the Moon falls in, and that is reported once.
  const hundred = nearest(100);
  expect(hundred.period).toBeLessThan(2);
  expect(hundred.moons.events).toEqual([{ type: 'merge', survivor: 0, absorbed: 1 }]);
  expect(hundred.moons.mass[0]).toBeCloseTo(100 * hundred.moons.realMass[0] + hundred.moons.realMass[1], 12);
});

test('without gravity moons leave in straight lines, and each is reported once', () => {
  const moons = new MoonSimulation(system('Jupiter'));
  moons.setPlanet(1, 69911 / KM_PER_AU, 0);
  const from = [...moons.pos], v = [...moons.vel];
  moons.advance(0.5);
  moons.pos.forEach((x, k) => expect(x).toBeCloseTo(from[k] + v[k] * moons.time, 9));
  expect(moons.events.map((e) => e.type)).toEqual(['escape', 'escape', 'escape', 'escape']);
  expect(moons.period(1)).toBe(Infinity);
});

test('the main simulation is the same with or without a close-up', () => {
  const alone = new Simulation(createSolarSystem()), watched = new Simulation(createSolarSystem());
  const moons = new MoonSimulation(system('Jupiter'));
  for (let k = 0; k < 2000; k++) {
    alone.substep();
    watched.substep();
    moons.follow(watched, 5, 0);
    moons.advance(watched.time);
    if (k === 1000) moons.setMass(1, 1000 * moons.realMass[1]);
  }
  expect(snapshot(watched)).toEqual(snapshot(alone));
});

test('slow speeds are written in hours', () => {
  expect(speedParts(1 / 48)).toEqual({ number: '0.5', unit: 'hours' });
  expect(speedParts(0.5)).toEqual({ number: '12.0', unit: 'hours' });
  expect(speedParts(1)).toEqual({ number: '1.0', unit: 'days' });
});
