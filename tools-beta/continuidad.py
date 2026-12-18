"""Contrastar la API contra la descarga masiva de la misma edición sin sustituir observaciones."""
import argparse
from collections import Counter
import datetime as dt
import gzip
import hashlib
import json
import math
from pathlib import Path
from consultar_cobertura import address, batches, FREQ, retryable

STEP = {"R/P1M":1, "R/P3M":3, "R/P1Y":12}
MIN = {"R/P1M":36, "R/P3M":12, "R/P1Y":5}
TOL = 1e-6


def encode(x):
    return json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(",",":"), allow_nan=False)


def sha(data):
    return hashlib.sha256(data.encode()).hexdigest()


def period(date, step):
    d = dt.date.fromisoformat(date)
    if date != d.isoformat() or d.day != 1 or (d.month-1) % step:
        raise ValueError("fecha")
    return (12*d.year+d.month-1)//step


def numeric(v):
    return type(v) in (int, float) and math.isfinite(v)


def check_response(batch):
    ids, f, raw = batch["ids"], batch["f"], batch["texto"]
    if sha(raw) != batch["sha256"]:
        raise ValueError("huella de respuesta")
    body = json.loads(raw)
    meta, data = body["meta"], body["data"]
    if (not data or len(data) != body["count"] or len(data) >= 1000 or
            [m["field"]["id"] for m in meta[1:]] != ids or len(ids) != len(set(ids)) or
            meta[0]["frequency"] not in (f,FREQ[f]) or meta[0]["end_date"] != data[-1][0] or
            body["params"]["ids"] != ",".join(ids) or
            [x["id"] for x in body["params"]["identifiers"]] != ids or
            any(len(row) != len(ids)+1 for row in data)):
        raise ValueError("identidad o frecuencia")
    times = [period(row[0],STEP[f]) for row in data]
    if any(b != a+1 for a,b in zip(times,times[1:])):
        raise ValueError("calendario API")
    return body


def contrast(m, raw, field, remote, today, paired):
    """La primera y última fecha son observaciones reales, no límites del archivo."""
    f, key = m["frecuencia"],m["id"]
    step = STEP[f]
    if (field["field"]["id"] != key or field["field"].get("representation_mode") != "value"
            or not m["unidad"] or not m["fuente"] or field["field"].get("units") != m["unidad"]
            or field["dataset"].get("source") != m["fuente"]
            or field["dataset"].get("title") != m["dataset_titulo"]
            or field["distribution"].get("title") != m["distribucion_titulo"]
            or field["field"].get("description") != m["descripcion"]):
        return {"control":"metadatos"}
    if not remote or any(x is not None and not numeric(x) for _,x in remote):
        return {"control":"respuesta_invalida"}
    current = (12*today.year+today.month-1)//step
    times = [period(d,step) for d,_ in remote]
    if any(b != a+1 for a,b in zip(times,times[1:])):
        return {"control":"calendario"}
    valid = [(d,x) for (d,x),t in zip(remote,times) if t < current and numeric(x)]
    if not valid:
        return {"control":"sin_cierre"}
    first,last = valid[0][0],valid[-1][0]
    local = {d:v for d,v in raw if d >= "1950-01-01" and d <= m["fin"] and d >= m["inicio"]}
    combined = dict(remote)
    record = {"hasta":last}
    if last < m["fin"]:
        return {**record,"control":"api_anterior"}
    count,changes,maxdiff = 0,[],0
    # Cotejar todo el tramo, incluso si la API pierde el inicio o rellena un faltante.
    for d in sorted(set(local) | {d for d in combined if max(m["inicio"],"1950-01-01") <= d <= m["fin"]}):
        a,b = local.get(d), combined.get(d)
        if numeric(a) and numeric(b):
            diff = abs(a-b)/max(1,abs(a),abs(b))
            maxdiff = max(maxdiff,diff)
            count += 1
            if diff <= TOL:
                continue
        elif a is None and b is None:
            continue
        changes.append([d,a,b])
    record["comunes"] = count
    if changes:
        return {**record, "control":"revision", "diferencias":len(changes), "ejemplo":changes[0]}
    if count < MIN[f] or first > m["fin"] or not numeric(combined.get(m["fin"])):
        return {**record,"control":"solapamiento"}
    if last == m["fin"]:
        return {**record,"control":"coincide"}
    if paired:
        return {**record,"control":"con_original"}
    added = [[d,x] for d,x in valid if d > m["fin"]]
    if raw[-1][0] != m["fin"] or len(added) != period(last,step)-period(m["fin"],step):
        return {**record,"control":"hueco"}
    if len(added) > 24//step or m["calidad"]["constante"]:
        return {**record,"control":"revisar_tramo"}
    # Solo lectura opcional. El registro original y las columnas de los modelos previos no cambian.
    return {**record, "control":"ampliable", "extra":added, "max_rel":maxdiff}


def carry(result, old, base, raw):
    """Una revisión posterior de un valor incorporado se aísla hasta su conciliación."""
    if not old:
        return result
    prior = old.get("extra") or old.get("retenida")
    if not prior:
        return result
    revised = dict(raw)
    revised.update(result.get("extra",[]))
    pending = []
    for date,x in prior:
        v = revised.get(date)
        if not numeric(v) or abs(v-x)>TOL*max(1,abs(x),abs(v)):
            pending.append([date,x])
    if not pending:
        return result
    if (result["control"]=="sin_respuesta" and old.get("base")==base and old.get("extra")):
        return {**old, "sin_revalidar":True}
    return {"control":"revision_previa", "retenida":pending, "hasta":result.get("hasta"),
            "antes":old.get("antes") or old.get("sha256")}


