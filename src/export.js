/* NavExport: navlog PDF in the Century Air form's layout (landscape, 10 legs per page).
   Draws its own unbranded form, or fills the pilot's own copy of the form chosen on their device.
   Needs pdf-lib (PDFLib) passed in. Layout coordinates are PDF points from the bottom-left. */
(function (root) {
  'use strict';
  var PAGE = [841.86, 595.26], LEGS_PER_PAGE = 10;
  var ROWS = [[394, 423], [361, 390], [327, 356], [295, 323], [261, 290], [229, 258], [196, 225], [162, 191], [129, 158], [95, 124]];
  var CP = [[422, 411, 484, 440], [422, 378, 484, 406], [423, 344, 484, 373], [423, 310, 485, 339], [423, 277, 484, 306], [423, 244, 484, 273], [422, 211, 484, 240], [422, 178, 484, 207], [422, 144, 484, 172], [422, 111, 484, 139], [422, 78, 484, 107]];
  var VOR = [[427, 441], [409, 425], [392, 408], [376, 391], [359, 374], [342, 357], [326, 340], [309, 323], [292, 307], [275, 290], [258, 273], [242, 257], [226, 240], [210, 225], [193, 209], [177, 192], [159, 176], [144, 158], [127, 142], [111, 126], [94, 109], [77, 93]];
  var APT = { dep: { name: [754, 427, 823, 443], elev: [790, 292, 823, 308] }, dst: { name: [755, 260, 823, 274], elev: [789, 127, 823, 143] }, logTime: [755, 93, 823, 110] };
  /* Airport information value boxes, top to bottom: ATIS, Ground, Tower, Departure, CTAF, FSS, UNICOM (Field Elev is APT.*.elev) */
  var FREQ_KEYS = ['ATIS', 'GND', 'TWR', 'DEP', 'CTAF', 'FSS', 'UNIC'];
  var FREQ_DEP = [[790, 410, 823, 425], [790, 393, 823, 408], [790, 376, 823, 392], [790, 359, 823, 375], [790, 342, 823, 357], [790, 326, 823, 341], [790, 309, 823, 323]];
  var FREQ_DST = [[789, 242, 823, 257], [789, 225, 823, 241], [789, 210, 823, 225], [789, 194, 823, 209], [789, 177, 823, 191], [789, 159, 823, 175], [789, 144, 823, 158]];
  var HEAD = { atis: [489, 537, 553, 558], sky: [622, 537, 687, 558], wind: [754, 537, 823, 558], alt: [489, 516, 553, 536], appr: [622, 516, 687, 536], rwy: [754, 516, 823, 536] };
  var NOTES = [[54, 59, 823, 75], [24, 44, 823, 59], [24, 28, 823, 42], [24, 13, 823, 26]];
  var TOT = { dist: [588, 77, 619, 92], ete: [655, 78, 686, 93], fuel: [722, 78, 753, 93] };

  function r3(x) { return String(Math.round(((x % 360) + 360) % 360) % 360).padStart(3, '0'); }
  function sg(x) { var v = Math.round(x); return v > 0 ? '+' + v : String(v); }
  function mmss(m) { var s = Math.round(m * 60), h = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(mm).padStart(2, '0') + ':' + ss : mm + ':' + ss; }
  function clk(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); }
  /* Standard PDF fonts only cover Latin-1: swap the few symbols the app uses */
  function clean(s) {
    return String(s == null ? '' : s).replace(/↑/g, '').replace(/[→⟶]/g, '>').replace(/[−–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
  }
  function shortApt(n) { return String(n || '').replace(/\bInternational\b/g, 'Intl').replace(/\bRegional\b/g, 'Rgnl').replace(/\bMunicipal\b/g, 'Muni').replace(/\s+Airport$/, ''); }
  /* Runway end most into the wind (true headings, true wind); calm or no wind: the longest runway */
  function bestRunway(rwys, wdir, wspd) {
    if (!rwys || !rwys.length) return null;
    var ends = [];
    rwys.forEach(function (r) { ends.push({ id: r[0], hdg: r[2], len: r[3] }); ends.push({ id: r[1], hdg: (r[2] + 180) % 360, len: r[3] }); });
    if (wdir == null || !wspd) { var L = ends.reduce(function (a, b) { return b.len > a.len ? b : a; }); return { id: L.id, head: 0, cross: 0, calm: true }; }
    var best = null;
    ends.forEach(function (e) {
      var a = (wdir - e.hdg) * Math.PI / 180, head = wspd * Math.cos(a), cross = Math.abs(wspd * Math.sin(a));
      if (!best || head > best.head + 0.5 || (Math.abs(head - best.head) <= 0.5 && e.len > best.len)) best = { id: e.id, head: head, cross: cross, len: e.len };
    });
    return { id: best.id, head: Math.round(best.head), cross: Math.round(best.cross) };
  }
  function wrap(text, maxChars, maxLines) {
    /* keep '2.3 NM R' together and drop the separator dot at a line break */
    var words = clean(text).replace(/ · /g, ' ').replace(/(\d+(?:\.\d)?) NM ([LR])\b/g, '$1\u00a0NM\u00a0$2').split(/ +/), lines = [], cur = '';
    words.forEach(function (w) { if (!w) return; if ((cur + ' ' + w).trim().length <= maxChars) cur = (cur + ' ' + w).trim(); else { if (cur) lines.push(cur); cur = w; } });
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, '..'); }
    return lines.join('\n');
  }

  /* Everything that goes on the form, page by page. ctx: { dep:{id,name,elev}, dst:{id,name,elev}, depClock, fob, taxi, names(leg)->string, date, notes:[4], header:{sky,wind} } */
  function pages(NL, ctx) {
    var out = [], legs = NL.legs;
    for (var p = 0; p * LEGS_PER_PAGE < Math.max(1, legs.length); p++) {
      var slice = legs.slice(p * LEGS_PER_PAGE, (p + 1) * LEGS_PER_PAGE), first = p * LEGS_PER_PAGE;
      var cps = [first === 0 ? ctx.dep.id + ' ' + ctx.dep.name : ctx.names(legs[first - 1])].concat(slice.map(ctx.names));
      var vors = [first === 0 ? null : legs[first - 1].vor].concat(slice.map(function (l) { return l.vor; }));
      out.push({
        n: p + 1, of: Math.ceil(Math.max(1, legs.length) / LEGS_PER_PAGE),
        rows: slice.map(function (l, k) {
          var climbAlt = l.climbs ? 'climb\n' + Math.round(l.alt) : String(Math.round(l.alt));
          return { tc: r3(l.tc), alt: climbAlt, wdir: r3(l.windDir), wvel: String(Math.round(l.windSpd)), temp: sg(l.oat) + '°C', tas: String(Math.round(l.tas)),
            wca: sg(l.wca), th: r3(l.th), va: sg(l.va), mh: r3(l.mh), dev: sg(l.dev), ch: r3(l.ch),
            dist: l.distNm.toFixed(1), rem: l.remNm.toFixed(1), gs: String(Math.round(l.gs)), ete: mmss(l.eteMin), eta: clk(l.etaClock),
            used: (l.legGal + (first + k === 0 ? (+ctx.taxi || 0) : 0)).toFixed(1), fuelRem: l.fuelRem.toFixed(1) };
        }),
        cps: cps.map(function (c) { return wrap(c, 16, 3); }),
        vors: vors.map(function (v) { return v ? { id: v.id, freq: v.freq.toFixed(2) } : null; }),
        last: p === Math.ceil(legs.length / LEGS_PER_PAGE) - 1
      });
    }
    return out;
  }

  function fitText(page, font, text, rect, size, color, align) {
    text = clean(text); if (!text) return;
    var x0 = rect[0], y0 = Math.min(rect[1], rect[3]), x1 = rect[2], y1 = Math.max(rect[1], rect[3]), lines = text.split('\n'), s = size;
    var widest = function (z) { return Math.max.apply(null, lines.map(function (l) { return font.widthOfTextAtSize(l, z); })); };
    while (s > 3.5 && (widest(s) > x1 - x0 - 2 || lines.length * s * 1.08 > y1 - y0)) s -= 0.25;
    var h = lines.length * s * 1.08, ytop = (y0 + y1) / 2 + h / 2 - s * 0.85;
    lines.forEach(function (l, i) {
      var w = font.widthOfTextAtSize(l, s), x = align === 'l' ? x0 + 1.5 : (x0 + x1) / 2 - w / 2;
      page.drawText(l, { x: x, y: ytop - i * s * 1.08, size: s, font: font, color: color });
    });
  }

  /* The blank form: our own drawing of the same layout */
  function drawBlank(page, P, f, fb, title) {
    var ink = P.rgb(0.08, 0.14, 0.24), grey = P.rgb(0.92, 0.92, 0.92), L = function (x0, y0, x1, y1, w) { page.drawLine({ start: { x: x0, y: y0 }, end: { x: x1, y: y1 }, thickness: w || 0.6, color: ink }); };
    var box = function (x0, y0, x1, y1, fill) { page.drawRectangle({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, borderColor: ink, borderWidth: 0.6, color: fill || undefined }); };
    var lab = function (t, x0, y0, x1, y1, z, bold) { fitText(page, bold ? fb : f, t, [x0, y0, x1, y1], z || 6.5, ink); };
    box(23, 10, 826, 560); L(23, 10, 826, 10, 1.6); L(23, 560, 826, 560, 1.6); L(23, 10, 23, 560, 1.6); L(826, 10, 826, 560, 1.6);
    /* title and header */
    lab(title || 'NAVIGATION LOG', 30, 520, 415, 556, 20, true);
    [[422, 489, 'ATIS CODE'], [553, 622, 'SKY CONDITIONS'], [687, 754, 'WIND']].forEach(function (c) { box(c[0], 537, c[1], 560, grey); lab(c[2], c[0], 537, c[1], 560, 6, true); });
    [[422, 489, 'ALTIMETER'], [553, 622, 'APPROACH'], [687, 754, 'RUNWAY']].forEach(function (c) { box(c[0], 515, c[1], 537, grey); lab(c[2], c[0], 515, c[1], 537, 6, true); });
    [[489, 553], [622, 687], [754, 826]].forEach(function (c) { box(c[0], 537, c[1], 560); box(c[0], 515, c[1], 537); });
    box(23, 497, 422, 515, grey); lab('PREFLIGHT', 23, 497, 120, 515, 7.5, true); box(422, 497, 826, 515, grey); lab('EN ROUTE', 422, 497, 520, 515, 7.5, true);
    /* column heads */
    var top = 497, mid = 470, bot = 442;
    [[23, 75, 'TC'], [75, 128, 'ALT'], [215, 255, 'TAS'], [376, 418, 'CH'], [524, 554, 'ALT'], [554, 586, 'CH']].forEach(function (c) { box(c[0], bot, c[1], top); lab(c[2], c[0], bot, c[1], top, 8, true); });
    box(128, mid, 172, top); lab('WIND DIR', 128, mid, 172, top, 6, true); box(172, mid, 215, top); lab('WIND VEL', 172, mid, 215, top, 6, true); box(128, bot, 215, mid); lab('TEMPERATURE', 128, bot, 215, mid, 6, true);
    [[255, 297, 'TC', '-L/+R  WCA'], [297, 336, 'TH', '-E/+W  VA'], [336, 376, 'MH', '-/+  DEV']].forEach(function (c) { box(c[0], mid, c[1], top); lab(c[2], c[0], mid, c[1], top, 8, true); box(c[0], bot, c[1], mid); lab(c[3], c[0], bot, c[1], mid, 5.5, true); });
    box(418, bot, 486, top); lab('CHECK\nPOINTS', 418, bot, 486, top, 8, true);
    box(486, 479, 524, top); lab('VOR', 486, 479, 524, top, 6, true); box(486, 461, 524, 479); lab('IDENT', 486, 461, 524, 479, 6, true); box(486, bot, 524, 461); lab('FREQ', 486, bot, 524, 461, 6, true);
    [[586, 619, 'DIS LEG', 'REM'], [619, 653, 'GS EST', 'ACT'], [653, 686, 'ETE', 'ATE'], [686, 720, 'ETA', 'ATA'], [720, 754, 'FUEL USED', 'FUEL REM']].forEach(function (c) { box(c[0], mid, c[1], top); lab(c[2], c[0], mid, c[1], top, 7, true); box(c[0], bot, c[1], mid); lab(c[3], c[0], bot, c[1], mid, 7, true); });
    box(754, 470, 826, top); lab('AIRPORT\nINFORMATION', 754, 470, 826, top, 7.5, true); box(754, 442, 826, 470, grey); lab('DEPARTURE', 754, 442, 826, 470, 6.5, true);
    /* leg rows */
    ROWS.forEach(function (r) {
      var y0 = r[0] - 2, y1 = r[1] + 2, ym = (r[0] + r[1]) / 2;
      [[23, 75], [75, 128], [215, 255], [376, 418], [524, 554], [554, 586]].forEach(function (c) { box(c[0], y0, c[1], y1); });
      [[128, 172], [172, 215]].forEach(function (c) { box(c[0], ym, c[1], y1); }); box(128, y0, 215, ym);
      [[255, 297], [297, 336], [336, 376], [586, 619], [619, 653], [653, 686], [686, 720], [720, 754]].forEach(function (c) { box(c[0], ym, c[1], y1); box(c[0], y0, c[1], ym); });
    });
    CP.forEach(function (c) { box(418, c[1] - 1, 486, c[3] + 1); });
    VOR.forEach(function (v) { box(486, v[0], 524, v[1]); });
    /* airport information blocks */
    var labsD = ['ATIS', 'Ground', 'Tower', 'Departure', 'CTAF', 'FSS', 'UNICOM', 'Field Elev'], yD = [410, 393, 376, 359, 342, 326, 309, 292], yA = [242, 225, 210, 194, 177, 159, 144, 127];
    box(754, 425, 826, 442);
    labsD.forEach(function (t, i) { box(754, yD[i], 790, yD[i] + 16); lab(t, 754, yD[i], 790, yD[i] + 16, 5.5, true); box(790, yD[i], 826, yD[i] + 16); });
    box(754, 275, 826, 292, grey); lab('DESTINATION', 754, 275, 826, 292, 6.5, true); box(754, 258, 826, 275);
    labsD.forEach(function (t, i) { box(754, yA[i], 790, yA[i] + 16); lab(t, 754, yA[i], 790, yA[i] + 16, 5.5, true); box(790, yA[i], 826, yA[i] + 16); });
    box(754, 110, 826, 127, grey); lab('LOG TIME', 754, 110, 826, 127, 6.5, true); box(754, 77, 826, 110);
    /* totals and notes */
    box(23, 77, 418, 93, grey); box(524, 77, 586, 93); lab('TOTALS', 524, 77, 586, 93, 7, true);
    [[586, 619], [619, 653], [653, 686], [686, 720], [720, 754]].forEach(function (c) { box(c[0], 77, c[1], 93); });
    box(23, 59, 826, 77); lab('NOTES:', 24, 60, 54, 76, 6.5, true); [[44, 59], [28, 44], [10, 28]].forEach(function (y) { box(23, y[0], 826, y[1]); });
  }

  /* Values onto either form */
  function fill(page, P, f, fb, pg, ctx) {
    var ink = P.rgb(0, 0, 0.55), red = P.rgb(0.75, 0, 0), put = function (t, rect, z, bold, align, col) { fitText(page, bold ? fb : f, t, rect, z, col || ink, align); };
    pg.rows.forEach(function (r, k) {
      var y0 = ROWS[k][0], y1 = ROWS[k][1], ym = (y0 + y1) / 2;
      put(r.tc, [24, y0, 73, y1], 8, true); put(r.alt, [77, y0, 126, y1], 7.5);
      put(r.wdir, [130, y1 - 13.5, 172, y1], 7); put(r.wvel, [173, y1 - 13.5, 215, y1], 7); put(r.temp, [130, y0, 215, y1 - 15], 7);
      put(r.tas, [222, y0, 252, y1], 7.5);
      put(r.tc, [259, ym, 295, y1], 7); put(r.wca, [259, y0, 295, ym], 7); put(r.th, [298, ym, 335, y1], 7); put(r.va, [298, y0, 335, ym], 7);
      put(r.mh, [337, ym, 374, y1], 7); put(r.dev, [337, y0, 374, ym], 7); put(r.ch, [381, y0, 412, y1], 8, true);
      put(r.alt, [528, y0, 552, y1], 6.5); put(r.ch, [556, y0, 584, y1], 7.5, true);
      put(r.dist, [588, ym, 619, y1], 7); put(r.rem, [588, y0, 619, ym], 7); put(r.gs, [621, ym, 652, y1], 7);
      put(r.ete, [655, ym, 685, y1], 7); put(r.eta, [688, ym, 719, y1], 7); put(r.used, [722, ym, 752, y1], 7); put(r.fuelRem, [722, y0, 752, ym], 7);
    });
    pg.cps.forEach(function (c, k) { put(c, CP[k], 6, false, 'l'); var v = pg.vors[k]; if (v) { put(v.id, [488, VOR[2 * k][0], 519, VOR[2 * k][1]], 6); put(v.freq, [488, VOR[2 * k + 1][0], 519, VOR[2 * k + 1][1]], 6); } });
    put(ctx.dep.id + ' ' + shortApt(ctx.dep.name), APT.dep.name, 6.5, true); put(String(ctx.dep.elev), APT.dep.elev, 6.5);
    put(ctx.dst.id + ' ' + shortApt(ctx.dst.name), APT.dst.name, 6.5, true); put(String(ctx.dst.elev), APT.dst.elev, 6.5);
    FREQ_KEYS.forEach(function (k, i) {
      if (ctx.dep.freq && ctx.dep.freq[k]) put(ctx.dep.freq[k], FREQ_DEP[i], 6.2);
      if (ctx.dst.freq && ctx.dst.freq[k]) put(ctx.dst.freq[k], FREQ_DST[i], 6.2);
    });
    if (ctx.header) { put(ctx.header.alt, HEAD.alt, 6.5); put(ctx.header.rwy, HEAD.rwy, 6.2); }
    put('T/O ' + clk(ctx.depClock) + (ctx.tz ? ' ' + ctx.tz : ''), APT.logTime, 6);
    if (ctx.header) { put(ctx.header.sky, HEAD.sky, 6); put(ctx.header.wind, HEAD.wind, 6.5); }
    if (pg.last) { put(ctx.totals.dist, TOT.dist, 7, true); put(ctx.totals.ete, TOT.ete, 7, true); put(ctx.totals.fuel, TOT.fuel, 7, true); }
    (ctx.notes || []).slice(0, 4).forEach(function (t, i) { var r = NOTES[i].slice(); if (i === 0) r[0] = 56; put(t, r, 6.2, false, 'l', /^!!/.test(t) ? red : ink); });
    if (pg.of > 1) put('Page ' + pg.n + ' of ' + pg.of, [340, 545, 415, 558], 7, true);
  }

  /* opts: { formBytes (the pilot's own form PDF), blank (true for an empty practice copy), title } */
  async function build(P, NL, ctx, opts) {
    opts = opts || {};
    var doc, tmpl = null;
    if (opts.formBytes) {
      /* draw straight onto the pilot's own form; extra pages are copies of its first page */
      doc = await P.PDFDocument.load(opts.formBytes);
      while (doc.getPageCount() > 1) doc.removePage(1);
      /* drop the empty fill-in boxes (flattening this form breaks it in some PDF readers) */
      doc.getPage(0).node.delete(P.PDFName.of('Annots')); doc.catalog.delete(P.PDFName.of('AcroForm'));
    } else doc = await P.PDFDocument.create();
    var f = await doc.embedFont(P.StandardFonts.Helvetica), fb = await doc.embedFont(P.StandardFonts.HelveticaBold);
    var list = opts.blank || !NL ? [null] : pages(NL, ctx);
    if (opts.formBytes && list.length > 1) { var cps = await doc.copyPages(doc, Array(list.length - 1).fill(0)); cps.forEach(function (c) { doc.addPage(c); }); }
    for (var i = 0; i < list.length; i++) {
      var page;
      if (opts.formBytes) page = doc.getPage(i);
      else { page = doc.addPage(PAGE); drawBlank(page, P, f, fb, opts.title); }
      if (list[i]) fill(page, P, f, fb, list[i], ctx);
    }
    doc.setTitle(opts.blank ? 'Blank navigation log' : 'Navigation log ' + ctx.dep.id + ' to ' + ctx.dst.id);
    doc.setProducer('Navlog Builder'); doc.setCreator('Navlog Builder');
    return await doc.save({ useObjectStreams: false });
  }
  /* Does a chosen PDF look like the Century Air form? (landscape letter-ish page with its field names) */
  async function checkForm(P, bytes) {
    try {
      var d = await P.PDFDocument.load(bytes), pg = d.getPage(0), s = pg.getSize(), names = d.getForm().getFields().map(function (x) { return x.getName(); });
      var sizeOk = Math.abs(s.width - PAGE[0]) < 2 && Math.abs(s.height - PAGE[1]) < 2, fieldsOk = ['126', 'ATIS_2', 'NOTESRow', '199'].every(function (n) { return names.indexOf(n) >= 0; });
      return { ok: sizeOk && fieldsOk, sizeOk: sizeOk, fieldsOk: fieldsOk };
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  }

  var api = { fill: fill, bestRunway: bestRunway, shortApt: shortApt, FREQ_KEYS: FREQ_KEYS, PAGE: PAGE, ROWS: ROWS, CP: CP, VOR: VOR, LEGS_PER_PAGE: LEGS_PER_PAGE, pages: pages, build: build, checkForm: checkForm, clean: clean, wrap: wrap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NavExport = api;
})(this);
