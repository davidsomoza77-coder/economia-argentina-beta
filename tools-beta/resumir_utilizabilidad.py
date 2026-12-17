"""Export a human-readable one-row-per-series inventory and execute stratified Python requests."""
import argparse, csv, hashlib, json, math, pathlib, sys, warnings
from collections import Counter
from estimar_universal import run

def digest(p):
    h=hashlib.sha256()
    with p.open("rb") as f:
        for b in iter(lambda:f.read(1048576),b""):h.update(b)
    return h.hexdigest()

def main():
    p=argparse.ArgumentParser();p.add_argument("directory",type=pathlib.Path);a=p.parse_args();d=a.directory
    summary=json.loads((d/"resumen.json").read_text(encoding="utf8"))
    trs=("niv","vp","vi","dif","log","b100")
    methods=("mco_y","mco_x","iv_y","fgls_y","var_1","ardl_11","arima_solicitud","vecm_solicitud")
    columns=["id","origen","catalogo","titulo","unidad","frecuencia","carga","calendario","estado","n_filas","n_datos","inicio","fin","alertas","error","malla"]+[f"{tr}_{v}" for tr in trs for v in ("n","constante","casi_constante","racha_max")]+[f"{m}_{v}" for m in methods for v in ("estado","transformacion","n")]+["macro_eph_max_trimestres","macro_eph_41","macro_eph_9","conversiones_ok","conversiones_rechazadas"]
    n=0
    with (d/"series.jsonl").open(encoding="utf8") as src,(d/"inventario.csv").open("w",encoding="utf-8-sig",newline="") as dst:
        w=csv.DictWriter(dst,fieldnames=columns,delimiter=";");w.writeheader()
        for line in src:
            r=json.loads(line);o={k:r.get(k) for k in columns};n+=1
            # Spreadsheet formula injection guard on text fields.
            for k in ("id","titulo","unidad","catalogo"):
                if isinstance(o[k],str) and o[k][:1] in ("=","+","-","@"):o[k]="'"+o[k]
            o["alertas"]=" | ".join(r.get("alertas",[]));o["error"]=r.get("error_calendario") or r.get("error");o["malla"]=r.get("malla",{}).get("estado")
            for tr in trs:
                t=r.get("transformaciones",{}).get(tr,{})
                for k in ("n","constante","casi_constante","racha_max"):o[f"{tr}_{k}"]=t.get(k)
            for m in methods:
                v=r.get("metodos",{}).get(m,{})
                for k in ("estado","transformacion","n"):o[f"{m}_{k}"]=v.get(k)
            macro=list(r.get("macro_eph",{}).get("reglas",{}).values())
            o["macro_eph_max_trimestres"]=max((v.get("n",0) for v in macro if v.get("estado")=="ok"),default=0)
            o["macro_eph_41"]=any(v.get("completa_41") for v in macro);o["macro_eph_9"]=any(v.get("completa_9") for v in macro)
            conv=[x for v in r.get("conversiones",{}).get("destinos",{}).values() for x in v.values()]
            o["conversiones_ok"]=sum(x.get("estado")=="ok" for x in conv);o["conversiones_rechazadas"]=sum(x.get("estado")=="rechazado" for x in conv)
            w.writerow(o)
    assert n==summary["total"]
    sample=json.loads((d/"muestra_python.json").read_text(encoding="utf8"))
    results=[];counts=Counter()
    for x in sample:
        req=x["solicitud"];entry={k:x[k] for k in ("bucket","id","transformacion")};entry["metodo"]=req["metodo"];entry["n"]=len(req["filas"])
        try:
            with warnings.catch_warnings(record=True) as ws:
                warnings.simplefilter("always")
                result=run(req)
            json.dumps(result,allow_nan=False)
            entry.update(estado="ejecutado",advertencias=[str(w.message)[:300] for w in ws[:5]])
        except Exception as e:entry.update(estado="rechazado",error=str(e)[:500])
        results.append(entry);counts[entry["metodo"]+":"+entry["estado"]]+=1
    (d/"python_resultados.json").write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding="utf8")
    summary["python_ejecucion_estratificada"]=dict(counts)
    for name in ("inventario.csv","python_resultados.json"):
        f=d/name;summary["archivos"][name]={"bytes":f.stat().st_size,"sha256":digest(f)}
    (d/"resumen.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print("AUDITORIA_PYTHON",json.dumps({"muestra":len(results),"resultados":dict(counts),"ejemplos_rechazados":[r for r in results if r["estado"]=="rechazado"][:12]},ensure_ascii=False),flush=True)
if __name__=="__main__":main()
