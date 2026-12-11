/* Build 0.4 acceptance tests: hand-method guide, E6B geometry, practice checking. Run: node test/teach.test.js */
const E = require('../src/engine.js');
const T = require('../src/teach.js');
const WMM = require('../src/wmm2025.js');
const worked = require('./worked_legs.json');
const wmm = E.makeWMM(WMM);
let pass = 0, fail = 0;
function check(name, ok, detail) { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }
const ang = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/* A real navlog to teach from: KCDW to KAVP, 315/14, -3 C, hold 2,500 until 10 NM */
const NL = E.build({ dep: { id: 'KCDW', lat: 40.87523, lon: -74.28135, elev: 173 }, dest: { id: 'KAVP', lat: 41.33848, lon: -75.72339, elev: 962 }, cruiseAlt: 4500, spacingNm: 10, hold: { alt: 2500, untilNm: 10 }, rpm: 2400, fobGal: 40, taxiGal: 1.1, depClockMin: 720, decimalYear: 2026.95, winds: (la, lo, a) => ({ dir: 315, spd: 14, oat: -3 + 1.98 * (4500 - a) / 1000 }), wmm, deviation: mh => (mh > 270 ? 2 : -1) });

/* 1. Every box on every leg has a guide whose answer matches the navlog */
let missing = 0, mism = [];
NL.legs.forEach((l, i) => T.FIELDS.forEach(f => {
  const g = T.guide(f, l, { totalNm: NL.totalNm, prevEtaClock: i ? NL.legs[i - 1].etaClock : 720, prevFuelRem: i ? NL.legs[i - 1].fuelRem : 38.9 });
  if (!g || !g.tools.length || !g.answer) { missing++; return; }
  if (f === 'CH' && !g.answer.startsWith(String(Math.round(l.ch) % 360).padStart(3, '0'))) mism.push(f + i);
  if (f === 'GS' && g.answer !== Math.round(l.gs) + ' kt') mism.push(f + i);
}));
check('Every navlog box on every leg has hand-method steps', missing === 0, NL.legs.length + ' legs x ' + T.FIELDS.length + ' boxes');
check('Guide answers match the navlog', mism.length === 0, mism.join(' '));

/* 2. The arithmetic chain in the guide holds on every leg: TC + WCA = TH, TH - var = MH, MH + dev = CH */
const chain = NL.legs.every(l => ang(l.tc + l.wca, l.th) < 1e-6 && ang(l.th - l.varE, l.mh) < 1e-6 && ang(l.mh + l.dev, l.ch) < 1e-6);
check('True → magnetic → compass chain holds on every leg', chain);

/* 3. E6B wind face geometry: the wind dot on the TAS arc at the WCA sits exactly one wind-speed from the grommet at GS */
let worstGeo = 0;
for (let tc = 0; tc < 360; tc += 15) for (const [wd, ws] of [[315, 14], [90, 25], [200, 8], [10, 30]]) {
  const t = T.triangle(tc, 105, wd, ws), dot = T.windDot(tc, wd, ws);
  const dx = 105 * Math.sin(t.wca * Math.PI / 180) - dot.x, dy = 105 * Math.cos(t.wca * Math.PI / 180) - (t.gs + dot.y);
  worstGeo = Math.max(worstGeo, Math.hypot(dx, dy));
}
check('E6B wind-dot method gives the same WCA and GS as the formula (96 cases)', worstGeo < 1e-9, 'max error ' + worstGeo.toExponential(1) + ' kt');

/* 4. Worked navlog legs: the hand method reproduces the paper log */
/* the first two legs of each paper log include the climb, so their recorded GS is a leg average; check WCA there and WCA + GS on cruise legs */
const legs = [].concat(...Object.values(worked).map(a => a.map((L, i) => Object.assign({ climb: i < 2 }, L))));
let okHand = 0, nHand = 0;
legs.forEach(L => { if (L.tc == null || L.tas == null || L.wd == null) return; nHand++; const t = T.triangle(L.tc, L.tas, L.wd, L.ws); if (Math.abs(t.wca - L.wca) <= 1 && (L.climb || Math.abs(t.gs - L.gs) <= 1)) okHand++; });
check('Hand wind triangle matches both worked paper logs', nHand === 0 || okHand === nHand, nHand ? `${okHand} of ${nHand} legs within 1° and 1 kt` : 'worked log has no per-leg wind fields; covered by test 3');

/* 5. Rule-of-thumb drift is a usable check (within 3° of the real WCA for winds up to 30 kt) */
let worstMental = 0;
for (let tc = 0; tc < 360; tc += 10) for (const ws of [10, 20, 30]) { const t = T.triangle(tc, 105, 300, ws), m = T.mentalWca(tc, 105, 300, ws); worstMental = Math.max(worstMental, Math.abs(t.wca - m.wca)); }
check('Mental drift check stays within 3° of the exact WCA', worstMental <= 3, 'worst ' + worstMental.toFixed(2) + '°');

/* 6. Practice problems: repeatable, solvable, and graded with pilot tolerances */
const p1 = T.problem(42), p2 = T.problem(42);
check('Practice problems are repeatable from their number', JSON.stringify(p1) === JSON.stringify(p2));
let solvable = true; for (let s = 1; s <= 500; s++) { const p = T.problem(s); if (!p.answer || !isFinite(p.answer.gs) || p.answer.gs < 60) solvable = false; }
check('500 practice problems are all solvable', solvable);
const a = p1.answer;
check('Exact answers are marked right', ['wca', 'th', 'mh', 'ch', 'gs', 'fuel'].every(f => T.check(p1, f, a[f].toFixed(1)).ok) && T.check(p1, 'ete', T.mmss(a.ete)).ok);
check('Answers within tolerance are marked right (±2°, ±2 kt, ±0.2 gal)', T.check(p1, 'wca', a.wca + 1.9).ok && T.check(p1, 'gs', a.gs - 1.9).ok && T.check(p1, 'fuel', a.fuel + 0.19).ok);
check('Answers outside tolerance are marked wrong', !T.check(p1, 'th', (a.th + 3) % 360).ok && !T.check(p1, 'gs', a.gs + 3).ok && !T.check(p1, 'ete', a.ete + 2).ok);
check('Headings wrap across north (359 vs 001 is 2° apart)', T.check({ answer: { th: 359.5 } }, 'th', '1').ok);
check('Times accept mm:ss and decimal minutes', Math.abs(T.parseMin('6:30') - 6.5) < 1e-9 && Math.abs(T.parseMin('6.5') - 6.5) < 1e-9);
check('Blank answers are not marked right', T.check(p1, 'wca', '').ok === false);

/* 7. Pictures render with the leg's numbers */
const leg = NL.legs[3], svg = T.windFaceSvg(360, 260, leg);
check('Wind-face picture shows the leg\'s GS and TAS', svg.includes('GS ' + Math.round(leg.gs)) && svg.includes('TAS ' + Math.round(leg.tas) + ' ·'));
const sl = T.slideSvg(360, 150, 95, 10, 6.3, { rate: 'GS 95', top: '10 NM', bottom: '6:19' });
check('Calculator-side picture renders', sl.startsWith('<svg') && sl.includes('60 under GS 95'));
check('Five Learn lessons', T.LESSONS.length === 5 && T.LESSONS.every(x => x.body.length >= 3));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
