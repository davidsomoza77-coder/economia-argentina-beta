"""Audit official quarterly EPH archives in staging; never modifies production data."""
import argparse
import csv
import hashlib
import io
import json
import math
import re
import zipfile
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

BASE="https://www.indec.gob.ar/ftp/cuadros/menusuperior/eph/"
FIELDS={"ag":"AGLOMERADO","rg":"REGION","sx":"CH04","ed":"CH06","ne":"NIVEL_ED","es":"ESTADO","co":"CAT_OCUP","fo":"PP07H","y":"P21","w":"PONDERA","wi":"PONDIIO"}
REQUIRED=set(FIELDS.values())|{"ANO4","TRIMESTRE","PP3E_TOT","PP3F_TOT"}
LIMIT=100*1024*1024

def num(x):
    if x is None or not x.strip(): return None
    try: v=float(x.strip().replace(",","."))
    except ValueError: return None
    return v if math.isfinite(v) else None

def convert(raw,year,quarter):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        candidates=[i for i in z.infolist() if not i.is_dir() and re.search(r"(individual|personas).*\.(txt|csv)$",Path(i.filename).name,re.I)]
        if len(candidates)!=1: raise ValueError("Archivo individual no identificado inequívocamente")
        member=candidates[0]
        if member.file_size>LIMIT: raise ValueError("Archivo individual excede límite")
        text=io.TextIOWrapper(z.open(member),encoding="latin1",newline="")
        reader=csv.DictReader(text,delimiter=";")
        header=[v.strip().upper().lstrip("\ufeff") for v in (reader.fieldnames or [])]
        if len(header)!=len(set(header)) or not REQUIRED<=set(header): raise ValueError("Columnas faltantes: "+str(sorted(REQUIRED-set(header))))
        reader.fieldnames=header
        rows={k:[] for k in [*FIELDS,"h"]}
        total=0;inc=[]
        for row in reader:
            total+=1
            if num(row["ANO4"])!=year or num(row["TRIMESTRE"])!=quarter: raise ValueError("Período de fila incompatible")
            age=num(row["CH06"])
            y,w=num(row["P21"]),num(row["PONDIIO"])
            if num(row["ESTADO"])==1 and y is not None and y>0 and w is not None and w>0: inc.append((y,w))
            if age is None or age<14: continue
            for k,col in FIELDS.items():
                v=num(row[col])
                if k in ("ag","rg","sx","ed","es") and v is None: raise ValueError("Clave o clasificación requerida ausente")
                rows[k].append(round(v) if v is not None else (9 if k=="ne" else 0))
            hrs=[num(row[c]) for c in ("PP3E_TOT","PP3F_TOT")]
            rows["h"].append(round(sum(v for v in hrs if v is not None and 0<=v<999)))
        if total<1000 or not inc or not rows["ed"]: raise ValueError("Base demasiado pequeña o ingresos sin cobertura")
        sw=sum(w for _,w in inc); mean=sum(y*w for y,w in inc)/sw; cumulative=0;median=None
        for y,w in sorted(inc):
            cumulative+=w
            if cumulative>=sw/2: median=y;break
        return rows,{"n_total":total,"n_compacto":len(rows["ed"]),"n_inc":len(inc),"y_oc":mean,"y_med":median,"archivo":member.filename}

def download(url):
    req=Request(url,headers={"User-Agent":"EconomiaArgentina-BETA/1.0 (datos publicos INDEC)"})
    with urlopen(req,timeout=35) as r:
        u=urlsplit(r.geturl())
        if u.scheme!="https" or u.hostname not in ("indec.gob.ar","www.indec.gob.ar"): raise ValueError("Redirección no oficial")
        raw=r.read(LIMIT+1)
    if len(raw)>LIMIT: raise ValueError("Descarga excede límite")
    return raw

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--year",type=int,required=True)
    p.add_argument("--reference",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    a=p.parse_args()
    a.out.mkdir(parents=True,exist_ok=True)
    ref=json.loads(a.reference.read_text(encoding="utf8").split("=",1)[1].strip().rstrip(";"))
    hist=dict(zip(ref["q"],ref["nat"],strict=True)); report=[]
    for q in range(1,5):
        k=f"{a.year}T{q}"
        if k not in hist: continue
        item={"trimestre":k,"estado":"pendiente","fuente":"INDEC, www.indec.gob.ar"}
        url=BASE+{"2016T2":"EPH_usu_2doTrim_2016_txt.zip","2016T3":"EPH_usu_3erTrim_2016_txt.zip","2016T4":"EPH_usu_4toTrim_2016_txt.zip","2017T1":"EPH_usu_1er_Trim_2017_txt.zip"}.get(k,f"EPH_usu_{q}_Trim_{a.year}_txt.zip")
        item["url_candidata"]=url
        try:
            raw=download(url);item["sha256_zip"]=hashlib.sha256(raw).hexdigest()
            rows,metrics=convert(raw,a.year,q);item.update(metrics)
            expected=hist[k]
            item["contraste"]={field:{"referencia":expected.get(field),"calculado":metrics.get(field)} for field in ("y_oc","y_med","n_inc")}
            same=expected.get("n")==metrics["n_total"] and expected.get("n_inc")==metrics["n_inc"] and all(isinstance(expected.get(f),(int,float)) and math.isclose(expected[f],metrics[f],rel_tol=1e-8,abs_tol=0.00011) for f in ("y_oc","y_med"))
            item["estado"]="contraste_ok" if same else "diferencia_revisar"
            if same:
                payload=json.dumps(rows,separators=(",",":"),allow_nan=False)
                target=a.out/f"eph_{k}.json";target.write_text(payload,encoding="utf8")
                item["sha256_compacto"]=hashlib.sha256(payload.encode()).hexdigest()
        except Exception as e:
            item["estado"]="error_descarga_o_validacion";item["error"]=str(e)[:500]
        report.append(item);print("EPH_HISTORICA "+json.dumps(item,ensure_ascii=False),flush=True)
    (a.out/"auditoria.json").write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False),encoding="utf8")
    if not report or any(x["estado"]!="contraste_ok" for x in report): raise SystemExit(1)

if __name__=="__main__": main()
