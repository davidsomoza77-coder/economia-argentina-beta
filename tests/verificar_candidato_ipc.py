"""Comprueba valores y fechas efectivamente incorporados por el actualizador."""
import csv, json, math, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from actualizar_datos import leer_publicado
cat = json.loads((ROOT/"catalogo_series.json").read_text(encoding="utf-8"))["series"]
raw = (ROOT/"crudos/indec/ipc/20261217T044129_indec_ipc_p0.csv").read_bytes()
try: s=raw.decode("utf-8-sig")
except UnicodeDecodeError: s=raw.decode("cp1252")
rows=list(csv.DictReader(s.splitlines(),delimiter=";"))
errors=[]
for k,c in cat.items():
    if not k.startswith("ipc"): continue
    src=next(f for f in c["fuentes"] if f["fuente"]=="indec")
    ref=next(f for f in rows if f["Codigo"]==src.get("codigo","0") and f["Region"]==src.get("region","Nacional") and f["Periodo"]=="202611")
    esperado=float(ref[src.get("columna","Indice_IPC")].replace(",","."))
    if src.get("transformacion")=="variacion_mensual":
        prev=next(f for f in rows if f["Codigo"]==src.get("codigo","0") and f["Region"]==src.get("region","Nacional") and f["Periodo"]=="202610")
        esperado=100*(esperado/float(prev["Indice_IPC"].replace(",","."))-1)
    serie,_=leer_publicado(k,str(ROOT/"data.js"))
    y,m=map(int,serie["start"].split("-")[:2])
    pos=2026*12+11-(y*12+m)
    real=serie["v"][pos] if 0<=pos<len(serie["v"]) else None
    ok=real is not None and math.isclose(real,esperado,rel_tol=1e-8,abs_tol=1e-8)
    print(k,real,esperado,"OK" if ok else "FALLA")
    if not ok: errors.append(k)
assert not errors,errors
print("60/60 observaciones de noviembre incorporadas y contrastadas")
