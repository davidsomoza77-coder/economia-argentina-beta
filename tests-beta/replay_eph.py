"""Replay the last certified EPH quarter as if it were newly released."""
import argparse, hashlib, html, json, shutil, tempfile, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools-beta"))
from promover_eph_candidato import read_js,write_js,stage,verified_base,verify_candidate,AGGREGATES,MANIFEST
from preparar_sitio import verificar
from integrar_eph import compact_hashes, copy_motor, integrate
from vigencia_eph import audit,discover,INDEX
from recuperar_eph import download

def diff_paths(a,b,key=""):
    """Nombres de campos agregados únicamente. Mantener la igualdad exacta."""
    if isinstance(a,dict) and isinstance(b,dict):
        for k in sorted(set(a)|set(b)):
            if k not in a or k not in b:
                yield key+"/"+k
            else:
                yield from diff_paths(a[k],b[k],key+"/"+k)
    elif isinstance(a,list) and isinstance(b,list) and len(a)==len(b):
        for i,(x,y) in enumerate(zip(a,b)):
            yield from diff_paths(x,y,key+"/"+str(i))
    elif a!=b:
        yield key

def contrast_sort(raw,item,motor,root,expected,candidate):
    """Aislar el orden de empates del mismo ZIP. El control del candidato es independiente."""
    import io,os,subprocess,zipfile
    import numpy as np
    rawdir=root/"contraste_raw"
    rawdir.mkdir()
    if hashlib.sha256(raw).hexdigest()!=item["sha256_zip"]:
        raise ValueError("Cambió el ZIP durante el contraste de reproducibilidad")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        (rawdir/"individual.txt").write_bytes(z.read(item["archivo"]))
    from deciles_eph import FIRMA, ZIP_2026T2, registro, firma, cargar_orden
    if firma()==FIRMA and item["sha256_zip"]==ZIP_2026T2:
        assert registro(rawdir/"individual.txt",item["sha256_zip"])==cargar_orden()
    modes={"candidato":candidate}
    for name,features in (("nativo",""),("sin_avx512","AVX512F"),("escalar","AVX2,AVX512F")):
        out=root/name
        out.mkdir()
        env=dict(os.environ,ECOARG_EPH=str(rawdir),ECOARG_OUT=str(out),NPY_DISABLE_CPU_FEATURES=features)
        subprocess.run([sys.executable,str((motor/"procesar_eph.py").resolve())],env=env,check=True)
        modes[name]=read_js(out/"eph_series.js","EPH_SERIES")["nat"][-1]
        script=Path(__file__).resolve().parents[1]/"tools-beta"/"deciles_eph.py"
        portable=subprocess.check_output([sys.executable,str(script),str(rawdir/"individual.txt"),
                                         item["sha256_zip"],str(out/"eph_series.json")],env=env)
        modes[name+"_portable"]=json.loads(portable)
    evidence={"numpy":np.__version__,"firma":firma(),"sha256_zip":item["sha256_zip"],"modos":{}}
    for name,result in modes.items():
        fields=list(diff_paths(expected,result))
        evidence["modos"][name]={"campos_distintos":len(fields),"primeros":fields[:10],
                                "solo_deciles":bool(fields) and all("/dec/" in x for x in fields)}
    print("EPH_REPRODUCIBILIDAD",json.dumps(evidence),flush=True)
    for key,values in modes.items():
        if key.endswith("_portable"):
            assert values==candidate==expected, "Resultado no reproducible en "+key
    return evidence

def index_through(raw, cutoff):
    """Replay only information available at the cutoff. Detection still uses the full index."""
    links = discover(raw.decode("utf8", errors="replace"))
    if cutoff not in links:
        raise ValueError("No se encontró el trimestre de reproducción")
    return "".join(f'<a href="{html.escape(url)}">TXT</a>' for q,url in links.items() if q <= cutoff).encode()

def prepare_base(motor, base, q):
    source = verified_base(motor)
    compact_hashes(motor, source)
    (base/"microdatos"/f"eph_{q}.json").unlink(missing_ok=True)
    removed = {f"microdatos/{kind}_{q}.js" for kind in ("eph", "hog")}
    for f in removed:
        (base/f).unlink()
    # Build the previous quarter's reference independently from the candidate.
    names = set(source["archivos"]) - removed
    hashes = {f:hashlib.sha256((base/f).read_bytes()).hexdigest() for f in sorted(names)}
    ident = hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()[:20]
    write_js(base/MANIFEST, "ECO_MANIF", {"id":ident, "archivos":hashes})
    assert verificar(base) == ident
    return source

def previous_quarter(motor,base,series,aglo,trans,des,pob):
    q,prev=series["q"][-1],series["q"][-2]
    copy_motor(motor,base)
    ref={"q":series["q"][:-1],"nat":series["nat"][:-1]}
    write_js(base/"eph_series.js","EPH_SERIES",ref)
    write_js(base/"eph_aglo.js","EPH_AGLO",[a for a in aglo if a["q"]!=q])
    write_js(base/"eph_trans.js","EPH_TRANS",[a for a in trans if a["q"]<prev])
    keep=[i for i,k in enumerate(des["q"]) if k<len(ref["q"])-1]
    write_js(base/"eph_desoc.js","EPH_DESOC",{k:([v[i] for i in keep] if k!="qs" else v[:-1]) for k,v in des.items()})
    import copy
    p=copy.deepcopy(pob)
    for k in ("q","nat","reg"):p[k].pop()
    p["agl"]=[a for a in p["agl"] if a["q"]!=q]
    p["micro"].remove(q)
    for k in ("cbt","pob"):p["meta"][k].pop(q)
    p["meta"]["ref"]=prev
    if q[-1] in "24":p["sem"].pop(q[:4]+"S"+("1" if q[-1]=="2" else "2"),None)
    write_js(base/"eph_pobreza.js","EPH_POB",p)
    source=prepare_base(motor,base,q)
    return ref,source

