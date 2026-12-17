# shohr.uz

**Personal site of Shohruz, university lecturer and tech enthusiast.**

🌐 **Live:** [shohr.uz](https://shohr.uz)

[![shohr.uz — a hilltop at sunset overlooking the city lights](assets/og-image.jpg)](https://shohr.uz)

## The hero scene

The background is one photograph brought to life by a single WebGL fragment shader. There is no video and no animation library.

- **Drifting clouds.** The sky is split into a static light gradient and a seamless cloud layer that slides behind the trees.
- **City lights.** Each light in the valley twinkles at its own rhythm, and a few blink off now and then.
- **Cars in the valley.** Headlights and tail lights move along the roads, with perspective: distant cars are smaller and slower.
- **Fireflies** drift over the grass, and **steam** rises from the cup of tea.
- **From dusk to night.** Scrolling raises the camera into the night sky while the scene fades into darkness.
- **A real sky.** The constellations are placed where they actually stand over Fergana on a September evening, computed from their real coordinates. Shooting stars cross the sky from time to time.

The page stays light on resources: the frame rate drops to 30 FPS when nothing is moving, and the animation stops when the tab is hidden.

## Built with

- Plain HTML and CSS, with no framework and no build step for the page itself
- WebGL (GLSL fragment shader) in [`js/hero-scene.js`](js/hero-scene.js)
- Self-hosted fonts: [Inter](https://rsms.me/inter/) and [Swanky and Moo Moo](https://fonts.google.com/specimen/Swanky+and+Moo+Moo)
- GitHub Actions and GitHub Pages for deployment

## Project structure

```
index.html            the whole page: markup, styles, scroll and reveal logic
js/hero-scene.js      the animated WebGL hero
assets/               photo layers, Open Graph image, fonts
404.html              "page not found" page
tools/build.py        assembles the site into dist/ for deployment
tools/constellations.py   recomputes the constellation positions
.github/workflows/    deploy workflow
```

## Run locally

```
python -m http.server 5500
```

Then open <http://localhost:5500>. The page has to be served over http, because WebGL textures do not load from `file://`.

## Deploy

Every push to `main` runs [`deploy.yml`](.github/workflows/deploy.yml). It builds the site with `tools/build.py` and publishes `dist/` to GitHub Pages. The build step:

- copies only the site files (no tools or workflow files);
- adds a version hash to the script URL so browsers never serve a stale copy;
- updates `sitemap.xml`;
- fails if any local link points to a missing file.

To show the sky for another date or time:

```
python tools/constellations.py --date 2026-07-20 --time 23:30
```

## Rights

This repository is public so the site can be hosted on GitHub Pages and so others can see how it is made. No open-source license is granted: unless noted otherwise, all rights are reserved.

- The photograph, the résumé, and the personal texts may not be reused.
- You are welcome to read the code and learn from it. If you build something similar, write your own version rather than copying the files.
- The fonts in `assets/fonts/` are distributed under the [SIL Open Font License 1.1](https://openfontlicense.org).

## Contact

[Telegram](https://t.me/s404ruz) · [LinkedIn](https://www.linkedin.com/in/s404ruz) · [Email](mailto:tshohruz@gmail.com)
