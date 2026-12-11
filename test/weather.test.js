/* Build 0.2 weather tests. Run: node test/weather.test.js */
const W = require('../src/weather.js');
const E = require('../src/engine.js');
const WMMC = require('../src/wmm2025.js');
const worked = require('./worked_legs.json');
let pass = 0, fail = 0;
function check(name, ok, detail) { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }

/* METAR decode: real KCDW and PANC reports, Dec 11 2026 */
const m1 = W.decodeMetar('METAR KCDW 110353Z 04003KT 10SM FEW075 SCT095 06/02 A2969 RMK AO2 SLP058 T00560017');
check('METAR wind', m1.wdir === 40 && m1.wspd === 3);
check('METAR clouds', m1.sky.length === 2 && m1.sky[0][0] === 'FEW' && m1.sky[0][1] === 7500 && m1.sky[1][1] === 9500);
check('METAR temp and altimeter', m1.temp === 6 && Math.abs(m1.altimeter - 29.69) < 1e-9, m1.text.join(', '));
const m2 = W.decodeMetar('METAR PANC 110353Z 00000KT 1/4SM R07R/1400V1800FT FZFG VV002 M11/M12 A2969 RMK AO2');
check('METAR calm, 1/4 SM, VV002, minus temp', m2.wspd === 0 && m2.sky[0][0] === 'VV' && m2.sky[0][1] === 200 && m2.temp === -11, m2.text.join(', '));

/* TAF periods: real KAVP TAF issued 110001Z */
const P = [['2026-12-11T00:00:00Z', '2026-12-11T06:00:00Z', '', [['BKN', 8000]], 0, 0, '6+'],
  ['2026-12-11T03:00:00Z', '2026-12-11T06:00:00Z', 'TEMPO', [['BKN', 4000]], null, null, ''],
  ['2026-12-11T06:00:00Z', '2026-12-11T10:00:00Z', 'FM', [['BKN', 2500]], 0, 0, '6+'],
  ['2026-12-11T10:00:00Z', '2026-12-11T18:00:00Z', 'FM', [['OVC', 4500]], 0, 0, '6+'],
  ['2026-12-11T18:00:00Z', '2026-12-12T00:00:00Z', 'FM', [['BKN', 5000]], 310, 7, '6+']];
const a17 = W.tafAt(P, Date.parse('2026-12-11T17:00:00Z')), a19 = W.tafAt(P, Date.parse('2026-12-11T19:00:00Z')), a04 = W.tafAt(P, Date.parse('2026-12-11T04:00:00Z'));
check('TAF period at 17Z = FM1000 OVC045', W.ceilingOf(a17.main) === 4500, W.periodText(a17.main));
check('TAF period at 19Z = FM1800 BKN050', W.ceilingOf(a19.main) === 5000, W.periodText(a19.main));
check('TAF TEMPO picked up at 04Z', a04.temporary.length === 1 && W.ceilingOf(a04.temporary[0]) === 4000);

/* Cloud clearance */
const okCase = W.cloudCheck(4500, [{ msl: 4500 + 961, where: 'KAVP' }], 306, 173, 961);
check('4,500 under OVC045 at KAVP (5,461 MSL) is fine', okCase.ok);
const lowCase = W.cloudCheck(4500, [{ msl: 3500 + 961, where: 'KAVP' }], 306, 173, 961);
check('4,500 under OVC035 at KAVP (4,461 MSL) is flagged', !lowCase.ok);
check('Suggestion stays 500 ft below and under 3,000 AGL of lowest field', lowCase.suggest === 3100 && lowCase.suggest <= 4461 - 500 && lowCase.suggest - 173 <= 3000, 'suggest ' + lowCase.suggest);
const hemiCase = W.cloudCheck(8500, [{ msl: 7600 }], 306, 100, 500);
check('Westbound suggestion uses even+500 when it is highest (6,500)', hemiCase.suggest === 6500, 'suggest ' + hemiCase.suggest);
const eastCase = W.cloudCheck(9500, [{ msl: 8200 }], 60, 100, 500);
check('Eastbound suggestion uses odd+500 (7,500)', eastCase.suggest === 7500, 'suggest ' + eastCase.suggest);
const tooLow = W.cloudCheck(4500, [{ msl: 1404 + 800 }], 347, 173, 1404);
check('Ceiling 800 AGL at KMSV is called too low', !tooLow.ok && tooLow.suggest === null);

/* Freshness */
const now = Date.parse('2026-12-11T05:00:00Z');
check('METAR 7 min old is fresh', W.freshness('metar', Date.parse('2026-12-11T04:53:00Z'), now).cls === 'fresh');
check('TAF 5 hr old is fresh, 8 hr aging', W.freshness('taf', now - 5 * 3600e3, now).cls === 'fresh' && W.freshness('taf', now - 8 * 3600e3, now).cls === 'aging');
check('Expired TAF is stale', W.freshness('taf', now - 3600e3, now, now - 60e3).cls === 'stale');

