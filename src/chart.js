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
  var api = { tileXY: tileXY, routeTiles: routeTiles, inPR: inPR, hav: hav, nearest: nearest, snap: snap, landmark: landmark, vorFix: vorFix, corridor: corridor, elevationUrls: elevationUrls, terrainProfile: terrainProfile, terrainCheck: terrainCheck, altAt: altAt, shortName: shortName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NavChart = api;
})(this);
