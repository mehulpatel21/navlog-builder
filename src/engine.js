/* Navlog Builder engine. Pure functions, no DOM. Shared by the app and the test harness. */
(function (root) {
  'use strict';
  var D2R = Math.PI / 180, R2D = 180 / Math.PI, NM = 1852;

  /* ---------- Geodesy: Vincenty on WGS-84 ---------- */
  var A = 6378137, F = 1 / 298.257223563, B = A * (1 - F);
  function inverse(lat1, lon1, lat2, lon2) {
    var L = (lon2 - lon1) * D2R, U1 = Math.atan((1 - F) * Math.tan(lat1 * D2R)), U2 = Math.atan((1 - F) * Math.tan(lat2 * D2R));
    var sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2), lam = L, it = 0, sL, cL, sS, cS, sig, sA, c2A, c2m, C, lp;
    do {
      sL = Math.sin(lam); cL = Math.cos(lam);
      sS = Math.sqrt((cU2 * sL) * (cU2 * sL) + (cU1 * sU2 - sU1 * cU2 * cL) * (cU1 * sU2 - sU1 * cU2 * cL));
      if (sS === 0) return { nm: 0, az1: 0, az2: 0 };
      cS = sU1 * sU2 + cU1 * cU2 * cL; sig = Math.atan2(sS, cS);
      sA = cU1 * cU2 * sL / sS; c2A = 1 - sA * sA;
      c2m = c2A ? cS - 2 * sU1 * sU2 / c2A : 0;
      C = F / 16 * c2A * (4 + F * (4 - 3 * c2A));
      lp = lam;
      lam = L + (1 - C) * F * sA * (sig + C * sS * (c2m + C * cS * (-1 + 2 * c2m * c2m)));
    } while (Math.abs(lam - lp) > 1e-12 && ++it < 200);
    var u2 = c2A * (A * A - B * B) / (B * B), AA = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), BB = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
    var dS = BB * sS * (c2m + BB / 4 * (cS * (-1 + 2 * c2m * c2m) - BB / 6 * c2m * (-3 + 4 * sS * sS) * (-3 + 4 * c2m * c2m)));
    var s = B * AA * (sig - dS);
    var a1 = Math.atan2(cU2 * sL, cU1 * sU2 - sU1 * cU2 * cL) * R2D, a2 = Math.atan2(cU1 * sL, -sU1 * cU2 + cU1 * sU2 * cL) * R2D;
    return { nm: s / NM, az1: (a1 + 360) % 360, az2: (a2 + 360) % 360 };
  }
  function direct(lat, lon, az, distNm) {
    var a1 = az * D2R, s = distNm * NM, sa1 = Math.sin(a1), ca1 = Math.cos(a1);
    var tU1 = (1 - F) * Math.tan(lat * D2R), cU1 = 1 / Math.sqrt(1 + tU1 * tU1), sU1 = tU1 * cU1;
    var s1 = Math.atan2(tU1, ca1), sA = cU1 * sa1, c2A = 1 - sA * sA, u2 = c2A * (A * A - B * B) / (B * B);
    var AA = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), BB = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
    var sig = s / (B * AA), sp, it = 0, c2m, sS, cS, dS;
    do {
      c2m = Math.cos(2 * s1 + sig); sS = Math.sin(sig); cS = Math.cos(sig);
      dS = BB * sS * (c2m + BB / 4 * (cS * (-1 + 2 * c2m * c2m) - BB / 6 * c2m * (-3 + 4 * sS * sS) * (-3 + 4 * c2m * c2m)));
      sp = sig; sig = s / (B * AA) + dS;
    } while (Math.abs(sig - sp) > 1e-12 && ++it < 200);
    var x = sU1 * sS - cU1 * cS * ca1;
    var lat2 = Math.atan2(sU1 * cS + cU1 * sS * ca1, (1 - F) * Math.sqrt(sA * sA + x * x));
    var lam = Math.atan2(sS * sa1, cU1 * cS - sU1 * sS * ca1), C = F / 16 * c2A * (4 + F * (4 - 3 * c2A));
    var L = lam - (1 - C) * F * sA * (sig + C * sS * (c2m + C * cS * (-1 + 2 * c2m * c2m)));
    return { lat: lat2 * R2D, lon: ((lon + L * R2D + 540) % 360) - 180 };
  }

  /* ---------- Magnetic variation: World Magnetic Model (port of NOAA geomag) ---------- */
  function makeWMM(model) {
    var N = 12, S = N + 1, c = [], cd = [], k = [], snorm = new Array(S * S).fill(0), fn = [], fm = [];
    for (var i = 0; i < S; i++) { c.push(new Array(S).fill(0)); cd.push(new Array(S).fill(0)); k.push(new Array(S).fill(0)); }
    model.cof.forEach(function (r) {
      var n = r[0], m = r[1];
      c[m][n] = r[2]; cd[m][n] = r[4];
      if (m !== 0) { c[n][m - 1] = r[3]; cd[n][m - 1] = r[5]; }
    });
    snorm[0] = 1; fm[0] = 0;
    for (var n = 1; n <= N; n++) {
      snorm[n] = snorm[n - 1] * (2 * n - 1) / n;
      var j = 2;
      for (var m = 0; m <= n; m++) {
        k[m][n] = ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3));
        if (m > 0) {
          var fl = (n - m + 1) * j / (n + m);
          snorm[n + m * S] = snorm[n + (m - 1) * S] * Math.sqrt(fl);
          j = 1;
          c[n][m - 1] = snorm[n + m * S] * c[n][m - 1];
          cd[n][m - 1] = snorm[n + m * S] * cd[n][m - 1];
        }
        c[m][n] = snorm[n + m * S] * c[m][n];
        cd[m][n] = snorm[n + m * S] * cd[m][n];
      }
      fn[n] = n + 1; fm[n] = n;
    }
    k[1][1] = 0;
    return function declination(glat, glon, altKm, year) {
      var p = snorm.slice(), dp = [], tc = [], sp = new Array(S).fill(0), cp = new Array(S).fill(0), pp = new Array(S).fill(0);
      for (var i2 = 0; i2 < S; i2++) { dp.push(new Array(S).fill(0)); tc.push(new Array(S).fill(0)); }
      cp[0] = pp[0] = 1;
      var a = 6378.137, b = 6356.7523142, re = 6371.2, a2 = a * a, b2 = b * b, c2 = a2 - b2, a4 = a2 * a2, b4 = b2 * b2, c4 = a4 - b4;
      var dt = year - model.epoch, rlon = glon * D2R, rlat = glat * D2R;
      var srlon = Math.sin(rlon), srlat = Math.sin(rlat), crlon = Math.cos(rlon), crlat = Math.cos(rlat), srlat2 = srlat * srlat, crlat2 = crlat * crlat;
      sp[1] = srlon; cp[1] = crlon;
      var q = Math.sqrt(a2 - c2 * srlat2), q1 = altKm * q, q2 = ((q1 + a2) / (q1 + b2)) * ((q1 + a2) / (q1 + b2));
      var ct = srlat / Math.sqrt(q2 * crlat2 + srlat2), st = Math.sqrt(1 - ct * ct);
      var r = Math.sqrt(altKm * altKm + 2 * q1 + (a4 - c4 * srlat2) / (q * q)), d = Math.sqrt(a2 * crlat2 + b2 * srlat2);
      var ca = (altKm + d) / r, sa = c2 * crlat * srlat / (r * d);
      for (var m2 = 2; m2 <= N; m2++) { sp[m2] = sp[1] * cp[m2 - 1] + cp[1] * sp[m2 - 1]; cp[m2] = cp[1] * cp[m2 - 1] - sp[1] * sp[m2 - 1]; }
      var aor = re / r, ar = aor * aor, br = 0, bt = 0, bp = 0, bpp = 0;
      for (var n2 = 1; n2 <= N; n2++) {
        ar = ar * aor;
        for (var m3 = 0; m3 <= n2; m3++) {
          if (n2 === m3) {
            p[n2 + m3 * S] = st * p[n2 - 1 + (m3 - 1) * S];
            dp[m3][n2] = st * dp[m3 - 1][n2 - 1] + ct * p[n2 - 1 + (m3 - 1) * S];
          } else if (n2 === 1 && m3 === 0) {
            p[n2 + m3 * S] = ct * p[n2 - 1 + m3 * S];
            dp[m3][n2] = ct * dp[m3][n2 - 1] - st * p[n2 - 1 + m3 * S];
          } else if (n2 > 1 && n2 !== m3) {
            if (m3 > n2 - 2) { p[n2 - 2 + m3 * S] = 0; dp[m3][n2 - 2] = 0; }
            p[n2 + m3 * S] = ct * p[n2 - 1 + m3 * S] - k[m3][n2] * p[n2 - 2 + m3 * S];
            dp[m3][n2] = ct * dp[m3][n2 - 1] - st * p[n2 - 1 + m3 * S] - k[m3][n2] * dp[m3][n2 - 2];
          }
          tc[m3][n2] = c[m3][n2] + dt * cd[m3][n2];
          if (m3 !== 0) tc[n2][m3 - 1] = c[n2][m3 - 1] + dt * cd[n2][m3 - 1];
          var par = ar * p[n2 + m3 * S], t1, t2;
          if (m3 === 0) { t1 = tc[m3][n2] * cp[m3]; t2 = tc[m3][n2] * sp[m3]; }
          else { t1 = tc[m3][n2] * cp[m3] + tc[n2][m3 - 1] * sp[m3]; t2 = tc[m3][n2] * sp[m3] - tc[n2][m3 - 1] * cp[m3]; }
          bt = bt - ar * t1 * dp[m3][n2];
          bp += fm[m3] * t2 * par;
          br += fn[n2] * t1 * par;
          if (st === 0 && m3 === 1) {
            pp[n2] = n2 === 1 ? pp[n2 - 1] : ct * pp[n2 - 1] - k[m3][n2] * pp[n2 - 2];
            bpp += fm[m3] * t2 * ar * pp[n2];
          }
        }
      }
      bp = st === 0 ? bpp : bp / st;
      var bx = -bt * ca - br * sa, by = bp;
      return Math.atan2(by, bx) * R2D; /* +East */
    };
  }

  /* ---------- Atmosphere ---------- */
  function isaTemp(altFt) { return 15 - 1.98 * altFt / 1000; }
  function tasFromCas(cas, altFt, oatC) {
    var pr = Math.pow(1 - 6.8756e-6 * altFt, 5.2559), tr = (oatC + 273.15) / 288.15;
    return cas / Math.sqrt(pr / tr);
  }
  function lerp(x, x0, x1, y0, y1) { return x1 === x0 ? y0 : y0 + (y1 - y0) * (x - x0) / (x1 - x0); }

  /* ---------- Aircraft: Cessna 172P POH, Section 5 (30 May 1980) ---------- */
  var C172P = {
    model: 'Cessna 172P', usableGal: 40, totalGal: 43, taxiGal: 1.1,
    /* Time, fuel and distance to climb, max rate, 2400 lb, std temp: [press alt, KIAS, min, gal, nm] */
    climb: [[0, 76, 0, 0, 0], [1000, 76, 1, 0.3, 2], [2000, 75, 3, 0.6, 4], [3000, 75, 5, 1.0, 6], [4000, 74, 7, 1.4, 9], [5000, 74, 9, 1.7, 11],
      [6000, 73, 11, 2.2, 14], [7000, 72, 14, 2.6, 18], [8000, 72, 17, 3.1, 22], [9000, 71, 20, 3.6, 26], [10000, 71, 24, 4.2, 32], [11000, 70, 29, 4.9, 38], [12000, 70, 35, 5.8, 47]],
    /* Cruise performance, 2400 lb, recommended lean: alt -> rpm -> [KTAS,GPH at ISA-20, ISA, ISA+20] */
    cruise: {
      2000: { 2500: [null, null, 114, 8.5, 114, 8.1], 2400: [110, 8.1, 109, 7.7, 108, 7.3], 2300: [104, 7.3, 103, 6.9, 102, 6.6], 2200: [99, 6.6, 97, 6.3, 96, 6.1], 2100: [92, 6.0, 91, 5.8, 89, 5.7] },
      4000: { 2550: [null, null, 117, 8.5, 116, 8.1], 2500: [115, 8.6, 114, 8.1, 113, 7.7], 2400: [109, 7.8, 108, 7.3, 107, 7.0], 2300: [104, 7.0, 102, 6.6, 101, 6.4], 2200: [98, 6.3, 96, 6.1, 94, 5.9], 2100: [91, 5.8, 89, 5.7, 88, 5.5] },
      6000: { 2600: [null, null, 119, 8.6, 118, 8.1], 2500: [114, 8.2, 113, 7.8, 112, 7.4], 2400: [108, 7.4, 107, 7.0, 106, 6.7], 2300: [103, 6.7, 101, 6.4, 99, 6.2], 2200: [96, 6.1, 95, 5.9, 92, 5.8], 2100: [90, 5.7, 88, 5.5, 86, 5.5] },
      8000: { 2650: [null, null, 121, 8.6, 120, 8.1], 2600: [119, 8.7, 118, 8.2, 117, 7.8], 2500: [113, 7.8, 112, 7.4, 111, 7.1], 2400: [108, 7.1, 106, 6.7, 104, 6.5], 2300: [101, 6.4, 100, 6.2, 97, 6.0], 2200: [95, 6.0, 93, 5.8, 91, 5.7] },
      10000: { 2600: [118, 8.3, 117, 7.8, 115, 7.4], 2500: [112, 7.5, 111, 7.1, 109, 6.8], 2400: [106, 6.8, 105, 6.5, 102, 6.3], 2300: [100, 6.3, 98, 6.0, 96, 5.9], 2200: [93, 5.8, 91, 5.7, 89, 5.6] },
      12000: { 2550: [114, 7.5, 112, 7.1, 111, 6.9], 2500: [111, 7.2, 109, 6.8, 107, 6.6], 2400: [105, 6.6, 103, 6.3, 100, 6.1], 2300: [98, 6.1, 96, 5.9, 94, 5.8] }
    }
  };

  function climbAt(ac, alt) {
    var t = ac.climb, a = Math.max(0, Math.min(12000, alt));
    for (var i = 0; i < t.length - 1; i++) if (a <= t[i + 1][0]) {
      var r0 = t[i], r1 = t[i + 1];
      return { kias: lerp(a, r0[0], r1[0], r0[1], r1[1]), min: lerp(a, r0[0], r1[0], r0[2], r1[2]), gal: lerp(a, r0[0], r1[0], r0[3], r1[3]), nm: lerp(a, r0[0], r1[0], r0[4], r1[4]) };
    }
    var l = t[t.length - 1]; return { kias: l[1], min: l[2], gal: l[3], nm: l[4] };
  }
  /* Climb from alt0 to alt1 (pressure alt). POH: +10% time/fuel/dist per 10 °C above standard. */
  function climbSegment(ac, alt0, alt1, isaDev) {
    var c0 = climbAt(ac, alt0), c1 = climbAt(ac, alt1), f = 1 + Math.max(0, isaDev) / 100;
    return { min: (c1.min - c0.min) * f, gal: (c1.gal - c0.gal) * f, kias: (c0.kias + c1.kias) / 2 };
  }
  function cruiseRow(ac, alt, rpm) {
    var r = ac.cruise[alt] && ac.cruise[alt][rpm]; return r || null;
  }
  function cruiseAt(ac, alt, rpm, isaDev) {
    var alts = Object.keys(ac.cruise).map(Number).sort(function (a, b) { return a - b; });
    var a = Math.max(alts[0], Math.min(alts[alts.length - 1], alt)), lo = alts[0], hi = alts[alts.length - 1];
    for (var i = 0; i < alts.length - 1; i++) if (a >= alts[i] && a <= alts[i + 1]) { lo = alts[i]; hi = alts[i + 1]; break; }
    function atAlt(al) {
      var r = cruiseRow(ac, al, rpm); if (!r) return null;
      var d = Math.max(-20, Math.min(20, isaDev)), k = d <= 0 ? 0 : 2, j = d <= 0 ? 2 : 4, x0 = d <= 0 ? -20 : 0, x1 = d <= 0 ? 0 : 20;
      if (r[k] === null || r[j] === null) return r[2] === null ? null : { ktas: r[2], gph: r[3] };
      return { ktas: lerp(d, x0, x1, r[k], r[j]), gph: lerp(d, x0, x1, r[k + 1], r[j + 1]) };
    }
    var p0 = atAlt(lo), p1 = atAlt(hi);
    if (!p0 || !p1) return null;
    return { ktas: lerp(a, lo, hi, p0.ktas, p1.ktas), gph: lerp(a, lo, hi, p0.gph, p1.gph), clamped: alt < alts[0] || alt > alts[alts.length - 1] };
  }

  /* ---------- Wind triangle ---------- */
  function windTriangle(tc, tas, wdir, wspd) {
    var wa = (wdir - tc) * D2R, x = wspd * Math.sin(wa) / tas;
    if (Math.abs(x) >= 1) return null;
    var wca = Math.asin(x) * R2D, gs = tas * Math.cos(wca * D2R) - wspd * Math.cos(wa);
    return { wca: wca, gs: gs };
  }
  function norm360(a) { return ((a % 360) + 360) % 360; }

  /* ---------- Navlog builder ----------
     p = { dep:{id,lat,lon,elev}, dest:{id,lat,lon,elev}, cruiseAlt, spacingNm, minLastLegNm,
           hold:{alt,untilNm}|null, rpm, ac, fobGal, taxiGal, reserveMin, depClockMin, decimalYear,
           winds: function(lat,lon,altFt,clockMin) -> {dir,spd,oat},
           deviation: function(mh) -> dev (deg, + adds), descentFpm, patternAgl } */
  /* ---------- Route made of geodesic segments (dep, via..., dest) ---------- */
  function makeRoute(nodes) {
    var segs = [], tot = 0;
    for (var i = 1; i < nodes.length; i++) {
      var a = nodes[i - 1], b = nodes[i], v = inverse(a.lat, a.lon, b.lat, b.lon);
      if (v.nm < 1e-6) continue;
      segs.push({ a: a, b: b, az: v.az1, az2: v.az2, nm: v.nm, d0: tot }); tot += v.nm;
    }
    function segAt(d) { for (var k = 0; k < segs.length; k++) if (d <= segs[k].d0 + segs[k].nm + 1e-9) return segs[k]; return segs[segs.length - 1]; }
    function at(d) { var g = segAt(d), q = direct(g.a.lat, g.a.lon, g.az, Math.max(0, d - g.d0)); return { lat: q.lat, lon: q.lon, seg: g }; }
    /* Closest point on the route to (lat,lon): along-track d, cross-track NM (+ right of course) */
    function project(lat, lon) {
      var best = null;
      segs.forEach(function (g) {
        var lo = 0, hi = g.nm, gr = 0.6180339887, f = function (x) { var q = direct(g.a.lat, g.a.lon, g.az, x); return inverse(q.lat, q.lon, lat, lon).nm; };
        var x1 = hi - gr * (hi - lo), x2 = lo + gr * (hi - lo), f1 = f(x1), f2 = f(x2);
        for (var it = 0; it < 60 && hi - lo > 1e-5; it++) {
          if (f1 < f2) { hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = f(x1); }
          else { lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = f(x2); }
        }
        var x = (lo + hi) / 2, dist = f(x);
        if (!best || dist < best.abs - 1e-9) {
          var q = direct(g.a.lat, g.a.lon, g.az, x), crs = x < g.nm - 0.01 ? inverse(q.lat, q.lon, g.b.lat, g.b.lon).az1 : g.az2;
          var brg = dist > 1e-6 ? inverse(q.lat, q.lon, lat, lon).az1 : crs, rel = norm360(brg - crs);
          best = { d: g.d0 + x, abs: dist, xtk: rel < 180 ? dist : -dist, lat: q.lat, lon: q.lon };
        }
      });
      return best;
    }
    return { segs: segs, total: tot, at: at, project: project };
  }

  function build(p) {
    var ac = p.ac || C172P, wmm = p.wmm, out = { legs: [], warnings: [] };
    var nodes = [{ name: p.dep.id, lat: p.dep.lat, lon: p.dep.lon }].concat((p.via || []).map(function (v) { return { name: v.name, lat: v.lat, lon: v.lon, via: true }; }), [{ name: p.dest.id, lat: p.dest.lat, lon: p.dest.lon }]);
    var R = makeRoute(nodes), total = R.total;
    out.totalNm = total; out.tcStart = R.segs[0].az; out.route = R;
    var pts = [{ name: p.dep.id, d: 0, lat: p.dep.lat, lon: p.dep.lon }], sp = p.spacingNm || 10, minLast = p.minLastLegNm == null ? 3 : p.minLastLegNm;
    /* p.autoCps: [{d}] chosen by the app (e.g. moved onto landmarks); otherwise every spacingNm */
    var autoD = [];
    if (p.autoCps && p.autoCps.length) p.autoCps.forEach(function (c) { if (c.d > 0 && c.d < total - 0.5) autoD.push(c.d); });
    else for (var dd = sp; dd < total - minLast + 1e-9; dd += sp) autoD.push(dd);
    var usedNames = {};
    autoD.sort(function (a, b) { return a - b; }).forEach(function (d) {
      var nm = 'CP' + Math.round(d); while (usedNames[nm]) nm += "'"; usedNames[nm] = 1;
      var q = R.at(d); pts.push({ name: nm, d: d, lat: q.lat, lon: q.lon, auto: true });
    });
    R.segs.slice(1).forEach(function (g) {
      /* a turn point replaces any auto checkpoint within 2 NM of it */
      pts = pts.filter(function (c) { return !(Math.abs(c.d - g.d0) < 2 && /^CP\d+'*$/.test(c.name)); });
      pts.push({ name: g.a.name, d: g.d0, lat: g.a.lat, lon: g.a.lon, custom: true, turn: true });
    });
    (p.extraPoints || []).forEach(function (e) { if (e.d > 0 && e.d < total) { var q2 = R.at(e.d); pts.push({ name: e.name, d: e.d, lat: q2.lat, lon: q2.lon, custom: true, note: e.note }); } });
    pts.sort(function (a, b) { return a.d - b.d; });
    pts.push({ name: p.dest.id, d: total, lat: p.dest.lat, lon: p.dest.lon });
    out.points = pts;

    /* Vertical profile as phases */
    var cr = p.cruiseAlt, phases = [], a0 = p.dep.elev || 0;
    function isaDevAt(alt, lat, lon, t) { var w = p.winds(lat, lon, alt, t); return w.oat - isaTemp(alt); }
    if (p.hold && p.hold.alt > a0 && p.hold.alt < cr) {
      phases.push({ t: 'climb', from: a0, to: p.hold.alt }); phases.push({ t: 'level', alt: p.hold.alt, until: p.hold.untilNm }); a0 = p.hold.alt;
    }
    phases.push({ t: 'climb', from: a0, to: cr }); phases.push({ t: 'cruise', alt: cr });
    out.profile = [{ d: 0, alt: p.dep.elev || 0 }];
    var ph = 0, climbLeft = null, clock = p.depClockMin || 0, fuelUsed = p.taxiGal == null ? ac.taxiGal : p.taxiGal, warnCruise = false;

    for (var i = 1; i < pts.length; i++) {
      var A0 = pts[i - 1], A1 = pts[i], li = inverse(A0.lat, A0.lon, A1.lat, A1.lon), tc = li.az1;
      var mid = direct(A0.lat, A0.lon, li.az1, li.nm / 2), varE = wmm(mid.lat, mid.lon, 0, p.decimalYear || 2026.95);
      var pos = A0.d, legMin = 0, legGal = 0, show = null, climbed = false, startClock = clock;
      while (pos < A1.d - 1e-9 && ph < phases.length) {
        var P = phases[ph], segEnd, w, tas, tri, gph;
        if (P.t === 'climb') {
          var mAlt = (P.from + P.to) / 2;
          if (!climbLeft) { var dev0 = isaDevAt(mAlt, mid.lat, mid.lon, clock); var cs = climbSegment(ac, P.from, P.to, dev0); climbLeft = { min: cs.min, gal: cs.gal, kias: cs.kias }; }
          w = p.winds(mid.lat, mid.lon, mAlt, clock + legMin);
          tas = tasFromCas(climbLeft.kias, mAlt, w.oat);
          tri = windTriangle(tc, tas, w.dir, w.spd); if (!tri) { out.warnings.push('Wind exceeds airspeed on a climb leg.'); return out; }
          var can = tri.gs * climbLeft.min / 60;
          climbed = true;
          if (pos + can <= A1.d + 1e-9) { legMin += climbLeft.min; legGal += climbLeft.gal; pos += can; climbLeft = null; ph++; out.profile.push({ d: pos, alt: P.to, toc: P.to === cr }); }
          else { var fr = (A1.d - pos) / can; legMin += climbLeft.min * fr; legGal += climbLeft.gal * fr; climbLeft.min *= 1 - fr; climbLeft.gal *= 1 - fr; pos = A1.d; }
          if (!show) show = { alt: P.to, w: w, tas: tas, tri: tri, climb: true };
          continue;
        }
        segEnd = P.t === 'level' ? Math.min(P.until, A1.d) : A1.d;
        if (P.t === 'level' && P.until <= pos + 1e-9) { ph++; continue; }
        var segMid = (pos + segEnd) / 2, sq = R.at(segMid);
        w = p.winds(sq.lat, sq.lon, P.alt, clock + legMin);
        var perf = cruiseAt(ac, P.alt, p.rpm || 2400, w.oat - isaTemp(P.alt));
        if (!perf) { out.warnings.push('No POH cruise data for ' + (p.rpm || 2400) + ' RPM at ' + P.alt + ' ft.'); return out; }
        if (perf.clamped) warnCruise = true;
        tas = perf.ktas; gph = perf.gph;
        tri = windTriangle(tc, tas, w.dir, w.spd); if (!tri) { out.warnings.push('Wind exceeds airspeed.'); return out; }
        var dist = segEnd - pos; legMin += dist / tri.gs * 60; legGal += dist / tri.gs * gph; pos = segEnd;
        show = { alt: P.alt, w: w, tas: tas, tri: tri, gph: gph };
        if (P.t === 'level' && segEnd >= P.until - 1e-9) { ph++; out.profile.push({ d: pos, alt: P.alt }); }
      }
      clock = startClock + legMin; fuelUsed += legGal;
      var th = tc + show.tri.wca, mh = norm360(th - varE), dev = p.deviation ? p.deviation(mh) : 0;
      out.legs.push({
        from: A0.name, to: A1.name, custom: !!A1.custom, auto: !!A1.auto, turn: !!A1.turn, note: A1.note, distNm: li.nm, remNm: total - A1.d, tc: tc, alt: show.alt, altLabel: climbed ? (show.climb ? '↑' : '') + Math.round(show.alt) : String(Math.round(show.alt)),
        climbs: climbed, windDir: show.w.dir, windSpd: show.w.spd, oat: show.w.oat, tas: show.tas, wca: show.tri.wca, th: norm360(th),
        varE: varE, va: -varE, mh: mh, dev: dev, ch: norm360(mh + dev), gs: li.nm / legMin * 60, eteMin: legMin, etaClock: clock,
        legGal: legGal, gph: show.gph || null, fuelUsed: fuelUsed, fuelRem: (p.fobGal == null ? ac.usableGal : p.fobGal) - fuelUsed, lat: A1.lat, lon: A1.lon
      });
    }
    var last = out.legs[out.legs.length - 1];
    out.eteMin = clock - (p.depClockMin || 0); out.fuelUsed = fuelUsed; out.fuelRem = last ? last.fuelRem : null;
    /* Hemispheric rule (above 3,000 ft AGL): MC 0-179 odd thousands +500, 180-359 even +500 */
    var thou = Math.floor(cr / 1000), plus5 = Math.abs(cr - thou * 1000 - 500) < 1;
    out.altitudeRule = null; out.segRules = [];
    R.segs.forEach(function (g, k) {
      var mc = norm360(g.az - wmm(g.a.lat, g.a.lon, 0, p.decimalYear || 2026.95)), wantOdd = mc < 180;
      var r = { mc: mc, ok: plus5 && (thou % 2 === 1) === wantOdd, need: wantOdd ? 'odd thousands + 500' : 'even thousands + 500', from: g.a.name, to: g.b.name };
      out.segRules.push(r); if (!out.altitudeRule || (out.altitudeRule.ok && !r.ok)) out.altitudeRule = r;
      if (!r.ok) out.warnings.push('Cruise altitude ' + cr + ' ft does not match the VFR rule for magnetic course ' + Math.round(mc) + '°' + (R.segs.length > 1 ? ' (' + g.a.name + ' to ' + g.b.name + ')' : '') + ' (' + r.need + ', above 3,000 ft AGL).');
    });
    /* Top of descent */
    var tpa = (p.dest.elev || 0) + (p.patternAgl || 1000), fpm = p.descentFpm || 500;
    out.tod = { tpa: tpa, nmBefore: last ? Math.max(0, (cr - tpa) / fpm * last.gs / 60) : 0 };
    out.profile.push({ d: Math.max(0, total - out.tod.nmBefore), alt: cr, tod: true }); out.profile.push({ d: total, alt: tpa });
    /* Reserve */
    var gphCr = (cruiseAt(ac, cr, p.rpm || 2400, 0) || { gph: 7.5 }).gph, resGal = gphCr * (p.reserveMin || 30) / 60;
    out.reserve = { gal: resGal, ok: out.fuelRem >= resGal };
    if (!out.reserve.ok) out.warnings.push('Fuel at landing is below your ' + (p.reserveMin || 30) + '-minute reserve.');
    if (warnCruise) out.warnings.push('Cruise altitude is outside the POH table (2,000 to 12,000 ft); nearest row used.');
    return out;
  }

  var api = { inverse: inverse, direct: direct, makeWMM: makeWMM, isaTemp: isaTemp, tasFromCas: tasFromCas, climbAt: climbAt, climbSegment: climbSegment, cruiseAt: cruiseAt, windTriangle: windTriangle, build: build, makeRoute: makeRoute, C172P: C172P, norm360: norm360 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NavEngine = api;
})(this);