/* Nearest station: KCDW has no TAF, KTEB (9 NM) is used and named */
const tafRows = [['KTEB', 'TAF KTEB ...', '', 40.85, -74.06, 9, []], ['KAVP', 'TAF KAVP ...', '', 41.34, -75.72, 961, []]];
const near = W.findStation(tafRows, ['KCDW', 'CDW'], 40.8752, -74.2814, 3, 4, 30);
check('Nearest TAF to KCDW is KTEB, about 10 NM', near && near.row[0] === 'KTEB' && !near.exact && near.nm > 8 && near.nm < 12, near && near.nm.toFixed(1) + ' NM');

/* Winds aloft sampler on a real-shaped Open-Meteo response (GFS 16-19Z Dec 11 2026) */
const WP = [[40.875, -74.28], [41.10, -75.00], [41.34, -75.72], [41.29, -74.54], [41.70, -74.80]];
const W850 = [[[336, 315, 313, 314], [7.2, 10.0, 13.8, 17.0], [-2.1, -1.9, -2.2, -2.4]], [[312, 309, 322, 324], [7.8, 12.2, 16.5, 20.8], [-2.9, -2.9, -3.1, -2.9]], [[332, 325, 318, 311], [18.1, 19.0, 18.8, 16.9], [-3.9, -3.9, -4.2, -4.0]], [[312, 303, 309, 320], [8.4, 13.0, 15.2, 17.6], [-2.2, -2.4, -2.5, -2.7]], [[308, 315, 319, 320], [9.7, 13.3, 16.2, 18.9], [-2.3, -2.8, -3.3, -3.6]]];
const W925 = [[[319, 304, 301, 305], [10.6, 11.7, 14.3, 17.4], [2.1, 2.2, 2.3, 2.7]], [[315, 312, 320, 322], [8.9, 14.3, 19.4, 20.1], [1.5, 1.9, 1.6, 1.9]], [[322, 322, 320, 314], [15.6, 14.1, 12.9, 13.6], [0.1, 0.7, 1.5, 2.1]], [[300, 293, 302, 313], [9.9, 14.1, 16.7, 18.6], [1.9, 2.0, 2.4, 2.6]], [[294, 301, 313, 314], [9.7, 12.7, 16.3, 18.5], [1.4, 2.2, 2.6, 2.2]]];
const resp = WP.map(([lat, lon], i) => ({ latitude: lat, longitude: lon, hourly: {
  time: ['2026-12-11T16:00', '2026-12-11T17:00', '2026-12-11T18:00', '2026-12-11T19:00'],
  wind_direction_925hPa: W925[i][0], wind_speed_925hPa: W925[i][1], temperature_925hPa: W925[i][2], geopotential_height_925hPa: [762, 762, 762, 762],
  wind_direction_850hPa: W850[i][0], wind_speed_850hPa: W850[i][1], temperature_850hPa: W850[i][2], geopotential_height_850hPa: [1341, 1341, 1341, 1341] } }));
const sampler = W.makeSampler(resp);
const s1 = sampler(40.875, -74.28, 4400, Date.parse('2026-12-11T17:00:00Z'));
check('Sampler returns the model value at a grid point', Math.abs(s1.spd - 10.0) < 0.3 && Math.abs(s1.dir - 315) < 2, s1.dir.toFixed(0) + '/' + s1.spd.toFixed(1));
const url = W.openMeteoUrl([{ lat: 40.875, lon: -74.28 }, { lat: 41.34, lon: -75.72 }], '2026-12-11T16:00', '2026-12-11T19:00');
check('Open-Meteo URL asks for 11 pressure levels, knots, UTC', /wind_speed_600hPa/.test(url) && /wind_speed_unit=kn/.test(url) && /timezone=GMT/.test(url) && /latitude=40.875,41.340/.test(url));

/* End to end: navlog with live-style winds reproduces the worked KCDW to KAVP log */
const wmm = E.makeWMM(WMMC), utc0 = Date.parse('2026-12-11T17:00:00Z');
const nl = E.build({ dep: { id: 'KCDW', lat: 40.87523, lon: -74.28135, elev: 173 }, dest: { id: 'KAVP', lat: 41.33848, lon: -75.72339, elev: 961 }, cruiseAlt: 4500, spacingNm: 10,
  hold: { alt: 2500, untilNm: 10 }, rpm: 2400, fobGal: 40, taxiGal: 1.1, depClockMin: 720, decimalYear: 2026.95, wmm,
  winds: (lat, lon, alt, clock) => sampler(lat, lon, alt, utc0 + (clock - 720) * 60000) });
nl.legs.forEach((L, i) => {
  const R = worked.KAVP[i]; if (!R || L.climbs) return;
  const dMH = Math.abs(((L.mh - R.mh + 540) % 360) - 180), dGS = Math.abs(L.gs - R.gs);
  check(`Live-wind navlog KAVP leg ${i + 1}`, dMH <= 1 && dGS <= 1.5, `MH ${L.mh.toFixed(1)}/${R.mh.toFixed(1)}  GS ${L.gs.toFixed(1)}/${R.gs.toFixed(1)}`);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
