"""Enumeración y descarga de los cuadros monetarios de la API oficial BCRA v4."""

import argparse
from collections import defaultdict
from datetime import date, datetime, timezone
import json
import math
from pathlib import Path

from actualizar_datos import BCRA, leer_pagina
from motor.fuentes_masivas import Descargas, escribir_json, periodo, procesar_lote

URL = BCRA.split("/monetarias/")[0] + "/Monetarias"
FRECUENCIAS = {"M": "R/P1M", "D": "R/P1D"}
PRODUCTOR = "Banco Central de la República Argentina (BCRA)"
CATALOGO = "bcra-v4"


def paginas(cargar, url_de, extraer, *, cuenta_restantes=False):
    offset, total = 0, None
    while total is None or offset < total:
        raw, proof = cargar(url_de(offset))
        document = json.loads(raw)
        page = document["metadata"]["resultset"]
        if document["status"] != 200 or page["offset"] != offset:
            raise ValueError("Identidad de página incorrecta")
        rows = extraer(raw, document)
        count = page["count"]
        if cuenta_restantes:
            count += offset
        if not isinstance(count, int) or count < 0 or (total is not None and total != count):
            raise ValueError("Total de paginación inconsistente")
        total = count
        if offset + len(rows) > total or (offset < total and not rows):
            raise ValueError("Página incompleta")
        yield rows, proof
        offset += len(rows)


def descubrir(cache):
    found, proof = {}, []
    for rows, source in paginas(cache.consultar, lambda n: f"{URL}?limit=1000&offset={n}",
                                lambda raw, j: j["results"], cuenta_restantes=True):
        for row in rows:
            key = row["idVariable"]
            if type(key) is not int or key <= 0 or key in found:
                raise ValueError("Identificador BCRA inválido o repetido")
            found[key] = row
        proof.append(source)
    return found, proof


def descargar_serie(cache, meta):
    id_ = meta["idVariable"]
    frecuencia = FRECUENCIAS[meta["periodicidad"]]
    inicio, fin = meta["primerFechaInformada"], meta["ultFechaInformada"]

    def extraer(raw, document):
        if [r["idVariable"] for r in document["results"]] != [id_]:
            raise ValueError("La respuesta corresponde a otra variable BCRA")
        return leer_pagina({"fuente": "bcra", "id": id_}, raw)[0]

    values, raw_dates, proofs = {}, set(), []
    for rows, proof in paginas(cache.consultar,
                               lambda n: BCRA.format(id=id_, desde=inicio, hasta=fin, lim=3000, off=n),
                               extraer):
        for day, value in rows:
            if not inicio <= day <= fin:
                continue
            key = periodo(day, frecuencia)
            if day in raw_dates or key in values:
                raise ValueError(f"Período ambiguo o fuera de cobertura: {day}")
            if value is not None and (type(value) not in (float, int) or not math.isfinite(value)):
                raise ValueError(f"Observación no numérica: {day}")
            raw_dates.add(day)
            values[key] = value
        proofs.append(proof)
    if (len(values) < 2 or max(raw_dates) != fin
            or values[periodo(fin, frecuencia)] != meta["ultValorInformado"]):
        raise ValueError("Cobertura o valor de cierre distintos del catálogo BCRA")
    return {"metadata": {**meta, "primerFechaObservada": min(raw_dates)},
            "observaciones": sorted(values.items()), "originales": proofs}


def macro_por_id(path):
    known = defaultdict(list)
    for key, row in json.loads(path.read_text())["series"].items():
        for ref in row["fuentes"]:
            if ref["fuente"] == "bcra":
                known[int(ref["id"])].append((key, row["f"]))
    return known


def adquirir(work, catalogo, horas, workers, frecuencia=None):
    cache = Descargas(work, horas)
    snapshots = work / "series"
    snapshots.mkdir(exist_ok=True)
    universe, proof = descubrir(cache)
    known = macro_por_id(catalogo)
    queue, exceptions = [], {}
    for id_, row in universe.items():
        freq = row["periodicidad"]
        if any(f == freq for _, f in known[id_]):
            exceptions[id_] = {"estado": "identidad macro", "claves": known[id_]}
        elif freq not in FRECUENCIAS or not all(row.get(k) for k in (
                "descripcion", "categoria", "tipoSerie", "unidadExpresion",
                "primerFechaInformada", "ultFechaInformada")):
            exceptions[id_] = {"estado": "metadatos insuficientes"}
        elif frecuencia is None or freq == frecuencia:
            queue.append(id_)
    queue.sort(key=lambda id_: (universe[id_]["periodicidad"] != "M",
                                universe[id_]["categoria"] == "Tasas de interés de préstamos", id_))
    escribir_json(work / "inventario.json", {"variables": universe, "originales": proof,
                                             "cola": queue, "excepciones": exceptions})
    def vigente(id_):
        sample = snapshots / f"{id_}.json"
        if not sample.is_file():
            return False
        stored = json.loads(sample.read_text())
        if stored["metadata"]["ultFechaInformada"] != universe[id_]["ultFechaInformada"]:
            return False
        return all((datetime.now(timezone.utc) - datetime.fromisoformat(p["consulta"])).total_seconds()
                   < horas * 3600 for p in stored["originales"])

    pending = [id_ for id_ in queue if not vigente(id_)]
    for id_, sample, error in procesar_lote(pending, lambda id_: descargar_serie(cache, universe[id_]), workers):
        if error:
            exceptions[id_] = {"estado": "descarga o esquema", "error": error}
        else:
            escribir_json(snapshots / f"{id_}.json", sample)
    report = {"descubiertas": len(universe), "encoladas": len(queue),
              "consultas_http": cache.solicitudes,
              "descargadas": len(queue) - sum(id_ in exceptions for id_ in queue),
              "excepciones": exceptions, "frecuencia": frecuencia, "fecha": date.today().isoformat()}
    escribir_json(work / "lote.json", report)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--catalogo", type=Path, default=Path("catalogo_series.json"))
    parser.add_argument("--horas-cache", type=float, default=168)
    parser.add_argument("--workers", type=int, choices=range(1, 7), default=4)
    parser.add_argument("--frecuencia", choices=FRECUENCIAS)
    args = parser.parse_args()
    report = adquirir(args.work, args.catalogo, args.horas_cache, args.workers, args.frecuencia)
    print({k: v for k, v in report.items() if k != "excepciones"})
