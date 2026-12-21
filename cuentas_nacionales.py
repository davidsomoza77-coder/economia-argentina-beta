"""Cuadros de oferta y demanda globales del INDEC admitidos en el actualizador."""

import json
import math
import re
from pathlib import Path

import xlrd

INDEC = "https://www.indec.gob.ar"
ARCHIVO = "pbi_80-05_cuadro1.xls"
PAGINA_VIGENTE = INDEC + "/Nivel4/Tema/3/9/47"
TRIMESTRES = {romano: i for i, romano in enumerate(("I", "II", "III", "IV"), 1)}


def url_vigente(html):
    """Toma el cuadro original enlazado por INDEC y exige una edición inequívoca."""
    rutas = set(re.findall(rb'href="(/ftp/cuadros/economia/sh_oferta_demanda_\d{2}_\d{2}\.xls)"', html))
    if len(rutas) != 1:
        raise ValueError("INDEC: no se pudo identificar una sola edición de oferta y demanda globales")
    return INDEC + rutas.pop().decode("ascii")


def archivo_historico(raiz):
    carpeta = Path(raiz) / "indec/cuentas_nacionales"
    meta = json.loads((carpeta / "archivo.json").read_text(encoding="utf-8"))
    return carpeta / ARCHIVO, meta["archivos"][ARCHIVO]


def validar_calendario(filas, inicio, paso):
    meses = [int(d[:4]) * 12 + int(d[5:7]) - 1 for d, _ in filas]
    if not filas or filas[0][0] != inicio or any(b - a != paso for a, b in zip(meses, meses[1:])):
        raise ValueError("INDEC: cobertura inicial o calendario inesperados")
    if any(not math.isfinite(v) or v <= 0 for _, v in filas):
        raise ValueError("INDEC: valores no positivos o no finitos")


def leer_historico(libro):
    hoja = libro.sheet_by_name("niveles ")
    if (hoja.cell_value(2, 1) != "Millones de pesos, a precios de 1993"
        or " ".join(hoja.col_values(26, 7, 12)) != "PRODUCTO INTERNO BRUTO a precios de mercado"):
        raise ValueError("INDEC: unidad o columna de PIB histórico no reconocida")
    trimestral, anual, grupos = [], [], {}
    year = None
    for fila in range(14, hoja.nrows):
        etiqueta = hoja.cell_value(fila, 0)
        if isinstance(etiqueta, float) and etiqueta.is_integer():
            year = int(etiqueta)
            anual.append((f"{year}-01-01", float(hoja.cell_value(fila, 26))))
            grupos[year] = []
        elif etiqueta in TRIMESTRES:
            mes = 3 * TRIMESTRES[etiqueta] - 2
            valor = float(hoja.cell_value(fila, 26))
            trimestral.append((f"{year}-{mes:02d}-01", valor))
            grupos[year].append(valor)
    validar_calendario(trimestral, "1980-01-01", 3)
    validar_calendario(anual, "1980-01-01", 12)
    if trimestral[-1][0] != "2005-10-01" or anual[-1][0] != "2005-01-01":
        raise ValueError("INDEC: el archivo histórico no cubre todo el período 1980–2005")
    validar_totales(grupos, anual)
    return trimestral, anual


def validar_totales(trimestres, anuales):
    for fecha, total in anuales:
        xs = trimestres.get(int(fecha[:4]), [])
        if len(xs) != 4 or not math.isclose(math.fsum(xs) / 4, total, rel_tol=1e-6, abs_tol=1e-3):
            raise ValueError(f"INDEC: el promedio de los cuatro trimestres difiere del total anual de {fecha[:4]}")


def leer_vigente(libro, codigo, etiqueta):
    hoja = libro.sheet_by_name("cuadro 1")
    if "millones de pesos a precios de 2004" not in str(hoja.cell_value(1, 0)).casefold():
        raise ValueError("INDEC: se esperaba la serie original a precios de 2004")
    filas = [i for i, x in enumerate(hoja.col_values(0)) if str(x).strip() == codigo]
    if len(filas) != 1 or not str(hoja.cell_value(filas[0], 1)).casefold().startswith(etiqueta.casefold()):
        raise ValueError(f"INDEC: el código {codigo} no coincide con la definición esperada")
    year = None
    trimestral, anual, grupos = [], [], {}
    for col in range(2, hoja.ncols):
        y = re.match(r"^\s*(20\d{2})(?!\d)", str(hoja.cell_value(3, col)))
        if y:
            year = int(y[1])
        periodo = str(hoja.cell_value(4, col)).strip().casefold()
        q = re.match(r"^([1-4])\D*trimestre", periodo)
        v = hoja.cell_value(filas[0], col)
        if not year or v == "":
            continue
        if q:
            trimestral.append((f"{year}-{3 * int(q[1]) - 2:02d}-01", float(v)))
            grupos.setdefault(year, []).append(float(v))
        elif periodo == "total":
            anual.append((f"{year}-01-01", float(v)))
    validar_calendario(trimestral, "2004-01-01", 3)
    validar_calendario(anual, "2004-01-01", 12)
    validar_totales(grupos, anual)
    return trimestral, anual


def leer(src, body):
    libro = xlrd.open_workbook(file_contents=body)
    if src["formato_cuentas"] == "empalme_indec_1980_2005":
        trimestral, anual = leer_historico(libro)
    else:
        trimestral, anual = leer_vigente(libro, src["codigo"], src["etiqueta"])
    return (anual, "year") if src["frecuencia_nativa"] == "A" else (trimestral, "quarter")


def libro_consultado(crudos, huella):
    """Reutiliza el cuadro íntegro ya archivado por el conector de PIB cuando coincide."""
    carpeta = Path(crudos) / "indec/pibr"
    for ficha in reversed(sorted(carpeta.glob("*.meta.json"))):
        meta = json.loads(ficha.read_text(encoding="utf-8"))
        if meta.get("sha256") == huella and meta.get("archivo"):
            candidato = carpeta / Path(meta["archivo"]).name
            if candidato.is_file():
                return candidato
    return Path(crudos) / "indec/cuentas_nacionales" / (huella + ".xls")


def ruta_crudo(carpeta, archivo, crudos):
    """Resuelve una referencia compartida sin aceptar rutas ajenas a los crudos INDEC."""
    carpeta, crudos = Path(carpeta).resolve(), Path(crudos).resolve()
    path = (carpeta / archivo).resolve()
    if path.parent not in (carpeta, crudos / "indec/cuentas_nacionales", crudos / "indec/pibr"):
        raise ValueError("Ruta del crudo fuera de su almacenamiento")
    return path
