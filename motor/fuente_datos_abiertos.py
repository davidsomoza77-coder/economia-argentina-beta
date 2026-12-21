"""Ampliación de los dumps oficiales mediante el importador y las particiones existentes."""

from collections import Counter
from pathlib import Path
import sqlite3

from motor.calidad_masiva import LAG, aligned
from motor.fuentes_masivas import Descargas, escribir_json, procesar_lote
from motor.importacion_masiva import BASE, importar, leer_csv
from datetime import date
import json

META = "series-tiempo-metadatos.csv"
VALORES = "series-tiempo-valores-csv.zip"
# Las tasas de natalidad y mortalidad requieren confirmar la escala declarada;
# el histórico de defunciones identifica cantidades y jurisdicción.
DATASETS = {
    "obras": {
        "2": "Población", "3": "Infraestructura", "4": "Infraestructura",
        "5": "Infraestructura", "6": "Población", "7": "Población", "8": "Población",
        "10": "Mercado laboral e ingresos", "11": "Infraestructura",
        "12": "Mercado laboral e ingresos", "13": "Mercado laboral e ingresos",
        "15": "Infraestructura", "16": "Mercado laboral e ingresos",
        "21": "Infraestructura", "22": "Transporte", "28": "Infraestructura",
        "31": "Infraestructura",
    },
    "cultura": {"7cede781-9d4d-42d7-9329-b6c487dc405a": "Actividad"},
    "salud": {"76ce7d19-921d-4d17-bb20-73c1fe55f07e": "Población"},
    "sspre": {"Clasificadores presupuestarios": "Sector público"},
}


def descubrir(cache, work):
    raw, proof = cache.consultar(BASE + META)
    meta = work / "metadata.csv"
    meta.write_bytes(raw)
    universe = Counter()
    selected = Counter()
    with leer_csv(meta, {"catalogo_id", "dataset_id", "distribucion_id", "serie_id"}) as reader:
        for row in reader:
            cat, ds = row["catalogo_id"], row["dataset_id"]
            universe[(cat, ds, row["dataset_titulo"])] += 1
            if ds in DATASETS.get(cat, {}):
                selected[cat] += 1
    report = {"original": proof, "series": sum(universe.values()),
              "conjuntos": [{"catalogo": cat, "dataset": ds, "titulo": name, "series": n,
                             "estado": "cola" if ds in DATASETS.get(cat, {}) else "fuera de esta cola"}
                            for (cat, ds, name), n in sorted(universe.items())],
              "en_cola": dict(selected)}
    escribir_json(work / "inventario.json", report)
    return selected


def adquirir(work, horas):
    cache = Descargas(work, horas)
    sources = {}
    selected = descubrir(cache, work)

    def descargar(cat):
        directory = work / cat
        directory.mkdir(exist_ok=True)
        proofs = {}
        for category, name in (("metadata", META), ("valores", VALORES)):
            raw, proof = cache.consultar(BASE + cat + "/" + name)
            (directory / name).write_bytes(raw)
            proofs[category] = proof
        imported = importar(directory / META, directory / VALORES, directory / "series.sqlite")
        return {"originales": proofs, "importacion": imported}

    for cat, result, error in procesar_lote(sorted(selected), descargar, 3):
        sources[cat] = {"error": error} if error else result
    escribir_json(work / "lote.json", sources)
    return sources


def muestras(work):
    for cat, families in DATASETS.items():
        path = work / cat / "series.sqlite"
        if not path.is_file():
            continue
        with sqlite3.connect(path) as db:
            sql = """
                SELECT s.id, s.dataset, s.metadata
                FROM serie s JOIN disponibilidad d ON s.id = d.id
                WHERE d.estado = 'importada' AND d.n >= 2 ORDER BY s.id
            """
            for id_, dataset, info in db.execute(sql):
                if dataset not in families:
                    continue
                m = json.loads(info)
                f = m["indice_tiempo_frecuencia"]
                obs = list(db.execute("SELECT fecha, valor FROM observacion WHERE id=? ORDER BY fecha", (id_,)))
                if f not in LAG or any(not aligned(date.fromisoformat(d), f) for d, _ in obs):
                    yield id_, None, "Calendario distinto del declarado"
                    continue
                unit, desc = m["serie_unidades"], m["serie_descripcion"]
                if cat == "sspre" and "expresado en pesos argentinos" in desc.lower():
                    yield id_, None, "Unidad declarada en millones y descripción en pesos"
                    continue
                yield id_, (m, obs, families[dataset]), None
