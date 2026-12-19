"""Revisar las unidades por campo en el catálogo abierto de Economía."""
from concurrent.futures import ThreadPoolExecutor
import json
import hashlib
import datetime as dt
from pathlib import Path
import re
import urllib.request
import time

DEST=Path("metadatos")
URL="https://infra.datos.gob.ar/catalog/sspm/data.json"


def obtener(url):
    for espera in [1,3,6]:
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Economia-Argentina-BETA/series"}),timeout=25) as req:
                if req.url!=url or req.status!=200:
                    raise ValueError("Respuesta no esperada")
                raw=req.read(60_000_001)
                if not 30<len(raw)<=60_000_000:
                    raise ValueError("Tamaño inválido")
                return raw
        except (OSError,ValueError) as exc:
            print(url,str(exc)[:100],flush=True)
            time.sleep(espera)


def contrastar(dist):
    ref=str(dist["identifier"])
    if not re.fullmatch(r"(432|442)[.]\d+",ref):
        return
    url=dist["downloadURL"]
    if not url.startswith("https://infra.datos.gob.ar/catalog/sspm/dataset/"+ref.split(".")[0]+"/distribution/"+ref+"/download/") or url.count("/")!=10 or not re.fullmatch("[a-zA-Z0-9._-]+[.]csv",url.split("/")[-1]):
        print(ref,"Ruta no prevista",flush=True)
        return
    cuerpo=obtener(url)
    if not cuerpo:
        return
    (DEST/(ref+".csv")).write_bytes(cuerpo)
    print(ref,len(cuerpo),flush=True)
    return {"archivo":ref+".csv","sha256":hashlib.sha256(cuerpo).hexdigest(),"fecha":dt.datetime.now(dt.timezone.utc).isoformat(),"url":url}


if __name__=="__main__":
    DEST.mkdir(exist_ok=True)
    raw=obtener(URL)
    datos=json.loads(raw)
    if datos.get("identifier")!="sspm":
        raise ValueError("Catálogo inesperado")
    select=[r for r in datos["dataset"] if str(r["identifier"]) in {"432","442"}]
    (DEST/"catalogo.json").write_text(json.dumps(select,ensure_ascii=False))
    distribuciones=[x for item in select for x in item["distribution"]]
    print(len(raw),len(distribuciones),flush=True)
    with ThreadPoolExecutor(max_workers=2) as pool:
        items=list(pool.map(contrastar,distribuciones))
    (DEST/"registro.json").write_text(json.dumps(dict(url=URL,sha256_catalogo=hashlib.sha256(raw).hexdigest(),archivos=[x for x in items if x]),indent=2))
