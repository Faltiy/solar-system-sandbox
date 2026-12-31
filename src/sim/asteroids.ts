import { ESCAPE_DISTANCE, STEP, type Simulation } from './simulation';
import { G } from './units';

/** Asteroids move once every this many steps of the planets. Even the nearest take 190 moves per orbit. */
export const STEPS_PER_MOVE = 32;
const MOVE = STEPS_PER_MOVE * STEP; // years
/** Near a body, a move is cut into parts that are at most this fraction of the time in which things change. */
const FINE = 0.08;
const SHORTEST = MOVE / 1024;
/** A body this many of its own moves away, or nearer, is close enough to need care. */
const REACH = 3;
const MOVES_PER_ESCAPE_CHECK = 8;

/**
 * Many tiny bodies that feel the pull of the Sun and planets but pull on nothing. They only read the
 * simulation, so its planets move exactly as they would without them.
 *
 * Far from every body, an asteroid takes one leapfrog move with one force calculation: its velocity is
 * kept half a move ahead of its position. Near a body, it takes a move in short parts, with the bodies'
 * paths filled in from where they were and how fast they went at both ends of the move.
 */
export class Asteroids {
  readonly total: number;
  /** How many are left. They fill the first `left` entries of the arrays below, in no fixed order. */
  left = 0;
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly z: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  readonly vz: Float64Array;
  /** The simulation step these positions belong to. */
  at = 0;
  /** Goes up whenever positions change, so a view knows when to copy them. */
  version = 0;

  /** 1 for asteroids near a body. Their velocity belongs to the same moment as their position. */
  private readonly near: Uint8Array;
  /** Every body's position and velocity at step `at`. */
  private bodyPos = new Float64Array(0);
  private bodyVel = new Float64Array(0);
  /** Bodies that have not merged, packed together: how many, then what the loops need of each. */
  private n = 0;
  private bx = new Float64Array(0);
  private by = new Float64Array(0);
  private bz = new Float64Array(0);
  private gm = new Float64Array(0);
  /** Squared distance within which asteroids need care, and squared distance at which they hit. */
  private care2 = new Float64Array(0);
  private hit2 = new Float64Array(0);
  /** Each body's path during the move: four numbers for each axis, for a cubic curve from 0 to 1. */
  private path = new Float64Array(0);
  /** The result of `feel`: acceleration, and the longest safe time until the next one. 0 means a hit. */
  private readonly felt = new Float64Array(4);

  /** `start` holds x, y, z, vx, vy, vz for each asteroid, in the simulation's coordinates at step 0. */
  constructor(private readonly sim: Simulation, private readonly start: Float64Array) {
    const n = (this.total = start.length / 6);
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.z = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    this.vz = new Float64Array(n);
    this.near = new Uint8Array(n);
    this.reset();
  }

  /** Put every asteroid back where it started. Call it after resetting the simulation. */
  reset(): void {
    const { start, total } = this;
    for (let i = 0, k = 0; i < total; i++) {
      this.x[i] = start[k++]; this.y[i] = start[k++]; this.z[i] = start[k++];
      this.vx[i] = start[k++]; this.vy[i] = start[k++]; this.vz[i] = start[k++];
    }
    this.near.fill(1); // positions and velocities belong to the same moment
    this.left = total;
    this.at = this.sim.steps;
    this.remember();
    this.version++;
  }

  /** Remember every asteroid. The function returned puts them back. */
  save(): () => void {
    const { left, at } = this, bodyPos = this.bodyPos.slice(), bodyVel = this.bodyVel.slice();
    const arrays = [this.x, this.y, this.z, this.vx, this.vy, this.vz, this.near], copies = arrays.map((a) => a.slice());
    return () => {
      arrays.forEach((a, k) => a.set(copies[k]));
      this.left = left;
      this.at = at;
      this.bodyPos = bodyPos.slice();
      this.bodyVel = bodyVel.slice();
      this.version++;
    };
  }

  /** Start or stop moving with the simulation. While stopped, asteroids cost nothing at all. */
  run(on: boolean): void {
    const { onStep } = this.sim;
    const k = onStep.indexOf(this.step);
    if (on && k < 0) {
      this.catchUp();
      onStep.push(this.step);
    } else if (!on && k >= 0) {
      onStep.splice(k, 1);
    }
  }

