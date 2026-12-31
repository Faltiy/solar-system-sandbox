"""
Makes src/data/stars.ts, src/data/star-names.ts and src/data/constellations.ts. Needs Python 3.12 or newer.

    py -I scripts/make-stars.py <empty folder for downloads>

Sources
- Stars: Wikidata, CC0. Its star data is mostly taken from SIMBAD. https://www.wikidata.org/wiki/Wikidata:Licensing
- Names: IAU Catalog of Star Names, CC BY 4.0. https://www.iau.org/public/themes/naming_stars/
- Constellation lines: d3-celestial by Olaf Frohn, BSD 3-Clause. https://github.com/ofrohn/d3-celestial
Not used: the Yale Bright Star Catalogue, whose copyright is unclear, and Hipparcos, which is for non-commercial use only.
"""
import csv, http.client, io, json, math, os, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

folder = sys.argv[1]
AGENT = {'User-Agent': 'star-data-script/1.0'}
FAINTEST = 5.0
CSN = 'https://www.pas.rochester.edu/~emamajek/WGSN/IAU-CSN.txt'
CELESTIAL = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/'
# Wikidata items: V band, B band, Hipparcos Catalogue, and its new reduction.
V, B, HIP, HIP_NEW = 'Q4892529', 'Q6746395', 'Q537199', 'Q28315126'


# Wikidata

def ask(query):
    body = urllib.parse.urlencode({'query': query}).encode()
    for attempt in range(4):
        try:
            request = urllib.request.Request('https://query.wikidata.org/sparql', body, {'Accept': 'text/csv', **AGENT})
            with urllib.request.urlopen(request, timeout=65) as reply:
                return list(csv.DictReader(io.StringIO(reply.read().decode('utf-8'))))
        except (OSError, http.client.HTTPException):
            if attempt == 3: raise
            time.sleep(5 * (attempt + 1))

# Everything with a Hipparcos number and some magnitude down to 6. This is the slow query, so keep its answer.
seed = folder + '/wd_hip.csv'
if not os.path.exists(seed):
    found = ask(f'SELECT ?s ?code WHERE {{ ?s p:P528 ?c . ?c ps:P528 ?code ; pq:P972 wd:{HIP} . ?s wdt:P1215 ?m FILTER(?m <= 6) }}')
    with open(seed, 'w', encoding='utf-8', newline='') as f:
        out = csv.DictWriter(f, ['s', 'code'])
        out.writeheader()
        out.writerows(found)
ids = sorted({r['s'].split('/')[-1] for r in csv.DictReader(open(seed, encoding='utf-8'))})

PARTS = {
    'v': f'?s p:P1215 ?t . ?t ps:P1215 ?x ; pq:P1227 wd:{V} .',
    'b': f'?s p:P1215 ?t . ?t ps:P1215 ?x ; pq:P1227 wd:{B} .',
    'parts_v': f'?s wdt:P527 ?ref . ?ref p:P1215 ?t . ?t ps:P1215 ?x ; pq:P1227 wd:{V} .',
    'parts_b': f'?s wdt:P527 ?ref . ?ref p:P1215 ?t . ?t ps:P1215 ?x ; pq:P1227 wd:{B} .',
    'ra': '?s p:P6257 ?t . ?t ps:P6257 ?x .',
    'dec': '?s p:P6258 ?t . ?t ps:P6258 ?x .',
    'plx': '?s p:P2214 ?t . ?t ps:P2214 ?x . OPTIONAL { ?t prov:wasDerivedFrom/pr:P248 ?ref }',
    'hip': f'?s p:P528 ?t . ?t ps:P528 ?x ; pq:P972 wd:{HIP} .',
    'type': '?s p:P31 ?t . ?t ps:P31/rdfs:label ?x . FILTER(LANG(?x) = "en")',
}

def run(job):
    key, some = job
    return key, ask(f'SELECT ?s ?x ?rank ?ref WHERE {{ VALUES ?s {{ {" ".join("wd:" + q for q in some)} }} {PARTS[key]} ?t wikibase:rank ?rank . }}')

def fetch(keys, some):
    with ThreadPoolExecutor(5) as pool:
        for key, answers in pool.map(run, [(key, some[i:i + 700]) for key in keys for i in range(0, len(some), 700)]):
            for r in answers:
                rank = r['rank'].split('#')[-1]
                if rank != 'DeprecatedRank':
                    stars[r['s'].split('/')[-1]].setdefault(key, []).append([r['x'], rank == 'PreferredRank', (r['ref'] or '').split('/')[-1]])

stars = {q: {} for q in ids}
fetch(['v'], ids)
# A multiple star may keep its magnitudes with its components.
fetch(['parts_v', 'parts_b'], [q for q in ids if 'v' not in stars[q]])
stars = {q: s for q, s in stars.items() if any(float(x[0]) <= 6 for x in s.get('v', []) + s.get('parts_v', []))}
fetch(['b', 'ra', 'dec', 'plx', 'hip', 'type'], list(stars))


