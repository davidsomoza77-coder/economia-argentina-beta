"""Segunda vía de datos.gob.ar. Lee lotes homogéneos sin remuestrear ni escribir la base."""
import argparse
import collections
import concurrent.futures
import datetime as dt
import hashlib
import itertools
import json
from pathlib import Path
import re
import time
import urllib.error
import urllib.request

ENDPOINT = "https://apis.datos.gob.ar/series/api/series/?ids="
FREQ = {"R/P1M": "month", "R/P3M": "quarter", "R/P1Y": "year"}


def batches(folder):
    catalog = json.loads((folder / "catalogo.json").read_text())
    aliases = {a["id"] for a in json.loads((folder / "alias.json").read_text()).values()}
    year = int(json.loads((folder / "calidad.json").read_text())["fecha"][:4])
    groups = collections.defaultdict(list)
    for m in catalog:
        if (m["catalogo"] != "sspm" or m["frecuencia"] not in FREQ
                or not m["calidad"]["calendario_valido"] or
                m["id"] in {"452.1_DERECHOS_EION_0_A_20_86","452.1_JUBILACIONVAS_0_A_36_30"}):
            continue
        if m["id"] not in aliases and int(m["calidad"]["ultimo"][:4]) < year-2:
            continue
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,120}", m["id"]):
            continue
        groups[m["frecuencia"]].append((m["dataset"], m["distribucion_titulo"], m["id"]))
    for f, entries in groups.items():
        # La API puede recortar el período común si se mezclan publicaciones.
        for _, part in itertools.groupby(sorted(entries), key=lambda x: x[:2]):
            ids = [row[-1] for row in part]
            for i in range(0, len(ids), 32):
                yield f, ids[i:i+32]


def address(ids):
    return ENDPOINT + ",".join(ids) + "&start_date=1950-01-01&limit=1000&start=0&format=json&metadata=simple"


def fetch(batch):
    f, ids = batch
    url = address(ids)
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Economia-Argentina-BETA/cobertura"})
            with urllib.request.urlopen(req, timeout=45) as response:
                if response.status != 200 or response.url != url:
                    raise ValueError("destino inesperado")
                raw = response.read(4_000_001)
            if len(raw) > 4_000_000:
                raise ValueError("respuesta excesiva")
            body = json.loads(raw)
            meta, rows = body["meta"], body["data"]
            if (len(meta) != len(ids)+1 or not rows or len(rows) >= 1000 or len(rows) != body["count"]
                    or [m["field"]["id"] for m in meta[1:]] != ids or
                    meta[0]["frequency"] not in (f, FREQ[f]) or meta[0]["end_date"] != rows[-1][0]
                    or any(len(row) != len(ids)+1 for row in rows)):
                raise ValueError("identidad, calendario o paginación "+str((len(meta)-1,len(rows),body.get("count"),meta[0].get("frequency"),meta[0].get("end_date"),rows[-1][0] if rows else None)))
            return dict(f=f, ids=ids, fecha=dt.datetime.now(dt.timezone.utc).isoformat(),
                        sha256=hashlib.sha256(raw).hexdigest(), texto=raw.decode("utf8"))
        except (OSError, KeyError, IndexError, TypeError, ValueError) as exc:
            reason = str(exc)[:110]
            if isinstance(exc, (ValueError, KeyError)) or getattr(exc,"code",None) in (400,404,422):
                break
            if attempt < 2:
                time.sleep(2**(attempt+1))
        finally:
            time.sleep(.35)
    return dict(f=f, ids=ids, error=reason)


def retryable(record):
    return record["control"] == "sin_respuesta" or bool(record.get("sin_revalidar"))


def prioritize(jobs, prior):
    # Si una edición se corta por tiempo, iniciar la siguiente por los grupos sin control.
    def rank(job):
        if any(prior.get(k,{}).get("diferida") for k in job[1]):
            return -1
        for key in job[1]:
            if key not in prior or retryable(prior[key]):
                return 0
        return 1
    return sorted(jobs, key=rank)


def download(jobs, seconds, workers=4, request=fetch, clock=time.monotonic):
    if seconds < 1 or not 1 <= workers <= 10:
        raise ValueError("Presupuesto o concurrencia inválidos")
    limit = clock() + seconds
    results = [None] * len(jobs)
    pos, failures, completed = 0, 0, 0
    running = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        while running or pos < len(jobs):
            # Terminar las consultas en curso sin enviar nuevos lotes fuera del presupuesto.
            while (pos < len(jobs) and len(running) < workers and
                    failures < 40 and clock() < limit):
                running[pool.submit(request, jobs[pos])] = pos
                pos += 1
            if not running:
                break
            ready, _ = concurrent.futures.wait(running, return_when=concurrent.futures.FIRST_COMPLETED)
            for task in ready:
                item = task.result()
                results[running.pop(task)] = item
                completed += 1
                if "error" in item:
                    print("PENDIENTE", item["ids"][0], item["error"], flush=True)
                    failures += 1
                else:
                    failures = 0
                if completed % 25 == 0 or completed == len(jobs):
                    print("CONSULTAS", completed, "de", len(jobs), flush=True)
    for i in range(pos, len(jobs)):
        f, ids = jobs[i]
        results[i] = dict(f=f,ids=ids,error="interrumpido por disponibilidad")
    if pos < len(jobs):
        print("LOTES_DIFERIDOS",len(jobs)-pos,flush=True)
    return results


def obtain(folder, dest, pending=None, previous=None, seconds=2100):
    jobs = list(batches(folder))
    if pending:
        prior=json.loads(pending.read_text())["series"]
        missing = [(f, [k for k in ids if retryable(prior[k])]) for f,ids in jobs]
        # Reducir el tamaño para el último grupo de fallos persistentes.
        size = 8 if sum(len(ids) for _,ids in missing) <= 100 else 32
        jobs = prioritize([(f,ids[i:i+size]) for f,ids in missing for i in range(0,len(ids),size)],prior)
    elif previous:
        jobs = prioritize(jobs, json.loads(previous.read_text())["series"])
    deadline = time.monotonic() + seconds
    results = download(jobs, seconds)
    # Un lote puede tener un calendario común incompatible aunque sus miembros sean válidos.
    # Reintentar sólo esos casos por separado sin alterar fechas ni completar valores.
    incompatible = [i for i,row in enumerate(results)
                    if len(row["ids"]) > 1 and row.get("error","").startswith("identidad, calendario o paginación")]
    if incompatible and deadline-time.monotonic() >= 1:
        singletons = [(results[i]["f"],[key]) for i in incompatible for key in results[i]["ids"]]
        replacements = download(singletons, max(1,int(deadline-time.monotonic())))
        results = [r for i,r in enumerate(results) if i not in incompatible]
        for r in replacements:
            if r.get("error")=="interrumpido por disponibilidad":
                r["error"]="respuesta agrupada incompatible"
        results.extend(replacements)
    manifest = json.loads((folder / "manifiesto.json").read_text())
    dest.write_text(json.dumps({"masivo":manifest["id"],"lotes":results},ensure_ascii=False,allow_nan=False))
    print("COBERTURA_API", json.dumps({"lotes": len(results), "consultadas": sum(len(r["ids"]) for r in results),
          "respuestas":sum(len(r["ids"]) for r in results if "texto" in r)}),flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder",type=Path)
    parser.add_argument("dest",type=Path)
    parser.add_argument("--pendientes",type=Path)
    parser.add_argument("--anterior",type=Path)
    parser.add_argument("--segundos",type=int,default=2100)
    a=parser.parse_args()
    obtain(a.folder,a.dest,a.pendientes,a.anterior,a.segundos)
