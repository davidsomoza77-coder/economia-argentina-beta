"""Build an append-only EPH aggregate candidate; never change certified inputs."""
import argparse, hashlib, io, json, os, re, subprocess, sys, tempfile, zipfile
from pathlib import Path
from vigencia_eph import compare_known, nextq, discover, INDEX, validate_new
from recuperar_eph import download, convert

def read_js(path, name):
    m=re.fullmatch(r"\s*window\."+name+r"\s*=\s*(.*?)\s*;\s*",path.read_text(encoding="utf8"),re.S)
    if not m: raise ValueError("Formato inesperado: "+str(path))
    return json.loads(m[1])

def write_js(path,name,value):
    path.write_text("window."+name+"="+json.dumps(value,separators=(",",":"),allow_nan=False)+";\n",encoding="utf8")

def stage(motor, quarantine, dest):
    report=json.loads((quarantine/"vigencia.json").read_text())
    if report["estado"]=="vigente": return False
    if report["estado"]!="candidatos_pendientes_revision" or not report["ultimo_contraste"]["coincide"]:
        raise ValueError("Cuarentena no aprobada para construir candidato")
    series=read_js(motor/"eph_series.js","EPH_SERIES")
    aglo=read_js(motor/"eph_aglo.js","EPH_AGLO")
    latest=series["q"][-1]
    if latest!=report["ultimo_certificado"]: raise ValueError("Referencia histórica divergente")
    official=discover(download(INDEX).decode("utf8",errors="replace"))
    expected=nextq(latest)
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp); rawdir=root/"raw"; rawdir.mkdir(); out=root/"out";out.mkdir()
        for item in report["nuevos"]:
            q=item["trimestre"]
            if q!=expected or item["estado"]!="candidato_en_cuarentena" or official.get(q)!=item["url"]:
                raise ValueError("Candidato discontinuo o fuente divergente")
            raw=download(item["url"])
            if hashlib.sha256(raw).hexdigest()!=item["sha256_zip"]: raise ValueError("ZIP revisado: "+q)
            rows,metrics=convert(raw,int(q[:4]),int(q[-1]))
            validate_new(rows,metrics)
            compact=json.dumps(rows,separators=(",",":"),allow_nan=False).encode()
            if hashlib.sha256(compact).hexdigest()!=item["sha256_compacto"] or compact!=(quarantine/f"eph_{q}.json").read_bytes():
                raise ValueError("Compacto divergente: "+q)
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                (rawdir/f"individual_{q}.txt").write_bytes(z.read(metrics["archivo"]))
            expected=nextq(q)
        # Include the immediately preceding certified cut for longitudinal links.
        previous=download(official[latest])
        if hashlib.sha256(previous).hexdigest()!=report["ultimo_contraste"]["sha256_zip"]:
            raise ValueError("Revisión del trimestre anterior")
        _,prev_metrics=convert(previous,int(latest[:4]),int(latest[-1]))
        if not compare_known(prev_metrics,series["nat"][-1]):
            raise ValueError("Referencia anterior divergente")
        env=dict(os.environ,ECOARG_EPH=str(rawdir),ECOARG_OUT=str(out))
        subprocess.run([sys.executable,str((motor/"procesar_eph.py").resolve())],env=env,check=True)
        new=read_js(out/"eph_series.js","EPH_SERIES")
        new_aglo=read_js(out/"eph_aglo.js","EPH_AGLO")
        if new["q"]!=[x["trimestre"] for x in report["nuevos"]]: raise ValueError("Trimestres regenerados divergentes")
        for q,n,item in zip(new["q"],new["nat"],report["nuevos"],strict=True):
            if not compare_known(item,n): raise ValueError("Indicadores nacionales divergentes: "+q)
            if {a["ag"] for a in new_aglo if a["q"]==q}!={2,3,4,5,6,7,8,9,10,12,13,14,15,17,18,19,20,22,23,25,26,27,29,30,31,32,33,34,36,38,91,93} or len([a for a in new_aglo if a["q"]==q])!=32: raise ValueError("Panel territorial incompleto")
        with zipfile.ZipFile(io.BytesIO(previous)) as z:
            (rawdir/f"individual_{latest}.txt").write_bytes(z.read(prev_metrics["archivo"]))
        (out/"microdatos").mkdir(exist_ok=True)
        subprocess.run([sys.executable,str((motor/"eph_panel.py").resolve()),",".join(new["q"])],env={k:v for k,v in env.items() if k!="SOLO_MICRO"},check=True)
        old_trans=read_js(motor/"eph_trans.js","EPH_TRANS")
        old_des=read_js(motor/"eph_desoc.js","EPH_DESOC")
        trans=read_js(out/"eph_trans.js","EPH_TRANS")
        des=read_js(out/"eph_desoc.js","EPH_DESOC")
        if des["qs"]!=[latest]+new["q"] or [t["q"] for t in trans]!=([latest]+new["q"][:-1]):
            raise ValueError("Calendario longitudinal divergente")
        if old_des["qs"]!=series["q"] or any(t["q"]>=latest for t in old_trans):
            raise ValueError("Histórico longitudinal incompatible")
        if any(t["n"]<=0 for t in trans):
            raise ValueError("Transición sin personas pareadas")
        fields=set(old_des)-{"qs"}
        if fields!=set(des)-{"qs"}: raise ValueError("Esquema longitudinal divergente")
        offset=len(series["q"])-1
        merged_des={k:old_des[k]+([v+offset for v in des[k]] if k=="q" else des[k]) for k in fields}
        merged_des["qs"]=series["q"]+new["q"]
        if len({len(merged_des[k]) for k in fields})!=1: raise ValueError("Columnas longitudinales divergentes")
        dest.mkdir(parents=True,exist_ok=True)
        write_js(dest/"eph_trans.js","EPH_TRANS",old_trans+trans)
        write_js(dest/"eph_desoc.js","EPH_DESOC",merged_des)
        (dest/"microdatos").mkdir(exist_ok=True)
        for q in new["q"]:
            f=out/"microdatos"/f"eph_{q}.js"
            (dest/"microdatos"/f.name).write_bytes(f.read_bytes())
        write_js(dest/"eph_series.js","EPH_SERIES",{"q":series["q"]+new["q"],"nat":series["nat"]+new["nat"]})
        write_js(dest/"eph_aglo.js","EPH_AGLO",aglo+new_aglo)
        poverty_out=root/"poverty"; poverty_out.mkdir()
        processor=Path(__file__).with_name("procesar_pobreza_actualizable.py")
        poverty_env=dict(env,EPH_POB_QUARTERS=json.dumps([latest]+new["q"]),
                         PYTHONPATH=str(motor.resolve())+os.pathsep+str(processor.parent))
        subprocess.run([sys.executable,str(processor),str(rawdir),str(poverty_out)],env=poverty_env,check=True)
        old_p=read_js(motor/"eph_pobreza.js","EPH_POB")
        fresh=read_js(poverty_out/"eph_pobreza.js","EPH_POB")
        if fresh["q"]!=[latest]+new["q"]:raise ValueError("Calendario pobreza incompleto")
        if old_p["q"]!=series["q"]:raise ValueError("Histórico pobreza incompatible")
        for k in ("nat","reg"):
            if old_p[k][-1]!=fresh[k][0]:raise ValueError("Revisión pobreza del corte anterior")
            old_p[k].extend(fresh[k][1:])
        old_p["q"].extend(new["q"])
        old_p["agl"].extend(a for a in fresh["agl"] if a["q"] in new["q"])
        for k,v in fresh["sem"].items():
            if k in old_p["sem"] and old_p["sem"][k]!=v:raise ValueError("Revisión semestral")
            old_p["sem"][k]=v
        old_p["micro"]=sorted(set(old_p["micro"]+new["q"]))
        for k in ("cbt","pob"):old_p["meta"][k].update(fresh["meta"][k])
        old_p["meta"]["ref"]=new["q"][-1]
        write_js(dest/"eph_pobreza.js","EPH_POB",old_p)
        for q in new["q"]:
            f=poverty_out/"microdatos"/f"hog_{q}.js"
            (dest/"microdatos"/f.name).write_bytes(f.read_bytes())
        # Candidate manifest: retain every unchanged certified hash.
        if (motor/"manifiesto_datos.js").is_file():
            manifest=read_js(motor/"manifiesto_datos.js","ECO_MANIF")
            hashes=manifest["archivos"]
            for name,digest in hashes.items():
                p=(motor/name).resolve()
                if not p.is_relative_to(motor.resolve()) or hashlib.sha256(p.read_bytes()).hexdigest()!=digest:
                    raise ValueError("Base certificada divergente: "+name)
            for p in dest.rglob("*"):
                if p.is_file() and p.suffix==".js":
                    hashes[p.relative_to(dest).as_posix()]=hashlib.sha256(p.read_bytes()).hexdigest()
            manifest["id"]=hashlib.sha256(json.dumps(hashes,sort_keys=True).encode()).hexdigest()[:20]
            write_js(dest/"manifiesto_datos.js","ECO_MANIF",manifest)
        evidence={"estado":"candidato_agregado_no_publicado","base":latest,"nuevos":new["q"],"pendientes":["certificacion integral","promocion a produccion"]}
        (dest/"promocion.json").write_text(json.dumps(evidence,ensure_ascii=False,indent=2),encoding="utf8")
    return True

if __name__=="__main__":
    p=argparse.ArgumentParser()
    for k in ("motor","quarantine","dest"): p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args()
    print("EPH_CANDIDATO",stage(a.motor,a.quarantine,a.dest))
