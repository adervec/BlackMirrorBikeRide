# Third-party notices

Black Mirror Bike Ride is MIT-licensed (see `LICENSE`). It ships the third-party work below, each under its own licence. Fonts and the shared house script that are loaded from https://adervec.github.io/ are covered by that site's notices (https://adervec.github.io/fonts/).

| Component | Version | Licence | Source |
|---|---|---|---|
| three.js | 0.169.0 | MIT | https://github.com/mrdoob/three.js |
| MakeHuman base mesh, shape targets, skeleton and weights (reduced to `public/body.bin`) | 1.x | CC0 1.0 (public domain); none of MakeHuman's own program code is used | https://github.com/makehumancommunity/makehuman |
| New York streets, buildings, parks and water (`public/cities/newyork.json`, and the two New York courses in `public/routes/`) | December 2026 | Open Database Licence 1.0 (ODbL): © OpenStreetMap contributors | https://www.openstreetmap.org/copyright |
| New York and San Francisco heights (in the same files) | 3DEP | Public domain, US Geological Survey | https://www.usgs.gov/3d-elevation-program |
| Paris, San Francisco, Amsterdam and Tokyo streets, buildings, parks and water (`public/cities/`, and their courses in `public/routes/`) | December 2026 | Open Database Licence 1.0 (ODbL): © OpenStreetMap contributors | https://www.openstreetmap.org/copyright |
| Mallorca and Lofoten roads, coast and houses (`public/cities/`, and their courses in `public/routes/`) | December 2026 | Open Database Licence 1.0 (ODbL): © OpenStreetMap contributors | https://www.openstreetmap.org/copyright |
| Mallorca ground | MDT, through Terrain Tiles (Mapzen, AWS Open Data) | CC BY 4.0: © Instituto Geográfico Nacional de España (the heights were processed) | https://registry.opendata.aws/terrain-tiles/ |
| Lofoten ground | through Terrain Tiles (Mapzen, AWS Open Data) | CC BY 4.0: © Kartverket (the heights were processed) | https://registry.opendata.aws/terrain-tiles/ |
| Paris ground and building heights | RGE ALTI, BD TOPO | Licence Ouverte 2.0 (Etalab): © IGN | https://geoservices.ign.fr |
| Amsterdam ground | AHN, through Terrain Tiles (Mapzen, AWS Open Data) | CC0 1.0; attribution to Terrain Tiles | https://registry.opendata.aws/terrain-tiles/ |
| Tokyo ground | DEM5A, DEM10B elevation tiles | GSI terms of use, attribution: Geospatial Information Authority of Japan (the heights were processed) | https://maps.gsi.go.jp/development/ichiran.html |

The people are made from `public/body.bin`, which `scripts/make-body.py` makes from MakeHuman's CC0 data.

The files of the real cities and islands are databases derived from OpenStreetMap, so they stay under the ODbL rather than this app's MIT licence. They are made by `scripts/make-city.py` and `scripts/make-wild.py`. The walls, windows and trees between them are made up by the app.

The full text of each licence is in the component's own package (`node_modules/<name>/LICENSE`) and at its source repository.
