"""Build data/aptinfo.json: frequencies and runways for the app's airports (OurAirports, public domain).
Usage: python3 scripts/make_aptinfo.py airport-frequencies.csv runways.csv data/airports.json data/aptinfo.json
Per airport ident: {"f": {"ATIS": "135.500", ...}, "r": [[le, he, le_true_heading, length_ft, surface], ...]}
Boxes: ATIS (or AWOS/ASOS), Ground, Tower, Departure (DEP, else A/D, else APP), CTAF, FSS (RDO/FSS/RCO), UNICOM."""
import csv, json, sys
freqs, rwys, aptf = sys.argv[1], sys.argv[2], sys.argv[3]
apts = {r[0] for r in json.load(open(aptf))}
pick = {'ATIS': ['ATIS', 'AWOS', 'ASOS'], 'GND': ['GND'], 'TWR': ['TWR'], 'DEP': ['DEP', 'A/D', 'APP'], 'CTAF': ['CTAF'], 'FSS': ['RDO', 'FSS', 'RCO'], 'UNIC': ['UNIC', 'UNICOM']}
raw = {}
for r in csv.DictReader(open(freqs, encoding='utf-8')):
    if r['airport_ident'] not in apts or not r['frequency_mhz']: continue
    if not 108 <= float(r['frequency_mhz']) <= 137: continue  # aviation VHF only; drops typos in the source
    raw.setdefault(r['airport_ident'], {}).setdefault(r['type'], []).append(float(r['frequency_mhz']))
out = {}
for ident, ty in raw.items():
    f = {}
    for box, keys in pick.items():
        for k in keys:
            if k in ty:
                v = ('%.3f' % ty[k][0]).rstrip('0')
                v = v + '0' if v.endswith('.') else v
                f[box] = (k + ' ' if box == 'ATIS' and k != 'ATIS' else '') + v
                break
    # No CTAF listed: a towered field's CTAF is the tower frequency, an untowered field's is usually UNICOM
    if 'CTAF' not in f and ('TWR' in f or 'UNIC' in f): f['CTAF'] = f.get('TWR') or f['UNIC']
    if f: out.setdefault(ident, {})['f'] = f
for r in csv.DictReader(open(rwys, encoding='utf-8')):
    i = r['airport_ident']
    if i not in apts or r['closed'] == '1' or not r['le_ident'] or r['le_ident'].startswith('H'): continue
    try: hdg = round(float(r['le_heading_degT']), 1)
    except ValueError: hdg = None
    if hdg is None:
        try: hdg = (int(''.join(c for c in r['le_ident'] if c.isdigit())) * 10) % 360
        except ValueError: continue
    out.setdefault(i, {}).setdefault('r', []).append([r['le_ident'], r['he_ident'], hdg, int(float(r['length_ft'] or 0)), r['surface']])
json.dump(out, open(sys.argv[4], 'w'), separators=(',', ':'))
print(len(out), 'airports;', sum(1 for v in out.values() if 'f' in v), 'with frequencies;', sum(1 for v in out.values() if 'r' in v), 'with runways')
