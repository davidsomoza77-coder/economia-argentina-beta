"""Admite lotes oficiales en el esquema masivo existente y conserva cortes válidos."""

from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import re
import sqlite3

from actualizar_datos import FalloFuente
from motor import fuente_bcra as bcra, fuente_indec as indec, fuente_datos_abiertos as abiertos
from motor.calidad_masiva import norm, unidad_norm
from motor.comparar_masivo import read_verified
from motor.fuentes_masivas import escribir_json, periodo

CANALES = {"bcra-v4", "indec", *abiertos.DATASETS}
ID = re.compile(r"[A-Za-z0-9_.:-]+")
MARCAS = {"En miles de ARS": "Miles de pesos", "En millones de ARS": "Millones de pesos",
          "En millones de USD": "Millones de dólares", "En miles de USD": "Miles de dólares",
          "Índice (diciembre de 2016 = 100)": "Diciembre 2016=100"}


def leer(path, default=None):
    return json.loads(path.read_text()) if path.is_file() else default


def consultar(work, legacy):
    jobs = {
        "bcra-v4": (bcra.adquirir, (work / "bcra", legacy, 168, 4)),
        "indec": (indec.adquirir, (work / "indec", 72)),
        "datos-abiertos": (abiertos.adquirir, (work / "abiertos", 168)),
    }
    errors = {}
    with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
        requests = {name: pool.submit(f, *args) for name, (f, args) in jobs.items()}
        for name, job in requests.items():
            try:
                job.result()
            except (FalloFuente, OSError, ValueError, KeyError, sqlite3.Error) as error:
                errors[name] = f"{type(error).__name__}: {error}"
    return errors


def huellas(samples):
    return sorted({p["sha256"] for p in samples})


def muestras(work, consultar_fallidas):
    for path in sorted((work / "bcra/series").glob("*.json")):
        z = leer(path)
        m = z["metadata"]
        id_ = "bcra-v4-" + str(m["idVariable"])
        f = bcra.FRECUENCIAS[m["periodicidad"]]
        kind, category = m["tipoSerie"], m["categoria"]
        family = ("Sector externo" if kind == "Tipo de cambio" or "reservas" in norm(m["descripcion"])
                  else "Moneda y finanzas")
        proc = {"id_oficial": str(m["idVariable"]), "recurso": category, "url": bcra.URL,
                "fuente": bcra.CATALOGO, "familia": family, "naturaleza": kind,
                "unidad_original": m["unidadExpresion"], "moneda_declarada": m["moneda"],
                "cobertura_original": [m.get("primerFechaObservada", z["observaciones"][0][0]),
                                       m["ultFechaInformada"]],
                "actualizacion": "semanal", "originales_sha256": huellas(z["originales"])}
        yield (id_, bcra.PRODUCTOR, bcra.CATALOGO, category, category, m["descripcion"],
               " · ".join((m["descripcion"], category, kind)), m["unidadExpresion"], f), proc, z["observaciones"]
    for path in sorted((work / "indec/cuadros").glob("*.json")):
        for z in leer(path):
            proc = {"id_oficial": None, "recurso": z["resource_id"], "url": indec.HOST + z["resource_id"],
                    "fuente": indec.CATALOGO, "familia": z["familia"], "naturaleza": z["naturaleza"],
                    "unidad_original": z["unidad"], "licencia": z["licencia"],
                    "dimension": z["geografia_y_apertura"], "actualizacion": "por difusión",
                    "originales_sha256": huellas(z["originales"])}
            yield (z["id"], indec.PRODUCTOR, indec.CATALOGO, z["dataset"], z["resource_id"],
                   z["titulo"], z["descripcion"], z["unidad"], z["frecuencia"]), proc, z["observaciones"]
    data = leer(work / "abiertos/lote.json", {})
    for id_, sample, error in abiertos.muestras(work / "abiertos"):
        if error:
            consultar_fallidas[id_] = error
            continue
        m, obs, family = sample
        cat = m["catalogo_id"]
        if not m["dataset_fuente"] and cat != "salud":
            consultar_fallidas[id_] = "Productor primario sin declarar"
            continue
        if cat == "sspre" and norm(m["serie_titulo"]).startswith("producto interno bruto"):
            consultar_fallidas[id_] = "Referencia de PIB con escala en revisión"
            continue
        producer = m["dataset_fuente"] or "Ministerio de Salud · catálogo oficial"
        originals = (data.get(cat, {}).get("originales") or {}).values()
        closed = m["serie_discontinuada"].strip().lower() == "true"
        proc = {"id_oficial": id_, "recurso": m["distribucion_id"], "url": m["distribucion_url_descarga"],
                "fuente": "Datos Argentina", "familia": family, "unidad_original": m["serie_unidades"],
                "actualizacion": "archivo cerrado" if closed else "semanal",
                "originales_sha256": huellas(originals)}
        yield (id_, producer, cat, m["dataset_id"], m["distribucion_id"], m["serie_titulo"],
               m["serie_descripcion"], m["serie_unidades"], m["indice_tiempo_frecuencia"]), (proc, m), obs


