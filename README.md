# shohr.uz

Shohruz's personal site: <https://shohr.uz>

A single static page with an animated WebGL hero (`js/hero-scene.js`): drifting clouds, twinkling city lights,
cars moving through the valley, fireflies, and a night sky with the real constellations visible from Fergana.

## Local preview

```
python -m http.server 5500
```

Then open <http://localhost:5500>. The page must be served over http (textures do not load from `file://`).

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`, which builds the site with `tools/build.py`
and publishes `dist/` to GitHub Pages.

## Tools

- `tools/build.py` — copies the site files to `dist/`, adds a cache-busting version to the script URL, checks local links.
- `tools/constellations.py` — recomputes the constellation positions for another date or time
  (`python tools/constellations.py --date 2026-07-20 --time 23:30`) and writes them into `js/hero-scene.js`.
