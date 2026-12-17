"""Official EPH release detection and quarantined candidates. Never overwrites certified data."""
import argparse, datetime as dt, hashlib, json, math, re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from recuperar_eph import download, convert

INDEX="https://www.indec.gob.ar/Institucional/Indec/BasesDeDatos/3"
INDEX_PUBLICO="https://www.indec.gob.ar/indec/web/Institucional-Indec-BasesDeDatos-3"
PAT=re.compile(r"^EPH_usu_([1-4])(?:er|do|to)?_?Trim_(20\d{2})_txt\.zip$",re.I)
class Links(HTMLParser):
    def __init__(self):
        super().__init__();self.hrefs=[]
    def handle_starttag(self,tag,attrs):
        if tag=="a":
            self.hrefs.extend(v for k,v in attrs if k=="href" and v)

def discover(html):
    parser=Links();parser.feed(html);found={}
    for href in parser.hrefs:
        u=urlsplit(urljoin(INDEX,href))
        if u.scheme!="https" or u.hostname not in ("indec.gob.ar","www.indec.gob.ar") or not u.path.startswith("/ftp/cuadros/menusuperior/eph/") or u.query or u.fragment:continue
        m=PAT.fullmatch(u.path.rsplit("/",1)[-1])
        if not m:continue
        k=m[2]+"T"+m[1]
        canonical="https://www.indec.gob.ar"+u.path
        if k in found and found[k]!=canonical:raise ValueError("Más de un enlace oficial candidato para "+k)
        found[k]=canonical
    if not found:raise ValueError("No se reconocen enlaces EPH ordinaria TXT: revisar el índice oficial")
    return dict(sorted(found.items()))

def nextq(k):
    y=int(k[:4]);t=int(k[-1]);return f"{y+1}T1" if t==4 else f"{y}T{t+1}"

def compare_known(metrics,expected):
    return expected.get("n")==metrics["n_total"] and expected.get("n_inc")==metrics["n_inc"] and all(isinstance(expected.get(f),(int,float)) and math.isclose(expected[f],metrics[f],rel_tol=1e-8,abs_tol=.00011) for f in ("y_oc","y_med"))

def validate_new(rows,metrics):
    n=metrics["n_compacto"]
    if n<10000 or n>metrics["n_total"] or any(len(v)!=n for v in rows.values()):raise ValueError("Tamaño/columnas fuera de controles")
    if set(rows["rg"])!={1,40,41,42,43,44} or set(rows["ag"])!={2,3,4,5,6,7,8,9,10,12,13,14,15,17,18,19,20,22,23,25,26,27,29,30,31,32,33,34,36,38,91,93}:raise ValueError("Cobertura distinta de los 32 códigos territoriales certificados (GBA desdoblado); revisar metodología")
    if any(x not in (1,2) for x in rows["sx"]) or any(x not in (0,1,2,3,4) for x in rows["es"]):raise ValueError("Clasificación demográfica o actividad modificada")
    if any(w<0 for w in rows["w"]) or any(w<0 for w in rows["wi"]) or sum(rows["w"])<=0:raise ValueError("Ponderación inválida")
    if not all(math.isfinite(metrics[k]) and metrics[k]>0 for k in ("y_oc","y_med")):raise ValueError("Ingresos de referencia inválidos")

def audit(html,ref,out,fetch=download):
    found=discover(html);hist=dict(zip(ref["q"],ref["nat"],strict=True));latest=max(hist)
    if latest not in found:raise ValueError("El último corte certificado no figura en el índice; revisar fuente")
    report={"enlaces_identificados":len(found),"indice_publico":INDEX_PUBLICO,"fecha":dt.datetime.now(dt.timezone.utc).isoformat(),"indice":INDEX,"ultimo_certificado":latest,"ultimo_oficial":max(found),"nuevos":[],"estado":"vigente"}
    # Recheck latest reference, detecting source revisions without overwriting.
    raw=fetch(found[latest]);rows,metrics=convert(raw,int(latest[:4]),int(latest[-1]))
    report["ultimo_contraste"]={"trimestre":latest,"coincide":compare_known(metrics,hist[latest]),"sha256_zip":hashlib.sha256(raw).hexdigest()}
    if not report["ultimo_contraste"]["coincide"]:report["estado"]="revision_oficial_pendiente"
    next_expected=nextq(latest)
    for k,url in found.items():
        if k<=latest:continue
        item={"trimestre":k,"url":url,"estado":"pendiente"}
        try:
            if k!=next_expected:raise ValueError("Hay un salto en el calendario de publicaciones")
            raw=fetch(url);item["sha256_zip"]=hashlib.sha256(raw).hexdigest()
            rows,metrics=convert(raw,int(k[:4]),int(k[-1]));validate_new(rows,metrics)
            payload=json.dumps(rows,separators=(",",":"),allow_nan=False).encode()
            (out/f"eph_{k}.json").write_bytes(payload)
            item.update(metrics);item.update({"sha256_compacto":hashlib.sha256(payload).hexdigest(),"estado":"candidato_en_cuarentena"})
            next_expected=nextq(k)
        except Exception as e:item.update({"estado":"error","error":str(e)[:500]})
        report["nuevos"].append(item)
    if report["nuevos"]:report["estado"]="candidatos_pendientes_revision" if all(x["estado"]=="candidato_en_cuarentena" for x in report["nuevos"]) and report["ultimo_contraste"]["coincide"] else "revision_requerida"
    return report

def main():
    p=argparse.ArgumentParser();p.add_argument("--reference",type=Path,required=True);p.add_argument("--out",type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    try:
        ref=json.loads(a.reference.read_text(encoding="utf8").split("=",1)[1].strip().rstrip(";"))
        report=audit(download(INDEX).decode("utf8",errors="replace"),ref,a.out)
    except Exception as e:report={"estado":"error","error":str(e)[:500],"indice":INDEX}
    (a.out/"vigencia.json").write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False),encoding="utf8")
    print("EPH_VIGENCIA "+json.dumps(report,ensure_ascii=False),flush=True)
    if report["estado"]!="vigente":raise SystemExit(1)
if __name__=="__main__":main()
