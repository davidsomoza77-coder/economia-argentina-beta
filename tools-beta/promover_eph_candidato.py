"""Build an append-only EPH aggregate candidate; never change certified inputs."""
import argparse, hashlib, io, json, os, re, subprocess, sys, tempfile, zipfile
from pathlib import Path
from vigencia_eph import compare_known, nextq, discover, INDEX, validate_new
from recuperar_eph import download, convert
from deciles_eph import ZIP_2026T2, ORDEN_SHA, calcular

AGGREGATES = {"eph_series.js", "eph_aglo.js", "eph_trans.js", "eph_desoc.js", "eph_pobreza.js"}
FIXED = {"data.js", "mercado.js", "cotizaciones.js", "prov.js"}
MANIFEST = "manifiesto_datos.js"

def unique_keys(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("Clave JSON duplicada")
    return obj

def read_js(path, name):
    # reconstruir.py precedes ECO_MANIF with a generated comment. Never eval JS.
    m=re.fullmatch(r"\s*(?://[^\r\n]*[\r\n]\s*)?window\."+re.escape(name)+r"\s*=\s*(.*?)\s*;\s*",path.read_text(encoding="utf8"),re.S)
    if not m: raise ValueError("Formato inesperado: "+str(path))
    return json.loads(m[1], object_pairs_hook=unique_keys)

def write_js(path,name,value):
    path.write_text("window."+name+"="+json.dumps(value,separators=(",",":"),allow_nan=False)+";\n",encoding="utf8")

def micro_files(quarters):
    if not quarters or any(not re.fullmatch(r"20[0-9]{2}T[1-4]", q) for q in quarters):
        raise ValueError("Calendario de microdatos inválido")
    if quarters != sorted(set(quarters)):
        raise ValueError("Calendario de microdatos desordenado o repetido")
    return {f"microdatos/{kind}_{q}.js" for kind in ("eph", "hog") for q in quarters}

def file_hash(root, name):
    path = root/name
    if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root.resolve()):
        raise ValueError("Archivo ausente o ruta inválida: "+name)
    return hashlib.sha256(path.read_bytes()).hexdigest()

def identity(hashes):
    # Exact serialization used by reconstruir.py and preparar_sitio.verificar.
    return hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()[:20]

def verified_base(motor):
    if not (motor/MANIFEST).is_file() or (motor/MANIFEST).is_symlink() or (motor/"microdatos").is_symlink():
        raise ValueError("Base sin manifiesto canónico o con enlaces")
    manifest = read_js(motor/MANIFEST, "ECO_MANIF")
    hashes = manifest["archivos"]
    if not isinstance(hashes, dict) or identity(hashes) != manifest["id"]:
        raise ValueError("Identidad del manifiesto base incoherente")
    # Do not read paths supplied by the manifest until its inventory is checked.
    micro = {p.relative_to(motor).as_posix() for p in (motor/"microdatos").glob("*.js")}
    if set(hashes) != FIXED | AGGREGATES | micro:
        raise ValueError("Inventario base incompleto o no reconocido")
    for name, digest in hashes.items():
        if file_hash(motor, name) != digest:
            raise ValueError("Base certificada divergente: "+name)
    poverty = read_js(motor/"eph_pobreza.js", "EPH_POB")
    if micro != micro_files(poverty["micro"]) or poverty["micro"][-1] != poverty["q"][-1]:
        raise ValueError("Faltan pares de personas y hogares o difiere la cobertura")
    return manifest

def candidate_manifest(base, dest, quarters):
    added = micro_files(quarters)
    if added.intersection(base["archivos"]):
        raise ValueError("No se puede sustituir un microdato certificado")
    changed = AGGREGATES | added
    files = set()
    for p in dest.rglob("*"):
        if p.is_symlink():
            raise ValueError("Enlace en candidato")
        if p.is_file():
            files.add(p.relative_to(dest).as_posix())
    if files - {MANIFEST, "promocion.json"} != changed:
        raise ValueError("Inventario candidato incompleto o con archivos ajenos")
    hashes = {**base["archivos"], **{n:file_hash(dest, n) for n in sorted(changed)}}
    return {"id":identity(hashes), "archivos":hashes}

