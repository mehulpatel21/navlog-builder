/* Build 0.3 acceptance tests: route geometry, tap-to-add, landmarks, VOR radials, terrain. Run: node test/chart.test.js */
const E = require('../src/engine.js');
const C = require('../src/chart.js');
const WMM = require('../src/wmm2025.js');
const ref = require('./chart_ref.json');
const NAV = require('../data/navaids.json').rows;
const APT = require('../data/airports.json');
const wmm = E.makeWMM(WMM);
let pass = 0, fail = 0;
function check(name, ok, detail) { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }
const calm = () => ({ dir: 0, spd: 0, oat: 0 });
const base = (k, extra) => Object.assign({ dep: { id: k.split('-')[0], lat: ref[k].dep[0], lon: ref[k].dep[1], elev: 100 }, dest: { id: k.split('-')[1], lat: ref[k].dst[0], lon: ref[k].dst[1], elev: 100 }, cruiseAlt: 4500, spacingNm: 10, rpm: 2400, fobGal: 40, depClockMin: 720, decimalYear: 2026.95, winds: calm, wmm }, extra || {});

for (const k of Object.keys(ref)) {
  const r = ref[k];
  const R = E.makeRoute([{ lat: r.dep[0], lon: r.dep[1] }, { lat: r.dst[0], lon: r.dst[1] }]);
  check(`${k} route length`, Math.abs(R.total - r.total) < 0.01, R.total.toFixed(3) + ' vs ' + r.total.toFixed(3) + ' NM');
  /* Tapped points: where along the course, and how far off it */
  r.taps.forEach((t, i) => {
    const p = R.project(t.lat, t.lon);
    check(`${k} tap ${i + 1} lands at the right place on course`, Math.abs(p.d - t.d) < 0.5 && Math.abs(p.xtk - t.xtk) < 0.05, `along ${p.d.toFixed(3)} vs ${t.d.toFixed(3)} NM, off course ${p.xtk.toFixed(3)} vs ${t.xtk} NM`);
  });
  /* A checkpoint added from a tap sits on the course line at the tapped distance */
  const t0 = r.taps[0], p0 = R.project(t0.lat, t0.lon);
  const nl = E.build(base(k, { extraPoints: [{ d: p0.d, name: 'Tapped', note: '1.2 NM R' }] }));
  const cp = nl.points.find(x => x.name === 'Tapped'), miss = E.inverse(cp.lat, cp.lon, p0.lat, p0.lon).nm;
  check(`${k} tapped checkpoint within 0.5 NM of computed position`, miss < 0.5, miss.toFixed(4) + ' NM');
  /* Fly-over waypoint: two legs, checkpoints every 10 NM along the bent route */
  const nv = E.build(base(k, { via: [{ name: 'VIA', lat: r.via[0], lon: r.via[1] }] }));
  check(`${k} route through a waypoint: total distance`, Math.abs(nv.totalNm - r.viaTotal) < 0.01, nv.totalNm.toFixed(3) + ' vs ' + r.viaTotal.toFixed(3));
  let worst = 0, n = 0;
  r.cps.forEach(([d, lat, lon]) => { const c = nv.points.find(x => x.name === 'CP' + Math.round(d)); if (c) { n++; worst = Math.max(worst, E.inverse(c.lat, c.lon, lat, lon).nm); } });
  check(`${k} waypoint route checkpoints within 0.5 NM`, n >= 2 && worst < 0.5, `${n} checkpoints, worst ${worst.toFixed(4)} NM`);
  const turn = nv.points.find(x => x.turn);
  check(`${k} turn point is a navlog row`, !!turn && Math.abs(turn.d - r.leg1) < 0.01 && nv.legs.some(l => l.to === 'VIA'));
  const sum = nv.legs.reduce((s, l) => s + l.distNm, 0);
  check(`${k} leg distances add up`, Math.abs(sum - nv.totalNm) < 0.02, sum.toFixed(2) + ' vs ' + nv.totalNm.toFixed(2));
}

/* No waypoints: identical to Build 0.2 */
const a = E.build(base('KCDW-KAVP')), b = E.build(base('KCDW-KAVP', { via: [] }));
check('No waypoints gives the same navlog as before', JSON.stringify(a.legs) === JSON.stringify(b.legs));

/* VFR altitude rule checked on each leg of a bent route */
const bent = E.build(base('KCDW-KAVP', { via: [{ name: 'NORTH', lat: 41.6, lon: -74.3 }] }));
check('Altitude rule per leg: westbound leg fits 4,500, northbound leg is flagged', bent.segRules.length === 2 && !bent.segRules[0].ok && bent.segRules[1].ok && bent.warnings.filter(w => /KCDW to NORTH/.test(w)).length === 1, bent.segRules.map(s => Math.round(s.mc) + (s.ok ? ' ok' : ' flagged')).join(', '));

