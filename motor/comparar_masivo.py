"""Contraste de vintages: observa cambios de fuente, no certifica correcciones.
Mantiene separados nuevos períodos, valores revisados, faltantes y cambios de metadatos.
"""
import argparse,hashlib,json,pathlib
from collections import Counter,defaultdict
def read_verified(root,manifest,path):
    raw=(root/path).read_bytes()
    info=manifest["archivos"][path]
    if len(raw)!=info["bytes"] or hashlib.sha256(raw).hexdigest()!=info["sha256"]:raise ValueError("Huella inválida: "+path)
    return json.loads(raw)
def compare(old,new):
    manifests=[json.loads((p/"manifiesto.json").read_text()) for p in (old,new)]
    cats=[{m["id"]:m for m in read_verified(p,v,"catalogo.json")} for p,v in zip((old,new),manifests)]
    a,b=cats
    common=a.keys()&b.keys()
    groups=defaultdict(list)
    for id in sorted(common):groups[(a[id]["bloque"],b[id]["bloque"])].append(id)
    counts=Counter();details=[]
    for (ka,kb),ids in groups.items():
        x=read_verified(old,manifests[0],"bloques/"+ka+".json")
        y=read_verified(new,manifests[1],"bloques/"+kb+".json")
        for id in ids:
            m,n=a[id],b[id]
            aa=dict(x[id]);bb=dict(y[id])
            last=m["fin"];c=Counter();fields=[k for k in ("unidad","frecuencia","titulo","descripcion","fuente","dataset") if m.get(k)!=n.get(k)]
            for d in aa.keys()|bb.keys():
                v,z=aa.get(d),bb.get(d)
                if v==z:continue
                if v is None and z is not None:c["nuevos_periodos" if d>last else "rellenos_historicos"]+=1
                elif z is None:c["observaciones_retiradas"]+=1
                elif v!=z:c["valores_revisados"]+=1
            if fields:c["cambios_metadatos"]=len(fields)
            counts.update(c)
            if c:details.append({"id":id,"cambios":dict(c),"metadatos":fields})
    return {"version":1,"anterior":manifests[0]["id"],"actual_observaciones":manifests[1]["id"],
            "series_anteriores":len(a),"series_actuales":len(b),"series_comunes":len(common),
            "series_nuevas":sorted(b.keys()-a.keys()),"series_ausentes":sorted(a.keys()-b.keys()),
            "series_con_cambios":len(details),"conteos":dict(counts),"detalle":details,
            "nota":"Las diferencias describen cambios en descargas; no prueban error, discontinuidad o cambio de metodología."}
def attach(old,new):
    if not (old/"manifiesto.json").is_file():return None
    report=compare(old,new)
    manifest=json.loads((new/"manifiesto.json").read_text())
    # La identidad anterior y la identidad pre-revisión se guardan sin referencia circular.
    raw=json.dumps(report,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode()
    (new/"revisiones.json").write_bytes(raw)
    manifest["archivos"]["revisiones.json"]={"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}
    manifest["id"]=hashlib.sha256(json.dumps({"archivos":manifest["archivos"],"fuentes":manifest["fuentes"]},sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest()
    (new/"manifiesto.json").write_text(json.dumps(manifest,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print("REVISIÓN DE VINTAGES",json.dumps({k:v for k,v in report.items() if k not in ("detalle","series_nuevas","series_ausentes")},ensure_ascii=False))
    return report,manifest
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("old",type=pathlib.Path);a.add_argument("new",type=pathlib.Path);a.add_argument("--out",type=pathlib.Path,required=True);x=a.parse_args()
    r=compare(x.old,x.new);x.out.write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding="utf-8")
    print("CONTRASTE",json.dumps({k:v for k,v in r.items() if k not in ("detalle","series_nuevas","series_ausentes")},ensure_ascii=False))
