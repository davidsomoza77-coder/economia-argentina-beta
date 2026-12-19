"""Comparar los desacuerdos del archivo y la API con las distribuciones CSV del portal."""
import argparse
import csv
import datetime as dt
import gzip
import hashlib
import io
import json
import math
import re
import time
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

from continuidad import check_response, numeric, period, STEP, TOL, encode
from fuentes_comercio import fuentes

BASE = "https://infra.datos.gob.ar/catalog/sspm/dataset/"
SEED = Path(__file__).with_name("contraste_inicial.json.gz")
LIMIT = 12_000_000


def mismo(x, y):
    if x is None or y is None:
        return x is y
    return abs(x-y) <= TOL*max(1, abs(x), abs(y))


def distribucion(url):
    if not isinstance(url,str) or not url.startswith(BASE):
        raise ValueError("Servidor no admitido")
    m = re.fullmatch(r"(\d+)/distribution/(\d+[.]\d+)/download/[A-Za-z0-9_-][A-Za-z0-9._-]*[.]csv", url[len(BASE):])
    if not m or m[1] != m[2].split(".")[0]:
        raise ValueError("Ruta de distribución inválida")
    return m[2]


def tabla(data):
    reader = csv.reader(io.StringIO(data.decode("utf-8-sig")), strict=True)
    head = next(reader, [])
    if not head or head[0]!="indice_tiempo" or len(head)!=len(set(head)):
        raise ValueError("Encabezado ausente o ambiguo")
    rows = {}
    for row in reader:
        if len(row)!=len(head) or row[0] in rows or dt.date.fromisoformat(row[0]).isoformat()!=row[0]:
            raise ValueError("Fecha repetida o formato de fila no válido")
        rows[row[0]]=row
    if not rows:
        raise ValueError("CSV vacío")
    return head,rows


def columna(table, m):
    head,rows=table
    col=head.index(m["titulo"])
    if not col:
        raise ValueError("Columna temporal")
    ans={}
    for f,row in rows.items():
        period(f,STEP[m["frecuencia"]])
        v=float(row[col]) if row[col].strip() else None
        if v is not None and not math.isfinite(v):
            raise ValueError("Valor CSV inválido")
        ans[f]=v
    return ans


def evaluar(x,y,values,f):
    if f not in values:
        return "sin_fecha"
    v=values[f]
    if v is None:
        return "sin_valor"
    a,b=mismo(x,v),mismo(y,v)
    return "ambos" if a and b else "archivo" if a else "api" if b else "otro"


def filas(m,raw,remoto):
    lo,hi=max(m['inicio'],'1950-01-01'),m['fin']
    fechas={f for f in raw.keys() | remoto.keys() if lo<=f<=hi}
    return [(f,raw.get(f),remoto.get(f)) for f in sorted(fechas) if not mismo(raw.get(f),remoto.get(f))]


def comparar(m, ref, local, remote, values, detalle):
    present=[d for d,v in values.items() if numeric(v)]
    if not present:
        raise ValueError("Columna sin valores")
    out={"ultimo":max(present)}
    if remote is None:
        # Las 11 series sin respuesta se controlan en toda la historia, incluidas las fechas.
        corte={d:x for d,x in values.items() if m["inicio"]<=d<=m["fin"]}
        if local.keys()!=corte.keys() or any(not mismo(x,corte[d]) for d,x in local.items()):
            raise ValueError("Historia distinta o incompleta")
        out.update(resultado="historia",comunes=sum(numeric(x) for x in local.values()))
        return out
    dif=filas(m,local,remote)
    if not dif or len(dif)!=ref["diferencias"] or list(dif[0])!=ref["ejemplo"]:
        raise ValueError("Diferencias no reproducidas")
    counts=Counter()
    for f,x,y in dif:
        result=evaluar(x,y,values,f)
        counts[result]+=1
        detalle.writerow([m["id"],f,x,y,values.get(f),result])
    out.update(resultado=next(iter(counts)) if len(counts)==1 else "mixto",conteos=dict(counts),
               ejemplo=[dif[0][0],values.get(dif[0][0])])
    return out


class SinRedireccion(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):
        raise ValueError("Redirección no admitida")


