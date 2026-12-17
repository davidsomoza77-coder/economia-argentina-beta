"""Contraste directo de 22 conexiones: cabecera, niveles y tasas."""
import math,sys,json
from pathlib import Path
import xlrd
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from actualizar_datos import leer_pagina
cat=json.loads((ROOT/"catalogo_series.json").read_text())["series"]
files={"emae":ROOT/"crudos/indec/emae/20261217T044129_indec_emae_p0.xls","ipi":ROOT/"crudos/indec/ipi/20261217T044129_indec_ipi_p0.xls","isac":ROOT/"evidencia-actividad/sh_isac_2026.xls"}
n=0
for k,v in cat.items():
    for s in v["fuentes"]:
        if s["fuente"]!="indec" or s["id"] not in files or "hoja" not in s:continue
        raw=files[s["id"]].read_bytes()
        pairs,_,meta=leer_pagina(s,raw)
        assert len(pairs)==len(dict(pairs)) and meta["frecuencia"]=="month"
        sh=xlrd.open_workbook(file_contents=raw).sheet_by_name(s["hoja"])
        nums=[sh.cell_value(i,s["columna"]) for i in range(sh.nrows) if isinstance(sh.cell_value(i,s["columna"]),(int,float))]
        assert math.isclose(pairs[-1][1],nums[-1],rel_tol=1e-12),k
        print(k,pairs[-1]);n+=1
assert n==22,n
