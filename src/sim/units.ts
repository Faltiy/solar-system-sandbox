// Simulation units: astronomical units (AU), years and solar masses.
export const G = 4 * Math.PI ** 2;
export const DAYS_PER_YEAR = 365.25;
export const KM_PER_AU = 149_597_870.7; // IAU 2012 Resolution B1
export const SECONDS_PER_YEAR = DAYS_PER_YEAR * 86_400;
/** GM of the Sun (JPL DE440) divided by G (CODATA 2018). */
export const KG_PER_SOLAR_MASS = 1.32712440041279419e20 / 6.6743e-11;
export const KM_S_PER_AU_YEAR = KM_PER_AU / SECONDS_PER_YEAR;
