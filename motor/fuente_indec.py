"""Descubrimiento de cuadros INDEC y lectura parametrizada de tablas temporales."""

import argparse
from collections import defaultdict
import csv
from dataclasses import dataclass
from datetime import date, datetime
import hashlib
import math
import json
from html.parser import HTMLParser
import io
from pathlib import Path
import re
from urllib.parse import urljoin, urlsplit

from motor.fuentes_masivas import Descargas, escribir_json, periodo, procesar_lote

HOST = "https://www.indec.gob.ar"
PORTADA = HOST + "/indec/web/Institucional-Indec-BasesDeDatos"
PRODUCTOR = "Instituto Nacional de Estadística y Censos (INDEC)"
CATALOGO = "indec"
LICENCIA = "https://creativecommons.org/licenses/by-sa/4.0/"


class Enlaces(HTMLParser):
    def __init__(self, raw):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.current = None
        self.feed(raw.decode("utf-8-sig"))

    def handle_starttag(self, tag, attrs):
        if tag in ("a", "button"):
            self.current = (dict(attrs), [])

    def handle_data(self, data):
        if self.current:
            self.current[1].append(data)

    def handle_endtag(self, tag):
        if tag in ("a", "button") and self.current:
            attrs, parts = self.current
            self.links.append((attrs, " ".join("".join(parts).split())))
            self.current = None


def descubrir(cache):
    raw, portada = cache.consultar(PORTADA)
    themes = {attrs["data-view"]: title for attrs, title in Enlaces(raw).links
              if re.fullmatch(r"Nivel3/Tema/(?:2|3|4)/\d+", attrs.get("data-view", ""))}
    if not themes:
        raise ValueError("El índice INDEC no contiene familias reconocidas")

    def listar(path):
        raw, proof = cache.consultar(urljoin(HOST, path))
        return Enlaces(raw).links, proof

    pages, resources, errors = {}, {}, {}
    for path, result, error in procesar_lote(sorted(themes), listar, 3):
        if error:
            errors[path] = error
            continue
        links, proof = result
        for attrs, title in links:
            path4 = attrs.get("data-view", "")
            if re.fullmatch(r"Nivel4/Tema/\d+/\d+/\d+", path4):
                pages[path4] = (themes[path], title, proof)
    for path, result, error in procesar_lote(sorted(pages), listar, 3):
        if error:
            errors[path] = error
            continue
        links, proof = result
        family, dataset, _ = pages[path]
        for attrs, title in links:
            link = attrs.get("href", "")
            # La aplicación oficial inserta estos enlaces en la raíz de su portal.
            url = urljoin(HOST + "/", link)
            parsed = urlsplit(url)
            extension = Path(parsed.path).suffix.lower()
            if parsed.netloc != urlsplit(HOST).netloc or parsed.scheme != "https" or extension not in (
                    ".csv", ".xls", ".xlsx"):
                continue
            resources.setdefault(url, {"organismo": PRODUCTOR, "fuente": CATALOGO,
                                       "dataset_id": path, "conjunto": dataset,
                                       "resource_id": parsed.path, "series_id": None,
                                       "titulo": title, "familia_economica": family,
                                       "descripcion": None, "url": url, "formato": extension[1:],
                                       "frecuencia": None, "unidad": None, "cobertura": None,
                                       "fecha_actualizacion": None, "licencia": LICENCIA,
                                       "estado_descubrimiento": "pendiente de esquema documentado",
                                       "indice": proof})
    return {"portada": portada, "temas": themes, "paginas": len(pages),
            "recursos": resources, "excepciones": errors}


def tabla_csv(raw):
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            text = raw.decode(encoding)
            dialect = csv.Sniffer().sniff(text[:16384], delimiters=";,\t")
            return csv.DictReader(io.StringIO(text), dialect=dialect)
        except UnicodeError:
            continue
    raise ValueError("Codificación CSV desconocida")


@dataclass(frozen=True)
class Cuadro:
    frecuencia: str
    fecha: str
    formato_fecha: str
    claves: tuple[str, ...]
    etiquetas: tuple[str, ...]
    medida: str
    unidad: str
    nombre: str
    tipo: str


