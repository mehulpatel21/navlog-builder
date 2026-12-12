/* Build 0.5 acceptance tests: navlog PDF. Run: node test/export.test.js */
const P = require('../vendor/pdf-lib.min.js');
const X = require('../src/export.js');
const E = require('../src/engine.js');
const WMM = require('../src/wmm2025.js');
const wmm = E.makeWMM(WMM);
let pass = 0, fail = 0;
function check(name, ok, detail) { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }
const r3 = x => String(Math.round(((x % 360) + 360) % 360) % 360).padStart(3, '0');
const mk = (dep, dst, sp) => E.build({ dep, dest: dst, cruiseAlt: 4500, spacingNm: sp, hold: null, rpm: 2400, fobGal: 40, taxiGal: 1.1, depClockMin: 720, decimalYear: 2026.95, winds: () => ({ dir: 315, spd: 14, oat: -3 }), wmm });
const CDW = { id: 'KCDW', lat: 40.87523, lon: -74.28135, elev: 173 }, AVP = { id: 'KAVP', lat: 41.33848, lon: -75.72339, elev: 962 };
const PANC = { id: 'PANC', lat: 61.17432, lon: -149.99619, elev: 151 }, PAFA = { id: 'PAFA', lat: 64.8151, lon: -147.85614, elev: 439 };
const ctxFor = NL => ({ dep: { id: NL.legs[0].from, name: 'Departure field', elev: 100 }, dst: { id: NL.legs[NL.legs.length - 1].to, name: 'Destination field', elev: 200 }, depClock: 720, tz: 'EST', taxi: 1.1, names: l => l.to,
  totals: { dist: NL.totalNm.toFixed(1), ete: '1:00', fuel: NL.fuelUsed.toFixed(1) }, notes: ['Route note', '!! Weather warning', 'Terrain note', 'Fuel note → with arrow and −minus'] });