def build(folder, incoming, previous=None, pending=False):
    manifest = json.loads((folder/"manifiesto.json").read_text())
    if incoming["masivo"] != manifest["id"]:
        raise ValueError("La consulta corresponde a otra versión")
    aliases = {v["id"] for v in json.loads((folder/"alias.json").read_text()).values()}
    catalog = {m["id"]:m for m in json.loads((folder/"catalogo.json").read_text())}
    expected = sorted((f,k) for f,ids in batches(folder) for k in ids)
    blocks,records,proofs={},{},[]
    if pending:
        if (not previous or previous["masivo"] != manifest["id"] or
                set(previous["series"]) != {k for _,k in expected}):
            raise ValueError("El reintento requiere la misma edición y universo")
        expected = [(f,k) for f,k in expected if retryable(previous["series"][k])]
        # Mantener la procedencia y el momento de los controles que no se repiten.
        index = {}
        for key, record in previous["series"].items():
            if retryable(record):
                continue
            pos = record["lote"]
            if pos not in index:
                index[pos] = len(proofs)
                proofs.append(previous["lotes"][pos])
            records[key] = {**record, "lote":index[pos]}
    if expected != sorted((b["f"],k) for b in incoming["lotes"] for k in b["ids"]):
        raise ValueError("Lotes incompletos")
    for batch in incoming["lotes"]:
        ids=batch["ids"]
        proof = {"fecha":batch.get("fecha"),"sha256":batch.get("sha256"),"url":address(ids)}
        idx = len(proofs)
        proofs.append(proof)
        body = check_response(batch) if "texto" in batch else None
        today = dt.datetime.fromisoformat(proof["fecha"]).astimezone(dt.timezone(dt.timedelta(hours=-3))).date() if body else None
        for j,key in enumerate(ids,1):
            m = catalog[key]
            block = m["bloque"]
            if block not in blocks:
                path = "bloques/"+block+".json"
                text = (folder/path).read_text()
                if sha(text) != manifest["archivos"][path]["sha256"]:
                    raise ValueError("Bloque alterado")
                blocks[block]=json.loads(text)
            raw=blocks[block][key]
            base = sha(encode([m["id"],m["unidad"],m["fuente"],m["descripcion"],m["dataset_titulo"],
                               m["distribucion_titulo"],m["frecuencia"],raw]))
            rec = {"control":"sin_respuesta"}
            if body:
                rec = contrast(m,raw,body["meta"][j],[(row[0],row[j]) for row in body["data"]],today,key in aliases)
            old=(previous or {}).get("series",{}).get(key)
            if old and old.get("extra") and old.get("lote") is not None:
                old={**old,**previous["lotes"][old["lote"]]}
            rec=carry(rec,old,base,raw)
            if batch.get("error") == "interrumpido por disponibilidad":
                # Si ya hubo un intento fallido en esta edición, conservar ese diagnóstico.
                rec["diferida"] = not (pending and old and not old.get("diferida"))
            if rec.get("sin_revalidar"):
                # Retener evidencia de la lectura anterior junto con su fecha real.
                pos=len(proofs)
                proofs.append({k:rec.pop(k) for k in ("fecha","sha256","url")})
            else:
                pos=idx
            if rec.get("extra") and key in aliases:
                rec={"control":"con_original","hasta":rec["hasta"]}
            records[key]={**rec,"lote":pos}
            if "extra" in rec:
                records[key]["base"]=base
    skipped = sum(bool(rec.get("diferida")) for rec in records.values())
    summary={"objetivo":len(records),"consultadas":len(records)-skipped,"omitidas":skipped,"controles":dict(Counter(r["control"] for r in records.values())),
             "nuevos":sum(len(r.get("extra",[])) for r in records.values()),
             "sin_revalidar":sum(bool(r.get("sin_revalidar")) for r in records.values()),
             "sin_respuesta":sum(len(b["ids"]) for b in incoming["lotes"] if "texto" not in b)-skipped}
    return {"version":1,"masivo":manifest["id"],"lotes":proofs,"series":records,"resumen":summary}


def initial(root):
    path=Path(__file__).with_name("cobertura_inicial.json.gz")
    if not path.exists():
        return None
    report=json.loads(gzip.decompress(path.read_bytes()))
    manifest=json.loads((root/"series-masivas/manifiesto.json").read_text())
    if manifest["id"] != report["masivo"]:
        return None
    expected={k for _,keys in batches(root/"series-masivas") for k in keys}
    if report["version"] != 1 or report["series"].keys() != expected:
        raise ValueError("Evidencia inicial incompatible")
    return report


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("motor",type=Path)
    p.add_argument("entrada",type=Path,nargs="?")
    p.add_argument("--pendientes",action="store_true")
    args=p.parse_args()
    if args.pendientes and not args.entrada:
        p.error("Se requiere una respuesta para reintentar")
    dest=args.motor/"beta_cobertura.json"
    previous=json.loads(dest.read_text()) if dest.exists() else initial(args.motor)
    report=build(args.motor/"series-masivas",json.loads(args.entrada.read_text()),previous,pending=args.pendientes) if args.entrada else previous
    if report is None:
        raise SystemExit("Falta el corte de cobertura para esta versión del catálogo")
    stats=report["resumen"]
    if (report["masivo"] != json.loads((args.motor/"series-masivas/manifiesto.json").read_text())["id"]
            or len(report["series"]) != stats["objetivo"] or stats["objetivo"] != stats["consultadas"]+stats["omitidas"]
            or stats["controles"] != Counter(r["control"] for r in report["series"].values())
            or stats["nuevos"] != sum(len(r.get("extra",[])) for r in report["series"].values())):
        raise ValueError("Corte de continuidad inconsistente")
    if args.entrada or not dest.exists():
        dest.write_text(encode(report))
    print("RELECTURA",encode(report["resumen"]))
