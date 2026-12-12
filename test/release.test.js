/* Build 1.0 acceptance tests: install, offline, built site. Run after `python3 build.py`: node test/release.test.js */
const fs = require('fs'), path = require('path');
const E = require('../src/engine.js'), C = require('../src/chart.js');
const root = path.join(__dirname, '..'), dist = path.join(root, 'dist');
let pass = 0, fail = 0;
function check(name, ok, detail) { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }
const png = f => { const b = fs.readFileSync(f); return b.slice(1, 4).toString() === 'PNG' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null; };

/* 1. Install */
const man = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.webmanifest'), 'utf8'));
check('Manifest has name, start page, standalone display and colours', man.name && man.short_name && man.start_url === './' && man.display === 'standalone' && man.theme_color && man.background_color);
const sizes = man.icons.map(i => { const d = png(path.join(root, i.src)); return d && d.w + 'x' + d.h === i.sizes; });
check('Every manifest icon exists at its stated size', sizes.every(Boolean), man.icons.map(i => i.sizes + (i.purpose ? ' ' + i.purpose : '')).join(', '));
check('Has a maskable icon for Android and a 180 px icon for iPhone', man.icons.some(i => i.purpose === 'maskable') && (png(path.join(root, 'icons/apple-touch-icon.png')) || {}).w === 180);

/* 2. Built site */
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
check('Page links the manifest and home-screen icon', html.includes('rel="manifest"') && html.includes('rel="apple-touch-icon"'));
check('Version shown is Build 1.1', html.includes('id="ver">Build 1.1<'));
check('No unfilled build placeholders', !/\/\*(WMM|ENGINE|WEATHER|CHART|TEACH|EXPORT|LEAFLET|LEAFLET_CSS)\*\//.test(html));
const sw = fs.readFileSync(path.join(root, 'src/sw.js'), 'utf8');
let swOk = true; try { new Function('self', 'caches', 'fetch', sw); } catch (e) { swOk = false; }
check('Service worker compiles', swOk);
const core = (sw.match(/const CORE = \[([^\]]+)\]/) || [])[1].split(',').map(s => s.trim().replace(/'/g, '')).filter(Boolean);
const missing = core.filter(f => f !== './' && !fs.existsSync(path.join(dist, f)));
check('Every file the app saves for offline is in the site', missing.length === 0, core.length + ' files' + (missing.length ? '; missing ' + missing.join(', ') : ''));
check('Chart tiles are kept across app updates', /k !== APP && k !== TILES/.test(sw));

/* 3. Saving the chart for a route */
const routes = { 'KCDW-KAVP': [[40.87523, -74.28135], [41.33848, -75.72339]], 'PANC-PAFA': [[61.17432, -149.99619], [64.8151, -147.85614]], 'TJSJ-TJPS': [[18.43942, -66.00183], [18.0083, -66.56301]] };
for (const [k, [a, b]] of Object.entries(routes)) {
  const R = E.makeRoute([{ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }]), t = C.routeTiles(R, 10, 2500);
  let covered = true;
  for (let d = 0; d <= R.total; d += 1) { const p = R.at(d); for (const z of C.inPR(p.lat, p.lon) ? [10, 11, 12] : [8, 9, 10, 11, 12]) { const xy = C.tileXY(p.lat, p.lon, z); if (!t.some(q => q.z === z && q.x === xy.x && q.y === xy.y)) covered = false; } }
  const pr = t.filter(q => /VFR_Terminal/.test(q.url)).length;
  check(`${k}: saved chart covers every mile of the course at every zoom`, covered && t.length <= 2500, `${t.length} tiles${pr ? ', terminal area chart' : ', sectional'}`);
  if (k === 'TJSJ-TJPS') check('Puerto Rico saves the terminal area chart (the sectional service has no tiles there)', pr === t.length);
}
const tx = C.tileXY(40.875, -74.28, 12);
check('Tile numbering matches the tile the FAA service served for KCDW (zoom 12: x 1202, y 1537)', tx.x === 1202 && tx.y === 1537, `x ${tx.x}, y ${tx.y}`);

/* 4. Build 1.1 data */
const info = JSON.parse(fs.readFileSync(path.join(dist, 'aptinfo.json'), 'utf8'));
const band = v => { const n = parseFloat(String(v).replace(/^A[WS]OS /, '')); return n >= 108 && n <= 137; };
check('Airport frequencies and runways for KCDW, KAVP, PANC, TJSJ', ['KCDW', 'KAVP', 'PANC', 'TJSJ'].every(k => info[k] && info[k].f && info[k].f.TWR && info[k].r && info[k].r.length) && Object.values(info).every(v => !v.f || Object.values(v.f).every(band)), Object.keys(info).length + ' airports');
const lmIdx = new Set(JSON.parse(fs.readFileSync(path.join(dist, 'lm/index.json'), 'utf8')));
check('Landmark cells are in the site for all three test routes', ['40_-75', '41_-76', '61_-150', '64_-148', '18_-67'].every(k => lmIdx.has(k) && fs.existsSync(path.join(dist, 'lm', k + '.json'))), lmIdx.size + ' cells');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