def checked_report(motor, quarantine):
    path = quarantine/"vigencia.json"
    if path.is_symlink():
        raise ValueError("Enlace en cuarentena")
    raw = path.read_bytes()
    report = json.loads(raw, object_pairs_hook=unique_keys)
    latest = read_js(motor/"eph_series.js", "EPH_SERIES")["q"][-1]
    if (report["ultimo_certificado"] != latest or report["ultimo_contraste"]["trimestre"] != latest
            or report["ultimo_contraste"]["coincide"] is not True):
        raise ValueError("Referencia histórica divergente")
    if not report["nuevos"]:
        if report["estado"] != "vigente" or report["ultimo_oficial"] != latest:
            raise ValueError("Cuarentena sin candidatos válidos")
    elif report["estado"] != "candidatos_pendientes_revision":
        raise ValueError("Cuarentena no aprobada para construir candidato")
    for item in report["nuevos"]:
        q = item["trimestre"]
        if (q != nextq(latest) or item["estado"] != "candidato_en_cuarentena"
                or file_hash(quarantine, f"eph_{q}.json") != item["sha256_compacto"]):
            raise ValueError("Calendario o compacto de cuarentena divergente")
        latest = q
    if report["ultimo_oficial"] != latest:
        raise ValueError("Calendario de cuarentena incompleto")
    return report, hashlib.sha256(raw).hexdigest()

def basket_hash(quarantine, expected=None):
    path = os.environ.get("EPH_CANASTAS_ARCHIVO")
    digest = os.environ.get("EPH_CANASTAS_SHA256")
    if path or digest:
        if not path or not digest or Path(path).is_symlink():
            raise ValueError("Referencia de canastas inválida")
        from canastas_eph import fetch_official
        fetch_official()  # Both environment variables are set, so this checks the pinned snapshot offline.
        return digest
    if expected is not None:
        # An artifact downloaded after CI must remain independently verifiable.
        return file_hash(quarantine, "canastas-oficiales.json")
    return None

def reglas_deciles(report):
    return {i["trimestre"]: ({"metodo":"orden_ipcf_2026T2","sha256":ORDEN_SHA}
            if i.get("sha256_zip")==ZIP_2026T2 else {"metodo":"orden_estable_archivo"})
            for i in report["nuevos"]}

def verify_candidate(motor, quarantine, dest):
    """Revalidate an isolated delta without copying it onto certified files."""
    base = verified_base(motor)
    report, digest = checked_report(motor, quarantine)
    if dest.is_symlink() or (dest/"promocion.json").is_symlink():
        raise ValueError("Enlace en candidato")
    evidence = json.loads((dest/"promocion.json").read_text(), object_pairs_hook=unique_keys)
    quarters = [item["trimestre"] for item in report["nuevos"]]
    if (evidence["base"] != report["ultimo_certificado"] or evidence["manifiesto_base"] != base["id"]
            or evidence["nuevos"] != quarters or evidence["estado"] != "candidato_agregado_no_publicado"
            or evidence["sha256_vigencia"] != digest
            or evidence.get("desempate_ipcf") != reglas_deciles(report)
            or (report["ultimo_oficial"] > "2026T2" and not evidence["sha256_canastas"])
            or evidence["sha256_canastas"] != basket_hash(quarantine, evidence["sha256_canastas"])):
        raise ValueError("Evidencia de promoción divergente")
    manifest = candidate_manifest(base, dest, quarters)
    if read_js(dest/MANIFEST, "ECO_MANIF") != manifest or evidence["manifiesto_candidato"] != manifest["id"]:
        raise ValueError("Manifiesto candidato divergente")
    return manifest

def stage(motor, quarantine, dest, fetch=download):
    base = verified_base(motor)
    report, digest = checked_report(motor, quarantine)
    baskets = basket_hash(quarantine)
    if dest.exists() or dest.is_symlink() or dest.resolve().is_relative_to(motor.resolve()):
        raise ValueError("El destino debe ser nuevo y estar separado de la base")
    if report["estado"]=="vigente":
        return False
    # datos_extra.py covers 2016T2–2026T2. Never let the processor fetch a
    # second, potentially different, snapshot for subsequent quarters.
    if report["ultimo_oficial"] > "2026T2" and not baskets:
        raise ValueError("El nuevo trimestre requiere canastas contrastadas")
    # Consumers see a complete, reverified candidate or no candidate at all.
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        pending = Path(tmp)/"candidate"
        build(motor, quarantine, pending, report, fetch)
        quarters = [item["trimestre"] for item in report["nuevos"]]
        manifest = candidate_manifest(base, pending, quarters)
        write_js(pending/MANIFEST, "ECO_MANIF", manifest)
        evidence = {
            "estado":"candidato_agregado_no_publicado", "base":report["ultimo_certificado"], "nuevos":quarters,
            "manifiesto_base":base["id"], "manifiesto_candidato":manifest["id"],
            "sha256_vigencia":digest, "sha256_canastas":baskets,
            "desempate_ipcf":reglas_deciles(report),
            "pendientes":["certificacion integral", "promocion a produccion"]
        }
        (pending/"promocion.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf8")
        verify_candidate(motor, quarantine, pending)
        pending.rename(dest)
    return True

