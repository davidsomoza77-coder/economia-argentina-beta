"""Control independiente. Lee los cortes originales sin ejecutar JavaScript."""
from pathlib import Path
from collections import defaultdict
import json, sys, numpy as np
root, dest = map(Path, sys.argv[1:])
raw = json.loads((root/'armonizacion.json').read_text())
it = raw['canonicas']['116.3_TCRMA_0_M_36']
monthly = dict(it['observaciones'])
x, y, common, rates, sums = {}, {}, {}, {}, {}
for f in sorted([*root.glob('eph-historica/eph_*.json'), *root.glob('microdatos/eph_*.js')]):
    t = f.stem[4:]
    s = f.read_text()
    q = json.loads(s if f.suffix=='.json' else s.split(']=',1)[1].strip().rstrip(';'))
    d = f'{t[:4]}-{int(t[-1])*3-2:02}-01'
    group = {code:0 for code in q['ag']}
    denom = 0
    for age, occ, cat, w, code in zip(q['ed'],q['es'],q['co'],q['w'],q['ag'],strict=True):
        if age is not None and age>=14 and occ==1 and w is not None and w>0:
            denom += w
            if cat==3:
                group[code] += w
    sums[d] = group
    y[d] = sum(group.values())
    rates[d] = 100*y[d]/denom
    levels = [monthly.get(f'{d[:4]}-{int(d[5:7])+j:02}-01') for j in range(3)]
    if None not in levels:
        x[d] = sum(levels)/3
shared = set.intersection(*(set(g) for g in sums.values()))
for d, g in sums.items():
    common[d] = sum(g[c] for c in shared)
rows = {}
for d in sorted(y):
    lag = str(int(d[:4])-1)+d[4:]
    if lag in y and lag in x and d in x and x[lag] and y[lag]:
        rows[d] = [100*(y[d]/y[lag]-1),100*(x[d]/x[lag]-1),int(d=='2020-04-01')]
Y,X,D = np.array(list(rows.values())).T
b,_,rank,_ = np.linalg.lstsq(np.column_stack((np.ones(len(rows)),X,D)),Y,rcond=None)
assert rank==3 and sum(D)==1 and y['2020-04-01']>0
if raw['original']=='2c629fbbcf3164f099cb' and it['meta']['vintage'].startswith('f91ce647024a'):
    assert len(rows)==37 and y['2020-04-01']==7344854
    assert np.allclose(b,[2.147748,-.053477,-20.223495],atol=5e-7,rtol=0)
dest.write_text(json.dumps(dict(datos=raw['original'],edicion=it['meta']['vintage'],rows=rows,b=b.tolist(),
    y=y,x=x,comun=common,tasa=rates,codigos=sorted(shared)),indent=2))
print('REFERENCIA',len(rows),b,len(shared))