MENSUAL, TRIMESTRAL, ANUAL = "R/P1M", "R/P3M", "R/P1Y"


def precios(columna, nombre, base, fecha="%Y-%m-%d", tipo="Índice"):
    return Cuadro(MENSUAL, "periodo", fecha, ("nivel_general_aperturas",),
                  ("nivel_general_aperturas",), columna, base, nombre, tipo)


CUADROS = {
    "indice_ipim.csv": precios("indice_ipim", "IPIM", "Índice (diciembre de 2015 = 100)"),
    "indice_ipib.csv": precios("indice_ipib", "IPIB", "Índice (diciembre de 2015 = 100)"),
    "indice_ipp.csv": precios("indice_ipp", "IPP", "Índice (diciembre de 2015 = 100)"),
    "indice_icc_general_capitulos.csv": precios("indice_icc", "ICC · capítulos", "Índice (enero de 2022 = 100)", "%d/%m/%Y"),
    "indice_icc_item_obra.csv": precios("indice_icc", "ICC · ítems de obra", "Índice (enero de 2022 = 100)", "%d/%m/%Y"),
    "indice_icc_variacion_general_capitulos.csv": precios("indice_icc", "ICC · variación mensual por capítulo", "%", "%d/%m/%Y", "Variación porcentual mensual"),
    "indice_icc_variacion_item_obra.csv": precios("variacion_indice_icc", "ICC · variación mensual por ítem", "%", "%d/%m/%Y", "Variación porcentual mensual"),
    "serie_ipc_aperturas.csv": Cuadro(MENSUAL, "Periodo", "%Y%m", ("Clasificador", "Codigo", "Region"),
                                    ("Descripcion_aperturas", "Region", "Clasificador"), "Indice_IPC",
                                    "Índice (diciembre de 2016 = 100)", "IPC · aperturas", "Índice"),
    "serie_ipc_divisiones.csv": Cuadro(MENSUAL, "Periodo", "%Y%m", ("Clasificador", "Codigo", "Region"),
                                     ("Descripcion", "Region", "Clasificador"), "Indice_IPC",
                                     "Índice (diciembre de 2016 = 100)", "IPC · divisiones", "Índice"),
    "base_servicios_internacionales_pais_cabps.csv": Cuadro(
        ANUAL, "Año", "%Y", ("CABPS2010", "Operación", "Código país"),
        ("Descripción CABPS2010", "Operación", "Descripción país"), "Millones de dólares",
        "Millones de USD", "Servicios internacionales · CABPS por país", "Flujo"),
    "base_servicios_internacionales_trim_pais.csv": Cuadro(
        TRIMESTRAL, "Trimestre", "trimestre", ("CódigoBP", "Operación", "Código_país"),
        ("Descripción_CódigoBP", "Operación", "Descripción_país"), "Millones_de_dólares",
        "Millones de USD", "Servicios internacionales · balanza de pagos por país", "Flujo"),
    "base_transferencias_personales.csv": Cuadro(
        TRIMESTRAL, "Trimestre", "trimestre", ("CódigoBP", "Operación", "Código_país"),
        ("Descripción_códigoBP", "Operación", "Descripción_país"), "Millones_de_dólares",
        "Millones de USD", "Transferencias personales · balanza de pagos por país", "Flujo"),
    "base_servicios_modo_suministro.csv": Cuadro(
        ANUAL, "Año", "%Y", ("CABPS2010", "Operación", "Modo"),
        ("Descrip_CABPS2010", "Operación", "Modo"), "Millones de dólares",
        "Millones de USD", "Servicios internacionales · modo de suministro", "Flujo"),
}


def fecha_cuadro(raw, cuadro):
    if cuadro.formato_fecha == "trimestre":
        match = re.fullmatch(r"(\d{4})([1-4])T", raw)
        if not match:
            raise ValueError(f"Trimestre inválido: {raw}")
        year, quarter = map(int, match.groups())
        day = date(year, 1 + (quarter - 1) * 3, 1)
    else:
        day = datetime.strptime(raw, cuadro.formato_fecha).date()
    return periodo(day.isoformat(), cuadro.frecuencia)


