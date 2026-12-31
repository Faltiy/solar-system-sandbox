// Made by scripts/make-stars.py. Do not edit by hand.
/*
 * - Names and constellations: IAU Catalog of Star Names, International Astronomical Union, CC BY 4.0.
 *   https://www.iau.org/public/themes/naming_stars/
 * - Distances: 3261.56 / parallax in milliarcseconds, rounded to 3 digits, or 2 from 1,000 light-years.
 *   The parallaxes are from Hipparcos, the New Reduction (van Leeuwen 2007, doi:10.1051/0004-6361:20078357), mostly
 *   as given in Wikidata (CC0). Arcturus, Vega and Aldebaran are from Gatewood 2008, Alpha Centauri from Pourbaix
 *   and Boffin 2016, and Capella from Torres et al. 2010, also as given there.
 */

export interface StarName {
  /** Hipparcos number, as in stars.ts. */
  hip: number;
  name: string;
  /** Abbreviation of its constellation. */
  in: string;
  lightYears: number;
  /** Who measured the parallax. */
  source: string;
}

/** Well-known stars, brightest first. */
export const STAR_NAMES: readonly StarName[] = [
  { hip: 32349, name: 'Sirius', in: 'CMa', lightYears: 8.6, source: 'van Leeuwen 2007' },
  { hip: 30438, name: 'Canopus', in: 'Car', lightYears: 309, source: 'van Leeuwen 2007' },
  { hip: 69673, name: 'Arcturus', in: 'Boo', lightYears: 37.3, source: 'Gatewood 2008' },
  { hip: 71683, name: 'Rigil Kentaurus', in: 'Cen', lightYears: 4.39, source: 'Pourbaix & Boffin 2016' },
  { hip: 91262, name: 'Vega', in: 'Lyr', lightYears: 25.4, source: 'Gatewood 2008' },
  { hip: 24608, name: 'Capella', in: 'Aur', lightYears: 42.5, source: 'Torres et al. 2010' },
  { hip: 24436, name: 'Rigel', in: 'Ori', lightYears: 863, source: 'van Leeuwen 2007' },
  { hip: 37279, name: 'Procyon', in: 'CMi', lightYears: 11.5, source: 'van Leeuwen 2007' },
  { hip: 27989, name: 'Betelgeuse', in: 'Ori', lightYears: 498, source: 'van Leeuwen 2007' },
  { hip: 7588, name: 'Achernar', in: 'Eri', lightYears: 139, source: 'van Leeuwen 2007' },
  { hip: 68702, name: 'Hadar', in: 'Cen', lightYears: 392, source: 'van Leeuwen 2007' },
  { hip: 60718, name: 'Acrux', in: 'Cru', lightYears: 322, source: 'van Leeuwen 2007' },
  { hip: 97649, name: 'Altair', in: 'Aql', lightYears: 16.7, source: 'van Leeuwen 2007' },
  { hip: 21421, name: 'Aldebaran', in: 'Tau', lightYears: 65.2, source: 'Gatewood 2008' },
  { hip: 80763, name: 'Antares', in: 'Sco', lightYears: 554, source: 'van Leeuwen 2007' },
  { hip: 65474, name: 'Spica', in: 'Vir', lightYears: 250, source: 'van Leeuwen 2007' },
  { hip: 37826, name: 'Pollux', in: 'Gem', lightYears: 33.8, source: 'van Leeuwen 2007' },
  { hip: 113368, name: 'Fomalhaut', in: 'PsA', lightYears: 25.1, source: 'van Leeuwen 2007' },
  { hip: 62434, name: 'Mimosa', in: 'Cru', lightYears: 279, source: 'van Leeuwen 2007' },
  { hip: 102098, name: 'Deneb', in: 'Cyg', lightYears: 1400, source: 'van Leeuwen 2007' },
  { hip: 49669, name: 'Regulus', in: 'Leo', lightYears: 79.3, source: 'van Leeuwen 2007' },
  { hip: 33579, name: 'Adhara', in: 'CMa', lightYears: 405, source: 'van Leeuwen 2007' },
  { hip: 36850, name: 'Castor', in: 'Gem', lightYears: 50.9, source: 'van Leeuwen 2007' },
  { hip: 85927, name: 'Shaula', in: 'Sco', lightYears: 571, source: 'van Leeuwen 2007' },
  { hip: 61084, name: 'Gacrux', in: 'Cru', lightYears: 88.6, source: 'van Leeuwen 2007' },
  { hip: 25336, name: 'Bellatrix', in: 'Ori', lightYears: 252, source: 'van Leeuwen 2007' },
  { hip: 25428, name: 'Elnath', in: 'Tau', lightYears: 134, source: 'van Leeuwen 2007' },
  { hip: 26311, name: 'Alnilam', in: 'Ori', lightYears: 2000, source: 'van Leeuwen 2007' },
  { hip: 109268, name: 'Alnair', in: 'Gru', lightYears: 101, source: 'van Leeuwen 2007' },
  { hip: 26727, name: 'Alnitak', in: 'Ori', lightYears: 736, source: 'van Leeuwen 2007' },
  { hip: 62956, name: 'Alioth', in: 'UMa', lightYears: 82.6, source: 'van Leeuwen 2007' },
  { hip: 54061, name: 'Dubhe', in: 'UMa', lightYears: 123, source: 'van Leeuwen 2007' },
  { hip: 15863, name: 'Mirfak', in: 'Per', lightYears: 506, source: 'van Leeuwen 2007' },
  { hip: 67301, name: 'Alkaid', in: 'UMa', lightYears: 104, source: 'van Leeuwen 2007' },
  { hip: 46390, name: 'Alphard', in: 'Hya', lightYears: 180, source: 'van Leeuwen 2007' },
  { hip: 9884, name: 'Hamal', in: 'Ari', lightYears: 65.8, source: 'van Leeuwen 2007' },
  { hip: 3419, name: 'Diphda', in: 'Cet', lightYears: 96.3, source: 'van Leeuwen 2007' },
  { hip: 11767, name: 'Polaris', in: 'UMi', lightYears: 433, source: 'van Leeuwen 2007' },
  { hip: 5447, name: 'Mirach', in: 'And', lightYears: 197, source: 'van Leeuwen 2007' },
  { hip: 27366, name: 'Saiph', in: 'Ori', lightYears: 647, source: 'van Leeuwen 2007' },
  { hip: 677, name: 'Alpheratz', in: 'And', lightYears: 97, source: 'van Leeuwen 2007' },
  { hip: 92855, name: 'Nunki', in: 'Sgr', lightYears: 228, source: 'van Leeuwen 2007' },
  { hip: 86032, name: 'Rasalhague', in: 'Oph', lightYears: 48.6, source: 'van Leeuwen 2007' },
  { hip: 72607, name: 'Kochab', in: 'UMi', lightYears: 131, source: 'van Leeuwen 2007' },
  { hip: 9640, name: 'Almach', in: 'And', lightYears: 393, source: 'van Leeuwen 2007' },
  { hip: 14576, name: 'Algol', in: 'Per', lightYears: 89.9, source: 'van Leeuwen 2007' },
  { hip: 57632, name: 'Denebola', in: 'Leo', lightYears: 35.9, source: 'van Leeuwen 2007' },
  { hip: 65378, name: 'Mizar', in: 'UMa', lightYears: 85.8, source: 'van Leeuwen 2007' },
  { hip: 3179, name: 'Schedar', in: 'Cas', lightYears: 228, source: 'van Leeuwen 2007' },
  { hip: 746, name: 'Caph', in: 'Cas', lightYears: 54.7, source: 'van Leeuwen 2007' },
  { hip: 53910, name: 'Merak', in: 'UMa', lightYears: 79.7, source: 'van Leeuwen 2007' },
  { hip: 50583, name: 'Algieba', in: 'Leo', lightYears: 130, source: 'van Leeuwen 2007' },
  { hip: 107315, name: 'Enif', in: 'Peg', lightYears: 690, source: 'van Leeuwen 2007' },
  { hip: 25930, name: 'Mintaka', in: 'Ori', lightYears: 692, source: 'van Leeuwen 2007' },
  { hip: 58001, name: 'Phecda', in: 'UMa', lightYears: 83.2, source: 'van Leeuwen 2007' },
  { hip: 113963, name: 'Markab', in: 'Peg', lightYears: 133, source: 'van Leeuwen 2007' },
  { hip: 17702, name: 'Alcyone', in: 'Tau', lightYears: 403, source: 'van Leeuwen 2007' },
  { hip: 95947, name: 'Albireo', in: 'Cyg', lightYears: 434, source: 'van Leeuwen 2007' },
  { hip: 59774, name: 'Megrez', in: 'UMa', lightYears: 80.5, source: 'van Leeuwen 2007' },
  { hip: 68756, name: 'Thuban', in: 'Dra', lightYears: 303, source: 'van Leeuwen 2007' },
];
