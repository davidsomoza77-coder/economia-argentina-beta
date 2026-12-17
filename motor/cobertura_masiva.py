"""Comparar dumps por catálogo, para recuperar los omitidos en el dump global."""
import json,pathlib,concurrent.futures,sys,time
from motor.importacion_masiva import descargar,importar,BASE
OUT=pathlib.Path("bulk-catalogos");OUT.mkdir(exist_ok=True)
CATS=["sspm","snic","obras","bcra","turismo"]
def one(cat):
    d=OUT/cat;d.mkdir(exist_ok=True)
    try:
        m=d/"meta.csv";v=d/"valores.zip"
        hashes=[descargar(BASE+cat+"/series-tiempo-metadatos.csv",m),descargar(BASE+cat+"/series-tiempo-valores-csv.zip",v)]
        r=importar(m,v,d/"series.sqlite");r["fuentes"]=hashes
        return cat,r
    except Exception as e:return cat,{"error":str(e)}
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:report=dict(pool.map(one,CATS))
(OUT/"reporte.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
for k,v in report.items():print(k,json.dumps({a:b for a,b in v.items() if a!="fuentes"},ensure_ascii=False))