  /** After a time without moving, carry on from the same places around the heaviest body. */
  private catchUp(): void {
    const { sim, bodyPos, bodyVel, left } = this;
    if (sim.steps === this.at) return;
    const a = 3 * sim.heaviest();
    if (a >= 0 && a < bodyPos.length) {
      const x = sim.pos[a] - bodyPos[a], y = sim.pos[a + 1] - bodyPos[a + 1], z = sim.pos[a + 2] - bodyPos[a + 2];
      const u = sim.vel[a] - bodyVel[a], v = sim.vel[a + 1] - bodyVel[a + 1], w = sim.vel[a + 2] - bodyVel[a + 2];
      for (let i = 0; i < left; i++) {
        this.x[i] += x; this.y[i] += y; this.z[i] += z;
        this.vx[i] += u; this.vy[i] += v; this.vz[i] += w;
      }
    }
    this.at = sim.steps;
    this.remember();
    this.version++;
  }

  private readonly step = (): void => {
    const passed = this.sim.steps - this.at;
    if (passed >= 0 && passed < STEPS_PER_MOVE) return;
    if (passed !== STEPS_PER_MOVE) return this.catchUp(); // the simulation jumped to another time
    this.gatherBodies();
    this.move();
    this.at = this.sim.steps;
    this.remember();
    this.version++;
    if ((this.at / STEPS_PER_MOVE) % MOVES_PER_ESCAPE_CHECK < 1) this.removeEscaped();
  };

  private remember(): void {
    const { pos, vel } = this.sim;
    if (this.bodyPos.length !== pos.length) {
      this.bodyPos = new Float64Array(pos.length);
      this.bodyVel = new Float64Array(pos.length);
    }
    this.bodyPos.set(pos);
    this.bodyVel.set(vel);
  }

  /** Pack what the loops need of each body, and work out its path since the last move. */
  private gatherBodies(): void {
    const { sim } = this;
    const { pos, vel, mass, radius, state } = sim;
    if (this.gm.length < state.length) {
      const size = state.length;
      this.bx = new Float64Array(size);
      this.by = new Float64Array(size);
      this.bz = new Float64Array(size);
      this.gm = new Float64Array(size);
      this.care2 = new Float64Array(size);
      this.hit2 = new Float64Array(size);
      this.path = new Float64Array(12 * size);
    }
    const known = this.bodyPos.length === pos.length; // false when bodies were added since
    const { path, bodyPos, bodyVel } = this;
    let n = 0;
    for (let j = 0; j < state.length; j++) {
      if (!sim.present(j)) continue;
      const a = 3 * j;
      const gm = G * sim.gravity * mass[j];
      this.bx[n] = pos[a];
      this.by[n] = pos[a + 1];
      this.bz[n] = pos[a + 2];
      this.gm[n] = gm;
      this.hit2[n] = radius[j] * radius[j];
      const speed = Math.sqrt(vel[a] * vel[a] + vel[a + 1] * vel[a + 1] + vel[a + 2] * vel[a + 2]);
      const care = Math.max(Math.cbrt(gm * (MOVE / FINE) ** 2), REACH * MOVE * speed, 2 * radius[j]);
      this.care2[n] = care * care;
      for (let k = 0; k < 3; k++) {
        const p1 = pos[a + k], v1 = MOVE * vel[a + k];
        const p0 = known ? bodyPos[a + k] : p1 - v1, v0 = known ? MOVE * bodyVel[a + k] : v1;
        const c = 12 * n + 4 * k;
        path[c] = p0;
        path[c + 1] = v0;
        path[c + 2] = 3 * (p1 - p0) - 2 * v0 - v1;
        path[c + 3] = 2 * (p0 - p1) + v0 + v1;
      }
      n++;
    }
    this.n = n;
  }

