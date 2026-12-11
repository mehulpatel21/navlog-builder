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
| Acceptance tests | `test/run.js`, `test/weather.test.js` |
| METAR and TAF refresh, every 15 minutes | `scripts/fetch_weather.py`, `.github/workflows/deploy.yml` |

Every push and every scheduled run executes the acceptance tests before deploying; a failing test blocks the deploy.

## Release log

| Build | Date | What shipped | Checks |
| --- | --- | --- | --- |
| 0.2 Live weather | 2026-12-11 | GitHub Pages hosting; METARs and TAFs (lower 48, AK, PR) every 15 min; nearest-TAF fallback; plain-English decoding at departure and arrival times; GFS/HRRR winds per leg; cloud clearance check with suggested altitude; freshness, refresh, offline copy, in-app TAF amendment notice | 78 of 78 passed |
| 0.1 Engine | 2026-12-11 | Airport lookup (16,807), WGS-84 course and distance, WMM-2025 variation, POH climb and cruise, wind triangle, fuel, VFR altitude rule, top of descent, leg cards and table, aircraft settings | 54 of 54 passed |

## Data sources

- Airports: [OurAirports](https://github.com/davidmegginson/ourairports-data)
- METAR and TAF: [aviationweather.gov](https://aviationweather.gov/data/api/) cache files
- Winds aloft: NOAA GFS via [Open-Meteo](https://open-meteo.com/) (free for non-commercial use)
- Magnetic variation: NOAA World Magnetic Model 2025
- Aircraft performance: Cessna 172P POH, Section 5
