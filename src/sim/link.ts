import { isValidSetup, REAL_NAMES, type BodySetup, type Setup } from './setup';

/*
 * A setup as the part of a link after #, such as `v=1&g=2&jupiter=1000`.
 * - `v` is the version of this format. A link without it is version 1.
 * - `g` is gravity, and a body's name in lower case is its mass. Both are multiples of the real value.
 * - Real values are left out.
 * Later versions can add keys such as `jupiter.speed` or `removed`. Unknown keys are refused, not skipped,
 * so nobody gets half an experiment without being told.
 */
export const LINK_VERSION = 1;

const MAX_LENGTH = 4000;
const NUMBER = /^\d{1,20}(\.\d{1,20})?(e[+-]?\d{1,3})?$/i;

export type LinkResult = { setup: Setup } | { problem: 'damaged' | 'newer' };

/** The part after #, or nothing for the real solar system. */
export function setupToHash({ gravity = 1, bodies = {} }: Setup): string {
  const parts: string[] = [];
  if (gravity !== 1) parts.push(`g=${gravity}`);
  for (const [name, { mass = 1 }] of Object.entries(bodies)) {
    if (mass !== 1) parts.push(`${name.toLowerCase()}=${mass}`);
  }
  return parts.length > 0 ? `#v=${LINK_VERSION}&${parts.join('&')}` : '';
}

/** Read the part after #. Anyone can write a link, so nothing in it is trusted, and a bad one never throws. */
export function setupFromHash(hash: string): LinkResult {
  const text = hash.replace(/^#/, '');
  if (text === '') return { setup: {} };
  const damaged: LinkResult = { problem: 'damaged' };
  if (text.length > MAX_LENGTH) return damaged;

  const values = new Map<string, number>();
  for (const [key, value] of new URLSearchParams(text)) {
    if (key === 'v' && /^\d{1,9}$/.test(value) && Number(value) > LINK_VERSION) return { problem: 'newer' };
    if (values.has(key)) return damaged;
    // Not a number: kept as NaN, because a later `v` may still show that the link is a newer one.
    values.set(key, NUMBER.test(value) ? Number(value) : NaN);
  }
  if ((values.get('v') ?? LINK_VERSION) !== LINK_VERSION) return damaged;
  values.delete('v');

  let gravity: number | undefined;
  const bodies: Record<string, BodySetup> = {};
  for (const [key, value] of values) {
    const name = REAL_NAMES.find((n) => n.toLowerCase() === key);
    if (key === 'g') gravity = value;
    else if (name) bodies[name] = { mass: value };
    else return damaged;
  }
  const setup: Setup = { ...(gravity !== undefined && { gravity }), ...(Object.keys(bodies).length > 0 && { bodies }) };
  return isValidSetup(setup) ? { setup } : damaged;
}
