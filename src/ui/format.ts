import { DAYS_PER_YEAR } from '../sim/units';

const START = Date.UTC(2000, 0, 1, 12);
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });

export function formatTime(years: number): string {
  const date = new Date(START + years * DAYS_PER_YEAR * 86_400_000);
  const day = Number.isNaN(date.getTime()) ? '' : ` · ${dateFormat.format(date)}`;
  return `${years.toFixed(2)} years${day}`;
}

export function speedParts(days: number): { number: string; unit: 'hours' | 'days' | 'years' } {
  if (days < 0.9999) return { number: (days * 24).toFixed(1), unit: 'hours' };
  return days < DAYS_PER_YEAR
    ? { number: days.toFixed(days < 10 ? 1 : 0), unit: 'days' }
    : { number: (days / DAYS_PER_YEAR).toFixed(1), unit: 'years' };
}

export function formatMultiple(x: number): string {
  return `${x >= 100 ? Math.round(x).toLocaleString('en') : Number(x.toPrecision(3))}×`;
}

export function formatKg(kg: number): string {
  const [digits, power] = kg.toExponential(3).split('e');
  return `${digits} × 10${[...power].map((d) => ({ '-': '⁻', '+': '' })[d] ?? '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')} kg`;
}

/** What the mass slider does for body `i`. `center` is the body the others go around. */
export function massNote(i: number, center: number, names: readonly string[], mass: ArrayLike<number>): string {
  const the = (k: number) => (k === 0 ? 'the Sun' : names[k]);
  if (i === center) {
    return `${i === 0 ? 'The Sun' : names[i]} holds every orbit together, so changing its mass changes all of them.`;
  }
  const share = Math.round((100 * mass[i]) / mass[center]);
  return share >= 5
    ? `${i === 0 ? 'The Sun' : names[i]} now has ${share}% of ${center === 0 ? "the Sun's" : `${names[center]}'s`} mass, enough to pull ${the(center)} around and upset every orbit.`
    : `Making ${the(i)} heavier barely changes its own orbit; it changes everyone else's.`;
}

/** The end of the mass slider, as a power of ten: 1,000×, or more for a body that grew past it. */
export function massSliderMax(multiple: number): number {
  return Math.max(3, Math.ceil(Math.log10(multiple) * 100 - 1e-6) / 100);
}
