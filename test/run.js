/* Build 0.1 acceptance tests. Run: node test/run.js */
const E = require('../src/engine.js');
const WMM = require('../src/wmm2025.js');
const ref = require('./ref.json');
const worked = require('./worked_legs.json');
const wmm = E.makeWMM(WMM);
let pass = 0, fail = 0;
function check(name, ok, detail) { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }

/* 1. Geodesy vs pyproj (WGS-84) */
for (const [k, [a, b, c, d, nm, az]] of Object.entries(ref.pairs)) {
  const r = E.inverse(a, b, c, d);
  check('distance ' + k, Math.abs(r.nm - nm) < 0.01, r.nm.toFixed(3) + ' vs ' + nm.toFixed(3) + ' NM');
  check('course ' + k, Math.abs(((r.az1 - az + 540) % 360) - 180) < 0.01, r.az1.toFixed(3) + ' vs ' + az.toFixed(3));
  const back = E.direct(a, b, r.az1, r.nm);
  check('direct roundtrip ' + k, Math.abs(back.lat - c) < 1e-6 && Math.abs(back.lon - d) < 1e-6);
}
/* 2. Magnetic variation vs NOAA WMM-2025 reference implementation */
for (const [lat, lon, dec] of ref.wmm) {
  const v = wmm(lat, lon, 0, 2026.95);
  check('variation ' + lat + ',' + lon, Math.abs(v - dec) < 0.01, v.toFixed(3) + ' vs ' + dec.toFixed(3) + (v > 0 ? ' (E)' : ' (W)'));
}
/* 3. POH tables: spot checks against the printed page */
check('POH climb 4,500 ft', Math.abs(E.climbAt(E.C172P, 4500).min - 8) < 1e-9 && Math.abs(E.climbAt(E.C172P, 4500).gal - 1.55) < 1e-9);
const c45 = E.cruiseAt(E.C172P, 4500, 2400, -9);
check('POH cruise 4,500 ft ISA-9', Math.abs(c45.ktas - 108.2) < 0.05 && Math.abs(c45.gph - 7.44) < 0.01, c45.ktas.toFixed(2) + ' KTAS ' + c45.gph.toFixed(2) + ' GPH');

/* 4. Reproduce the two worked navlogs with the same GFS winds (17-18Z Dec 11 2026) */
const WP = [[40.875, -74.28], [41.10, -75.00], [41.34, -75.72], [41.29, -74.54], [41.70, -74.80]];
const W850 = [[[336, 315, 313, 314], [7.2, 10.0, 13.8, 17.0], [-2.1, -1.9, -2.2, -2.4]], [[312, 309, 322, 324], [7.8, 12.2, 16.5, 20.8], [-2.9, -2.9, -3.1, -2.9]], [[332, 325, 318, 311], [18.1, 19.0, 18.8, 16.9], [-3.9, -3.9, -4.2, -4.0]], [[312, 303, 309, 320], [8.4, 13.0, 15.2, 17.6], [-2.2, -2.4, -2.5, -2.7]], [[308, 315, 319, 320], [9.7, 13.3, 16.2, 18.9], [-2.3, -2.8, -3.3, -3.6]]];
const W925 = [[[319, 304, 301, 305], [10.6, 11.7, 14.3, 17.4], [2.1, 2.2, 2.3, 2.7]], [[315, 312, 320, 322], [8.9, 14.3, 19.4, 20.1], [1.5, 1.9, 1.6, 1.9]], [[322, 322, 320, 314], [15.6, 14.1, 12.9, 13.6], [0.1, 0.7, 1.5, 2.1]], [[300, 293, 302, 313], [9.9, 14.1, 16.7, 18.6], [1.9, 2.0, 2.4, 2.6]], [[294, 301, 313, 314], [9.7, 12.7, 16.3, 18.5], [1.4, 2.2, 2.6, 2.2]]];
const H = [16, 17, 18, 19];
function interp(t, xs, ys) { if (t <= xs[0]) return ys[0]; for (let i = 0; i < xs.length - 1; i++) if (t <= xs[i + 1]) return ys[i] + (ys[i + 1] - ys[i]) * (t - xs[i]) / (xs[i + 1] - xs[i]); return ys[ys.length - 1]; }
function level(tbl, lat, lon, tZ) {
  let ws = WP.map(([a, b]) => 1 / Math.max(E.inverse(lat, lon, a, b).nm, 1) ** 2); const s = ws.reduce((x, y) => x + y); ws = ws.map(w => w / s);
  let U = 0, V = 0, T = 0;
  tbl.forEach(([d, sp, tp], i) => {
    const u = interp(tZ, H, d.map((dd, j) => -sp[j] * Math.sin(dd * Math.PI / 180))), v = interp(tZ, H, d.map((dd, j) => -sp[j] * Math.cos(dd * Math.PI / 180)));
    U += ws[i] * u; V += ws[i] * v; T += ws[i] * interp(tZ, H, tp);
  });
  return { u: U, v: V, oat: T };
}
function winds(lat, lon, alt, clockMin) {
  const tZ = clockMin / 60 + 5, f = Math.max(0, Math.min(1, (alt - 2500) / (4400 - 2500)));
  const a = level(W925, lat, lon, tZ), b = level(W850, lat, lon, tZ);
  const U = a.u + (b.u - a.u) * f, V = a.v + (b.v - a.v) * f;
  return { dir: (Math.atan2(-U, -V) * 180 / Math.PI + 360) % 360, spd: Math.hypot(U, V), oat: a.oat + (b.oat - a.oat) * f };
}
const APT = { KCDW: { id: 'KCDW', lat: 40.87523, lon: -74.28135, elev: 173 }, KAVP: { id: 'KAVP', lat: 41.33848, lon: -75.72339, elev: 961 }, KMSV: { id: 'KMSV', lat: 41.70165, lon: -74.79503, elev: 1404 } };
const results = {};
for (const dest of ['KAVP', 'KMSV']) {
  const nl = E.build({ dep: APT.KCDW, dest: APT[dest], cruiseAlt: 4500, spacingNm: 10, hold: { alt: 2500, untilNm: 10 }, rpm: 2400, fobGal: 40, taxiGal: 1.1, reserveMin: 30, depClockMin: 12 * 60, decimalYear: 2026.95, winds, wmm });
  results[dest] = nl;
  const w = worked[dest];
  check(dest + ' leg count', nl.legs.length === w.length, nl.legs.length + ' vs ' + w.length);
  nl.legs.forEach((L, i) => {
    const R = w[i]; if (!R) return;
    const dMH = Math.abs(((L.mh - R.mh + 540) % 360) - 180), dGS = Math.abs(L.gs - R.gs), dD = Math.abs(L.distNm - R.dist), dF = Math.abs(L.fuelRem - R.fuel_rem);
    const dT = Math.abs(L.eteMin - R.ete) * 60;
    const okSpeed = L.climbs ? dT <= 15 : dGS <= 1; /* climb legs: earlier hand log used a rough 80 KTAS climb; engine derives TAS from POH KIAS */
    check(`${dest} leg ${i + 1} ->${L.to}${L.climbs ? ' (climb leg, ETE \u00b115 s)' : ''}`, dMH <= 1 && okSpeed && dD <= 0.2 && dF <= 0.1,
      `MH ${L.mh.toFixed(1)}/${R.mh.toFixed(1)}  ETE ${(L.eteMin*60).toFixed(0)}s/${(R.ete*60).toFixed(0)}s  GS ${L.gs.toFixed(1)}/${R.gs.toFixed(1)}  dist ${L.distNm.toFixed(2)}/${R.dist.toFixed(2)}  fuel ${L.fuelRem.toFixed(2)}/${R.fuel_rem.toFixed(2)}`);
  });
  check(dest + ' altitude rule', nl.altitudeRule.ok, 'MC ' + nl.altitudeRule.mc.toFixed(0));
}

