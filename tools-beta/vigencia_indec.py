"""Compara períodos incorporados con las planillas primarias del INDEC, sin inferir valores."""
import argparse, datetime as dt, importlib, json, pathlib, sys
MINIMOS={"ipc":"2026-11","emae":"2026-09","ipi":"2026-10"}
def main():
    p=argparse.ArgumentParser();p.add_argument("--motor",type=pathlib.Path,required=True);p.add_argument("--estricto",action="store_true");a=p.parse_args()
    sys.path.insert(0,str(a.motor.resolve()))
    act=importlib.import_module("actualizar_datos")
    meta=json.loads((a.motor/"datos_meta.js").read_text(encoding="utf-8").split("window.ECO_META = ",1)[1].strip().rstrip(";"))
    out={}
    for k,minimo in MINIMOS.items():
        incorporado=meta["series"][k].get("ultimo_periodo")
        src={"fuente":"indec","id":k};url=act.url_de(src,"2017-01")
        try:
            status,body,intentos=act.descargar(url)
            if status!=200: raise ValueError(f"HTTP {status}")
            pares,_,_=act.leer_pagina(src,body)
            oficial=max(f[:7] for f,v in pares)
            if oficial<minimo or oficial>=dt.date.today().strftime("%Y-%m"):
                raise ValueError(f"período primario fuera de rango: {oficial}")
            error=None
        except Exception as exc:
            oficial=minimo;error=f"{type(exc).__name__}: {exc}"
        vigente=error is None and incorporado is not None and incorporado>=oficial
        out[k]={"fuente":url,"periodo_oficial":oficial,"incorporado":incorporado,"vigente":vigente,"error":error}
        print(k,json.dumps(out[k],ensure_ascii=False),flush=True)
    informe={"fecha":dt.datetime.now(dt.timezone.utc).isoformat(),"series":out,"vigente":all(x["vigente"] for x in out.values())}
    (a.motor/"beta_vigencia_indec.json").write_text(json.dumps(informe,ensure_ascii=False,indent=2),encoding="utf-8")
    if a.estricto and not informe["vigente"]:raise SystemExit("Vigencia INDEC no acreditada: no publicar candidato macro.")
if __name__=="__main__":main()