def cuadro_csv(raw, resource, cuadro, proof):
    reader = tabla_csv(raw)
    cols = {cuadro.fecha, *cuadro.claves, *cuadro.etiquetas, cuadro.medida}
    if not cols.issubset(reader.fieldnames or []) or len(set(reader.fieldnames)) != len(reader.fieldnames):
        raise ValueError(f"Columnas requeridas ausentes o duplicadas: {sorted(cols)}")
    values = defaultdict(dict)
    labels = defaultdict(set)
    rejected = {}
    file = Path(resource["resource_id"]).stem.lower()
    for row in reader:
        keys = tuple(row[col].strip() for col in cuadro.claves)
        id_ = file + "-" + hashlib.sha256(json.dumps(keys, ensure_ascii=False).encode()).hexdigest()[:16]
        try:
            if not all(keys) or None in row or any(value is None for value in row.values()):
                raise ValueError("Fila o dimensión incompleta")
            fecha = fecha_cuadro(row[cuadro.fecha].strip(), cuadro)
            text = row[cuadro.medida].strip()
            if text in ("", "NA", "..", "…", "///", "s"):
                value = None
            else:
                value = float(text.replace(".", "").replace(",", "."))
                if not math.isfinite(value):
                    raise ValueError("Valor no finito")
                if cuadro.tipo == "Índice" and value < 0:
                    raise ValueError("Índice negativo")
            if fecha in values[id_] and values[id_][fecha] != value:
                raise ValueError("Observaciones contradictorias en un mismo período")
            values[id_][fecha] = value
            labels[id_].add(tuple(row[col].strip() for col in cuadro.etiquetas))
        except ValueError as error:
            rejected[id_] = str(error)
    for id_, rows in values.items():
        if id_ in rejected:
            continue
        if sum(v is not None for v in rows.values()) < 2:
            rejected[id_] = "Menos de dos observaciones numéricas"
            continue
        title = cuadro.nombre + " · " + " · ".join(sorted({" · ".join(e) for e in labels[id_]}))
        yield {"id": "indec-" + id_, "titulo": title, "descripcion": resource["titulo"],
               "frecuencia": cuadro.frecuencia, "unidad": cuadro.unidad, "naturaleza": cuadro.tipo,
               "dataset": resource["conjunto"], "familia": resource["familia_economica"],
               "resource_id": resource["resource_id"], "licencia": resource["licencia"],
               "observaciones": sorted(rows.items()), "originales": [proof],
               "geografia_y_apertura": sorted(labels[id_])}
    yield rejected


def adquirir(work, horas):
    cache = Descargas(work, horas)
    inventory = descubrir(cache)
    options = [(url, resource) for url, resource in inventory["recursos"].items()
               if Path(resource["resource_id"]).name.lower() in CUADROS]
    snapshots = work / "cuadros"
    snapshots.mkdir(exist_ok=True)

    def descargar(item):
        url, resource = item
        raw, proof = cache.consultar(url)
        results = list(cuadro_csv(raw, resource, CUADROS[Path(resource["resource_id"]).name.lower()], proof))
        return results[:-1], results[-1]

    for item, result, error in procesar_lote(options, descargar, 3):
        url, resource = item
        if error:
            resource.update(estado_descubrimiento="fallo de descarga o esquema", error=error)
        else:
            samples, rejected = result
            resource.update(estado_descubrimiento="procesado", series=len(samples), excepciones=rejected)
            escribir_json(snapshots / (Path(url).stem.lower() + ".json"), samples)
    escribir_json(work / "inventario.json", inventory)
    return inventory


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--horas-cache", type=float, default=168)
    args = parser.parse_args()
    report = adquirir(args.work, args.horas_cache)
    print(f'{len(report["recursos"])} recursos en {report["paginas"]} páginas temáticas')
