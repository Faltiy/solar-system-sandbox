import type { Vec3 } from '../sim/elements';

/*
 * Sources
 * - Positions and velocities: JPL Horizons on 1 January 2000, 12:00 TDB, from the center of the planet, in
 *   the J2000 ecliptic frame. https://ssd.jpl.nasa.gov/horizons/
 * - GM values of the planets without their moons, and of the moons: JPL DE440, from
 *   https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc
 * - Moon radii: JPL mean radii. https://ssd.jpl.nasa.gov/sats/phys_par/
 * - Orbit times start from JPL's mean elements, https://ssd.jpl.nasa.gov/sats/elem/ and are fitted so that
 *   each moon is where Horizons has it on 1 January 2050. How long the orbits take to swing around, and the
 *   planes they swing around in, come from the same table. Two differ: Mimas is not fitted, because Tethys
 *   pulls it far ahead and behind over 70 years, so its place along its orbit is only rough on later dates, and Triton's 688 years is the known value that
 *   matches Horizons in 2020 and 2050, where the table's 299 does not.
 * - Poles of the planets: IAU 2015 report, from https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc
 * - Flattening (J2) and equatorial radii: https://nssdc.gsfc.nasa.gov/planetary/factsheet/
 * - Colors: chosen for this app to be easy to tell apart. They are not measurements.
 */

export interface MoonData {
  name: string;
  color: string;
  /** km^3/s^2 */
  gm: number;
  radiusKm: number;
  /** Mean time to go around once against the stars, in days. */
  period: number;
  /** Years for the tilt of the orbit to swing around once, backward, or 0 where it hardly shows. */
  node: number;
  /** Years for the closest point of the orbit to go around once, measured from the tilt, or 0 where it hardly shows. */
  apsis: number;
  /** Pole of the plane the orbit swings around in, where that isn't the planet's equator. */
  laplace?: [number, number];
  /** km from the center of the planet */
  position: Vec3;
  /** km/s */
  velocity: Vec3;
}

export interface MoonSystem {
  planet: string;
  /** The planet without its moons, in km^3/s^2. */
  gm: number;
  /** Right ascension and declination of the planet's north pole, in degrees. */
  pole: [number, number];
  /** 1 if the planet turns counterclockwise seen from above that pole, and -1 if not. */
  spin: 1 | -1;
  /** How strongly the planet's flattening shows in its gravity. */
  j2: number;
  equatorKm: number;
  /** The Moon's orbit swings around in the plane of Earth's path, not in Earth's equator. */
  laplace?: 'ecliptic';
  /** How many moons, from the innermost out, the view opens on. */
  framed: number;
  /** One or two sentences for the card. */
  note: string;
  moons: MoonData[];
}

