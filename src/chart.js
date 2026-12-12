/* NavChart: landmarks, VOR cross-checks and terrain along a route. Pure functions, no DOM. */
(function (root) {
  'use strict';
  var D2R = Math.PI / 180, R_NM = 3440.065;
  function hav(lat1, lon1, lat2, lon2) {
    var a = Math.sin((lat2 - lat1) * D2R / 2), b = Math.sin((lon2 - lon1) * D2R / 2);
    return 2 * R_NM * Math.asin(Math.sqrt(a * a + Math.cos(lat1 * D2R) * Math.cos(lat2 * D2R) * b * b));
  }
  /* Nearest row within maxNm. rows: arrays; li/oi: lat/lon column; keep(row) optional filter */
  function nearest(rows, lat, lon, maxNm, li, oi, keep) {
    var best = null, dLat = maxNm / 60, dLon = maxNm / (60 * Math.max(0.05, Math.cos(lat * D2R)));
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], a = r[li], o = r[oi];
      if (a < lat - dLat || a > lat + dLat) continue;
      var dl = Math.abs(o - lon); if (dl > 180) dl = 360 - dl;
      if (dl > dLon) continue;
      if (keep && !keep(r)) continue;
      var nm = hav(lat, lon, a, o);
      if (nm <= maxNm && (!best || nm < best.nm)) best = { row: r, nm: nm };
    }
    return best;
  }
  /* Airports rows [ident, icao, local, name, city, region, lat, lon, elev, type]; navaids [ident, name, type, freq, lat, lon] */
  function aptId(r) { return r[1] || r[2] || r[0]; }
  function aptLabel(r) { return aptId(r) + ' ' + shortName(r[3]); }
  function shortName(n) { return String(n || '').replace(/\b(International|Regional|Municipal|Memorial|County|Airport|Airfield|Field|Airpark)\b/g, function (w) { return { International: 'Intl', Regional: 'Rgnl', Municipal: 'Muni', Memorial: 'Mem', County: 'Co', Airport: 'Arpt', Airfield: 'Afld', Field: 'Fld', Airpark: 'Apk' }[w]; }).replace(/\s+/g, ' ').trim(); }
  /* Snap a tap to the closest airport or navaid within maxNm */
  function snap(lat, lon, airports, navaids, maxNm) {
    var a = airports ? nearest(airports, lat, lon, maxNm, 6, 7) : null, n = navaids ? nearest(navaids, lat, lon, maxNm, 4, 5) : null;
    if (n && (!a || n.nm < a.nm)) return { kind: 'navaid', name: n.row[0] + ' ' + n.row[2], lat: n.row[4], lon: n.row[5], nm: n.nm, row: n.row };
    if (a) return { kind: 'airport', name: aptLabel(a.row), lat: a.row[6], lon: a.row[7], nm: a.nm, row: a.row };
    return null;
  }
  /* Nearby landmark for an auto checkpoint; skips the route's own airports */
  function landmark(lat, lon, airports, navaids, maxNm, skipIds) {
    var skip = skipIds || [];
    var a = airports ? nearest(airports, lat, lon, maxNm, 6, 7, function (r) { return skip.indexOf(r[0]) < 0 && skip.indexOf(r[1]) < 0 && skip.indexOf(r[2]) < 0 && r[9] !== 'w'; }) : null;
    var n = navaids ? nearest(navaids, lat, lon, maxNm, 4, 5, function (r) { return /^VOR/.test(r[2]); }) : null;
    if (n && (!a || n.nm < a.nm)) return { name: n.row[0] + ' ' + (n.row[2] === 'VORTAC' ? 'VORTAC' : 'VOR'), nm: n.nm, lat: n.row[4], lon: n.row[5] };
    return a ? { name: aptLabel(a.row), nm: a.nm, lat: a.row[6], lon: a.row[7] } : null;
  }
  /* Nearest VOR and the radial (from the station) a point is on, using variation at the station.
     inverse: NavEngine.inverse; varAt(lat, lon) -> east variation in degrees */
  function vorFix(lat, lon, navaids, maxNm, inverse, varAt) {
    var n = nearest(navaids, lat, lon, maxNm, 4, 5, function (r) { return /^VOR/.test(r[2]); });
    if (!n) return null;
    var r = n.row, v = inverse(r[4], r[5], lat, lon), radial = ((v.az1 - varAt(r[4], r[5])) % 360 + 360) % 360;
    return { id: r[0], name: r[1], freq: r[3], radial: radial, nm: v.nm };
  }
  /* Points along the route every stepNm, on course and offsetNm either side */
  function corridor(route, direct, inverse, stepNm, offsetNm, maxPts) {
    var n = Math.max(2, Math.ceil(route.total / stepNm)), lanes = offsetNm ? [0, -offsetNm, offsetNm] : [0];
    if (maxPts && (n + 1) * lanes.length > maxPts) n = Math.max(2, Math.floor(maxPts / lanes.length) - 1);
    var out = [];
    for (var i = 0; i <= n; i++) {
      var d = route.total * i / n, p = route.at(d), g = p.seg;
      var crs = g.d0 + g.nm - d > 0.05 ? inverse(p.lat, p.lon, g.b.lat, g.b.lon).az1 : g.az2;
      lanes.forEach(function (off) {
        if (!off) { out.push({ d: d, lat: p.lat, lon: p.lon }); return; }
        var az = (crs + (off > 0 ? 90 : 270)) % 360, q = direct(p.lat, p.lon, az, Math.abs(off));
        out.push({ d: d, lat: q.lat, lon: q.lon, off: off });
      });
    }
    return out;
  }
  function elevationUrls(points, base) {
    var urls = [];
    for (var i = 0; i < points.length; i += 100) {
      var c = points.slice(i, i + 100);
      urls.push((base || 'https://api.open-meteo.com/v1/elevation') + '?latitude=' + c.map(function (p) { return p.lat.toFixed(4); }).join(',') + '&longitude=' + c.map(function (p) { return p.lon.toFixed(4); }).join(','));
    }
    return urls;
  }
  /* Highest ground at each distance (metres in, feet out) */
  function terrainProfile(points, elevM) {
    var byD = {}, keys = [];
    points.forEach(function (p, i) {
      var k = p.d.toFixed(3), ft = (elevM[i] == null || isNaN(elevM[i]) ? 0 : elevM[i]) * 3.28084;
      if (!(k in byD)) { byD[k] = { d: p.d, ft: ft }; keys.push(k); } else if (ft > byD[k].ft) byD[k].ft = ft;
    });
    return keys.map(function (k) { return byD[k]; }).sort(function (a, b) { return a.d - b.d; });
  }
  function altAt(profile, d) {
    for (var i = 1; i < profile.length; i++) {
      var a = profile[i - 1], b = profile[i];
      if (d <= b.d + 1e-9) return b.d - a.d < 1e-9 ? b.alt : a.alt + (b.alt - a.alt) * (d - a.d) / (b.d - a.d);
    }
    return profile[profile.length - 1].alt;
  }
  /* Least clearance between the planned path and the ground, ignoring endNm at each end.
     Returns { minClear, at, ground, maxGround } */
  function terrainCheck(terrain, profile, total, endNm) {
    var worst = null, maxG = 0;
    terrain.forEach(function (t) {
      if (t.d < endNm || t.d > total - endNm) return;
      if (t.ft > maxG) maxG = t.ft;
      var c = altAt(profile, t.d) - t.ft;
      if (!worst || c < worst.minClear) worst = { minClear: c, at: t.d, ground: t.ft };
    });
    if (!worst) return null;
    worst.maxGround = maxG; return worst;
  }
  /* Chart tiles covering the route and bufferNm either side, for saving the chart for offline use */
  var SEC_URL = 'https://tiles.arcgis.com/tiles/ssFJjBXIUyZDrSYZ/arcgis/rest/services/VFR_Sectional/MapServer/tile/', TAC_URL = 'https://tiles.arcgis.com/tiles/ssFJjBXIUyZDrSYZ/arcgis/rest/services/VFR_Terminal/MapServer/tile/';
  function inPR(lat, lon) { return lat > 17.4 && lat < 18.9 && lon > -68.2 && lon < -64.2; }
  function tileXY(lat, lon, z) { var n = Math.pow(2, z), r = lat * D2R; return { x: Math.floor((lon + 180) / 360 * n), y: Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n) }; }
  function routeTiles(route, bufferNm, maxTiles) {
    var seen = {}, out = [], step = Math.max(1, Math.min(bufferNm, 2)), n = Math.max(1, Math.ceil(route.total / step));
    for (var i = 0; i <= n; i++) {
      var p = route.at(route.total * i / n), pr = inPR(p.lat, p.lon);
      var zs = pr ? [10, 11, 12] : [8, 9, 10, 11, 12];
      zs.forEach(function (z) {
        var buf = z >= 12 ? Math.min(3, bufferNm) : bufferNm, dLat = buf / 60, dLon = buf / (60 * Math.max(0.05, Math.cos(p.lat * D2R)));
        var a = tileXY(p.lat + dLat, p.lon - dLon, z), b = tileXY(p.lat - dLat, p.lon + dLon, z);
        for (var x = a.x; x <= b.x; x++) for (var y = a.y; y <= b.y; y++) {
          var u = (pr ? TAC_URL : SEC_URL) + z + '/' + y + '/' + x;
          if (!seen[u]) { seen[u] = 1; out.push({ z: z, x: x, y: y, url: u }); }
        }
      });
    }
    out.sort(function (a, b) { return a.z - b.z; });
    return maxTiles && out.length > maxTiles ? out.slice(0, maxTiles) : out;
  }
  /* ---------- Visual landmarks for checkpoints ---------- */
  /* Landmark cells (1 degree) the route corridor touches */
  function lmCells(route, bufNm) {
    var keys = {}, n = Math.max(2, Math.ceil(route.total / 2));
    for (var i = 0; i <= n; i++) {
      var p = route.at(route.total * i / n), dLat = bufNm / 60, dLon = bufNm / (60 * Math.max(0.05, Math.cos(p.lat * D2R)));
      [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]].forEach(function (s) { keys[Math.floor(p.lat + s[0] * dLat) + '_' + Math.floor(p.lon + s[1] * dLon)] = 1; });
    }
    return Object.keys(keys).sort();
  }
  /* Fast projection onto the route from samples every 0.5 NM (good to a few metres) */
  function projector(route) {
    var n = Math.max(2, Math.ceil(route.total / 0.5)), S = [];
    for (var i = 0; i <= n; i++) { var d = route.total * i / n, p = route.at(d); S.push({ d: d, lat: p.lat, lon: p.lon }); }
    return function (lat, lon) {
      var best = 0, bd = 1e9;
      for (var i = 0; i < S.length; i++) { var dl = S[i].lat - lat, dn = (S[i].lon - lon) * Math.cos(lat * D2R), q = dl * dl + dn * dn; if (q < bd) { bd = q; best = i; } }
      var a = S[Math.max(0, best - 1)], b = S[Math.min(S.length - 1, best + 1)], k = Math.cos(lat * D2R);
      var ax = (a.lon - lon) * k * 60, ay = (a.lat - lat) * 60, bx = (b.lon - lon) * k * 60, by = (b.lat - lat) * 60, vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1e-12;
      var t = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / L2)), px = ax + vx * t, py = ay + vy * t;
      var cross = vx * (-ay) - vy * (-ax); /* sign: point right of course when negative in this frame */
      var off = Math.hypot(px, py);
      return { d: a.d + (b.d - a.d) * t, xtk: cross < 0 ? off : -off, abs: off };
    };
  }
  /* Candidate landmarks near the course: towns, lakes, river and highway crossings, airports, VORs */
  function landmarkCandidates(route, cells, airports, navaids, skipIds, maxOff) {
    var P = projector(route), out = [], seenLine = {}, mo = maxOff || 2.5, skip = skipIds || [], tot = route.total;
    function near(lat, lon) { var q = P(lat, lon); return q.abs <= mo && q.d > 0.5 && q.d < tot - 0.5 ? q : null; }
    cells.forEach(function (c) {
      (c.t || []).forEach(function (t) { var q = near(t[1], t[2]); if (q) out.push({ kind: 'town', name: t[0], d: q.d, xtk: q.xtk, lat: t[1], lon: t[2] }); });
      ['r', 'h', 'w'].forEach(function (k) {
        (c[k] || []).forEach(function (f) {
          var key = k + f[0] + ':' + f[2][0].join(','); if (seenLine[key]) return; seenLine[key] = 1;
          var pts = f[2], prev = null, bestW = null;
          for (var i = 0; i < pts.length; i++) {
            var q = P(pts[i][0], pts[i][1]);
            if (k === 'w' && q.abs <= mo && q.d > 0.5 && q.d < tot - 0.5 && (!bestW || q.abs < bestW.abs)) bestW = q;
            if (prev && prev.xtk * q.xtk < 0 && Math.abs(prev.d - q.d) < 3) {
              var f2 = Math.abs(prev.xtk) / (Math.abs(prev.xtk) + Math.abs(q.xtk)), d = prev.d + (q.d - prev.d) * f2;
              if (d > 0.5 && d < tot - 0.5 && k !== 'w') out.push({ kind: k === 'h' ? (/^I-/.test(f[1]) ? 'interstate' : 'highway') : 'river', name: f[1], d: d, xtk: 0, cross: true });
              if (k === 'w') bestW = { d: d, xtk: 0, abs: 0 };
            }
            prev = q;
          }
          if (bestW) out.push({ kind: 'lake', name: f[1], d: bestW.d, xtk: bestW.xtk, over: bestW.abs === 0 });
        });
      });
    });
    (airports || []).forEach(function (r) {
      if (skip.indexOf(r[0]) >= 0 || skip.indexOf(r[1]) >= 0 || skip.indexOf(r[2]) >= 0 || r[9] === 'w') return;
      var q = near(r[6], r[7]); if (q) out.push({ kind: /strip|ranch|farm|private|seaplane|heli/i.test(r[3]) ? 'strip' : r[9] === 's' ? 'airport' : 'bigairport', name: aptLabel(r), d: q.d, xtk: q.xtk, lat: r[6], lon: r[7] });
    });
    (navaids || []).forEach(function (r) { if (!/^VOR/.test(r[2])) return; var q = near(r[4], r[5]); if (q) out.push({ kind: 'vor', name: r[0] + ' ' + (r[2] === 'VORTAC' ? 'VORTAC' : 'VOR'), d: q.d, xtk: q.xtk, lat: r[4], lon: r[5] }); });
    /* the same river or highway can cross twice within a mile on simplified lines: keep one */
    out.sort(function (a, b) { return a.d - b.d; });
    return out.filter(function (c, i) { return !(c.cross && out.slice(0, i).some(function (o) { return o.cross && o.name === c.name && Math.abs(o.d - c.d) < 1.5; })); });
  }
  var LM_W = { interstate: 9, bigairport: 8.5, river: 8.5, lake: 8, town: 8, highway: 7, airport: 6.5, vor: 6, strip: 3.5 };
  function lmLabel(c) {
    var off = Math.abs(c.xtk), side = c.xtk > 0 ? 'R' : 'L';
    if (c.cross) return c.name + ' crossing';
    if (c.kind === 'lake' && c.over) return 'over ' + c.name;
    return c.name + (off < 0.3 ? ' (overhead)' : ' · ' + off.toFixed(1) + ' NM ' + side);
  }
  /* Checkpoints about every `spacing` NM, placed on landmarks where possible.
     Chooses the chain of points (landmarks, or plain distance marks scored 0) whose gaps stay between
     half and one-and-a-half times the spacing and whose landmark scores add up highest.
     Returns [{ d, label, kind }] (label null for a plain distance mark). */
  function pickCheckpoints(total, spacing, cands, minLast) {
    var ml = minLast == null ? 3 : minLast, lo = Math.max(2, spacing * 0.5), hi = spacing * 1.5, nodes = [];
    if (total - ml < lo) return [];
    cands.forEach(function (c) { if (c.d >= lo && c.d <= total - ml) nodes.push({ d: c.d, sc: (LM_W[c.kind] || 5) - 1.0 * Math.abs(c.xtk), c: c }); });
    for (var f = Math.ceil(lo); f <= total - ml; f += 0.5) nodes.push({ d: f, sc: 0, c: null });
    nodes.sort(function (a, b) { return a.d - b.d; });
    var best = nodes.map(function () { return -1e9; }), from = nodes.map(function () { return -1; });
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.d >= lo && n.d <= hi) best[i] = n.sc - 0.25 * Math.abs(n.d - spacing);
      for (var k = 0; k < i; k++) {
        var g = n.d - nodes[k].d; if (g < lo || g > hi || best[k] <= -1e8) continue;
        if (nodes[k].c && n.c && nodes[k].c.kind === n.c.kind && nodes[k].c.name === n.c.name) continue;
        var v = best[k] + n.sc - 0.25 * Math.abs(g - spacing);
        if (v > best[i]) { best[i] = v; from[i] = k; }
      }
    }
    var end = -1, endV = -1e9;
    for (var e = 0; e < nodes.length; e++) { var rest = total - nodes[e].d; if (rest >= ml - 1e-9 && rest <= hi && best[e] > endV) { endV = best[e]; end = e; } }
    if (end < 0) return [];
    var chain = []; for (var x = end; x >= 0; x = from[x]) chain.unshift(nodes[x]);
    return chain.map(function (n) { return { d: n.d, label: n.c ? lmLabel(n.c) : null, kind: n.c ? n.c.kind : null }; });
  }
  var api = { lmCells: lmCells, projector: projector, landmarkCandidates: landmarkCandidates, pickCheckpoints: pickCheckpoints, lmLabel: lmLabel, tileXY: tileXY, routeTiles: routeTiles, inPR: inPR, hav: hav, nearest: nearest, snap: snap, landmark: landmark, vorFix: vorFix, corridor: corridor, elevationUrls: elevationUrls, terrainProfile: terrainProfile, terrainCheck: terrainCheck, altAt: altAt, shortName: shortName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NavChart = api;
})(this);
