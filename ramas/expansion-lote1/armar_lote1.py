"""Arma el lote 1 de expansión del catálogo (revisión 08, punto 80) en una rama aparte, sin tocar el catálogo estable.
Descubre series en la API de búsqueda de datos.gob.ar (INDEC) y en el listado de variables de la API del BCRA, deduplica contra el
catálogo estable y entre sí, infiere tipo y regla de agregación con reglas explícitas, y escribe catalogo_lote1.json.
Una serie solo cuenta como efectiva cuando una corrida real la publica y la auditoría histórica la certifica."""
import json, os, re, unicodedata, urllib.parse, urllib.request
AQUI = os.path.dirname(os.path.abspath(__file__))
CAT = json.load(open(os.path.join(AQUI, "..", "..", "catalogo_series.json"), encoding="utf-8"))
usados = {(f["fuente"], str(f["id"])) for c in CAT["series"].values() for f in c["fuentes"]}
UA = {"User-Agent": "ECONOMIA-Argentina/lote1"}
def get(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60))
def slug(s, pre):
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    return pre + "_" + re.sub(r"[^a-z0-9]+", "_", s).strip("_")[:40]
lote, claves, vistos = {}, set(), set()
def agregar(k, entry):
    base, i = k, 2
    while k in claves or k in CAT["series"]:
        k = f"{base}_{i}"; i += 1
    claves.add(k); lote[k] = entry
# ---------- INDEC vía datos.gob.ar
FAM = [("EMAE", r"^11\.3_", "Actividad", "indice", "emae", ["actividad", "EMAE por sector"]),
       ("IPI Divisiones y Subclases", r"^453\.2_", "Actividad", "indice", "ipi", ["industria", "IPI por división"]),
       ("Utilización de la capacidad instalada", r"^31\.3_", "Actividad", "tasa", "uci", ["industria", "capacidad instalada"]),
       ("Ventas supermercados", r"^455\.1_", "Consumo", "flujo", "super", ["consumo", "supermercados"]),
       ("Indicador sintético de la actividad de la construcción", r"^33\.4_ISAC", "Actividad", "indice", "isac", ["construcción", "insumos"]),
       ("Canasta básica", r"^150\.1_", "Ingresos", "precio", "cba", ["pobreza", "canastas"])]
for q, pat, categ, tipo, pre, et in FAM:
    d = get("https://apis.datos.gob.ar/series/api/search/?" + urllib.parse.urlencode({"q": q, "limit": 200}))
    for x in d["data"]:
        f = x["field"]
        if not re.match(pat, f["id"]) or f["frequency"] != "R/P1M" or f["time_index_end"] < "2026-06-01" or ("datosgob", f["id"]) in usados or f["id"] in vistos:
            continue
        if "INDEC" not in (x["dataset"].get("source") or ""):
            continue
        vistos.add(f["id"])
        nom = f["description"].strip().rstrip(".")
        if pre == "super" and not re.search(r"\b(Total|Ventas totales|Salón|Canales)\b", nom, re.I) and len([k for k in lote if k.startswith("super")]) >= 8:
            continue
        u = f["units"] or ""
        agregar(slug(nom.replace("EMAE.", "").replace("IPI Divisiones y Subclases", "").replace("Indicador sintético de la actividad de la construcción. Insumos.", ""), pre),
                {"nombre": nom, "f": "M", "fuentes": [{"fuente": "datosgob", "id": f["id"]}], "tipo": tipo, "unidad": "%" if tipo == "tasa" else u, "categoria": categ, "etiquetas": et,
                 "licencia": "Licencia abierta del Portal de Datos Abiertos (CC BY 4.0)", "empalme": {"solapamiento_min": 3, "tolerancia": 0.01}, "politica_na": "na", "rango": [-1e13, 1e13],
                 "lote": "lote1", "descubierta_en": "apis.datos.gob.ar/series/api/search q=" + q})
