import { isValidSetup, REAL_NAMES, type BodySetup, type Setup } from './setup';

/*
 * A setup as the part of a link after #, such as `v=1&g=2&jupiter=1000`.
 * - `v` is the version of this format. A link without it is version 1.
 * - `g` is gravity, and a body's name in lower case is its mass. Both are multiples of the real value.
 * - Version 2 adds `jupiter.size` (a multiple), `jupiter.place` and `jupiter.velocity` (three numbers, AU and
 *   AU per year) and `removed` (names). A link that needs none of them stays at version 1, for older pages.
 * - Real values are left out.
 * Unknown keys are refused, not skipped, so nobody gets half an experiment without being told.
 */
export const LINK_VERSION = 2;

const MAX_LENGTH = 4000;
const NUMBER = /^\d{1,20}(\.\d{1,20})?(e[+-]?\d{1,3})?$/i;

export type LinkResult = { setup: Setup } | { problem: 'damaged' | 'newer' };

/** The part after #, or nothing for the real solar system. */
export function setupToHash({ gravity = 1, bodies = {}, removed = [] }: Setup): string {
  const parts: string[] = [];
  let version = 1;
  const later = (part: string) => { parts.push(part); version = 2; };
  if (gravity !== 1) parts.push(`g=${gravity}`);
  for (const [name, { mass = 1, size = 1, place, velocity }] of Object.entries(bodies)) {
    const key = name.toLowerCase();
    if (mass !== 1) parts.push(`${key}=${mass}`);
    if (size !== 1) later(`${key}.size=${size}`);
    if (place) later(`${key}.place=${place.join()}`);
    if (velocity) later(`${key}.velocity=${velocity.join()}`);
  }
  if (removed.length > 0) later(`removed=${removed.join().toLowerCase()}`);
  return parts.length > 0 ? `#v=${version}&${parts.join('&')}` : '';
}

/** Read the part after #. Anyone can write a link, so nothing in it is trusted, and a bad one never throws. */
export function setupFromHash(hash: string): LinkResult {
  const text = hash.replace(/^#/, '');
  if (text === '') return { setup: {} };
  const damaged: LinkResult = { problem: 'damaged' };
  if (text.length > MAX_LENGTH) return damaged;

  const values = new Map<string, string>();
  for (const [key, value] of new URLSearchParams(text)) {
    if (key === 'v' && /^\d{1,9}$/.test(value) && Number(value) > LINK_VERSION) return { problem: 'newer' };
    if (values.has(key)) return damaged;
    values.set(key, value);
  }
  const version = values.get('v') ?? '1';
  if (version !== '1' && version !== '2') return damaged;
  values.delete('v');

  // Anything that isn't a number becomes NaN, which no setup allows.
  const number = (value: string) => (NUMBER.test(value) ? Number(value) : NaN);
  const named = (key: string) => REAL_NAMES.find((n) => n.toLowerCase() === key);
  let gravity: number | undefined, removed: string[] | undefined;
  const bodies: Record<string, BodySetup> = {};
  for (const [key, value] of values) {
    const [who, what, ...rest] = key.split('.'), name = named(who);
    if (key === 'g') {
      gravity = number(value);
    } else if (key === 'removed' && version === '2') {
      removed = value.split(',').map((n) => named(n) ?? '');
    } else if (name && rest.length === 0 && (what === undefined || version === '2')) {
      const three = value.split(',').map((n) => (n.startsWith('-') ? -number(n.slice(1)) : number(n)));
      if (what === undefined) bodies[name] = { ...bodies[name], mass: number(value) };
      else if (what === 'size') bodies[name] = { ...bodies[name], size: number(value) };
      else if (what === 'place' || what === 'velocity') bodies[name] = { ...bodies[name], [what]: three };
      else return damaged;
    } else {
      return damaged;
    }
  }
  const setup: Setup = {
    ...(gravity !== undefined && { gravity }), ...(Object.keys(bodies).length > 0 && { bodies }), ...(removed && { removed }),
  };
  return isValidSetup(setup) ? { setup } : damaged;
}