# Pick one record for each star

def best(values):
    return float((([x for x in values if x[1]] or values)[0])[0])

def together(magnitudes):
    return -2.5 * math.log10(sum(10 ** (-0.4 * m) for m in magnitudes))

# Records to leave out: things that are not one star, and stars listed at the peak of a rare outburst.
NOT_USED = re.compile(r'cluster|galaxy|nebula|nova|Mira variable')
LEFT_OUT = {
    78322: 'T Coronae Borealis, a nova that is normally magnitude 10',
    27468: 'its position in Wikidata belongs to another star',
}

found = {}
for q in sorted(stars, key=lambda q: int(q[1:])):
    s = stars[q]
    hip = int(re.match(r'HIP (\d+)', s['hip'][0][0])[1])
    if hip in LEFT_OUT or any(NOT_USED.search(x[0]) for x in s.get('type', [])):
        continue
    if 'v' in s:
        v, b = best(s['v']), best(s['b']) if 'b' in s else None
    else:
        vs, bs = ({x[2]: float(x[0]) for x in s.get(k, [])} for k in ('parts_v', 'parts_b'))
        v, b = together(vs.values()), together(bs.values()) if bs.keys() == vs.keys() else None
    # A color redder than any real star comes from a pair where one magnitude covers only one of them.
    bv = b - v if b is not None and -0.5 < b - v < 3 else None
    if hip not in found or v < found[hip][2]:
        found[hip] = (best(s['ra']), best(s['dec']), v, bv, s.get('plx', []))


# The IAU's names

def download(url):
    path = folder + '/' + url.split('/')[-1]
    if not os.path.exists(path):
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60) as reply, open(path, 'wb') as f:
            f.write(reply.read())
    return open(path, encoding='utf-8').read()

names = {}
for line in download(CSN).splitlines():
    m = re.search(r'\s(-?\d+\.\d+)\s+(\S+)\s+(\d+)\s+(?:\d+|_)\s+(\d+\.\d+)\s+(-?\d+\.\d+)\s', line)
    if line[:1] in ('#', '$') or not m: continue
    hip = int(m[3])
    names.setdefault(hip, (line[18:36].strip(), re.search(r'\s([A-Z][A-Za-z]{2})\s', line[46:])[1]))
    # A few bright pairs have no visual magnitude in Wikidata.
    if hip not in found and hip not in LEFT_OUT and m[2] == 'V' and float(m[1]) <= FAINTEST:
        found[hip] = (float(m[4]), float(m[5]), float(m[1]), None, [])
        print('from the IAU list:', names[hip], m[1])
rows = sorted((h, s) for h, s in found.items() if s[2] <= FAINTEST)


# Write the files

def number(x, places):
    text = f'{x:.{places}f}'.rstrip('0').rstrip('.')
    return '0' if text == '-0' else text

def write(name, text):
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'data', name), 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)

table = ''.join(f"  {h}, {number(s[0], 3)}, {number(s[1], 3)}, {number(s[2], 2)}, {'NaN' if s[3] is None else number(s[3], 2)},\n" for h, s in rows)
write('stars.ts', f"""// Made by scripts/make-stars.py. Do not edit by hand.
/*
 * {len(rows)} stars down to magnitude {FAINTEST}, as seen from Earth.
 * - Source: Wikidata, under CC0 (public domain), read {time.strftime('%Y-%m-%d')}. Most of its star data comes from SIMBAD.
 *   https://www.wikidata.org/wiki/Wikidata:Licensing
 *   A few pairs with no magnitude there use the IAU Catalog of Star Names, CC BY 4.0.
 * - Left out: clusters, novae, and Mira variables, which are listed at a peak brightness they rarely reach.
 * - A multiple star listed only by its parts has their combined brightness.
 */

/** Numbers for each star in STARS. */
export const STAR_FIELDS = 5;

/** Hipparcos number, right ascension and declination (degrees, J2000), visual magnitude, and B-V color or NaN. */
export const STARS: readonly number[] = [
{table}];
""")