  private move(): void {
    const { x, y, z, vx, vy, vz, near, n, bx, by, bz, gm, care2 } = this;
    for (let i = 0; i < this.left; i++) {
      const wasNear = near[i];
      if (wasNear === 1) {
        if (!this.moveWithCare(i)) {
          this.remove(i--); // the last one takes its place and still has to move
          continue;
        }
      } else {
        x[i] += MOVE * vx[i];
        y[i] += MOVE * vy[i];
        z[i] += MOVE * vz[i];
      }
      const px = x[i], py = y[i], pz = z[i];
      let ax = 0, ay = 0, az = 0, close = 0;
      for (let j = 0; j < n; j++) {
        const dx = bx[j] - px, dy = by[j] - py, dz = bz[j] - pz;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 < care2[j]) close = 1;
        const f = gm[j] / (r2 * Math.sqrt(r2));
        ax += f * dx; ay += f * dy; az += f * dz;
      }
      near[i] = close;
      // Velocities go from half a move behind to half a move ahead, or stop level with the position.
      const kick = 0.5 * MOVE * (2 - wasNear - close);
      vx[i] += kick * ax; vy[i] += kick * ay; vz[i] += kick * az;
    }
  }

  /** One move in as many parts as it takes. Returns false if the asteroid hit something. */
  private moveWithCare(i: number): boolean {
    const { felt } = this;
    let x = this.x[i], y = this.y[i], z = this.z[i], vx = this.vx[i], vy = this.vy[i], vz = this.vz[i];
    let t = 0;
    this.feel(x, y, z, vx, vy, vz, 0);
    while (felt[3] > 0) {
      const rest = MOVE - t;
      const dt = felt[3] < rest ? felt[3] : rest;
      const half = 0.5 * dt;
      vx += half * felt[0]; vy += half * felt[1]; vz += half * felt[2];
      x += dt * vx; y += dt * vy; z += dt * vz;
      t += dt;
      const done = dt === rest;
      this.feel(x, y, z, vx, vy, vz, done ? 1 : t / MOVE);
      vx += half * felt[0]; vy += half * felt[1]; vz += half * felt[2];
      if (!done) continue;
      this.x[i] = x; this.y[i] = y; this.z[i] = z;
      this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
      return felt[3] > 0;
    }
    return false;
  }

  /** What an asteroid at one place feels, `s` of the way through the move. */
  private feel(x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number): void {
    const { n, gm, hit2, path, felt } = this;
    let ax = 0, ay = 0, az = 0, rate2 = 0, soonest = Infinity;
    for (let j = 0, c = 0; j < n; j++, c += 12) {
      const dx = path[c] + s * (path[c + 1] + s * (path[c + 2] + s * path[c + 3])) - x;
      const dy = path[c + 4] + s * (path[c + 5] + s * (path[c + 6] + s * path[c + 7])) - y;
      const dz = path[c + 8] + s * (path[c + 9] + s * (path[c + 10] + s * path[c + 11])) - z;
      const u = (path[c + 1] + s * (2 * path[c + 2] + s * 3 * path[c + 3])) / MOVE - vx;
      const v = (path[c + 5] + s * (2 * path[c + 6] + s * 3 * path[c + 7])) / MOVE - vy;
      const w = (path[c + 9] + s * (2 * path[c + 10] + s * 3 * path[c + 11])) / MOVE - vz;
      const r2 = dx * dx + dy * dy + dz * dz;
      const speed2 = u * u + v * v + w * w;
      const pull = gm[j] / (r2 * Math.sqrt(r2));
      ax += pull * dx; ay += pull * dy; az += pull * dz;
      if (pull > rate2) rate2 = pull;
      if (speed2 > rate2 * r2) rate2 = speed2 / r2;
      // Touching now, or passing through on a straight line sooner than the shortest part of a move.
      const closing = -(dx * u + dy * v + dz * w);
      if (r2 <= hit2[j]) soonest = 0;
      else if (closing > 0 && r2 * speed2 - closing * closing <= hit2[j] * speed2) soonest = Math.min(soonest, closing / speed2);
    }
    felt[0] = ax; felt[1] = ay; felt[2] = az;
    felt[3] = soonest < SHORTEST ? 0 : Math.max(SHORTEST, FINE / Math.sqrt(rate2));
  }

  private remove(i: number): void {
    const last = --this.left;
    this.x[i] = this.x[last]; this.y[i] = this.y[last]; this.z[i] = this.z[last];
    this.vx[i] = this.vx[last]; this.vy[i] = this.vy[last]; this.vz[i] = this.vz[last];
    this.near[i] = this.near[last];
  }

  /** Remove those far outside the system that the bodies still in it can't pull back. */
  private removeEscaped(): void {
    const { pos, vel, mass, state, gravity } = this.sim;
    let total = 0, cx = 0, cy = 0, cz = 0, cu = 0, cv = 0, cw = 0;
    for (let j = 0; j < state.length; j++) {
      if (state[j] !== 'active') continue;
      const m = mass[j], a = 3 * j;
      total += m;
      cx += m * pos[a]; cy += m * pos[a + 1]; cz += m * pos[a + 2];
      cu += m * vel[a]; cv += m * vel[a + 1]; cw += m * vel[a + 2];
    }
    cx /= total; cy /= total; cz /= total; cu /= total; cv /= total; cw /= total;
    for (let i = 0; i < this.left; i++) {
      const r2 = (this.x[i] - cx) ** 2 + (this.y[i] - cy) ** 2 + (this.z[i] - cz) ** 2;
      if (r2 < ESCAPE_DISTANCE ** 2) continue;
      const v2 = (this.vx[i] - cu) ** 2 + (this.vy[i] - cv) ** 2 + (this.vz[i] - cw) ** 2;
      if (v2 / 2 > (G * gravity * total) / Math.sqrt(r2)) this.remove(i--);
    }
  }
}