def replay(motor,out,web=None):
    out.mkdir(parents=True,exist_ok=True)
    series=read_js(motor/"eph_series.js","EPH_SERIES")
    aglo=read_js(motor/"eph_aglo.js","EPH_AGLO")
    trans=read_js(motor/"eph_trans.js","EPH_TRANS")
    des=read_js(motor/"eph_desoc.js","EPH_DESOC")
    pob=read_js(motor/"eph_pobreza.js","EPH_POB")
    q=series["q"][-1]
    assert des["qs"]==series["q"]
    with tempfile.TemporaryDirectory() as td:
        root=Path(td); base=root/"motor"
        quarantine=root/"quarantine";quarantine.mkdir()
        ref,source=previous_quarter(motor,base,series,aglo,trans,des,pob)
        ultima_descarga={}
        def fetch(url):
            raw=download(url)
            if url!=INDEX:
                ultima_descarga[hashlib.sha256(raw).hexdigest()]=raw
            return index_through(raw,q) if url==INDEX else raw
        report=audit(fetch(INDEX).decode("utf8"),ref,quarantine,fetch=fetch)
        (out/"deteccion.json").write_text(json.dumps(report,indent=2),encoding="utf8")
        assert report["estado"]=="candidatos_pendientes_revision", report
        assert [x["trimestre"] for x in report["nuevos"]]==[q], "Replay requires exactly one candidate"
        (quarantine/"vigencia.json").write_text(json.dumps(report),encoding="utf8")
        dest=root/"candidate"
        assert stage(base,quarantine,dest,fetch=fetch)
        if web is not None:
            item=report["nuevos"][0]
            values=read_js(dest/"eph_series.js","EPH_SERIES")["nat"][-1]
            evidence=contrast_sort(ultima_descarga[item["sha256_zip"]],item,base,root,series["nat"][-1],values)
            (out/"reproducibilidad.json").write_text(json.dumps(evidence,indent=2),encoding="utf8")
        checks={}
        for f,name,expected in [("eph_series.js","EPH_SERIES",series),("eph_aglo.js","EPH_AGLO",aglo),("eph_trans.js","EPH_TRANS",trans),("eph_desoc.js","EPH_DESOC",des)]:
            actual=read_js(dest/f,name)
            if f=="eph_aglo.js":
                key=lambda x:(x["q"],x["ag"])
                assert len({key(x) for x in actual})==len(actual)
                assert len({key(x) for x in expected})==len(expected)
                actual,expected=sorted(actual,key=key),sorted(expected,key=key)
            checks[f]=actual==expected
        old=(motor/"microdatos"/f"eph_{q}.js").read_text()
        new=(dest/"microdatos"/f"eph_{q}.js").read_text()
        checks["microdatos_ampliados"]=json.loads(old.split("]=",1)[-1].strip().rstrip(";"))==json.loads(new.split("]=",1)[-1].strip().rstrip(";"))
        pp=read_js(dest/"eph_pobreza.js","EPH_POB")
        for x in (pp,pob):x["agl"].sort(key=lambda a:(a["q"],a["ag"]))
        checks["pobreza"]=pp==pob
        def hog(p):return json.loads(p.read_text().split("]=",1)[1].strip().rstrip(";"))
        checks["hogares"]=hog(dest/"microdatos"/f"hog_{q}.js")==hog(motor/"microdatos"/f"hog_{q}.js")
        manifest=verify_candidate(base,quarantine,dest)
        untouched=set(source["archivos"])-AGGREGATES-{f"microdatos/{k}_{q}.js" for k in ("eph","hog")}
        checks["huellas_preservadas"]=(set(manifest["archivos"])==set(source["archivos"]) and
            all(manifest["archivos"][f]==source["archivos"][f] for f in untouched))
        original=verificar(base)
        assembled=root/"integrado"
        proof=integrate(base,quarantine,dest,assembled,web)
        checks["manifiesto_integrado"]=verificar(assembled)==manifest["id"]
        checks["base_intacta"]=verificar(base)==original and verificar(motor)==source["id"]
        checks["cobertura_integrada"]=set(proof["altas"])=={q}
        if web is not None:
            checks["sitio_candidato"]=proof["sitio_verificado"]
        shutil.copyfile(assembled/"integracion_eph.json",out/"integracion_eph.json")
        print("EPH_INTEGRACION",json.dumps(proof),flush=True)
        shutil.copyfile(dest/"promocion.json",out/"promocion.json")
        shutil.copyfile(dest/MANIFEST,out/MANIFEST)
        result={"trimestre":q,"controles":checks,"aprobado":all(checks.values()),
                "archivos":len(manifest["archivos"]),"preservados":len(untouched)}
        (out/"replay.json").write_text(json.dumps(result,indent=2),encoding="utf8")
        print("EPH_REPLAY",json.dumps(result),flush=True)
        assert result["aprobado"],result
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--motor",type=Path,required=True);p.add_argument("--out",type=Path,required=True)
    p.add_argument("--web",type=Path)
    a=p.parse_args();replay(a.motor,a.out,a.web)
