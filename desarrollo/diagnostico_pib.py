"""Diagnóstico reproducible de la publicación oficial de PIB 2026T3.
No altera datos de la aplicación. Archiva fuente, huella y estructura de planillas."""
import hashlib, json, re, urllib.request
from datetime import datetime, timezone
from pathlib import Path
import xlrd

URL="https://www.indec.gob.ar/ftp/cuadros/economia/sh_oferta_demanda_12_26.xls"
OUT=Path("evidencia-pib")
OUT.mkdir(exist_ok=True)
req=urllib.request.Request(URL,headers={"User-Agent":"ECONOMIA-Argentina-Beta/1.0","Accept":"*/*"})
with urllib.request.urlopen(req,timeout=90) as response:
    raw=response.read()
    assert response.status==200
    final_url=response.geturl()
assert len(raw)>1024
path=OUT/"sh_oferta_demanda_12_26.xls"
path.write_bytes(raw)
book=xlrd.open_workbook(file_contents=raw)
report={"url":URL,"url_final":final_url,"consulta_utc":datetime.now(timezone.utc).isoformat(),"sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw),"hojas":[]}
for sheet in book.sheets():
    def row(i):
        return {"fila":i,"celdas":[[j,sheet.cell_value(i,j)] for j in range(sheet.ncols) if sheet.cell_value(i,j)!=""]}
    muestras=set(range(min(35,sheet.nrows)))
    muestras.update(range(max(0,sheet.nrows-16),sheet.nrows))
    for i in range(sheet.nrows):
        if any(re.search(r"producto interno bruto|2026|precios corrientes|precios de 2004",str(sheet.cell_value(i,j)),re.I) for j in range(min(8,sheet.ncols))):
            muestras.add(i)
    report["hojas"].append({"nombre":sheet.name,"filas":sheet.nrows,"columnas":sheet.ncols,"muestras":[row(i) for i in sorted(muestras)]})
    print(sheet.name,sheet.nrows,sheet.ncols)
(OUT/"estructura.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
print(json.dumps(report,ensure_ascii=False)[:35000])
