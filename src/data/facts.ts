/*
 * Sources
 * - Diameter at the equator, day, year and mean temperature of the planets: NASA Planetary Fact Sheet, last
 *   updated 13 November 2026. https://nssdc.gsfc.nasa.gov/planetary/factsheet/
 *   "Day" is noon to noon. The giant planets have no surface, and their temperatures are for where the
 *   pressure is 1 bar.
 * - The Sun's radius, turning period at 16 degrees latitude and effective temperature: NASA Sun Fact Sheet.
 *   https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html
 * - Moons: the NASA page for each planet, https://science.nasa.gov/jupiter/moons/ and so on, read in
 *   December 2026. With Pluto's 5 they add up to the 461 that NASA gives for October 2026.
 *   https://science.nasa.gov/solar-system/moons/facts/
 */

export const MOONS_AS_OF = 'October 2026';

export interface Facts {
  diameterKm: number;
  /** Hours from noon to noon. For the Sun, one turn. */
  dayHours: number;
  /** Earth days for one trip around the Sun, or null for the Sun itself. */
  yearDays: number | null;
  moons: number | null;
  celsius: number;
}

export const FACTS: Readonly<Record<string, Facts>> = {
  Sun: { diameterKm: 1_391_400, dayHours: 609.12, yearDays: null, moons: null, celsius: 5499 }, // 5772 K
  Mercury: { diameterKm: 4879, dayHours: 4222.6, yearDays: 88, moons: 0, celsius: 167 },
  Venus: { diameterKm: 12_104, dayHours: 2802, yearDays: 224.7, moons: 0, celsius: 464 },
  Earth: { diameterKm: 12_756, dayHours: 24, yearDays: 365.2, moons: 1, celsius: 15 },
  Mars: { diameterKm: 6792, dayHours: 24.7, yearDays: 687, moons: 2, celsius: -65 },
  Jupiter: { diameterKm: 142_984, dayHours: 9.9, yearDays: 4331, moons: 115, celsius: -110 },
  Saturn: { diameterKm: 120_536, dayHours: 10.7, yearDays: 10_747, moons: 293, celsius: -140 },
  Uranus: { diameterKm: 51_118, dayHours: 17.2, yearDays: 30_589, moons: 29, celsius: -195 },
  Neptune: { diameterKm: 49_528, dayHours: 16.1, yearDays: 59_800, moons: 16, celsius: -200 },
};