def datos(url, folder, captured):
    code=distribucion(url)
    if captured is not None:
        path,meta=captured[url]
        raw=path.read_bytes()
        if hashlib.sha256(raw).hexdigest()!=meta["sha256"]:
            raise ValueError("Huella CSV inválida")
        return raw,meta
    time.sleep(.25)
    req=urllib.request.Request(url,headers={"User-Agent":"Economia-Argentina-BETA/conciliacion"})
    with urllib.request.build_opener(SinRedireccion).open(req,timeout=15) as res:
        if res.status!=200 or res.url!=url:
            raise ValueError("Respuesta inesperada")
        raw=res.read(LIMIT+1)
    if not raw or len(raw)>LIMIT:
        raise ValueError("Tamaño CSV inválido")
    meta={"consulta":dt.datetime.now(dt.timezone.utc).isoformat(),"url":url,
          "sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw)}
    (folder/(code+".csv")).write_bytes(raw)
    return raw,meta


def construir(root,proof,incoming,dest,captured=None,seconds=480):
    start=time.monotonic()
    catalog={m["id"]:m for m in json.loads((root/"catalogo.json").read_bytes())}
    if incoming["masivo"]!=proof["masivo"]:
        raise ValueError("Ediciones incompatibles")
    subjects={k:r for k,r in proof["series"].items() if r["control"]=="revision"}
    pending={k:r for k,r in proof["series"].items() if r["control"]=="sin_respuesta" and not r.get("diferida")}
    groups=defaultdict(list)
    seen=set()
    for batch in incoming["lotes"]:
        if subjects.keys().isdisjoint(batch["ids"]):
            continue
        b=check_response(batch)
        for i,key in enumerate(batch["ids"],1):
            if key not in subjects:
                continue
            if key in seen or proof["lotes"][subjects[key]["lote"]]["sha256"]!=batch["sha256"]:
                raise ValueError("Prueba API incompatible")
            seen.add(key)
            url=b["meta"][i]["distribution"].get("downloadURL","")
            groups[url if isinstance(url,str) else ""].append((key,{r[0]:r[i] for r in b["data"]}))
    if seen!=subjects.keys():
        raise ValueError("Faltan las respuestas de alguna revisión")
    fallback={name[:-4]:url for name,url in fuentes() if name.endswith(".csv")}
    for key in pending:
        code=key.split("_")[0]
        if code in fallback:
            groups[fallback[code]].append((key,None))
    blocks,records,files,errors={},{},{},{}
    folder=dest/"csv"
    folder.mkdir(exist_ok=True,parents=True)
    with (dest/"diferencias_csv.csv").open("w",newline="",encoding="utf-8-sig") as f:
        writer=csv.writer(f)
        writer.writerow(["id","periodo","archivo","api","csv","resultado"])
        for url,group in sorted(groups.items()):
            try:
                if time.monotonic()-start>=seconds:
                    raise ValueError("Descarga diferida")
                code=distribucion(url)
                if code in files:
                    raise ValueError("Distribución duplicada")
                data,meta=datos(url,folder,captured)
                table=tabla(data)
                files[code]=meta
            except (OSError,ValueError,KeyError,csv.Error) as exc:
                for k,_ in group:
                    errors[k]=str(exc)[:125]
                continue
            for k,remote in group:
                m,ref=catalog[k],proof["series"][k]
                bid=m["bloque"]
                if bid not in blocks:
                    blocks[bid]=json.loads((root/"bloques"/(bid+".json")).read_bytes())
                try:
                    out=comparar(m,ref,dict(blocks[bid][k]),remote,columna(table,m),writer)
                except ValueError as exc:
                    errors[k]=str(exc)[:125]
                    continue
                records[k]={**out,"distribucion":code,"respuesta":proof["lotes"][ref["lote"]]["sha256"]}
    (folder/"fuentes.json").write_text(encode(files))
    return {"version":1,"masivo":proof["masivo"],"series":records,"fuentes":files,"errores":errors}


def vigente(report,proof):
    if report["masivo"]!=proof["masivo"]:
        return {"version":1,"masivo":proof["masivo"],"series":{},"fuentes":{},"errores":{}}
    def activo(k,r):
        a=proof["series"].get(k)
        return a and ((a["control"]=="revision" and r.get("respuesta") and
                       r["respuesta"]==proof["lotes"][a["lote"]]["sha256"] and
                       a["diferencias"]==sum(r["conteos"].values())) or
                      (a["control"]=="sin_respuesta" and r["resultado"]=="historia"))
    return {**report,"series":{k:r for k,r in report["series"].items() if activo(k,r)}}


def main():
    p=argparse.ArgumentParser()
    p.add_argument("motor",type=Path)
    p.add_argument("dest",type=Path)
    p.add_argument("--entrada",type=Path)
    p.add_argument("--capturas",nargs="+",type=Path)
    a=p.parse_args()
    a.dest.mkdir(exist_ok=True,parents=True)
    proof=json.loads((a.motor/"beta_cobertura.json").read_bytes())
    saved=a.motor/"beta_conciliacion.json"
    if a.entrada:
        captured=None
        if a.capturas:
            captured={v["url"]:(d/k,v) for d in a.capturas for k,v in
                      json.loads((d/"fuentes.json").read_bytes()).items() if k.endswith(".csv")}
        report=construir(a.motor/"series-masivas",proof,json.loads(a.entrada.read_bytes()),a.dest,captured)
    elif saved.exists():
        report=json.loads(saved.read_bytes())
    else:
        report=json.loads(gzip.decompress(SEED.read_bytes()))
    report=vigente(report,proof)
    data=encode(report)
    saved.write_text(data)
    (a.dest/"conciliacion.json").write_text(data)
    print("CONTRASTE_CSV",len(report["fuentes"]),len(report["series"]),
          Counter(r["resultado"] for r in report["series"].values()),"incidencias",len(report["errores"]))


if __name__=="__main__":
    main()