/** From the innermost moon out. */
export const MOON_SYSTEMS: MoonSystem[] = [
  {
    planet: 'Earth', gm: 398600.43550702266, pole: [0, 90], spin: 1, j2: 1.0826e-3, equatorKm: 6378.137, laplace: 'ecliptic', framed: 1,
    note: "The Moon's path is tilted about 5° from Earth's path around the Sun, so it usually passes above or below the Sun and eclipses are rare.",
    moons: [
      { name: 'Moon', color: '#c9c5bd', gm: 4902.80011845755, radiusKm: 1737.4, period: 27.3214175, node: 18.6, apsis: 5.997,
        position: [-291608.3841877129, -274979.7416731504, 36271.19662699287],
        velocity: [0.6435313889889519, -0.7309839826871004, -0.01150646473918648] },
    ],
  },
  {
    planet: 'Mars', gm: 42828.37362069909, pole: [317.269202, 54.432516], spin: 1, j2: 1.96045e-3, equatorKm: 3396.2, framed: 2,
    note: 'Both moons are lumpy, only about 22 and 12 km across, and drawn larger than they are. Phobos goes around faster than Mars turns.',
    moons: [
      { name: 'Phobos', color: '#b39a86', gm: 7.087546066894452e-4, radiusKm: 11.08, period: 0.3189101, node: 2.3, apsis: 1.1,
        position: [-1988.977928515696, -9287.523660834324, 558.1614280277313],
        velocity: [1.843182347661394, -0.4445161554119128, -0.9171933700622154] },
      { name: 'Deimos', color: '#d6c3a8', gm: 9.615569648120313e-5, radiusKm: 6.2, period: 1.2624408, node: 56.2, apsis: 0,
        position: [10366.44028857383, -19995.33907222152, -6530.543992997214],
        velocity: [1.040856466875087, 0.7027703363586886, -0.4996649099911579] },
    ],
  },
  {
    planet: 'Jupiter', gm: 126686531.9003704, pole: [268.056595, 64.495303], spin: 1, j2: 1.4736e-2, equatorKm: 71492, framed: 4,
    note: 'Each time Ganymede goes around once, Europa goes around twice and Io four times, and their regular pulls on each other keep that rhythm going.',
    moons: [
      { name: 'Io', color: '#f2dc6b', gm: 5959.915466180539, radiusKm: 1821.49, period: 1.7691373, node: 0, apsis: 0,
        position: [399714.236329573, 129266.6509466162, 10663.25607327993],
        velocity: [-5.397081715786772, 16.5344220836245, 0.5054346201486792] },
      { name: 'Europa', color: '#cfe0ee', gm: 3202.712099607295, radiusKm: 1560.8, period: 3.5511779, node: 30.202, apsis: 0,
        position: [-561244.4737473305, -356013.0586113582, -17954.09763917836],
        velocity: [7.462294847234357, -11.68850069158637, -0.2172882347405478] },
      { name: 'Ganymede', color: '#b7a690', gm: 9887.832752719638, radiusKm: 2631.2, period: 7.1545516, node: 137.812, apsis: 68.301,
        position: [-821345.0948603005, -685388.8243299203, -34557.73734835535],
        velocity: [6.987637098645384, -8.337538668543957, -0.2303460692718207] },
      { name: 'Callisto', color: '#8e8bb0', gm: 7179.283402579837, radiusKm: 2410.3, period: 16.689018, node: 577.264, apsis: 277.921,
        position: [325079.7306331359, 1852260.033701718, 64754.7663980982],
        velocity: [-8.07297227372281, 1.4807291150146, -0.05843568402491428] },
    ],
  },
  {
    planet: 'Saturn', gm: 37931206.23436167, pole: [40.589, 83.537], spin: 1, j2: 1.6298e-2, equatorKm: 60268, framed: 6,
    note: 'The six inner moons circle in line with the rings. Iapetus is almost three times as far out as Titan, on a tilted path.',
    moons: [
      { name: 'Mimas', color: '#c7ccd6', gm: 2.503488768152587, radiusKm: 198.2, period: 0.942422, node: 0.986, apsis: 0.493,
        position: [140987.9472012177, -107642.9345783238, 44398.63594010869],
        velocity: [9.35437577055785, 9.641566602919353, -5.524773190622552] },
      { name: 'Enceladus', color: '#ffffff', gm: 7.210366688598896, radiusKm: 252.1, period: 1.3702182, node: 0, apsis: 2.916,
        position: [161710.097341096, -159324.8131268961, 67786.57338079537],
        velocity: [9.219209164219663, 7.328294366810113, -4.734462992531589] },
      { name: 'Tethys', color: '#9fd0e8', gm: 41.21352885489587, radiusKm: 531.1, period: 1.8878021, node: 4.982, apsis: 0,
        position: [217033.7614667597, -186441.0864280699, 70590.99785668746],
        velocity: [7.600784783756903, 7.176012472383634, -4.423593295209757] },
      { name: 'Dione', color: '#c9b8e8', gm: 73.11607172482067, radiusKm: 561.4, period: 2.7369156, node: 0, apsis: 11.698,
        position: [228548.6335990705, -273815.5473331758, 121141.7443204962],
        velocity: [7.931813887454402, 5.113314543954298, -3.44973820396612] },
      { name: 'Rhea', color: '#d9c7a5', gm: 153.9417519146563, radiusKm: 763.5, period: 4.5175024, node: 35.775, apsis: 33.939,
        position: [-524762.3777200788, -1484.48332811442, 54641.07997565647],
        velocity: [0.4317788944180728, -7.506211686106236, 3.913181470354802] },
      { name: 'Titan', color: '#f0a94a', gm: 8978.137095521046, radiusKm: 2574.76, period: 15.945448, node: 687.37, apsis: 346.68, laplace: [36.4, 84],
        position: [-946802.9384488795, 766868.0317005697, -302959.9876766361],
        velocity: [-3.561343519356833, -3.479026337639068, 2.145177884538273] },
      { name: 'Iapetus', color: '#a98f7a', gm: 120.5151060137642, radiusKm: 734.3, period: 79.331002, node: 3130.302, apsis: 1662.9, laplace: [288.7, 78.9],
        position: [-2853773.238772294, -2019928.31852764, 1050756.913128282],
        velocity: [1.920777321933175, -2.529407391237386, 0.2129511131787702] },
    ],
  },
  {
    planet: 'Uranus', gm: 5793951.256527211, pole: [257.311, -15.175], spin: -1, j2: 3.34343e-3, equatorKm: 25559, framed: 5,
    note: 'The orbits look upright because Uranus lies on its side, tipped about 98°, and its moons circle above its equator.',
    moons: [
      { name: 'Miranda', color: '#d3d8de', gm: 4.3195168992321, radiusKm: 235.8, period: 1.4134785, node: 17.787, apsis: 8.939,
        position: [-104329.5322347591, 4597.697372444254, -77052.50984837848],
        velocity: [-3.876424817847735, 1.22071188286629, 5.306513645438756] },
      { name: 'Ariel', color: '#a9d8f0', gm: 83.46344431770477, radiusKm: 578.9, period: 2.520379, node: 0, apsis: 28.901,
        position: [175677.935523673, -46703.81793678207, -59273.44826004158],
        velocity: [-1.827792284132425, -0.3182839226448053, -5.178845559742411] },
      { name: 'Umbriel', color: '#8f92a3', gm: 85.09338094489388, radiusKm: 584.7, period: 4.1441777, node: 129.945, apsis: 64.126,
        position: [100010.3237187744, -55025.28645077557, -240255.0678962594],
        velocity: [-4.217267273178355, 0.6643777931228108, -1.88612633917917] },
      { name: 'Titania', color: '#e0c3b0', gm: 226.9437003741248, radiusKm: 788.9, period: 8.705868, node: 1644.649, apsis: 579.928,
        position: [-63107.0017574001, -46441.09442004217, -428906.4648943231],
        velocity: [-3.525353166026906, 0.8329449805404664, 0.4196543399892384] },
      { name: 'Oberon', color: '#c78f7d', gm: 205.3234302535623, radiusKm: 761.4, period: 13.4632395, node: 192.798, apsis: 158.604,
        position: [-560569.9599050765, 104036.8966132448, -124464.167114476],
        velocity: [-0.5752490512536454, 0.5562418375634088, 3.047650833320068] },
    ],
  },
  {
    planet: 'Neptune', gm: 6835103.145462294, pole: [299.36, 43.46], spin: 1, j2: 3.411e-3, equatorKm: 24764, framed: 1,
    note: "Triton goes around backward, against Neptune's spin. It was probably captured from farther out.",
    moons: [
      { name: 'Triton', color: '#f3c9c0', gm: 1428.495462910464, radiusKm: 1352.6, period: 5.8768433, node: 688, apsis: 0,
        position: [-205696.4744679369, 124061.5238227584, 261000.7739897959],
        velocity: [2.99043788247843, 3.089433410349299, 0.8880354068561733] },
    ],
  },
];
