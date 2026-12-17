"""Contraste del adaptador IPC contra el crudo archivado; no usa red."""
import csv, json, math, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from actualizar_datos import leer_pagina, FalloFuente
body = (ROOT / "crudos/indec/ipc/20261217T044129_indec_ipc_p0.csv").read_bytes()
try:
    contenido = body.decode("utf-8-sig")
except UnicodeDecodeError:
    contenido = body.decode("cp1252")
filas = list(csv.DictReader(contenido.splitlines(), delimiter=";"))
catalogo = json.loads((ROOT / "catalogo_series.json").read_text(encoding="utf-8"))["series"]
familia = {k:v for k,v in catalogo.items() if k.startswith("ipc")}
assert len(familia) == 60
for clave, cat in familia.items():
    src = next(s for s in cat["fuentes"] if s["fuente"] == "indec")
    pares, _, meta = leer_pagina(src, body)
    codigo, region = src.get("codigo","0"), src.get("region","Nacional")
    columna = src.get("columna","Indice_IPC")
    ref = {f'{f["Periodo"][:4]}-{f["Periodo"][4:]}-01':float(f[columna].replace(",", ".")) for f in filas if f["Codigo"]==codigo and f["Region"]==region and f[columna] not in ("NA","")}
    if src.get("transformacion") == "variacion_mensual":
        dates=sorted(ref)
        ref={b:100*(ref[b]/ref[a]-1) for a,b in zip(dates,dates[1:])}
        published={f'{f["Periodo"][:4]}-{f["Periodo"][4:]}-01':float(f["v_m_IPC"].replace(",",".")) for f in filas if f["Codigo"]==codigo and f["Region"]==region and f["v_m_IPC"] not in ("NA","")}
        assert all(abs(ref[d]-published[d])<=0.05001 for d in ref), clave
    assert dict(pares)==ref, clave
    assert max(ref)=="2026-11-01", clave
    assert meta["frecuencia"]=="month"
    if columna=="v_m_IPC" or src.get("transformacion")=="variacion_mensual":
        assert src.get("escala",1)==1
    else:
        assert math.isclose(ref["2016-12-01"],100)
    print(clave,max(ref),ref[max(ref)])
try:
    leer_pagina({"fuente":"indec","id":"ipc","codigo":"inexistente"},body)
except FalloFuente:
    pass
else:
    raise AssertionError("selección inválida no rechazada")
print("60 series contrastadas contra archivo archivado")