(async () => {
  /* 1. What goes in each box matches the navlog */
  const A = mk(CDW, AVP, 10), pa = X.pages(A, ctxFor(A));
  const row = pa[0].rows, ok1 = A.legs.every((l, i) => row[i].tc === r3(l.tc) && row[i].ch === r3(l.ch) && row[i].dist === l.distNm.toFixed(1) && row[i].fuelRem === l.fuelRem.toFixed(1) && row[i].gs === String(Math.round(l.gs)));
  check('Every box on the form matches the navlog (TC, CH, distance, GS, fuel)', ok1, A.legs.length + ' legs');
  check('First leg fuel used includes start, taxi and takeoff', row[0].used === (A.legs[0].legGal + 1.1).toFixed(1), row[0].used + ' gal');
  check('Checkpoint column starts with the departure airport', pa[0].cps[0].startsWith('KCDW') && pa[0].cps.length === A.legs.length + 1);
  check('A short route fits one page with totals on it', pa.length === 1 && pa[0].last);

  /* 2. Long routes continue on more pages */
  const B = mk(PANC, PAFA, 5), pb = X.pages(B, ctxFor(B));
  check('PANC to PAFA every 5 NM spreads over pages of 10 legs', pb.length === Math.ceil(B.legs.length / 10) && pb.every((p, i) => p.rows.length === (i < pb.length - 1 ? 10 : B.legs.length - 10 * (pb.length - 1))), `${B.legs.length} legs on ${pb.length} pages`);
  check('Each new page starts at the last checkpoint of the page before', pb.slice(1).every((p, i) => p.cps[0] === pb[i].cps[pb[i].cps.length - 1]));
  check('Totals only on the last page', pb.filter(p => p.last).length === 1 && pb[pb.length - 1].last);

  /* 3. Text the PDF fonts can print */
  check('Symbols are swapped for printable ones', X.clean('↑4500 → −3° · ok') === '4500 > -3° · ok');
  check('Long checkpoint names wrap to three lines', X.wrap('Checkpoint 30 NM · 12N Aeroflex-Andover Airport 0.9 NM L of course', 15, 3).split('\n').length === 3);

  /* 4. Real PDFs */
  const bytes = await X.build(P, A, ctxFor(A), {}), d = await P.PDFDocument.load(bytes), sz = d.getPage(0).getSize();
  check('Navlog PDF is a landscape page the size of the form', d.getPageCount() === 1 && Math.abs(sz.width - 841.86) < 0.1 && Math.abs(sz.height - 595.26) < 0.1, `${bytes.length} bytes`);
  const bl = await P.PDFDocument.load(await X.build(P, null, null, { blank: true }));
  check('Blank practice copy is one empty page', bl.getPageCount() === 1);
  const lb = await P.PDFDocument.load(await X.build(P, B, ctxFor(B), {}));
  check('Long route PDF has one page per 10 legs', lb.getPageCount() === pb.length, lb.getPageCount() + ' pages');

  /* 5. The pilot's own form: recognised, filled in place, fill-in boxes removed */
  const f = await P.PDFDocument.create(), pg = f.addPage([841.86, 595.26]), form = f.getForm();
  ['126', 'ATIS_2', 'NOTESRow', '199'].forEach((n, i) => form.createTextField(n).addToPage(pg, { x: 30 + i * 60, y: 30, width: 50, height: 14 }));
  const fb = await f.save();
  check('A form with the Century Air field names is recognised', (await X.checkForm(P, fb)).ok);
  check('Other PDFs are refused (our own layout, a portrait page, junk)', !(await X.checkForm(P, bytes)).ok && !(await X.checkForm(P, await (async () => { const z = await P.PDFDocument.create(); z.addPage([612, 792]); return z.save(); })())).ok && !(await X.checkForm(P, new Uint8Array([1, 2, 3]))).ok);
  const onf = await P.PDFDocument.load(await X.build(P, B, ctxFor(B), { formBytes: fb }));
  const noFields = !onf.catalog.get(P.PDFName.of('AcroForm')) && onf.getPages().every(p => { const a = p.node.lookup(P.PDFName.of('Annots')); return !a || a.size() === 0; });
  check('Filling the pilot\'s form keeps one copy of it per page and removes its empty boxes', onf.getPageCount() === pb.length && noFields, onf.getPageCount() + ' pages; AcroForm ' + !!onf.catalog.get(P.PDFName.of('AcroForm')) + '');

  /* 6. Build 1.1: airport information, altimeter and runway */
  const kcdw = [['04', '22', 30.1, 4552, 'ASP'], ['10', '28', 83.0, 3719, 'ASPH-G']];
  check('Runway into the wind: 310/12 at KCDW is runway 28', X.bestRunway(kcdw, 310, 12).id === '28');
  check('Runway into the wind: 040/10 is runway 04; calm picks the longest', X.bestRunway(kcdw, 40, 10).id === '04' && X.bestRunway(kcdw, null, 0).calm && ['04', '22'].includes(X.bestRunway(kcdw, null, 0).id));
  const drawn = [], fakePage = { drawText: (t, o) => drawn.push({ t, x: o.x, y: o.y }) }, font = { widthOfTextAtSize: (t, z) => t.length * z * 0.5 };
  const cx = Object.assign(ctxFor(A), { header: { sky: 'SCT035 (KTEB TAF)', wind: '310/12', alt: '29.92', rwy: 'Rwy 28 (wind)' } });
  cx.dep.freq = { ATIS: '135.5', GND: '121.9', TWR: '119.8', DEP: '119.2', CTAF: '119.8', UNIC: '122.95' }; cx.dst.freq = { ATIS: '111.6', TWR: '120.1', FSS: '122.2' };
  X.fill(fakePage, { rgb: () => 0 }, font, font, X.pages(A, cx)[0], cx);
  const inBox = (t, x0, y0, x1, y1) => drawn.some(d => d.t === t && d.x >= x0 && d.x <= x1 && d.y >= y0 && d.y <= y1);
  check('Departure frequencies land in their boxes (ATIS, Ground, Tower, Departure, UNICOM)', inBox('135.5', 790, 410, 823, 425) && inBox('121.9', 790, 393, 823, 408) && inBox('119.8', 790, 376, 823, 392) && inBox('119.2', 790, 359, 823, 375) && inBox('122.95', 790, 309, 823, 323));
  check('Destination frequencies land in their boxes (ATIS, Tower, FSS)', inBox('111.6', 789, 242, 823, 257) && inBox('120.1', 789, 210, 823, 225) && inBox('122.2', 789, 159, 823, 175));
  check('Header gets sky, wind, altimeter and runway', inBox('29.92', 489, 516, 553, 536) && inBox('Rwy 28 (wind)', 754, 516, 823, 536) && inBox('310/12', 754, 537, 823, 558) && drawn.some(d => d.t.startsWith('SCT035')));
  check('Offsets stay on one line in checkpoint names', X.wrap('Sparta · 2.3 NM R', 16, 3) === 'Sparta 2.3 NM R' || !/\n[LR]$/.test(X.wrap('Sparta · 2.3 NM R', 16, 3)));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
