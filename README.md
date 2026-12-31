# Solar System Sandbox

A 3D solar system in the browser that you can break. Change the strength of gravity or the mass of
any planet, and every orbit responds, because the orbits come only from the bodies pulling on each other.

**[Open the app](https://faltiy.github.io/solar-system-sandbox/)**

![The inner planets with their orbit trails](docs/screenshot.jpg)

## Things to try

- Select Jupiter and drag its mass to 1,000×. It becomes about 95% as heavy as the Sun.
- Set gravity to 0. Every planet leaves in a straight line.
- Drop gravity just below half of normal, and planets start to escape.

- Open **Experiments** for eight ready-made ones, each with a sentence on what to watch for.
- Drag the tip of a planet's arrow to launch it, and watch its path change as you aim.

Click a body or pick it from the list to change its mass, speed or size, move it, remove it, or read
real-world facts. Double-click it to fly there. **Add planet** places a new one, up to 24 bodies in all.
**Undo** takes back the last 50 changes, and **Reset planets** undoes every experiment.

Pick any planet from Earth to Neptune and press **Explore moons** to see its moons at their true size,
in slower time. Change a moon's mass, then press **Back to the solar system**.

**Copy link** shares your changes. The link starts again from 1 January 2000, so speeds and places you
changed after that date, and planets you added, are left out.

| Key | What it does |
| --- | --- |
| Space | Pause or resume |
| Escape | Cancel, go back or clear the selection |
| Ctrl+Z or Cmd+Z | Undo |
| L, N, S | Orbit lines, names, stars |
| T, C | Star names, constellations |
| P | The path ahead: dashed, with a red cross where it ends in a collision |
| O | Real orbits, with rings where the planets would really be, until 2050 |
| A | The arrow that shows and sets a planet's speed |
| B | 1,000 made-up asteroids, which feel gravity but pull on nothing |

## Run it

Needs Node.js 22.12 or newer.

```sh
npm install
npm run dev      # open the app
npm test         # run the tests
npm run build    # type-check and build into dist/

npx playwright install chromium    # once, for the browser tests
npm run test:browser               # test the built app in a real browser, after npm run build
```

## How it works

- `src/data/bodies.ts` holds the real data and its sources. Starting positions are for 1 January 2000.
- `src/sim/` is the physics. It knows nothing about drawing. It uses velocity Verlet, with a correction
  that makes it more accurate, and a fixed step of about 4.4 hours. While two bodies are close, a
  fourth-order method takes over and cuts the step into smaller pieces.
- `src/view/` draws it with Three.js. Distances are to scale. The Sun and planets are drawn much larger
  than they are, but collisions use their real sizes.
- `src/features/` holds one file for each thing the page can do. `src/main.ts` lists them, and
  `src/app.ts` says what each of them can use.

Every push to `main` is tested, also in a real browser, then built and published to GitHub Pages. A
failing test stops the publish.

## Credits

- Orbits, masses and moons: [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/), JPL's satellite tables and DE440.
  Real orbits until 2050: [Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html).
- Axes and day lengths: the IAU 2015 report, via NASA NAIF's `pck00011.tpc`.
- Real-world facts: NASA's planetary and Sun fact sheets and moon pages.
- Asteroid orbit statistics: NASA/JPL Small-Body Database. The asteroids themselves are made up.
- Planet, Sun and ring textures: [Solar System Scope](https://www.solarsystemscope.com/textures/),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), resized and recolored. See
  [`src/assets/textures/README.md`](src/assets/textures/README.md).
- Stars: Wikidata (CC0). Star names: the IAU Catalog of Star Names (CC BY 4.0). Constellation lines:
  [d3-celestial](https://github.com/ofrohn/d3-celestial), © Olaf Frohn (BSD 3-Clause, in
  [`public/licenses.txt`](public/licenses.txt)). `scripts/make-stars.py` rebuilds the star data.