def build(motor, quarantine, dest, report, fetch):
    series=read_js(motor/"eph_series.js","EPH_SERIES")
    aglo=read_js(motor/"eph_aglo.js","EPH_AGLO")
    latest=series["q"][-1]
    if latest!=report["ultimo_certificado"]: raise ValueError("Referencia histórica divergente")
    official=discover(fetch(INDEX).decode("utf8",errors="replace"))
    if (report["ultimo_oficial"] != max(official)
            or [x["trimestre"] for x in report["nuevos"]] != [q for q in official if q > latest]):
        raise ValueError("Cambió el conjunto de trimestres publicados")
    expected=nextq(latest)
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp); rawdir=root/"raw"; rawdir.mkdir(); out=root/"out";out.mkdir()
        for item in report["nuevos"]:
            q=item["trimestre"]
            if q!=expected or item["estado"]!="candidato_en_cuarentena" or official.get(q)!=item["url"]:
                raise ValueError("Candidato discontinuo o fuente divergente")
            raw=fetch(item["url"])
            if hashlib.sha256(raw).hexdigest()!=item["sha256_zip"]: raise ValueError("ZIP revisado: "+q)
            rows,metrics=convert(raw,int(q[:4]),int(q[-1]))
            validate_new(rows,metrics)
            if any(item.get(k)!=v for k,v in metrics.items()):
                raise ValueError("Métricas de cuarentena divergentes: "+q)
            compact=json.dumps(rows,separators=(",",":"),allow_nan=False).encode()
            if hashlib.sha256(compact).hexdigest()!=item["sha256_compacto"] or compact!=(quarantine/f"eph_{q}.json").read_bytes():
                raise ValueError("Compacto divergente: "+q)
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                (rawdir/f"individual_{q}.txt").write_bytes(z.read(metrics["archivo"]))
            expected=nextq(q)
        # Include the immediately preceding certified cut for longitudinal links.
        previous=fetch(official[latest])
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
            metodo=calcular(rawdir/f"individual_{q}.txt",item["sha256_zip"],n)
            if metodo!=reglas_deciles(report)[q]["metodo"]:
                raise ValueError("Regla de deciles divergente")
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
        fields=[key for key in old_des if key != "qs"]
        if set(fields)!=set(des)-{"qs"}: raise ValueError("Esquema longitudinal divergente")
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
        for k in ("cbt","pob"):
            if old_p["meta"][k][latest] != fresh["meta"][k][latest]:
                raise ValueError("Revisión de metadatos del trimestre anterior: "+k)
            for q in new["q"]:
                if q in old_p["meta"][k]: raise ValueError("Colisión en metadatos: "+q)
                old_p["meta"][k][q] = fresh["meta"][k][q]
        old_p["meta"]["ref"]=new["q"][-1]
        write_js(dest/"eph_pobreza.js","EPH_POB",old_p)
        for q in new["q"]:
            f=poverty_out/"microdatos"/f"hog_{q}.js"
            (dest/"microdatos"/f.name).write_bytes(f.read_bytes())

if __name__=="__main__":
    p=argparse.ArgumentParser()
    for k in ("motor","quarantine","dest"): p.add_argument("--"+k,type=Path,required=True)
    p.add_argument("--verificar",action="store_true")
    a=p.parse_args()
    if a.verificar:
        print("EPH_CANDIDATO_INTEGRIDAD",verify_candidate(a.motor,a.quarantine,a.dest)["id"])
    else:
        print("EPH_CANDIDATO",stage(a.motor,a.quarantine,a.dest))
