// Simulation units: astronomical units (AU), years and solar masses.
export const DAYS_PER_YEAR = 365.25;
export const KM_PER_AU = 149_597_870.7; // IAU 2012 Resolution B1
export const SECONDS_PER_YEAR = DAYS_PER_YEAR * 86_400;
/** GM of the Sun (JPL DE440) divided by G (CODATA 2018). */
export const KG_PER_SOLAR_MASS = 1.32712440041279419e20 / 6.6743e-11;
export const KM_S_PER_AU_YEAR = KM_PER_AU / SECONDS_PER_YEAR;
/** GM of the Sun in km^3/s^2 (JPL DE440). */
export const SUN_GM = 132_712_440_041.279419;
/**
 * The gravitational constant in these units. It is close to 4 pi^2, but that number belongs to a year of
 * 365.2569 days. With this app's 365.25-day year it would put Mercury over a degree off after 50 years.
 */
export const G = (SUN_GM * SECONDS_PER_YEAR ** 2) / KM_PER_AU ** 3;