/* Snapping and landmarks */
const sax = NAV.find(r => r[0] === 'SAX');
const s1 = C.snap(sax[4] + 0.01, sax[5] - 0.01, APT, NAV, 1.5);
check('A tap next to Sparta VORTAC snaps to SAX', s1 && s1.kind === 'navaid' && /^SAX/.test(s1.name), s1 && s1.name + ' ' + s1.nm.toFixed(2) + ' NM');
const andover = APT.find(r => r[2] === '12N');
const near = E.direct(andover[6], andover[7], 45, 0.8), lm = C.landmark(near.lat, near.lon, APT, NAV, 3, ['KCDW', 'KAVP']);
check('Checkpoint 0.8 NM from Aeroflex-Andover is named after it', lm && /^12N/.test(lm.name) && Math.abs(lm.nm - 0.8) < 0.02, lm && lm.name);
check('Nothing to snap to in open water', C.snap(40.2, -72.4, APT, NAV, 1.5) === null);
const pafaVor = NAV.find(r => r[0] === 'FAI'), sju = NAV.find(r => r[0] === 'SJU');
check('Alaska and Puerto Rico VORs are in the list', !!pafaVor && !!sju, pafaVor && sju && `FAI ${pafaVor[3]}, SJU ${sju[3]}`);

/* VOR radial: point 12 NM out on the 200 radial of SAX (variation at the station) */
const varAt = (la, lo) => wmm(la, lo, 0, 2026.95), vSax = varAt(sax[4], sax[5]);
const onR = E.direct(sax[4], sax[5], E.norm360(200 + vSax), 12), vf = C.vorFix(onR.lat, onR.lon, NAV, 40, E.inverse, varAt);
check('VOR cross-check: SAX 200 radial at 12 NM', vf && vf.id === 'SAX' && Math.abs(vf.radial - 200) < 0.01 && Math.abs(vf.nm - 12) < 0.01, vf && `${vf.id} ${vf.freq} R-${vf.radial.toFixed(2)} ${vf.nm.toFixed(2)} NM`);

/* Terrain: sampling corridor, highest ground across lanes, clearance */
const R2 = E.makeRoute([{ lat: ref['PANC-PAFA'].dep[0], lon: ref['PANC-PAFA'].dep[1] }, { lat: ref['PANC-PAFA'].dst[0], lon: ref['PANC-PAFA'].dst[1] }]);
const corr = C.corridor(R2, E.direct, E.inverse, 1, 2, 1200);
const side = corr.filter(p => p.off).slice(0, 2).map(p => { const q = R2.project(p.lat, p.lon); return Math.abs(Math.abs(q.xtk) - 2); });
check('Terrain samples run 2 NM either side of course', side.every(x => x < 0.02) && corr.length <= 1200, `${corr.length} points, lane offset error ${side.map(x => x.toFixed(3)).join(', ')} NM`);
check('Elevation requests are split into 100-point calls', C.elevationUrls(corr).length === Math.ceil(corr.length / 100));
const fakeM = corr.map(p => (p.off === 2 && Math.abs(p.d - 100) < 1) ? 1000 : 100);
const tp = C.terrainProfile(corr, fakeM), peak = tp.reduce((m, t) => t.ft > m.ft ? t : m);
check('Profile keeps the highest ground of the three lanes', Math.abs(peak.ft - 3280.84) < 0.01 && Math.abs(peak.d - 100) < 1, peak.ft.toFixed(0) + ' ft at ' + peak.d.toFixed(1) + ' NM');
const prof = [{ d: 0, alt: 100 }, { d: 10, alt: 4500 }, { d: 50, alt: 4500 }, { d: 60, alt: 1100 }];
const tc = C.terrainCheck([{ d: 5, ft: 1000 }, { d: 30, ft: 3800 }, { d: 58, ft: 300 }], prof, 60, 3);
check('Least terrain clearance found (700 ft at 30 NM)', tc && Math.abs(tc.minClear - 700) < 1e-6 && tc.at === 30 && tc.maxGround === 3800, tc && JSON.stringify(tc));
const tc2 = C.terrainCheck([{ d: 5, ft: 2500 }], prof, 60, 3);
check('Climb-out over rising ground is caught', tc2 && tc2.minClear < 0, tc2 && tc2.minClear.toFixed(0) + ' ft');

