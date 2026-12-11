"""Build data/navaids.json from OurAirports navaids.csv (public domain).
Usage: python3 scripts/make_navaids.py navaids.csv data/navaids.json
Rows: [ident, name, type, freq (MHz for VOR, kHz for NDB), lat, lon]"""
import csv, json, sys
KEEP = {'VOR', 'VOR-DME', 'VORTAC', 'NDB', 'NDB-DME'}
rows = []
for r in csv.DictReader(open(sys.argv[1], encoding='utf-8')):
    if r['iso_country'] not in ('US', 'PR', 'VI') or r['type'] not in KEEP or not r['frequency_khz']:
        continue
    lat, lon = float(r['latitude_deg']), float(r['longitude_deg'])
    f = float(r['frequency_khz'])
    freq = round(f / 1000, 2) if r['type'].startswith('VOR') else int(f)
    rows.append([r['ident'], r['name'].title(), r['type'], freq, round(lat, 5), round(lon, 5)])
rows.sort()
json.dump({'source': 'OurAirports navaids.csv', 'rows': rows}, open(sys.argv[2], 'w'), separators=(',', ':'))
print(len(rows), 'navaids;', sum(1 for r in rows if r[2].startswith('VOR')), 'VORs')
