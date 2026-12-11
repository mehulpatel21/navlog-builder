"""Fetch current METARs and TAFs from aviationweather.gov cache files and keep the
lower 48, Alaska and Puerto Rico / USVI. Writes compact JSON for the app.

Usage: python3 scripts/fetch_weather.py OUT_DIR [FALLBACK_BASE_URL]
If the download fails, the previous files are copied from FALLBACK_BASE_URL
so a deploy never drops weather that was already published.
"""
import csv, gzip, io, json, sys, urllib.request, xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

UA = 'navlog-builder/0.2 (+https://github.com/mehulpatel21/navlog-builder)'
METAR_URL = 'https://aviationweather.gov/data/cache/metars.cache.csv.gz'
TAF_URL = 'https://aviationweather.gov/data/cache/tafs.cache.xml.gz'


def covered(lat, lon):
    if 24 <= lat <= 50 and -125.5 <= lon <= -66:  # lower 48
        return True
    if 51 <= lat <= 72 and (-180 <= lon <= -129 or lon >= 170):  # Alaska incl. Aleutians
        return True
    if 17.5 <= lat <= 18.8 and -68 <= lon <= -64.3:  # Puerto Rico and USVI
        return True
    return False


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return gzip.decompress(r.read())


def fnum(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def metars():
    text = get(METAR_URL).decode('utf-8', 'replace').splitlines()
    start = next(i for i, l in enumerate(text) if l.startswith('raw_text'))
    rows = []
    for r in csv.DictReader(io.StringIO('\n'.join(text[start:]))):
        lat, lon = fnum(r.get('latitude')), fnum(r.get('longitude'))
        if lat is None or lon is None or not covered(lat, lon):
            continue
        elev = fnum(r.get('elevation_m'))
        rows.append([r['station_id'], r['raw_text'], r['observation_time'], r.get('flight_category') or '',
                     round(lat, 4), round(lon, 4), None if elev is None else round(elev * 3.28084)])
    return rows


def tafs():
    root = ET.fromstring(get(TAF_URL))
    rows = []
    for t in root.iter('TAF'):
        lat, lon = fnum(t.findtext('latitude')), fnum(t.findtext('longitude'))
        if lat is None or lon is None or not covered(lat, lon):
            continue
        periods = []
        for f in t.findall('forecast'):
            sky = [[s.get('sky_cover'), int(s.get('cloud_base_ft_agl')) if s.get('cloud_base_ft_agl') else None] for s in f.findall('sky_condition')]
            periods.append([f.findtext('fcst_time_from'), f.findtext('fcst_time_to'), f.findtext('change_indicator') or '',
                            sky, fnum(f.findtext('wind_dir_degrees')), fnum(f.findtext('wind_speed_kt')), f.findtext('visibility_statute_mi') or ''])
        elev = fnum(t.findtext('elevation_m'))
        rows.append([t.findtext('station_id'), (t.findtext('raw_text') or '').strip(), t.findtext('issue_time'),
                     round(lat, 4), round(lon, 4), None if elev is None else round(elev * 3.28084), periods])
    return rows


def main():
    out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    fallback = sys.argv[2] if len(sys.argv) > 2 else None
    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    for name, fn in (('metars', metars), ('tafs', tafs)):
        try:
            rows = fn()
            if len(rows) < 50:
                raise RuntimeError(f'only {len(rows)} {name}')
            (out / f'{name}.json').write_text(json.dumps({'generated': now, 'source': 'aviationweather.gov cache files', 'rows': rows}, separators=(',', ':')))
            print(f'{name}: {len(rows)} stations')
        except Exception as e:  # keep the last good copy rather than shipping none
            print(f'{name}: fetch failed ({e})', file=sys.stderr)
            if fallback:
                try:
                    req = urllib.request.Request(f'{fallback}/weather/{name}.json', headers={'User-Agent': UA})
                    with urllib.request.urlopen(req, timeout=30) as r:
                        (out / f'{name}.json').write_bytes(r.read())
                    print(f'{name}: kept previous published copy')
                except Exception as e2:
                    print(f'{name}: no previous copy ({e2})', file=sys.stderr)


if __name__ == '__main__':
    main()
