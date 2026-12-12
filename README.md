# Navlog Builder

A phone-first VFR navigation log builder for any airport in the lower 48, Alaska and Puerto Rico.
Pick two airports, an altitude and your aircraft; it computes every leg (true course, wind correction,
headings, variation, groundspeed, times and fuel) and teaches how to work each box with an E6B and plotter.

**App:** https://mehulpatel21.github.io/navlog-builder/

Planning aid only. It does not replace an official weather briefing.

## How it is built

| Part | Where |
| --- | --- |
| Navlog engine (geodesy, WMM-2025, POH climb and cruise, wind triangle) | `src/engine.js`, `src/wmm2025.js` |
| App screens | `src/app.html` |
| Airports (OurAirports, public domain) | `data/airports.json` |
| Weather helpers (decoding, TAF periods, cloud check, winds sampler) | `src/weather.js` |
| Chart helpers (snapping, landmarks, VOR radials, terrain) | `src/chart.js` |
| Teaching (hand-method steps, E6B pictures, lessons, practice) | `src/teach.js` |
| Navlog PDF (layout, filling, form check) | `src/export.js`, using pdf-lib 1.17.1 (MIT) in `vendor/` |
| VORs and NDBs (OurAirports, public domain) | `data/navaids.json`, built by `scripts/make_navaids.py` |
| Airport frequencies and runways (OurAirports) | `data/aptinfo.json`, built by `scripts/make_aptinfo.py` |
| Visual landmarks: towns (GeoNames cities1000), rivers, lakes, highways (Natural Earth 1:10m) | `data/lm/`, built by `scripts/make_landmarks.py` |
| Map library: Leaflet 1.9.4 (BSD-2-Clause) | `vendor/` |
| Acceptance tests | `test/run.js`, `test/weather.test.js`, `test/chart.test.js`, `test/teach.test.js`, `test/export.test.js`, `test/release.test.js` (references from `scripts/make_chart_ref.py`) |
| METAR and TAF refresh, every 15 minutes | `scripts/fetch_weather.py`, `.github/workflows/deploy.yml` |

Every push and every scheduled run executes the acceptance tests before deploying; a failing test blocks the deploy.

## Release log

| Build | Date | What shipped | Checks |
| --- | --- | --- | --- |
| 1.2 Fixes | 2026-12-12 | Checkpoints exactly every N NM again, each named after the landmark beside it; phone header no longer hidden under the status bar; tabs open at the top; leg cards before Print or share | 185 of 185 passed |
| 1.1 Visual checkpoints | 2026-12-12 | Checkpoints placed on towns, river and highway crossings, lakes, airports and VORs; PDF fills airport frequencies, field elevation, sky, wind, altimeter and runway; frequencies on the Plan page | 184 of 184 passed |
| 1.0 Release | 2026-12-11 | Install to home screen (manifest, icons), full offline use (app, airports, VORs, PDF tool, route weather, winds, terrain), save the sectional along a route, offline badge and status card, folded release log | 166 of 166 passed |
| 0.5 Export | 2026-12-11 | Navlog PDF in the Century Air layout (all boxes, VOR, notes, totals, multi-page); fill the pilot's own copy of the form locally; blank practice copy; share sheet on phone | 152 of 152 passed |
| 0.4 Teach | 2026-12-11 | Tap any navlog number for hand-method steps (metal E6B, plotter, sectional, POH, compass card) with your numbers and pictures of the E6B; Learn lessons; graded Practice problems | 137 of 137 passed |
| 0.3 Real chart | 2026-12-11 | Live FAA sectional with route, checkpoints and turn points (Puerto Rico on the FAA terminal area chart); tap to add a checkpoint or a fly-over turn; snapping to airports and VORs; landmark names for automatic checkpoints; VOR radial cross-check per checkpoint; terrain along the course with clearance warning; Chart tab on phone | 120 of 120 passed |
| 0.2 Live weather | 2026-12-11 | GitHub Pages hosting; METARs and TAFs (lower 48, AK, PR) every 15 min; nearest-TAF fallback; plain-English decoding at departure and arrival times; GFS/HRRR winds per leg; cloud clearance check with suggested altitude; freshness, refresh, offline copy, in-app TAF amendment notice | 78 of 78 passed |
| 0.1 Engine | 2026-12-11 | Airport lookup (16,807), WGS-84 course and distance, WMM-2025 variation, POH climb and cruise, wind triangle, fuel, VFR altitude rule, top of descent, leg cards and table, aircraft settings | 54 of 54 passed |

## Data sources

- Airports: [OurAirports](https://github.com/davidmegginson/ourairports-data)
- METAR and TAF: [aviationweather.gov](https://aviationweather.gov/data/api/) cache files
- Winds aloft: NOAA GFS via [Open-Meteo](https://open-meteo.com/) (free for non-commercial use)
- Charts: FAA VFR sectional and terminal area chart tiles from the FAA's ArcGIS chart service
- Terrain: Copernicus 90 m elevation model via the [Open-Meteo](https://open-meteo.com/) elevation API (no towers or other obstacles)
- VORs and NDBs: OurAirports navaids (may include decommissioned stations)
- Magnetic variation: NOAA World Magnetic Model 2025
- Aircraft performance: Cessna 172P POH, Section 5
