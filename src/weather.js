/* Navlog Builder weather helpers. Pure functions, no DOM; shared by the app and tests. */
(function (root) {
  'use strict';
  var LEVELS = [1000, 975, 950, 925, 900, 850, 800, 750, 700, 650, 600];
  var D2R = Math.PI / 180;

  /* ---------- Stations ---------- */
  function havNm(a1, o1, a2, o2) {
    var dLat = (a2 - a1) * D2R, dLon = (o2 - o1) * D2R;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a1 * D2R) * Math.cos(a2 * D2R) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  /* rows: [id, raw, time, ..., lat, lon, ...]; latIdx/lonIdx give positions. Exact id first, else nearest within maxNm. */
  function findStation(rows, ids, lat, lon, latIdx, lonIdx, maxNm) {
    var best = null, bestD = Infinity;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (ids.indexOf(r[0]) >= 0) return { row: r, nm: 0, exact: true };
      var d = havNm(lat, lon, r[latIdx], r[lonIdx]);
      if (d < bestD) { bestD = d; best = r; }
    }
    return best && bestD <= (maxNm || 30) ? { row: best, nm: bestD, exact: false } : null;
  }

  /* ---------- TAF periods ---------- */
  /* period: [fromISO, toISO, change, [[cover, baseAgl]], wdir, wspd, vis] */
  function tafAt(periods, tMs) {
    var main = null, temp = [];
    periods.slice().sort(function (a, b) { return Date.parse(a[0]) - Date.parse(b[0]); }).forEach(function (p) {
      var f = Date.parse(p[0]), t = Date.parse(p[1]);
      if (!(f <= tMs && tMs < t)) return;
      if (p[2] === 'TEMPO' || p[2] === 'PROB') temp.push(p); else main = p;
    });
    return { main: main, temporary: temp };
  }
  function ceilingOf(p) {
    var c = null;
    (p && p[3] || []).forEach(function (s) { if (/^(BKN|OVC|OVX|VV)/.test(s[0] || '') && s[1] != null && (c === null || s[1] < c)) c = s[1]; });
    return c;
  }
  function lowestCloudOf(p) {
    var c = null;
    (p && p[3] || []).forEach(function (s) { if (s[1] != null && /^(FEW|SCT|BKN|OVC|OVX|VV)/.test(s[0] || '') && (c === null || s[1] < c)) c = s[1]; });
    return c;
  }

  /* ---------- Plain English ---------- */
  var COVER = { FEW: 'few clouds', SCT: 'scattered', BKN: 'broken', OVC: 'overcast', OVX: 'sky obscured', VV: 'sky obscured', SKC: 'clear', CLR: 'clear', NSC: 'no significant clouds', CAVOK: 'clear' };
  function ft(n) { return Math.round(n).toLocaleString('en-US'); }
  function skyText(sky) {
    if (!sky || !sky.length) return 'no clouds reported';
    return sky.map(function (s) { return (COVER[s[0]] || s[0]) + (s[1] != null ? ' ' + ft(s[1]) : ''); }).join(', ');
  }
  function windText(dir, spd, gust) {
    if (spd === 0) return 'calm wind';
    return (dir === null || dir === 'VRB' ? 'variable' : String(dir).padStart(3, '0') + '°') + ' at ' + spd + ' kt' + (gust ? ' gusting ' + gust : '');
  }
  function periodText(p) {
    if (!p) return 'no forecast for this time';
    var parts = [];
    if (p[5] != null) parts.push(windText(p[4], p[5]));
    if (p[6]) parts.push((p[6] === '6+' ? '6+' : p[6]) + ' miles');
    parts.push(skyText(p[3]) + (p[3] && p[3].length ? ' ft above the field' : ''));
    return parts.join(', ');
  }
  function decodeMetar(raw) {
    var o = { text: [] };
    var w = /\s(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT/.exec(raw);
    if (w) { o.wdir = w[1] === 'VRB' ? null : +w[1]; o.wspd = +w[2]; o.gust = w[3] ? +w[3] : null; o.text.push(windText(w[1] === 'VRB' ? 'VRB' : +w[1], +w[2], o.gust)); }
    var v = /\s(P?\d+(?:\s\d\/\d)?|\d\/\d)SM/.exec(raw);
    if (v) o.text.push(v[1].replace('P', '') + (v[1][0] === 'P' ? '+' : '') + ' miles');
    var sky = [], re = /\s(FEW|SCT|BKN|OVC|VV)(\d{3})/g, m;
    while ((m = re.exec(raw))) sky.push([m[1], +m[2] * 100]);
    if (/\s(CLR|SKC)\s/.test(raw)) o.text.push('clear'); else if (sky.length) o.text.push(skyText(sky) + ' ft above the field');
    o.sky = sky;
    var t = /\s(M?\d{2})\/(M?\d{2})?\s/.exec(raw);
    if (t) { o.temp = +t[1].replace('M', '-'); o.text.push('temp ' + o.temp + '°C'); }
    var a = /\sA(\d{4})/.exec(raw);
    if (a) { o.altimeter = +a[1] / 100; o.text.push('altimeter ' + o.altimeter.toFixed(2)); }
    return o;
  }

  /* ---------- Freshness ---------- */
  function freshness(kind, issuedMs, nowMs, validToMs) {
    var min = (nowMs - issuedMs) / 60000;
    if (validToMs && nowMs > validToMs) return { cls: 'stale', min: min };
    var lim = { metar: [70, 130], taf: [390, 720], feed: [45, 120], winds: [120, 360] }[kind];
    return { cls: min <= lim[0] ? 'fresh' : min <= lim[1] ? 'aging' : 'stale', min: min };
  }
  function ageText(min) {
    if (min < 1) return 'just now';
    if (min < 60) return Math.round(min) + ' min ago';
    var h = Math.floor(min / 60), m = Math.round(min % 60);
    return h + ' hr' + (m ? ' ' + m + ' min' : '') + ' ago';
  }

  /* ---------- Cloud clearance and a suggested altitude ---------- */
  /* ceilings: [{msl, where}]; returns {ok, limitMsl, suggest, note} for VFR 500 ft below clouds */
  function cloudCheck(cruise, ceilings, mc, fieldMin, fieldMax) {
    var limit = null, where = null;
    ceilings.forEach(function (c) { if (c && c.msl != null && (limit === null || c.msl < limit)) { limit = c.msl; where = c.where; } });
    if (limit === null) return { ok: true };
    var top = limit - 500;
    if (cruise <= top) return { ok: true, limitMsl: limit, where: where };
    var wantOdd = mc < 180, hemi = null, lo = fieldMin || 0, hiF = fieldMax || lo;
    for (var a = Math.floor(top / 1000) * 1000 + 500; a > 0; a -= 1000) {
      if (a <= top && ((Math.floor(a / 1000) % 2 === 1) === wantOdd)) { hemi = a; break; }
    }
    /* Below 3,000 ft above the lowest field on the route the VFR altitude rule cannot apply anywhere en route */
    var noRule = Math.min(Math.floor(top / 100) * 100, Math.floor((lo + 3000) / 100) * 100);
    var s = Math.max(hemi || 0, noRule), note;
    if (s < hiF + 1000) return { ok: false, limitMsl: limit, where: where, suggest: null, note: 'The ceiling is too low for a VFR cross-country on this route.' };
    note = s === hemi ? 'Highest altitude that fits the VFR altitude rule for this course and stays 500 ft below the clouds.'
      : 'Stays under 3,000 ft above the lowest airport on the route, where the VFR altitude rule does not apply. Check terrain and obstacles on the sectional.';
    return { ok: false, limitMsl: limit, where: where, suggest: s, note: note };
  }

  /* ---------- Winds aloft from Open-Meteo pressure levels ---------- */
  function openMeteoUrl(points, startIso, endIso) {
    var v = [];
    LEVELS.forEach(function (l) { ['temperature', 'wind_speed', 'wind_direction', 'geopotential_height'].forEach(function (k) { v.push(k + '_' + l + 'hPa'); }); });
    return 'https://api.open-meteo.com/v1/gfs?latitude=' + points.map(function (p) { return p.lat.toFixed(3); }).join(',') +
      '&longitude=' + points.map(function (p) { return p.lon.toFixed(3); }).join(',') + '&hourly=' + v.join(',') +
      '&wind_speed_unit=kn&timezone=GMT&start_hour=' + startIso + '&end_hour=' + endIso;
  }
  /* Build a sampler(lat, lon, altFt, utcMs) -> {dir, spd, oat} from an Open-Meteo response (array or single) */
  function makeSampler(resp) {
    var locs = (Array.isArray(resp) ? resp : [resp]).map(function (r) {
      var h = r.hourly, times = h.time.map(function (t) { return Date.parse(t + 'Z'); });
      return { lat: r.latitude, lon: r.longitude, times: times, h: h };
    });
    function atLoc(L, altFt, tMs) {
      var n = L.times.length, i = 0;
      while (i < n - 2 && L.times[i + 1] <= tMs) i++;
      var f = n > 1 ? Math.max(0, Math.min(1, (tMs - L.times[i]) / (L.times[i + 1] - L.times[i]))) : 0, j = Math.min(i + 1, n - 1);
      var prof = LEVELS.filter(function (lv) { return L.h['geopotential_height_' + lv + 'hPa'] && L.h['wind_speed_' + lv + 'hPa']; }).map(function (lv) {
        function g(k, idx) { var a = L.h[k + '_' + lv + 'hPa']; return a ? a[idx] : NaN; }
        var z = (g('geopotential_height', i) * (1 - f) + g('geopotential_height', j) * f) * 3.28084;
        var u = 0, v = 0, T = 0;
        [[i, 1 - f], [j, f]].forEach(function (p) {
          var d = g('wind_direction', p[0]) * D2R, sp = g('wind_speed', p[0]), tt = g('temperature', p[0]);
          u += -sp * Math.sin(d) * p[1]; v += -sp * Math.cos(d) * p[1]; T += (isFinite(tt) ? tt : 0) * p[1];
        });
        return { z: z, u: u, v: v, T: T };
      }).filter(function (p) { return isFinite(p.z) && isFinite(p.u); });
      prof.sort(function (a, b) { return a.z - b.z; });
      var lo = prof[0], hi = prof[prof.length - 1];
      for (var k = 0; k < prof.length - 1; k++) if (altFt >= prof[k].z && altFt <= prof[k + 1].z) { lo = prof[k]; hi = prof[k + 1]; break; }
      if (altFt > prof[prof.length - 1].z) lo = hi;
      if (altFt < prof[0].z) hi = lo;
      var w = hi.z === lo.z ? 0 : (altFt - lo.z) / (hi.z - lo.z);
      return { u: lo.u + (hi.u - lo.u) * w, v: lo.v + (hi.v - lo.v) * w, T: lo.T + (hi.T - lo.T) * w };
    }
    return function (lat, lon, altFt, tMs) {
      var ws = locs.map(function (L) { return 1 / Math.pow(Math.max(havNm(lat, lon, L.lat, L.lon), 1), 2); }), s = ws.reduce(function (a, b) { return a + b; }, 0);
      var U = 0, V = 0, T = 0;
      locs.forEach(function (L, i) { var r = atLoc(L, altFt, tMs), k = ws[i] / s; U += r.u * k; V += r.v * k; T += r.T * k; });
      return { dir: (Math.atan2(-U, -V) / D2R + 360) % 360, spd: Math.hypot(U, V), oat: T };
    };
  }

  var api = { LEVELS: LEVELS, havNm: havNm, findStation: findStation, tafAt: tafAt, ceilingOf: ceilingOf, lowestCloudOf: lowestCloudOf, skyText: skyText, periodText: periodText, decodeMetar: decodeMetar, freshness: freshness, ageText: ageText, cloudCheck: cloudCheck, openMeteoUrl: openMeteoUrl, makeSampler: makeSampler };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NavWeather = api;
})(this);
