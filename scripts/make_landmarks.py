"""Build data/lm/<lat>_<lon>.json: visual landmarks for checkpoints, in 1-degree cells.
Sources (public domain): GeoNames cities1000 via the npm package cities.json (towns of 1,000+ people),
Natural Earth 1:10m lakes, rivers and roads (Interstates and US highways).
Usage: python3 scripts/make_landmarks.py <cities.json> <natural-earth geojson dir> data/lm
Cell file: {"t": [[name, lat, lon], ...], "w": [[id, name, [[lat, lon], ...]], ...] (lake outlines),
            "r": [[id, name, [[lat, lon], ...]], ...] (rivers), "h": [[id, ref, [[lat, lon], ...]], ...] (highways)}"""
import json, math, os, sys

def region(lat, lon):
    return (24 <= lat <= 50 and -125.5 <= lon <= -66) or (51 <= lat <= 72 and (-180 <= lon <= -129 or lon >= 170)) or (17.5 <= lat <= 18.8 and -68 <= lon <= -64.3)

def dp(pts, eps):
    """Douglas-Peucker on [lat, lon] points, tolerance in degrees"""
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; dx, dy = b[1] - a[1], b[0] - a[0]; L = math.hypot(dx, dy) or 1e-12
    far, idx = 0, 0
    for i in range(1, len(pts) - 1):
        p = pts[i]; d = abs(dy * (p[1] - a[1]) - dx * (p[0] - a[0])) / L
        if d > far: far, idx = d, i
    if far <= eps: return [a, b]
    return dp(pts[:idx + 1], eps)[:-1] + dp(pts[idx:], eps)

def lines(geom):
    if not geom: return []
    t, c = geom['type'], geom['coordinates']
    if t == 'LineString': return [c]
    if t == 'MultiLineString': return c
    if t == 'Polygon': return [c[0]]
    if t == 'MultiPolygon': return [p[0] for p in c]
    return []

cells = {}
def cell(lat, lon):
    k = '%d_%d' % (math.floor(lat), math.floor(lon))
    return cells.setdefault(k, {'t': [], 'w': [], 'r': [], 'h': []})

def add_line(kind, fid, name, coords, eps=0.004):
    pts = [[round(y, 4), round(x, 4)] for x, y in coords]
    pts = dp(pts, eps)
    if len(pts) < 2 or not any(region(p[0], p[1]) for p in pts): return
    keys = set()
    for p, q in zip(pts, pts[1:]):
        for t in range(5):
            f = t / 4; keys.add((math.floor(p[0] + (q[0] - p[0]) * f), math.floor(p[1] + (q[1] - p[1]) * f)))
    for la, lo in keys:
        cell(la + 0.5, lo + 0.5)[kind].append([fid, name, pts])

cities, ne, out = sys.argv[1], sys.argv[2], sys.argv[3]
towns = 0
for c in json.load(open(cities, encoding='utf-8')):
    if c.get('country') not in ('US', 'PR', 'VI'): continue
    la, lo = float(c['lat']), float(c['lng'])
    if region(la, lo): cell(la, lo)['t'].append([c['name'], round(la, 4), round(lo, 4)]); towns += 1

fid = 0; counts = {'w': 0, 'r': 0, 'h': 0}
for f in ['ne_10m_lakes_north_america', 'ne_10m_lakes']:
    for ft in json.load(open(os.path.join(ne, f + '.geojson')))['features']:
        n = ft['properties'].get('name')
        if not n: continue
        fid += 1; counts['w'] += 1
        for ring in lines(ft['geometry']): add_line('w', fid, n, ring, 0.003)
for f in ['ne_10m_rivers_north_america', 'ne_10m_rivers_lake_centerlines']:
    for ft in json.load(open(os.path.join(ne, f + '.geojson')))['features']:
        n = ft['properties'].get('name')
        if not n or ft['properties'].get('featurecla') not in ('River', 'Lake Centerline'): continue
        fid += 1; counts['r'] += 1
        name = n if any(w in n for w in ('River', 'Creek', 'Fork', 'Canal', 'Bayou')) else n + ' River'
        for ln in lines(ft['geometry']): add_line('r', fid, name, ln)
for ft in json.load(open(os.path.join(ne, 'ne_10m_roads.geojson')))['features']:
    p = ft['properties']
    if p.get('sov_a3') != 'USA' or p.get('level') not in ('Interstate', 'Federal') or p.get('type') not in ('Major Highway', 'Secondary Highway', 'Beltway'): continue
    num = str(p.get('name') or '').strip()
    if not num: continue
    ref = ('I-' if p['level'] == 'Interstate' else 'US ') + num
    fid += 1; counts['h'] += 1
    for ln in lines(ft['geometry']): add_line('h', fid, ref, ln)

os.makedirs(out, exist_ok=True)
for f in os.listdir(out):
    if f.endswith('.json'): os.remove(os.path.join(out, f))
total = 0
for k, v in cells.items():
    s = json.dumps(v, separators=(',', ':'), ensure_ascii=False); total += len(s)
    open(os.path.join(out, k + '.json'), 'w', encoding='utf-8').write(s)
json.dump(sorted(cells), open(os.path.join(out, 'index.json'), 'w'), separators=(',', ':'))
print(towns, 'towns,', counts, 'features;', len(cells), 'cells,', round(total / 1e6, 2), 'MB')