KNOWN = """Sirius Canopus Arcturus Rigil_Kentaurus Vega Capella Rigel Procyon Betelgeuse Achernar Hadar Acrux Altair Aldebaran
Antares Spica Pollux Fomalhaut Mimosa Deneb Regulus Adhara Castor Shaula Gacrux Bellatrix Elnath Alnilam Alnitak Mintaka Saiph
Dubhe Merak Phecda Megrez Alioth Mizar Alkaid Polaris Kochab Thuban Alcyone Mirfak Algol Hamal Diphda Alphard Algieba Denebola
Alpheratz Mirach Almach Schedar Caph Markab Enif Rasalhague Nunki Alnair Albireo""".split()
by_name = {n.replace(' ', '_'): h for h, (n, _) in names.items()}
# Gaia is unreliable for stars this bright, and Wikidata has nothing else for these. Parallaxes in milliarcseconds from
# van Leeuwen 2007, Hipparcos, the New Reduction, looked up at https://heasarc.gsfc.nasa.gov/W3Browse/all/hipnewcat.html
PARALLAX = {62956: 39.51, 65378: 38.01, 3179: 14.29, 53910: 40.90, 58001: 39.21, 17702: 8.09, 59774: 40.51, 68756: 10.76}
print('not available:', [n for n in KNOWN if by_name.get(n) not in found])
SOURCES = {HIP_NEW: 'van Leeuwen 2007', 'Q54102902': 'Gatewood 2008', 'Q68687942': 'Pourbaix & Boffin 2016', 'Q55880218': 'Torres et al. 2010'}
lines = ''
for h in sorted((by_name[n] for n in KNOWN if by_name.get(n) in found), key=lambda h: found[h][2]):
    plx = [[PARALLAX[h], True, HIP_NEW]] if h in PARALLAX else found[h][4]
    pick = min(plx, key=lambda x: (not x[1], x[2] != HIP_NEW, x[2]))
    far = 3261.56 / float(pick[0])
    text = f'{float(f"{far:.{3 if far < 1000 else 2}g}"):g}'
    lines += f"  {{ hip: {h}, name: '{names[h][0]}', in: '{names[h][1]}', lightYears: {text}, source: '{SOURCES[pick[2]]}' }},\n"
    print(*names[h], round(found[h][2], 2), text, end='; ')
write('star-names.ts', f"""// Made by scripts/make-stars.py. Do not edit by hand.
/*
 * - Names and constellations: IAU Catalog of Star Names, International Astronomical Union, CC BY 4.0.
 *   https://www.iau.org/public/themes/naming_stars/
 * - Distances: 3261.56 / parallax in milliarcseconds, rounded to 3 digits, or 2 from 1,000 light-years.
 *   The parallaxes are from Hipparcos, the New Reduction (van Leeuwen 2007, doi:10.1051/0004-6361:20078357), mostly
 *   as given in Wikidata (CC0). Arcturus, Vega and Aldebaran are from Gatewood 2008, Alpha Centauri from Pourbaix
 *   and Boffin 2016, and Capella from Torres et al. 2010, also as given there.
 */

export interface StarName {{
  /** Hipparcos number, as in stars.ts. */
  hip: number;
  name: string;
  /** Abbreviation of its constellation. */
  in: string;
  lightYears: number;
  /** Who measured the parallax. */
  source: string;
}}

/** Well-known stars, brightest first. */
export const STAR_NAMES: readonly StarName[] = [
{lines}];
""")

# An end within a tenth of a degree of a star in the data is that star.
gaps = []
def end(point):
    ra, dec = point[0] % 360, point[1]
    def away(s): return math.hypot(((s[0] - ra + 540) % 360 - 180) * math.cos(math.radians(dec)), s[1] - dec)
    h, s = min(rows, key=lambda r: away(r[1]))
    gaps.append(away(s))
    return str(h) if away(s) < 0.1 else f'[{number(ra, 2)}, {number(dec, 2)}]'

titles = {}
for f in json.loads(download(CELESTIAL + 'constellations.json'))['features']:
    titles.setdefault(f['id'], []).append(f['properties']['name'])
text, empty = '', []
for f in json.loads(download(CELESTIAL + 'constellations.lines.json'))['features']:
    name = titles[f['id']].pop(0)
    drawn = [line for line in f['geometry']['coordinates'] if len(line) > 1]
    if not drawn: empty.append(name)
    joined = ', '.join('[' + ', '.join(end(p) for p in line) + ']' for line in drawn)
    text += f"  {{ id: '{f['id']}', name: '{name}', lines: [{joined}] }},\n"
print('\nno lines:', empty, 'ends:', len(gaps), 'at stars:', sum(g < 0.1 for g in gaps), 'near the limit:', sorted(round(g, 3) for g in gaps if 0.02 < g < 0.5))
write('constellations.ts', f"""// Made by scripts/make-stars.py. Do not edit by hand.
/*
 * Lines for all 88 constellations, from d3-celestial by Olaf Frohn, BSD 3-Clause license (see public/licenses.txt).
 * https://github.com/ofrohn/d3-celestial
 * There is no official set of figures. {'No lines are given for ' + ', '.join(empty) if empty else 'This one has lines for every constellation'}. Serpens is in two parts.
 */

/** One end of a line: a Hipparcos number from stars.ts, or right ascension and declination of a star too faint for it. */
export type LineEnd = number | readonly [number, number];

export const CONSTELLATIONS: readonly {{ id: string; name: string; lines: readonly (readonly LineEnd[])[] }}[] = [
{text}];
""")
print(len(rows), 'stars')
