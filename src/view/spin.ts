import * as THREE from 'three';
import { node, pole, type Spin } from '../data/spin';
import type { Vec3 } from '../sim/elements';

/** The fastest a body is shown to turn, in turns per real second. */
export const MAX_TURNS_PER_SECOND = 1;

const UP = new THREE.Vector3(0, 1, 0);

/** Ecliptic coordinates to the scene's, where the ecliptic lies flat and y points up. */
export const toScene = ([x, y, z]: Vec3, out = new THREE.Vector3()): THREE.Vector3 => out.set(x, z, -y);

/**
 * How a sphere sits before it turns: its poles on the body's axis, and the middle of its map on the node.
 * Three.js puts the top of a map on +y, its middle on +x, and east of that toward -z.
 */
export function tilt(spin: Spin): THREE.Quaternion {
  const x = toScene(node(spin)), y = toScene(pole(spin));
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
}

/** Turns made in `days`, held to the speed limit over `seconds` of real time. */
export function turns(spin: Spin, days: number, seconds: number): number {
  const limit = MAX_TURNS_PER_SECOND * seconds;
  return Math.max(-limit, Math.min(limit, (spin.rate / 360) * days));
}

/** Whether a body is shown turning slower than it should. Earth at 1 day per second is close enough to the limit. */
export const isSlowed = (spin: Spin, daysPerSecond: number): boolean =>
  (Math.abs(spin.rate) / 360) * daysPerSecond > MAX_TURNS_PER_SECOND * 1.01;

const turned = new THREE.Quaternion();
/** Set `out` to a tilted body turned `angle` (in turns) from its node. */
export function orient(tilted: THREE.Quaternion, angle: number, out: THREE.Quaternion): void {
  out.copy(tilted).multiply(turned.setFromAxisAngle(UP, 2 * Math.PI * angle));
}
