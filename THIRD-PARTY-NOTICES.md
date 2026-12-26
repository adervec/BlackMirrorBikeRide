# Third-party notices

Black Mirror Bike Ride is MIT-licensed (see `LICENSE`). It ships the third-party work below, each under its own licence. Fonts and the shared house script that are loaded from https://adervec.github.io/ are covered by that site's notices (https://adervec.github.io/fonts/).

| Component | Version | Licence | Source |
|---|---|---|---|
| three.js | 0.169.0 | MIT | https://github.com/mrdoob/three.js |
| New York streets, buildings, parks and water (`public/cities/newyork.json`, and the two New York courses in `public/routes/`) | December 2026 | Open Database Licence 1.0 (ODbL): © OpenStreetMap contributors | https://www.openstreetmap.org/copyright |
| New York heights (in the same files) | 3DEP | Public domain, US Geological Survey | https://www.usgs.gov/3d-elevation-program |

The New York files are a database derived from OpenStreetMap, so they stay under the ODbL rather than this app's MIT licence. They are made by `scripts/make-city.py`. The walls, windows and trees between them are made up by the app.

The full text of each licence is in the component's own package (`node_modules/<name>/LICENSE`) and at its source repository.
