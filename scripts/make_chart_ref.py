"""Reference values for Build 0.3 chart tests, from pyproj (WGS-84 geodesics).
Writes test/chart_ref.json. Run: python3 scripts/make_chart_ref.py"""
import json
from pyproj import Geod
G = Geod(ellps='WGS84'); NM = 1852.0
routes = {
  'KCDW-KAVP': {'dep': [40.87523, -74.28135], 'dst': [41.33848, -75.72339], 'via': [41.0675, -74.5383]},   # via SAX VORTAC
  'PANC-PAFA': {'dep': [61.17432, -149.99619], 'dst': [64.8151, -147.85614], 'via': [63.0, -149.5]},
  'TJSJ-TJPS': {'dep': [18.43942, -66.00183], 'dst': [18.0083, -66.56301], 'via': [18.255, -66.15]},
}
out = {}
for k, r in routes.items():
    (a1, o1), (a2, o2), (va, vo) = r['dep'], r['dst'], r['via']
    az, _, s = G.inv(o1, a1, o2, a2); total = s / NM
    taps = []
    for frac, off in [(0.23, 1.2), (0.5, -0.7), (0.81, 1.9), (0.4, -6.0)]:
        d = total * frac
        lo, la, baz = G.fwd(o1, a1, az, d * NM)
        fwd_az = (baz + 180) % 360                       # course at that point
        side = 90 if off > 0 else -90
        tl, ta, _ = G.fwd(lo, la, fwd_az + side, abs(off) * NM)
        taps.append({'lat': ta, 'lon': tl, 'd': d, 'xtk': off})
    # via route: dep -> via -> dst, checkpoints every 10 NM along the path
    az1, _, s1 = G.inv(o1, a1, vo, va); az2, _, s2 = G.inv(vo, va, o2, a2)
    L1, L2 = s1 / NM, s2 / NM; cps = []
    d = 10.0
    while d < L1 + L2 - 3:
        if d <= L1: lo, la, _ = G.fwd(o1, a1, az1, d * NM)
        else: lo, la, _ = G.fwd(vo, va, az2, (d - L1) * NM)
        cps.append([d, la, lo]); d += 10
    out[k] = {**r, 'total': total, 'taps': taps, 'viaTotal': L1 + L2, 'leg1': L1, 'cps': cps}
json.dump(out, open('test/chart_ref.json', 'w'), indent=1)
print({k: round(v['total'], 2) for k, v in out.items()})
