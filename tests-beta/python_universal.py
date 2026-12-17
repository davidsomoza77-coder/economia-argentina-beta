"""Exercise the actual offline universal Python runner."""
import importlib.util
import pathlib
import numpy as np
import json
root=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("runner",root/"tools-beta/estimar_universal.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
rng=np.random.default_rng(72)
n=180
x=np.cumsum(rng.normal(size=n))
y=x+rng.normal(scale=.3,size=n)
dates=[f"{2000+i//12:04d}-{1+i%12:02d}-01" for i in range(n)]
def req(method, rows, params):
    k=rows.shape[1]
    return dict(version=1,metodo=method,parametros=params,frecuencia="R/P1M",fechas=dates,variables=[dict(id=f"x{i}") for i in range(k)],filas=rows.tolist(),contrato_muestra="ecoarg-muestra-temporal-v1",riesgo_metodologico=None)
a=req("ARIMA",np.diff(x,prepend=0)[:,None],dict(p=0,d=0,q=0))
v=req("VECM",np.column_stack([x,y]),dict(k_ar_diff=1,rank=1,deterministic="ci"))
for r in (a,v):
    out=m.run(r)
    assert out["solicitud"]==r and len(out["resultado"]["pronostico_12"])==12
    json.dumps(out,allow_nan=False)
    r["variables"][0]["conversion"]={"naturaleza":"estimado"}
    try:m.run(r)
    except ValueError:pass
    else:raise AssertionError("consentimiento ausente")
    r["riesgo_metodologico"]={"aceptacion_explicita":True,"inferencia":"omitida"}
    out=m.run(r)
    assert not any("errores" in k for k in out["resultado"])
    r["fechas"]=dates.copy();r["fechas"][3]=r["fechas"][2]
    try:m.run(r)
    except ValueError:pass
    else:raise AssertionError("calendario discontinuo")
print("Python universal: ARIMA/VECM, pronóstico, contrato, calendario y consentimiento OK")
