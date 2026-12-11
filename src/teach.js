/* NavTeach: how to fill each navlog box by hand (metal E6B, plotter, sectional), practice problems
   and the pictures that go with them. Pure functions, no DOM. */
(function (root) {
  'use strict';
  var D2R = Math.PI / 180;
  function n360(a) { return ((a % 360) + 360) % 360; }
  function r3(x) { return String(Math.round(n360(x)) % 360).padStart(3, '0'); }
  function sg(x) { var v = Math.round(x); return v > 0 ? '+' + v : String(v); }
  function mmss(m) { var s = Math.round(m * 60), h = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(mm).padStart(2, '0') + ':' + ss : mm + ':' + ss; }
  function clk(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); }
  function ew(v) { return Math.abs(Math.round(v)) + '°' + (v >= 0 ? 'E' : 'W'); }

  /* Wind triangle, same formula as the engine */
  function triangle(tc, tas, wdir, wspd) {
    var wa = (wdir - tc) * D2R, x = wspd * Math.sin(wa) / tas;
    if (Math.abs(x) >= 1) return null;
    var wca = Math.asin(x) / D2R; return { wca: wca, gs: tas * Math.cos(wca * D2R) - wspd * Math.cos(wa) };
  }
  /* Where the wind dot sits on the E6B wind face, relative to the grommet (kt, + right / + up) */
  function windDot(tc, wdir, wspd) { var a = (wdir - tc) * D2R; return { x: wspd * Math.sin(a), y: wspd * Math.cos(a) }; }
  /* Rule-of-thumb check: max drift = wind x 60 / TAS, times the clock fraction of the wind angle */
  function mentalWca(tc, tas, wdir, wspd) {
    var ang = Math.abs(((wdir - tc + 540) % 360) - 180), off = ang > 90 ? 180 - ang : ang, frac = off >= 60 ? 1 : off / 60, side = Math.sin((wdir - tc) * D2R) >= 0 ? 1 : -1;
    var max = wspd * 60 / tas; return { max: max, frac: frac, wca: side * max * frac, angle: ang, off: off, tail: ang > 90 };
  }

  var FIELDS = ['TC', 'Dist', 'Alt', 'Wind', 'Temp', 'TAS', 'WCA', 'TH', 'VA', 'MH', 'DEV', 'CH', 'GS', 'ETE', 'ETA', 'Fuel', 'Fuel rem', 'VOR'];

  /* guide(field, leg, ctx) -> { title, answer, what, tools: [{ name, steps }], check, fig }
     ctx: { legIndex, depId, depClock (min), prevFuelRem, totalNm, prevEtaClock } */
  function guide(field, l, c) {
    c = c || {};
    var tc = r3(l.tc), wd = r3(l.windDir), ws = Math.round(l.windSpd), tas = Math.round(l.tas), wca = Math.round(l.wca), gs = Math.round(l.gs), d = l.distNm.toFixed(1);
    var vaW = l.varE < 0, gph = l.gph || (l.eteMin ? l.legGal / (l.eteMin / 60) : 0), g = {};
    switch (field) {
      case 'TC':
        g = { title: 'True course', answer: tc + '°', what: 'The direction of the course line measured from true north, where the line crosses a meridian.',
          tools: [{ name: 'Plotter and sectional', steps: ['Draw a straight line from ' + l.from + ' to ' + l.to + '.', 'Lay the plotter’s straight edge along the line, with the arrow pointing the way you fly.', 'Slide it until the small center hole sits on a meridian (a north–south line of longitude) near the middle of the leg.', 'Read the outer scale where the meridian crosses it: about ' + tc + '°. For courses within 30° of north or south, use a parallel of latitude and the inner scale instead.', 'Sanity check: ' + tc + '° points ' + compass(l.tc) + '. Does the line on the chart go that way?'] }],
          check: 'Course is measured at mid-leg because meridians converge; on a long leg the true course changes slightly along the line.' };
        break;
      case 'Dist':
        g = { title: 'Distance', answer: d + ' NM', what: 'Length of this leg in nautical miles.',
          tools: [{ name: 'Plotter', steps: ['Use the side of the plotter marked SECTIONAL, NAUT (1:500,000).', 'Put zero on ' + l.from + ' and read at ' + l.to + ': ' + d + ' NM.'] },
            { name: 'Dividers (or a strip of paper)', steps: ['Span the leg, then hold the span against the latitude scale on a meridian.', 'Each minute of latitude is 1 NM: ' + d + ' minutes = ' + d + ' NM.'] }],
          check: 'Leg distances must add up to the route total (' + (c.totalNm ? c.totalNm.toFixed(1) : '') + ' NM).' };
        break;
      case 'Alt':
        g = { title: 'Altitude', answer: l.altLabel + ' ft', what: l.climbs ? 'You are climbing on this leg; the box shows the altitude you climb to (↑).' : 'Your planned cruise altitude for this leg.',
          tools: [{ name: 'VFR altitude rule (above 3,000 ft AGL)', steps: ['Find the magnetic course: true course ' + tc + '° ' + (vaW ? '+ ' : '− ') + Math.abs(Math.round(l.varE)) + '° variation = ' + r3(l.tc - l.varE) + '° magnetic.', 'Magnetic course 000–179°: odd thousands + 500 (3,500, 5,500…). 180–359°: even thousands + 500 (4,500, 6,500…).'] },
            { name: 'Sectional', steps: ['Check the maximum elevation figures (big blue numbers) in each grid square along the line.', 'Check airspace: Class B shelves and Class C/D ceilings decide whether you hold low first.', 'Stay at least 500 ft below the cloud bases from the forecast.'] }] };
        break;
      case 'Wind': case 'Temp':
        g = { title: field === 'Wind' ? 'Wind' : 'Temperature', answer: field === 'Wind' ? wd + '° / ' + ws + ' kt' : sg(l.oat) + ' °C', what: 'Forecast wind (true direction it blows from) and temperature at your altitude, for where and when you fly this leg.',
          tools: [{ name: 'Winds aloft forecast', steps: ['Get the forecast for the nearest station or the model winds for the leg.', 'Interpolate between the two forecast altitudes around ' + Math.round(l.alt).toLocaleString() + ' ft.', 'Wind directions in a forecast are true; keep them true for the E6B.', 'Temperature drops about 2 °C per 1,000 ft if you only have a surface value.'] }] };
        break;
      case 'TAS':
        g = { title: 'True airspeed', answer: tas + ' kt', what: l.climbs ? 'Climb speed from the POH, corrected for altitude and temperature.' : 'Cruise speed from the POH cruise table at your RPM and temperature.',
          tools: [{ name: 'POH Section 5', steps: l.climbs ? ['Climb at the POH best-rate speed (about 74–76 KIAS).', 'Average the climb altitude and convert to TAS on the E6B (next card).'] : ['Open the cruise performance table for ' + Math.round(l.alt).toLocaleString() + ' ft.', 'Pick your RPM row; read KTAS in the column closest to the temperature (standard, 20° colder or warmer).', 'Interpolate between rows and columns: ' + tas + ' kt.'] },
            { name: 'E6B calculator side', steps: ['In the airspeed window, set pressure altitude (' + Math.round(l.alt).toLocaleString() + ') over the temperature (' + sg(l.oat) + ' °C).', 'Find your calibrated airspeed on the inner scale; read TAS above it on the outer scale.'] }] };
        break;
      case 'WCA': case 'GS':
        var md = mentalWca(l.tc, l.tas, l.windDir, l.windSpd);
        g = { title: field === 'WCA' ? 'Wind correction angle' : 'Groundspeed', answer: field === 'WCA' ? sg(wca) + '°' : gs + ' kt', what: field === 'WCA' ? 'How many degrees you turn into the wind to stay on the course line. Right is +, left is −.' : 'Speed over the ground with this wind.',
          tools: [{ name: 'E6B wind side (wind dot)', steps: ['Turn the compass rose so the wind direction ' + wd + '° is under the TRUE INDEX.', 'Slide the grid so the grommet (center hole) is on a convenient arc, e.g. 100.', 'Mark a dot ' + ws + ' kt straight up from the grommet. This is the wind dot.', 'Turn the rose so your true course ' + tc + '° is under the TRUE INDEX.', 'Slide the grid until the wind dot sits on the ' + tas + ' kt arc (your TAS).', 'Count the drift lines from the centerline to the dot: ' + Math.abs(wca) + '° ' + (wca >= 0 ? 'right, so +' : 'left, so −') + Math.abs(wca) + '°.', 'Read groundspeed under the grommet: ' + gs + ' kt.'] },
            { name: 'In your head (check)', steps: ['Max drift = wind × 60 ÷ TAS = ' + ws + ' × 60 ÷ ' + tas + ' ≈ ' + Math.round(md.max) + '°.', 'The wind is ' + Math.round(md.off) + '° off your ' + (md.tail ? 'tail' : 'nose') + ', so use ' + (md.frac >= 1 ? 'all' : Math.round(md.frac * 60) + '/60') + ' of it: about ' + sg(md.wca) + '°.'] }],
          fig: 'wind' };
        break;
      case 'TH':
        g = { title: 'True heading', answer: r3(l.th) + '°', what: 'Course corrected for wind.', tools: [{ name: 'Arithmetic', steps: ['TH = TC ± WCA', tc + '° ' + (wca >= 0 ? '+ ' : '− ') + Math.abs(wca) + '° = ' + r3(l.th) + '°'] }] };
        break;
      case 'VA':
        g = { title: 'Magnetic variation', answer: sg(l.va) + '° (' + ew(l.varE) + ')', what: 'The angle between true and magnetic north here.',
          tools: [{ name: 'Sectional', steps: ['Find the dashed magenta isogonic line nearest the leg; it reads ' + ew(l.varE) + '.', 'East is least, west is best: subtract east, add west.', 'So the box gets ' + sg(l.va) + '°.'] }] };
        break;
      case 'MH':
        g = { title: 'Magnetic heading', answer: r3(l.mh) + '°', what: 'Heading referenced to magnetic north.', tools: [{ name: 'Arithmetic', steps: ['MH = TH ' + (vaW ? '+ west' : '− east') + ' variation', r3(l.th) + '° ' + (l.va >= 0 ? '+ ' : '− ') + Math.abs(Math.round(l.va)) + '° = ' + r3(l.mh) + '°'] }] };
        break;
      case 'DEV':
        g = { title: 'Compass deviation', answer: sg(l.dev) + '°', what: 'Error of this airplane’s compass on this heading.', tools: [{ name: 'Compass card in the airplane', steps: ['Find the card next to the compass: "For" headings with "Steer" headings under them.', 'Use the two columns either side of ' + r3(l.mh) + '° and interpolate.', 'Deviation = Steer − For. Here: ' + sg(l.dev) + '°.'] }] };
        break;
      case 'CH':
        g = { title: 'Compass heading', answer: r3(l.ch) + '°', what: 'The number you hold on the compass. This is the big one on your kneeboard.', tools: [{ name: 'Arithmetic', steps: ['CH = MH ± deviation', r3(l.mh) + '° ' + (l.dev >= 0 ? '+ ' : '− ') + Math.abs(Math.round(l.dev)) + '° = ' + r3(l.ch) + '°', 'Memory aid for the whole chain: True Virgins Make Dull Companions (TC, ±WCA → TH, ±VA → MH, ±DEV → CH).'] }] };
        break;
      case 'ETE':
        g = { title: 'Time en route', answer: mmss(l.eteMin), what: 'How long this leg takes at your groundspeed.',
          tools: [{ name: 'E6B calculator side', steps: ['Put the rate arrow (60) on the inner scale under ' + gs + ' on the outer scale.', 'Find ' + d + ' on the outer scale (distance).', 'Read the time under it on the inner scale: ' + mmss(l.eteMin) + ' (minutes:seconds).'] },
            { name: 'In your head (check)', steps: ['Miles per minute = ' + gs + ' ÷ 60 = ' + (l.gs / 60).toFixed(2) + '.', d + ' ÷ ' + (l.gs / 60).toFixed(2) + ' ≈ ' + (l.distNm / (l.gs / 60)).toFixed(1) + ' min.'] }],
          check: l.climbs ? 'On a climb leg the time comes from the POH climb table and the climb groundspeed, so it can differ a little from distance ÷ GS.' : '', fig: 'time' };
        break;
      case 'ETA':
        g = { title: 'Estimated time of arrival', answer: clk(l.etaClock), what: 'Clock time you expect to cross this checkpoint.', tools: [{ name: 'Arithmetic', steps: ['ETA = previous ETA + this leg’s ETE.', (c.prevEtaClock != null ? clk(c.prevEtaClock) : 'Departure') + ' + ' + mmss(l.eteMin) + ' = ' + clk(l.etaClock) + '.', 'In flight, write the actual time (ATA) when you pass it and update the rest.'] }] };
        break;
      case 'Fuel':
        g = { title: 'Fuel for the leg', answer: l.legGal.toFixed(1) + ' gal', what: 'Fuel burned on this leg.',
          tools: [{ name: 'E6B calculator side', steps: l.climbs ? ['Climb fuel comes from the POH time-fuel-distance table: difference between the two altitudes, +10% per 10 °C above standard.'] : ['Put the rate arrow (60) under the fuel flow ' + gph.toFixed(1) + ' gal/h on the outer scale.', 'Find the leg time ' + (l.eteMin).toFixed(1) + ' min on the inner scale.', 'Read fuel above it on the outer scale: ' + l.legGal.toFixed(1) + ' gal.'] }], fig: l.climbs ? null : 'fuel' };
        break;
      case 'Fuel rem':
        g = { title: 'Fuel remaining', answer: l.fuelRem.toFixed(1) + ' gal', what: 'Usable fuel left at this checkpoint.', tools: [{ name: 'Arithmetic', steps: ['Previous fuel remaining − fuel for this leg.', (c.prevFuelRem != null ? c.prevFuelRem.toFixed(1) : '?') + ' − ' + l.legGal.toFixed(1) + ' = ' + l.fuelRem.toFixed(1) + ' gal.', 'Before the first leg, subtract start, taxi and takeoff fuel from usable fuel.'] }] };
        break;
      case 'VOR':
        g = { title: 'VOR cross-check', answer: l.vor ? l.vor.id + ' ' + l.vor.freq.toFixed(2) + ' R-' + r3(l.vor.radial) : 'none within 40 NM', what: 'A radial from a nearby VOR that passes through this checkpoint, to confirm your position.',
          tools: [{ name: 'Sectional and plotter', steps: l.vor ? ['Find ' + l.vor.name + ' (' + l.vor.id + ') on the sectional; frequency ' + l.vor.freq.toFixed(2) + ' in its box.', 'Draw a line from the VOR center through the checkpoint; read it on the VOR’s compass rose: radial ' + r3(l.vor.radial) + '.', 'In flight: tune and identify (Morse code), set the OBS to ' + r3(l.vor.radial) + ' with a FROM flag. When the needle centers, you are on that line.'] : ['No VOR within 40 NM of this checkpoint. Use pilotage.'] }],
          check: 'VOR roses use the station’s own magnetic variation, which can differ from today’s by a degree or two.' };
        break;
      default: return null;
    }
    g.field = field; return g;
  }
  function compass(a) { return ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(n360(a) / 45) % 8]; }

  /* ---------- Practice ---------- */
  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; }
  function problem(seed) {
    var r = rng(seed), tc = Math.floor(r() * 360), tas = 95 + Math.floor(r() * 21), wdir = Math.round(r() * 35) * 10, wspd = 5 + Math.floor(r() * 26);
    var varE = Math.round((r() * 34 - 20)), dev = Math.floor(r() * 5) - 2, dist = 8 + Math.floor(r() * 23), gph = +(6.5 + r() * 2).toFixed(1);
    var t = triangle(tc, tas, wdir, wspd), th = n360(tc + t.wca), mh = n360(th - varE), ch = n360(mh + dev), ete = dist / t.gs * 60;
    return { seed: seed, given: { tc: tc, tas: tas, wdir: wdir, wspd: wspd, varE: varE, dev: dev, dist: dist, gph: gph },
      answer: { wca: t.wca, th: th, mh: mh, ch: ch, gs: t.gs, ete: ete, fuel: ete / 60 * gph } };
  }
  var TOL = { wca: 2, th: 2, mh: 2, ch: 2, gs: 2, ete: 0.5, fuel: 0.2 };
  function angDiff(a, b) { return Math.abs(((a - b + 540) % 360) - 180); }
  function parseMin(s) { s = String(s == null ? '' : s).trim(); if (!s) return NaN; if (s.indexOf(':') >= 0) { var p = s.split(':'); return (+p[0]) + (+p[1]) / 60; } return +s; }
  /* check(problem, field, input) -> { ok, off, tol } */
  function check(pb, f, input) {
    var want = pb.answer[f], v = f === 'ete' ? parseMin(input) : parseFloat(input);
    if (!isFinite(v)) return { ok: false, empty: true };
    var off = (f === 'th' || f === 'mh' || f === 'ch') ? angDiff(v, want) : Math.abs(v - want);
    var tol = f === 'ete' ? Math.max(TOL.ete, want * 0.03) : TOL[f];
    return { ok: off <= tol + 1e-9, off: off, tol: tol };
  }

  /* ---------- Pictures (SVG strings sized W x H) ---------- */
  function windFaceSvg(W, H, l) {
    var tas = l.tas, gs = l.gs, dot = windDot(l.tc, l.windDir, l.windSpd), lo = Math.floor((Math.min(gs, tas) - 15) / 10) * 10, hi = Math.ceil((Math.max(gs, tas) + 15) / 10) * 10;
    var k = (H - 46) / (hi - lo), cx = W / 2, cy = H - 30 + lo * k; /* convergence point far below */
    var P = function (s, a) { return [cx + s * k * Math.sin(a * D2R), cy - s * k * Math.cos(a * D2R)]; };
    var span = Math.max(15, Math.ceil((Math.abs(l.wca) + 6) / 5) * 5), out = [];
    for (var s = lo; s <= hi; s += 10) {
      var pts = []; for (var a = -span; a <= span; a += 1) pts.push(P(s, a).map(function (v) { return v.toFixed(1); }).join(','));
      out.push('<polyline points="' + pts.join(' ') + '" fill="none" stroke="#9AA6B8" stroke-width="1"/>');
      var lb = P(s, -span); out.push('<text x="' + (lb[0] - 4).toFixed(1) + '" y="' + (lb[1] + 4).toFixed(1) + '" text-anchor="end" class="t">' + s + '</text>');
    }
    for (var b = -span; b <= span; b += 5) { var p1 = P(lo, b), p2 = P(hi, b); out.push('<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '" stroke="' + (b ? '#9AA6B8' : '#14233C') + '" stroke-width="' + (b ? 1 : 2) + '"/>'); if (b && b % 10 === 0 && Math.abs(b) < span) { var pt = P(hi, b); out.push('<text x="' + pt[0].toFixed(1) + '" y="' + (pt[1] - 5).toFixed(1) + '" text-anchor="middle" class="t">' + Math.abs(b) + '</text>'); } }
    var g = P(gs, 0), dp = P(tas, l.wca);
    out.push('<line x1="' + g[0].toFixed(1) + '" y1="' + g[1].toFixed(1) + '" x2="' + dp[0].toFixed(1) + '" y2="' + dp[1].toFixed(1) + '" stroke="#1B5AA6" stroke-width="2.5" stroke-dasharray="5 4"/>');
    out.push('<circle cx="' + g[0].toFixed(1) + '" cy="' + g[1].toFixed(1) + '" r="7" fill="#fff" stroke="#14233C" stroke-width="2.5"/>');
    out.push('<circle cx="' + dp[0].toFixed(1) + '" cy="' + dp[1].toFixed(1) + '" r="6" fill="#A3216F"/>');
    out.push('<text x="' + (g[0] + 12).toFixed(1) + '" y="' + (g[1] + 18).toFixed(1) + '" class="b">grommet: GS ' + Math.round(gs) + '</text>');
    var lab = 'TAS ' + Math.round(tas) + ' · ' + sg(l.wca) + '°', right = dp[0] + 10 + lab.length * 7 < W - 6;
    out.push('<text x="' + (dp[0] + (right ? 10 : -10)).toFixed(1) + '" y="' + (dp[1] - 8).toFixed(1) + '" text-anchor="' + (right ? 'start' : 'end') + '" class="b m">' + lab + '</text>');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="E6B wind side: grommet at groundspeed ' + Math.round(gs) + ', wind dot on the ' + Math.round(tas) + ' knot arc, ' + sg(l.wca) + ' degrees">' + out.join('') + '</svg>';
  }
  /* Calculator side: rate arrow (60) under `rate` on the outer scale; `top` on outer over `bottom` on inner */
  function slideSvg(W, H, rate, top, bottom, labels) {
    var lg = function (v) { return Math.log10(v) % 1 + (Math.log10(v) % 1 < 0 ? 1 : 0); };
    var shift = lg(rate) - lg(60), span = W - 40, X = function (f) { return 20 + ((f % 1) + 1) % 1 * span; }, out = [];
    var mid = H / 2, ticks = [10, 11, 12, 13, 14, 15, 16, 18, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90];
    out.push('<rect x="10" y="' + (mid - 44) + '" width="' + (W - 20) + '" height="44" rx="6" fill="#F4F6FA" stroke="#14233C"/><rect x="10" y="' + mid + '" width="' + (W - 20) + '" height="44" rx="6" fill="#fff" stroke="#14233C"/>');
    ticks.forEach(function (t) { var x = X(lg(t)); out.push('<line x1="' + x.toFixed(1) + '" y1="' + (mid - 10) + '" x2="' + x.toFixed(1) + '" y2="' + mid + '" stroke="#14233C"/><text x="' + x.toFixed(1) + '" y="' + (mid - 16) + '" text-anchor="middle" class="t">' + t + '</text>'); var xi = X(lg(t) + shift); out.push('<line x1="' + xi.toFixed(1) + '" y1="' + mid + '" x2="' + xi.toFixed(1) + '" y2="' + (mid + 10) + '" stroke="#14233C"/><text x="' + xi.toFixed(1) + '" y="' + (mid + 24) + '" text-anchor="middle" class="t">' + t + '</text>'); });
    var xr = X(lg(rate)), xt = X(lg(top));
    out.push('<path d="M' + xr.toFixed(1) + ' ' + (mid + 2) + ' l-7 14 h14 z" fill="#A3216F"/><text x="' + xr.toFixed(1) + '" y="' + (mid + 40) + '" text-anchor="middle" class="b m">60 under ' + labels.rate + '</text>');
    out.push('<line x1="' + xt.toFixed(1) + '" y1="' + (mid - 44) + '" x2="' + xt.toFixed(1) + '" y2="' + (mid + 44) + '" stroke="#1B5AA6" stroke-width="3"/>');
    out.push('<text x="' + Math.min(W - 12, Math.max(12, xt)).toFixed(1) + '" y="' + (mid - 50) + '" text-anchor="' + (xt > W - 90 ? 'end' : xt < 90 ? 'start' : 'middle') + '" class="b">' + labels.top + ' over ' + labels.bottom + '</text>');
    out.push('<text x="14" y="' + (mid - 30) + '" class="t" style="font-weight:600">outer</text><text x="14" y="' + (mid + 38) + '" class="t" style="font-weight:600">inner</text>');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="E6B calculator side: rate arrow under ' + labels.rate + ', ' + labels.top + ' over ' + labels.bottom + '">' + out.join('') + '</svg>';
  }

  var LESSONS = [
    { id: 'course', title: 'Course and distance', time: '4 min', body: ['Draw the line from airport to airport on the sectional. True course is measured at the middle of the line against a meridian, using the plotter’s protractor.', 'Distance comes from the plotter’s 1:500,000 nautical scale, or from dividers against the latitude scale: one minute of latitude is one nautical mile.', 'Put a checkpoint every 10 NM or so on things you can see: towns, lakes, highways crossing railroads, airports, towers.'] },
    { id: 'wind', title: 'The wind triangle', time: '6 min', body: ['Your heading and airspeed, plus the wind, give your track and groundspeed. Point slightly into the wind to stay on the line.', 'On the metal E6B wind side: wind direction under the TRUE INDEX, mark the wind dot above the grommet, turn true course under the index, slide the dot onto your TAS arc, read the angle and the groundspeed.', 'Quick check: max drift = wind × 60 ÷ TAS. A wind 30° off the nose gives half of that, 45° gives three quarters, 60° or more gives all of it.'] },
    { id: 'heading', title: 'True to compass heading', time: '4 min', body: ['True Virgins Make Dull Companions: True heading, ± Variation = Magnetic heading, ± Deviation = Compass heading.', 'Variation is printed on the sectional as dashed magenta isogonic lines. East is least, west is best: subtract east, add west.', 'Deviation is on the card beside your compass and is different for every airplane.'] },
    { id: 'tsd', title: 'Time, speed, distance, fuel', time: '5 min', body: ['On the E6B calculator side the rate arrow (60) goes under the speed on the outer scale. Distance on the outer scale sits over time on the inner scale.', 'Fuel works the same way: rate arrow under gallons per hour, time on the inner scale, gallons above it.', 'Write actual times as you pass each checkpoint; if you are late, groundspeed is lower than planned and every ETA and fuel figure moves.'] },
    { id: 'alt', title: 'Picking an altitude', time: '4 min', body: ['Above 3,000 ft AGL: magnetic course 0–179° flies odd thousands + 500, 180–359° even thousands + 500.', 'Stay 500 ft below clouds, 1,000 ft above, 2,000 ft horizontally in most controlled airspace below 10,000 ft.', 'Clear terrain and towers using the sectional’s maximum elevation figures, and check Class B shelves above you on the way out.'] }
  ];

  var api = { FIELDS: FIELDS, guide: guide, triangle: triangle, windDot: windDot, mentalWca: mentalWca, problem: problem, check: check, TOL: TOL, parseMin: parseMin, windFaceSvg: windFaceSvg, slideSvg: slideSvg, LESSONS: LESSONS, mmss: mmss };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NavTeach = api;
})(this);
