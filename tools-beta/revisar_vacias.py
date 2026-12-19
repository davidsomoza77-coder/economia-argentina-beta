"""Diagnóstico independiente, sin modificar los cortes ni incorporar observaciones."""
import hashlib
import json
import datetime as dt
from pathlib import Path
import time
import urllib.request
from fuentes_comercio import descargar, fuentes
from consultar_cobertura import address, ENDPOINT

KEYS = ['163.2_MUTAS_FLES_0_0_27', '164.2_SXTRACTTOS_0_0_51', '164.2_SZUCARERIA_0_0_32', '357.1_MENDOZA_RESTO__13', '357.1_MENDOZA_RUSIA__13', '357.1_MENDOZA_TOOZA__21', '357.1_MENDOZA_URUAY__15', '357.1_MISIONES_ANIA__17', '357.1_MISIONES_BICA__16', '357.1_MISIONES_BSIL__15', '357.1_MISIONES_CILE__14']

if __name__=="__main__":
    dest=Path("evidencia/detalle")
    descargar(dest, [(k,url) for k,url in fuentes() if k=="cuadros_19_11_25.xls"])
    registros=[]
    for k in KEYS:
        for i,url in enumerate([address([k]), ENDPOINT+k+"&format=json&metadata=full&limit=1000"]):
            item={"id":k, "url":url, "consulta":dt.datetime.now(dt.timezone.utc).isoformat()}
            try:
                req=urllib.request.Request(url,headers={"User-Agent":"Economia-Argentina-BETA/cobertura"})
                with urllib.request.urlopen(req,timeout=16) as res:
                    if res.status!=200 or res.url!=url:
                        raise ValueError("Respuesta inesperada")
                    data=res.read(1_000_001)
                if len(data)>1_000_000:
                    raise ValueError("Tamaño de respuesta inválido")
                b=json.loads(data)
                item.update(sha256=hashlib.sha256(data).hexdigest(), filas=len(b["data"]),
                            campo=b["meta"][1]["field"]["id"],archivo=k+"_"+str(i)+".json")
                (dest/item["archivo"]).write_bytes(data)
            except (ValueError, KeyError, IndexError, OSError) as exc:
                item["error"]=str(exc)[:140]
            registros.append(item)
            print(k,i,item.get("filas"),item.get("error"))
            time.sleep(.35)
    (dest/"vacias.json").write_text(json.dumps(registros,indent=2))