/* ---------- Build 1.1: visual landmarks for checkpoints ---------- */
const fs = require('fs'), LMIDX = new Set(require('../data/lm/index.json'));
const cellsFor = R => C.lmCells(R, 4).filter(k => LMIDX.has(k)).map(k => JSON.parse(fs.readFileSync(__dirname + '/../data/lm/' + k + '.json', 'utf8')));
const RA = E.makeRoute([{ lat: ref['KCDW-KAVP'].dep[0], lon: ref['KCDW-KAVP'].dep[1] }, { lat: ref['KCDW-KAVP'].dst[0], lon: ref['KCDW-KAVP'].dst[1] }]);
const PJ = C.projector(RA); let pjw = 0;
ref['KCDW-KAVP'].taps.forEach(t => { const a = PJ(t.lat, t.lon); pjw = Math.max(pjw, Math.abs(a.d - t.d), Math.abs(a.xtk - t.xtk)); });
check('Fast landmark projection agrees with the WGS-84 reference', pjw < 0.05, 'worst ' + pjw.toFixed(3) + ' NM');
const candA = C.landmarkCandidates(RA, cellsFor(RA), APT, NAV, ['KCDW', 'KAVP']);
const has = (kind, name, lo, hi) => candA.some(c => c.kind === kind && c.name === name && c.d >= lo && c.d <= hi);
check('KCDW to KAVP finds the big visual features on the line', has('interstate', 'I-287', 3, 7) && has('river', 'Delaware River', 32, 37) && has('highway', 'US 206', 22, 26) && has('town', 'Newton', 22, 26) && has('interstate', 'I-380', 59, 64),
  candA.filter(c => c.cross).map(c => c.name + ' ' + c.d.toFixed(1)).join(', '));
check('Departure and destination airports are not used as landmarks', !candA.some(c => /KCDW|KAVP/.test(c.name)));
/* Checkpoints stay exactly every 10 NM; each gets the best visible landmark beside it */
const nlA = E.build(base('KCDW-KAVP')), autosA = nlA.points.filter(p => p.auto);
check('Checkpoints are exactly every 10 NM along the course', autosA.every((p, i) => Math.abs(p.d - 10 * (i + 1)) < 1e-9) && autosA.length === Math.floor((nlA.totalNm - 3) / 10), autosA.map(p => p.d.toFixed(1)).join(', '));
const labA = C.labelCheckpoints(autosA, candA);
check('Most KCDW to KAVP checkpoints get a visible landmark beside them', labA.filter(Boolean).length >= Math.ceil(labA.length * 0.7), labA.map((l, i) => Math.round(autosA[i].d) + ': ' + (l || '-')).join(' | '));
check('Landmark notes are within 3 NM of their checkpoint', autosA.every((p, i) => !labA[i] || candA.some(c => labA[i].startsWith(c.name) && Math.abs(c.d - p.d) <= 3 && Math.abs(c.xtk) <= 3)));
const lmNames = labA.filter(Boolean).map(l => candA.filter(c => l.startsWith(c.name + ' ')).sort((a, b) => b.name.length - a.name.length)[0].name);
check('A landmark is not used for two checkpoints', new Set(lmNames).size === lmNames.length, lmNames.join(', '));
const synL = C.labelCheckpoints([{ d: 10 }, { d: 20 }], [{ kind: 'town', name: 'Smallville', d: 10.2, xtk: 1.5 }, { kind: 'interstate', name: 'I-99', d: 11.4, xtk: 0, cross: true }, { kind: 'town', name: 'Farville', d: 26, xtk: 0 }]);
check('Labels say where the landmark is: side, distance, before or past', synL[0] === 'I-99 crossing 1.4 NM past' && synL[1] === null, JSON.stringify(synL));
const synT = C.labelCheckpoints([{ d: 10 }], [{ kind: 'town', name: 'Smallville', d: 9.0, xtk: -1.2 }]);
check('Town beside the line: "Smallville 1.2 NM L, 1.0 NM before"', synT[0] === 'Smallville 1.2 NM L, 1.0 NM before', synT[0]);
for (const k of ['PANC-PAFA', 'TJSJ-TJPS']) {
  const R = E.makeRoute([{ lat: ref[k].dep[0], lon: ref[k].dep[1] }, { lat: ref[k].dst[0], lon: ref[k].dst[1] }]), cand = C.landmarkCandidates(R, cellsFor(R), APT, NAV, k.split('-'));
  const nl = E.build(base(k)), au = nl.points.filter(p => p.auto), lb = C.labelCheckpoints(au, cand);
  check(`${k}: checkpoints every 10 NM, landmarks noted where there are any`, au.every((p, i) => Math.abs(p.d - 10 * (i + 1)) < 1e-9) && lb.some(Boolean), `${lb.filter(Boolean).length} of ${au.length} with a landmark`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