def metadata(proc, entry, rows):
    info, source = proc if isinstance(proc, tuple) else (proc, {})
    return {**source, "dataset_titulo": source.get("dataset_titulo") or entry[3],
            "dataset_responsable": source.get("dataset_responsable") or entry[1],
            "distribucion_titulo": source.get("distribucion_titulo") or entry[4],
            "serie_indice_inicio": next(d for d, v in rows if v is not None),
            "serie_indice_final": next(d for d, v in reversed(rows) if v is not None),
            "procedencia": info}


def contenido(rows):
    clean = [(d, float(v) or 0.0) for d, v in rows if v is not None]
    digest = hashlib.sha256(json.dumps(clean, separators=(",", ":"), allow_nan=False).encode()).hexdigest()
    return digest, len({v for _, v in clean}) > 1


def clave_contenido(frequency, unit, n, start, end):
    return frequency, unidad_norm(MARCAS.get(unit, unit)), n, start, end


def recuperar(dest):
    manifest = leer(dest / "manifiesto.json")
    if manifest is None:
        return {}, {}
    catalog = read_verified(dest, manifest, "catalogo.json")
    groups = defaultdict(list)
    for row in catalog:
        if row["catalogo"] in CANALES and row.get("procedencia"):
            groups[row["bloque"]].append(row)
    recovered = {}
    for block, entries in groups.items():
        values = read_verified(dest, manifest, "bloques/" + block + ".json")
        for m in entries:
            p = m["procedencia"]
            entry = (m["id"], m["fuente"], m["catalogo"], m["dataset"], p["recurso"], m["titulo"],
                     m["descripcion"], m["unidad"], m["frecuencia"])
            source = {**m, "dataset_responsable": m["responsable"]}
            recovered[entry[0]] = (entry, (p, source), values[entry[0]])
    return recovered, manifest.get("fuentes", {}).get("expansion", {})


def insertar(db, entry, meta, rows):
    db.execute("INSERT INTO serie VALUES (?,?,?,?,?,?,?,?,?,?)",
               (*entry, json.dumps(meta, ensure_ascii=False, allow_nan=False)))
    db.executemany("INSERT INTO observacion VALUES (?,?,?)", ((entry[0], d, v) for d, v in rows))


