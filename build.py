"""Assemble the site into dist/: index.html (engine and magnetic model inlined) plus airports.json and navaids.json; Leaflet (BSD-2, vendor/) is inlined.
Weather files are added to dist/weather by scripts/fetch_weather.py in the deploy workflow."""
import pathlib, shutil

root = pathlib.Path(__file__).parent
body = (root / 'src/app.html').read_text()
body = body.replace('/*WMM*/', (root / 'src/wmm2025.js').read_text())
body = body.replace('/*ENGINE*/', (root / 'src/engine.js').read_text())
body = body.replace('/*WEATHER*/', (root / 'src/weather.js').read_text())
body = body.replace('/*CHART*/', (root / 'src/chart.js').read_text())
body = body.replace('/*TEACH*/', (root / 'src/teach.js').read_text())
body = body.replace('/*EXPORT*/', (root / 'src/export.js').read_text())
leaflet = (root / 'vendor/leaflet.js').read_text().replace('//# sourceMappingURL=leaflet.js.map', '')
body = body.replace('/*LEAFLET*/', leaflet)
body = body.replace('/*LEAFLET_CSS*/', (root / 'vendor/leaflet.css').read_text())
cut = body.index('<header class="top">')
head, rest = body[:cut], body[cut:]
page = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
        '<meta name="theme-color" content="#14233C">\n'
        + head + '</head>\n<body>\n' + rest + '\n</body>\n</html>\n')
dist = root / 'dist'
dist.mkdir(exist_ok=True)
(dist / 'index.html').write_text(page)
shutil.copy(root / 'data/airports.json', dist / 'airports.json')
shutil.copy(root / 'data/navaids.json', dist / 'navaids.json')
shutil.copy(root / 'data/aptinfo.json', dist / 'aptinfo.json')
shutil.copytree(root / 'data/lm', dist / 'lm', dirs_exist_ok=True)
shutil.copy(root / 'vendor/pdf-lib.min.js', dist / 'pdf-lib.min.js')
shutil.copy(root / 'src/manifest.webmanifest', dist / 'manifest.webmanifest')
shutil.copytree(root / 'icons', dist / 'icons', dirs_exist_ok=True)
left = [m for m in ('/*WMM*/', '/*ENGINE*/', '/*WEATHER*/', '/*CHART*/', '/*TEACH*/', '/*EXPORT*/', '/*LEAFLET*/', '/*LEAFLET_CSS*/') if m in page]
assert not left, 'unfilled placeholders: ' + ', '.join(left)
shutil.copy(root / 'src/sw.js', dist / 'sw.js')
(dist / '.nojekyll').write_text('')
print('built dist/index.html', len(page), 'bytes')