# ---------- BCRA vía API de estadísticas v4.0
def variables_bcra():
    """Listado completo de variables, paginado (el lote 1 se armó con las primeras 3000 de 4037: ver informe_lote1.json)."""
    if os.path.exists("bcra_vars.json"):
        return json.load(open("bcra_vars.json"))["results"]
    res, off = [], 0
    while True:
        p = get(f"https://api.bcra.gob.ar/estadisticas/v4.0/monetarias?limit=1000&offset={off}")
        res += p["results"]; off += len(p["results"])
        if len(p["results"]) < 1000:  # el "count" de la API cuenta desde el offset, no el total
            return res


V = variables_bcra()
CATS = ["Principales Variables", "Informe Monetario Diario", "Activos y pasivos del BCRA", "Tasas de interés de depósitos", "Series.xlsm", "Préstamos por línea"]
desc_vistos = set()
for x in sorted(V, key=lambda z: z["idVariable"]):
    if x.get("categoria") not in CATS or (x.get("ultFechaInformada") or "") < "2026-10-01" or ("bcra", str(x["idVariable"])) in usados:
        continue
    de = re.sub(r"\s+", " ", x["descripcion"]).strip().rstrip("."); un = x.get("unidadExpresion") or ""; mon = x.get("moneda") or ""
    key = (de.lower(), un.lower(), mon)
    if key in desc_vistos or "LELIQ" in de or "LEBAC" in de or "cuasimoneda" in de.lower() or "BODEN" in de or "Cedro" in de:
        continue  # duplicados exactos e instrumentos extinguidos
    if x["categoria"] == "Préstamos por línea" and len([k for k in lote if lote[k].get("bcra_cat") == "Préstamos por línea"]) >= 30:
        continue
    desc_vistos.add(key)
    ul = un.lower()
    if "porcentaje" in ul or "%" in ul:
        tipo, agg, uni = "tasa", "avg", ("% TNA" if "nominal anual" in ul else "% TEA" if "efectivo anual" in ul else "%")
    elif "por dólar" in ul or "por dolar" in ul:
        tipo, agg, uni = "precio", "avg", "$ por US$"
    elif "índice" in ul or "indice" in ul:
        tipo, agg, uni = "indice", "avg", un
    elif "millones" in ul and re.match(r"(Efecto monetario|Variación de reservas|Total de factores|Compra)", de):
        tipo, agg, uni = "flujo", "sum", "$ millones" if "ARS" in un else "US$ millones"
    elif "millones" in ul:
        tipo, agg, uni = "stock", "end_of_period", "$ millones" if "ARS" in un else "US$ millones"
    else:
        continue
    agregar(slug(de, "bcra"), {"nombre": de + (" (en dólares)" if mon == "USD" and "USD" not in un else ""), "f": "M", "fuentes": [{"fuente": "bcra", "id": str(x["idVariable"]), "agregacion": agg, "frecuencia_nativa": x.get("periodicidad") or "D"}],
                               "tipo": tipo, "unidad": uni, "categoria": "Monetario" if tipo in ("stock", "flujo") else "Tasas" if tipo == "tasa" else "Cambiario" if tipo == "precio" else "Monetario",
                               "etiquetas": ["BCRA", x["categoria"]], "licencia": "BCRA, API de estadísticas (datos públicos)", "empalme": {"solapamiento_min": 3, "tolerancia": 0.01}, "politica_na": "na",
                               "rango": [-1e13, 1e13], "lote": "lote1", "bcra_cat": x["categoria"], "descubierta_en": "api.bcra.gob.ar/estadisticas/v4.0/monetarias"})
# Tope por familia para un lote manejable (unas 150 series nuevas, que con las 60 del catálogo estable dan unas 200)
TOPE = {"ipi": 22, "bcra": 70}
PRI = {c: i for i, c in enumerate(CATS)}
for pre, n in TOPE.items():
    ks = [k for k in lote if k.split("_")[0] == pre]
    if pre == "bcra":
        ks.sort(key=lambda k: (PRI.get(lote[k].get("bcra_cat"), 9), int(lote[k]["fuentes"][0]["id"])))
    for k in ks[n:]:
        del lote[k]
from collections import Counter
print(len(lote), Counter(k.split("_")[0] for k in lote))
json.dump({"_descripcion": "Lote 1 de expansión (revisión 08, punto 80): rama de producto, no promovida al catálogo estable.", "series": lote}, open("catalogo_lote1.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
