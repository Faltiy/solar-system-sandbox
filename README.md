# Solar System Sandbox

A 3D solar system in the browser that you can break. Change the strength of gravity or the mass of
any planet, and every orbit responds, because the orbits come only from the bodies pulling on each other.

**[Open the app](https://faltiy.github.io/solar-system-sandbox/)**

![The inner planets with their orbit trails](docs/screenshot.jpg)

## Things to try

- Select Jupiter and drag its mass to 1,000×. It becomes about 95% as heavy as the Sun.
- Set gravity to 0. Every planet leaves in a straight line.
- Drop gravity just below half of normal, and planets start to escape.

Click a body or pick it from the list. Space pauses, Escape clears the selection, and **Reset planets**
undoes every experiment.

## Run it

Needs Node.js 22.12 or newer.

```sh
npm install
npm run dev      # open the app
npm test         # run the tests
npm run build    # type-check and build into dist/
```

## How it works

- `src/data/bodies.ts` holds the real data and its sources. Starting positions are for 1 January 2000.
- `src/sim/` is the physics. It knows nothing about drawing. It uses velocity Verlet with a fixed step of
  about 4.4 hours, cut into smaller pieces only while two bodies are close.
- `src/view/` draws it with Three.js. Distances are to scale. The Sun and planets are drawn much larger
  than they are, but collisions use their real sizes.

Every push to `main` is tested, built and published to GitHub Pages. A failing test stops the publish.