def incorporar(base, work, dest, errores_fuente=None):
    work.mkdir(parents=True, exist_ok=True)
    previous, last_proofs = recuperar(dest)
    decisions, warnings, counts = {}, {}, Counter()
    incoming = list(muestras(work, warnings))
    with sqlite3.connect(base) as db:
        db.execute("PRAGMA foreign_keys=ON")
        indexed = defaultdict(list)
        for id_, f, u, n, start, end, source, title in db.execute("""
            SELECT s.id, s.frecuencia, s.unidad, d.n, d.inicio, d.fin, s.fuente, s.titulo
            FROM serie s JOIN disponibilidad d ON s.id=d.id WHERE d.estado='importada'
        """):
            indexed[clave_contenido(f, u, n, start, end)].append((id_, source, title, None))
        old_ids = {r[0] for r in db.execute("SELECT id FROM serie")}
        hashes = {}
        for entry, raw_meta, rows in incoming:
            id_, source, cat, _, _, title, _, unit, f = entry
            valid = {d: v for d, v in rows if v is not None}
            if (not ID.fullmatch(id_) or not unit.strip() or not title.strip() or len(valid) < 2
                    or len(dict(rows)) != len(rows) or any(periodo(d, f) != d for d, _ in rows)):
                decisions[id_] = "Metadatos, fechas o serie insuficientes"
                continue
            if id_ in old_ids:
                decisions[id_] = "Identificador ya presente"
                continue
            meta = metadata(raw_meta, entry, rows)
            prev = previous.get(id_)
            if prev:
                old_entry, old_meta, old_rows = prev
                old_valid = {d: v for d, v in old_rows if v is not None}
                if (old_entry[7:] != entry[7:] or any(d not in valid for d in old_valid)
                        or old_meta[0].get("naturaleza") != meta["procedencia"].get("naturaleza")):
                    decisions[id_] = "Cambio de contrato o pérdida de observaciones; se conserva el corte anterior"
                    continue
                for d in valid.keys() - old_valid.keys():
                    counts["periodos_nuevos" if d > max(old_valid) else "periodos_historicos_recuperados"] += 1
                counts["observaciones_revisadas"] += sum(valid[d] != old_valid[d] for d in old_valid)
            key = clave_contenido(f, unit, len(valid), min(valid), max(valid))
            fingerprint, nonconstant = contenido(rows)
            duplicate = None
            if nonconstant and not prev:
                for other, other_source, other_title, other_meta in indexed[key]:
                    same_source = norm(source) == norm(other_source)
                    if not same_source:
                        continue
                    if other not in hashes:
                        hashes[other] = contenido(db.execute(
                            "SELECT fecha,valor FROM observacion WHERE id=? ORDER BY fecha", (other,)))[0]
                    if hashes[other] != fingerprint:
                        continue
                    if norm(title) == norm(other_title) or (
                            cat == "indec" and other_meta and
                            meta["procedencia"].get("dimension") == other_meta.get("dimension") and
                            other_meta.get("recurso", "").split("/")[-1].startswith("serie_ipc_") and
                            meta["procedencia"]["recurso"].split("/")[-1].startswith("serie_ipc_")):
                        duplicate = other
                        break
                    warnings[id_] = {"coincidencia_numerica_sin_identidad": other}
            if duplicate:
                decisions[id_] = {"duplicado": duplicate}
                counts["duplicados_evitados"] += 1
                continue
            insertar(db, entry, meta, rows)
            old_ids.add(id_)
            indexed[key].append((id_, source, title, meta["procedencia"]))
            hashes[id_] = fingerprint
            previous.pop(id_, None)
            counts["procesadas_validas"] += 1
            if not prev:
                counts["series_nuevas"] += 1
                counts["observaciones_series_nuevas"] += len(valid)
        for id_, (entry, raw_meta, rows) in previous.items():
            if id_ in old_ids:
                raise ValueError(f"Identificador de expansión previo reasignado: {id_}")
            insertar(db, entry, metadata(raw_meta, entry, rows), rows)
            counts["cortes_previos_preservados"] += 1
    proof = dict(last_proofs)
    report = {"conteos": dict(counts), "excepciones": decisions, "advertencias": warnings,
              "fallos_fuente": errores_fuente or {}}
    escribir_json(work / "incorporacion.json", report)
    # Los SHA por serie se conservan en el catálogo. Excluir fechas de consulta
    # de la identidad evita un vintage diferente para una reconsulta idéntica.
    proof.update({name: {"canal": name} for name in sorted(CANALES)})
    return proof, report