/* 5. Alaska and Puerto Rico routes: variation sign and altitude rule */
const ak = E.build({ dep: { id: 'PANC', lat: 61.17432, lon: -149.99619, elev: 152 }, dest: { id: 'PAFA', lat: 64.81510, lon: -147.85614, elev: 439 }, cruiseAlt: 7500, spacingNm: 10, rpm: 2400, decimalYear: 2026.95, winds: () => ({ dir: 0, spd: 0, oat: E.isaTemp(6500) }), wmm });
check('Alaska variation is East (subtract)', ak.legs.every(L => L.varE > 10), 'var ' + ak.legs[0].varE.toFixed(1) + 'E; MH ' + ak.legs[0].mh.toFixed(0) + ' vs TC ' + ak.legs[0].tc.toFixed(0));
check('Alaska PANC-PAFA 7,500 legal (MC 0-179: odd+500)', ak.altitudeRule.ok, 'MC ' + ak.altitudeRule.mc.toFixed(0));
const ak2 = E.build({ dep: { id: 'PANC', lat: 61.17432, lon: -149.99619, elev: 152 }, dest: { id: 'PAFA', lat: 64.81510, lon: -147.85614, elev: 439 }, cruiseAlt: 6500, spacingNm: 10, rpm: 2400, decimalYear: 2026.95, winds: () => ({ dir: 0, spd: 0, oat: E.isaTemp(6500) }), wmm });
check('Alaska PANC-PAFA 6,500 flagged', !ak2.altitudeRule.ok);
const pr = E.build({ dep: { id: 'TJSJ', lat: 18.43942, lon: -66.00183, elev: 9 }, dest: { id: 'TJPS', lat: 18.00830, lon: -66.56301, elev: 29 }, cruiseAlt: 4500, spacingNm: 10, rpm: 2400, decimalYear: 2026.95, winds: () => ({ dir: 90, spd: 15, oat: E.isaTemp(4500) + 10 }), wmm });
check('Puerto Rico variation is West (add)', pr.legs.every(L => L.varE < -10), 'var ' + (-pr.legs[0].varE).toFixed(1) + 'W; MH ' + pr.legs[0].mh.toFixed(0) + ' vs TC ' + pr.legs[0].tc.toFixed(0));
check('Puerto Rico TJSJ-TJPS 4,500 rule (MC 180-359: even+500)', pr.altitudeRule.ok, 'MC ' + pr.altitudeRule.mc.toFixed(0));
const bad = E.build({ dep: APT.KCDW, dest: APT.KAVP, cruiseAlt: 5500, spacingNm: 10, rpm: 2400, decimalYear: 2026.95, winds: () => ({ dir: 0, spd: 0, oat: 0 }), wmm });
check('Wrong-way altitude is flagged (KCDW-KAVP at 5,500)', !bad.altitudeRule.ok);

console.log(`\n${pass} passed, ${fail} failed`);
require('fs').writeFileSync(__dirname + '/last-results.json', JSON.stringify({ pass, fail, date: new Date().toISOString() }));
process.exit(fail ? 1 : 0);
