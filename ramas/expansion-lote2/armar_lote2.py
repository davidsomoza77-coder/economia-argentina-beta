"""Lote 2 de expansión del catálogo (revisión 11, punto 111): de 201 a unas 500 series de fuente.

Proceso por lote, con evidencia:
  1. descubrir: la selección está en seleccion_lote2.py (identificadores oficiales elegidos a mano a partir de la API de
     búsqueda de datos.gob.ar, del listado completo de variables de la API del BCRA y de FRED);
  2. verificar: vuelve a leer los metadatos de la fuente (descripción, unidad, frecuencia, período, moneda) y los compara con
     el nombre, la unidad, la escala y la frecuencia propuestos; una unidad que no coincide o es ambigua aísla la serie;
  3. archivar: guarda las respuestas crudas en crudos/lote2/ con su SHA-256;
  4. normalizar y contrastar: lleva cada serie a su frecuencia de publicación y revisa largo, ceros, constancia, vigencia y
     magnitud;
  5. duplicados: compara cada serie con todas las del catálogo estable y del lote en los meses comunes (diferencia relativa
     máxima menor que 2% en al menos 24 meses) y con identificadores ya usados;
  6. publicar: con --promover suma las admitidas a catalogo_series.json (copia previa en catalogo_antes_lote2.json para volver
     atrás) y deja informe_lote2.json con cada exclusión y su motivo.
Una serie cuenta como certificada recién cuando una corrida real del actualizador la publica y la auditoría la certifica.
Uso: python ramas/expansion-lote2/armar_lote2.py [--promover]
"""
import datetime as dt, hashlib, json, math, os, re, subprocess, sys, time, unicodedata, urllib.parse, urllib.request
from collections import Counter, defaultdict

AQUI = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)
from seleccion_lote2 import S, LIC_DG, LIC_BCRA, FRED_PENDIENTES, FAMILIAS_AISLADAS  # noqa: E402

CRUDOS = os.path.join(AQUI, "crudos")
UA = {"User-Agent": "ECONOMIA-Argentina/lote2"}
HOY = dt.date(2026, 12, 14)
CAT = json.load(open(os.path.join(ROOT, "catalogo_series.json"), encoding="utf-8"))
USADOS = {(f["fuente"], str(f["id"])): k for k, c in CAT["series"].items() for f in c["fuentes"]}
consultas = []


def get(url, binario=False):
    """GET con tiempo máximo total por intento (curl --max-time): una respuesta que gotea no puede colgar el lote."""
    err = None
    cache = os.path.join(CRUDOS, hashlib.sha256(url.encode()).hexdigest()[:16] + (".bin" if binario else ".json"))
    if os.environ.get("LOTE2_DESDE_CRUDOS") and os.path.exists(cache):  # repetir la verificación con las respuestas archivadas
        b = open(cache, "rb").read(); consultas.append({"url": url, "estado": 200, "ms": 0, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(), "archivada": True}); return b
    for i in range(4):
        t0 = time.time()
        p = subprocess.run(["curl", "-sS", "-L", "--max-time", "60", "-A", UA["User-Agent"], "-w", "\n%{http_code}", url], capture_output=True)
        if p.returncode == 0:
            b, _, cod = p.stdout.rpartition(b"\n")
            if cod.strip() == b"200":
                consultas.append({"url": url, "estado": 200, "ms": round((time.time() - t0) * 1000), "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()})
                os.makedirs(CRUDOS, exist_ok=True)
                open(os.path.join(CRUDOS, hashlib.sha256(url.encode()).hexdigest()[:16] + (".bin" if binario else ".json")), "wb").write(b)
                return b
            err = f"HTTP {cod.decode().strip()}"
        else:
            err = p.stderr.decode()[-200:]
        consultas.append({"url": url, "estado": None, "error": err})
        time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"{url}: {err}")


def slug(s, n=34):
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")[:n].strip("_")


def unidad_canonica(u):
    u = (u or "").strip().lower().replace("³", "3")
    if u.startswith(("índice", "indice")) or re.fullmatch(r"\d{4}=100", u):
        return "índice"
    tabla = {"millones de pesos": "$ millones", "$ millones": "$ millones", "miles de pesos": "$ miles", "$ miles": "$ miles", "pesos corrientes": "$ corrientes", "$ corrientes": "$ corrientes",
             "pesos": "$ corrientes", "millones de dólares": "US$ millones", "us$ millones": "US$ millones", "gwh": "GWh", "unidades": "unidades", "en millones de metros cúbicos": "millones de m3",
             "millones de m3": "millones de m3", "toneladas": "toneladas", "cabezas": "cabezas", "miles de toneladas": "miles de toneladas", "miles de m3": "miles de m3", "miles de unidades": "miles de unidades",
             "miles de personas": "miles de personas", "puestos de trabajo": "puestos de trabajo", "porcentaje": "%", "% de la pea": "%", "$ por unidad": "$ por unidad"}
    return tabla.get(u, "?" + u)


# ------------------------------------------------------------------ metadatos y datos de cada fuente
def datosgob(ids):
    """Metadatos completos y datos de una tanda de series de la misma frecuencia."""
    b = get("https://apis.datos.gob.ar/series/api/series/?" + urllib.parse.urlencode({"ids": ",".join(ids), "limit": 5000, "format": "json", "metadata": "full", "start_date": "2000-01-01"}))
    j = json.loads(b); out = {}
    meta = j["meta"][1:]
    for i, (id_, m) in enumerate(zip(ids, meta)):
        f = m.get("field") or {}; d = m.get("dataset") or {}
        pares = [(r[0][:7], r[i + 1]) for r in j["data"]]
        out[id_] = {"meta": {"descripcion": f.get("description"), "unidad": f.get("units"), "frecuencia": (j["meta"][0] or {}).get("frequency"), "dataset": d.get("title"),
                             "fuente": d.get("source"), "publicador": (d.get("publisher") or {}).get("name"), "inicio": f.get("time_index_start"), "fin": f.get("time_index_end"),
                             "licencia": d.get("license")}, "pares": pares}
    return out


def bcra_listado():
    res, off = [], 0
    while True:
        p = json.loads(get(f"https://api.bcra.gob.ar/estadisticas/v4.0/monetarias?limit=1000&offset={off}"))
        res += p["results"]; off += len(p["results"])
        if len(p["results"]) < 1000:
            return {str(x["idVariable"]): x for x in res}


def bcra_datos(id_):
    pares, off = [], 0
    while True:
        p = json.loads(get(f"https://api.bcra.gob.ar/estadisticas/v4.0/monetarias/{id_}?desde=2010-01-01&hasta={HOY}&limit=3000&offset={off}"))
        r = p["results"]; det = r[0]["detalle"] if r and "detalle" in r[0] else r
        pares += [(x["fecha"], x["valor"]) for x in det]; off += len(det)
        if len(det) < 3000:
            return sorted(pares)


def fred_datos(id_):
    t = get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={id_}").decode()
    ls = t.strip().splitlines()
    if not ls or "," not in ls[0]:
        raise RuntimeError("CSV sin encabezado")
    return [(a, None if b.strip() in (".", "") else float(b)) for a, b in (l.split(",")[:2] for l in ls[1:])]


def mensual(pares, agg):
    g = defaultdict(list)
    for f, v in pares:
        if v is not None and isinstance(v, (int, float)) and math.isfinite(v):
            g[f[:7]].append(float(v))
    if agg == "end_of_period":
        return {k: v[-1] for k, v in g.items()}
    if agg == "sum":
        return {k: sum(v) for k, v in g.items()}
    return {k: sum(v) / len(v) for k, v in g.items()}


def existentes_mensuales():
    code = ("global.window={};const fs=require('fs');eval(fs.readFileSync('data.js','utf8'));const D=window.ECO_DATA,o={};"
            "for(const k in D){const s=D[k];if(!s||s.f!=='M'||!Array.isArray(s.v))continue;const [y,m]=s.start.split('-').map(Number);const r={};"
            "s.v.forEach((x,i)=>{if(x!=null&&isFinite(x)){const t=y*12+m-1+i;r[Math.floor(t/12)+'-'+String(t%12+1).padStart(2,'0')]=x;}});o[k]=r;}"
            "process.stdout.write(JSON.stringify(o))")
    return json.loads(subprocess.run(["node", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True).stdout)


def duplicado(a, b):
    comunes = [t for t in a if t in b and b[t] not in (0, None)]
    if len(comunes) < 24:
        return None
    mx = max(abs(a[t] - b[t]) / abs(b[t]) for t in comunes)
    return mx if mx < 0.02 else None


# ------------------------------------------------------------------ BCRA: nombre, unidad y tipo desde los metadatos de la fuente
def bcra_entrada(x):
    de = re.sub(r"\s+", " ", x["descripcion"]).strip().rstrip(".").replace("hipotecaríos", "hipotecarios").replace("prendaríos", "prendarios").replace("interésTM20", "interés TM20").replace("distinas", "distintas")
    de = re.sub(r"\s+a(?=\s+(para|no)\b)|\s+a$", "", de)
    un, mon, ts = x.get("unidadExpresion") or "", x.get("moneda") or "", x.get("tipoSerie") or ""
    ul = un.lower()
    if "porcentaje nominal anual" in ul:
        unidad, tipo = "% TNA", "tasa"
    elif "porcentaje efectivo anual" in ul:
        unidad, tipo = "% TEA", "tasa"
    elif ul in ("en porcentaje",):
        unidad, tipo = "%", "tasa"
    elif re.fullmatch(r"en (miles|millones) de (ars|usd)", ul):
        esc = "miles" if "miles" in ul else "millones"; mo = "US$" if "usd" in ul else "$"
        unidad = f"{mo} {esc}"
        tipo = "flujo" if re.search(r"flujo|monto", ts, re.I) or ts.startswith("Variación") else "stock" if ts.startswith("Saldos") else None
    else:
        unidad, tipo = None, None
    if tipo is None:
        return None, f"unidad o tipo de serie no interpretables ({un}; {ts})"
    if ts.startswith("Variación"):
        return None, "variación de saldos: se deriva del saldo, no se publica aparte"
    sufijo = ""
    if mon == "ME" and "ARS" in un:
        sufijo = " (moneda extranjera, valuada en pesos)"
    elif mon == "ME" or "USD" in un:
        sufijo = " (en dólares)"
    elif mon == "MEyML":
        sufijo = " (pesos y moneda extranjera)"
    per = x.get("periodicidad") or "D"
    agg = {"stock": "end_of_period", "flujo": "sum"}.get(tipo, "avg")
    cat = {"tasa": "Tasas"}.get(tipo, "Monetario")
    ent = {"nombre": de + sufijo, "f": "M", "fuentes": [{"fuente": "bcra", "id": str(x["idVariable"]), "agregacion": agg, "frecuencia_nativa": per}], "tipo": tipo, "unidad": unidad,
           "categoria": cat, "etiquetas": ["BCRA", x.get("categoria") or ""], "licencia": LIC_BCRA, "fuente_texto": "BCRA (API de estadísticas v4.0)"}
    return ent, None


def main():
    promover = "--promover" in sys.argv
    t0 = time.time()
    claves_cat = set(CAT["series"])
    lote, excl, verif = {}, {}, {}
    # candidatos de datos.gob.ar: resolver patrones contra la búsqueda y agrupar por frecuencia
    busq = {}
    for q in ("IPC", "precios al consumidor"):  # los patrones se resuelven contra la API de búsqueda, no contra una copia local
        off = 0
        while True:
            d_ = json.loads(get("https://apis.datos.gob.ar/series/api/search/?" + urllib.parse.urlencode({"q": q, "limit": 1000, "start": off})))
            busq.update({x["field"]["id"]: x for x in d_["data"]}); off += 1000
            if len(d_["data"]) < 1000:
                break
    dg = [s for s in S if s[2] == "datosgob"]
    resueltos = []
    for s in dg:
        id_ = s[3]
        if id_.startswith("re:"):
            m = sorted(k for k in busq if re.search(id_[3:], k))
            if len(m) != 1:
                excl[s[1]] = f"el patrón {id_[3:]} identifica {len(m)} series en la búsqueda (se exige exactamente una)"; continue
            id_ = m[0]
        resueltos.append((s, id_))
    por_f = defaultdict(list)
    for s, id_ in resueltos:
        por_f[s[9].get("f", "M")].append((s, id_))
    datos_dg = {}
    for f, xs in por_f.items():
        for i in range(0, len(xs), 12):
            tanda = [id_ for _, id_ in xs[i:i + 12]]
            datos_dg.update(datosgob(tanda)); time.sleep(0.3)
    for s, id_ in resueltos:
        fam, k, fuente, _, nom, uni, tipo, catg, et, extra = s
        f = extra.get("f", "M")
        d = datos_dg.get(id_)
        if d is None:
            excl[k] = "la fuente no devolvió la serie"; continue
        m = d["meta"]; v = verif.setdefault(k, {"familia": fam, "fuente": "datosgob", "id": id_, "metadatos_fuente": m})
        if ("datosgob", id_) in USADOS:
            excl[k] = f"el identificador ya está en el catálogo estable ({USADOS[('datosgob', id_)]})"; continue
        if unidad_canonica(m["unidad"]) != unidad_canonica(uni):
            excl[k] = f"unidad ambigua o distinta: la fuente informa «{m['unidad']}» y la propuesta es «{uni}»"; continue
        if extra.get("palabra") and extra["palabra"] not in (m["descripcion"] or "").lower():
            excl[k] = f"la descripción de la fuente («{m['descripcion']}») no corresponde a la serie propuesta"; continue
        if (m["frecuencia"] or "") not in {"M": ("R/P1M", "month"), "T": ("R/P3M", "quarter")}[f]:
            excl[k] = f"frecuencia: la fuente informa {m['frecuencia']}"; continue
        if "DISCONTINUADA" in (m["dataset"] or "").upper():
            excl[k] = "la fuente la declara discontinuada"; continue
        ais = next((m_ for rx, m_ in FAMILIAS_AISLADAS.items() if re.search(rx, id_)), None)
        if ais:
            excl[k] = "familia aislada por ambigüedad semántica: " + ais; continue
        ent = {"nombre": nom, "f": f, "fuentes": [{"fuente": "datosgob", "id": id_}], "tipo": tipo, "unidad": uni, "unidad_fuente": m["unidad"], "categoria": catg, "etiquetas": et,
               "licencia": LIC_DG, "fuente_texto": (m["fuente"] or m["publicador"] or "datos.gob.ar")}
        lote[k] = (ent, d["pares"])
    # BCRA
    lst = bcra_listado()
    for s in [s for s in S if s[2] == "bcra"]:
        x = lst.get(s[3])
        if x is None:
            excl[s[1]] = "el BCRA no lista la variable"; continue
        if ("bcra", s[3]) in USADOS:
            excl[s[1]] = f"ya está en el catálogo estable ({USADOS[('bcra', s[3])]})"; continue
        ent, mot = bcra_entrada(x)
        verif[s[1]] = {"familia": s[0], "fuente": "bcra", "id": s[3], "metadatos_fuente": {k_: x.get(k_) for k_ in ("descripcion", "categoria", "tipoSerie", "periodicidad", "unidadExpresion", "moneda", "primerFechaInformada", "ultFechaInformada")}}
        if mot:
            excl[s[1]] = mot; continue
        if (x.get("ultFechaInformada") or "") < "2026-09-01":
            excl[s[1]] = f"sin datos recientes (último {x.get('ultFechaInformada')})"; continue
        print("  bcra", s[3], flush=True)
        try:
            pares = bcra_datos(s[3]); time.sleep(0.25)
        except Exception as e:  # noqa: BLE001
            excl[s[1]] = f"descarga fallida: {e}"; continue
        base = "bcra_" + slug(ent["nombre"].split(" (")[0], 30) + ("_usd" if "(en dólares)" in ent["nombre"] else "_me" if "moneda extranjera" in ent["nombre"] else "")
        k = base; i = 2
        while k in lote or k in claves_cat:
            k = f"{base}_{i}"; i += 1
        verif[k] = verif.pop(s[1])
        lote[k] = (ent, pares)
    # BCRA: cotizaciones por moneda
    for s in [s for s in S if s[2] == "bcracamb"]:
        fam, k, fuente, id_, nom, uni, tipo, catg, et, extra = s
        verif[k] = {"familia": fam, "fuente": "bcracamb", "id": id_}
        if ("bcracamb", id_) in USADOS:
            excl[k] = f"ya está en el catálogo estable ({USADOS[('bcracamb', id_)]})"; continue
        mon, campo = id_.split("#"); pares, off = [], 0
        try:
            while True:
                j = json.loads(get(f"https://api.bcra.gob.ar/estadisticascambiarias/v1.0/Cotizaciones/{mon}?fechadesde=2016-12-01&fechahasta={HOY}&limit=1000&offset={off}"))
                for r in j["results"]:
                    for d in r["detalle"]:
                        if d.get("codigoMoneda") == mon:
                            v = d.get("tipoPase" if campo == "pase" else "tipoCotizacion"); pares.append((r["fecha"], v if v else None))
                off += len(j["results"])
                if len(j["results"]) < 1000:
                    break
                time.sleep(0.25)
        except Exception as e:  # noqa: BLE001
            excl[k] = f"descarga fallida: {e}"; continue
        verif[k]["metadatos_fuente"] = {"moneda": mon, "campo": "tipoPase (dólares por unidad)" if campo == "pase" else "tipoCotizacion (pesos por unidad)", "fuente": "BCRA, estadísticas cambiarias v1.0"}
        ent = {"nombre": nom, "f": "M", "fuentes": [{"fuente": "bcracamb", "id": id_, "agregacion": "avg", "frecuencia_nativa": "D"}], "tipo": tipo, "unidad": uni, "categoria": catg, "etiquetas": et,
               "licencia": extra["licencia"], "fuente_texto": "BCRA (API de estadísticas cambiarias v1.0)"}
        lote[k] = (ent, sorted(pares))
    # FRED
    for s in [s for s in S if s[2] == "fred"]:
        fam, k, fuente, id_, nom, uni, tipo, catg, et, extra = s
        verif[k] = {"familia": fam, "fuente": "fred", "id": id_}
        if ("fred", id_) in USADOS:
            excl[k] = f"ya está en el catálogo estable ({USADOS[('fred', id_)]})"; continue
        try:
            pares = fred_datos(id_); time.sleep(0.4)
        except Exception as e:  # noqa: BLE001
            excl[k] = f"descarga fallida: {e}"; continue
        fn = extra["frecuencia_nativa"]
        ent = {"nombre": nom, "f": "M", "fuentes": [{"fuente": "fred", "id": id_, "frecuencia_nativa": fn, **({"agregacion": "avg"} if fn == "D" else {})}], "tipo": tipo, "unidad": uni,
               "categoria": catg, "etiquetas": et, "licencia": extra["licencia"], "fuente_texto": "FRED (Federal Reserve Bank of St. Louis)"}
        lote[k] = (ent, pares)
    # contraste: largo, ceros, constancia, vigencia, magnitud
    mens = {}
    for k, (ent, pares) in list(lote.items()):
        f0 = ent["fuentes"][0]
        agg = f0.get("agregacion") or {"stock": "end_of_period", "flujo": "sum"}.get(ent["tipo"], "avg")
        if ent["f"] == "T" or f0.get("frecuencia_nativa", "M") == "M" or f0["fuente"] == "datosgob":
            mm = {p[:7]: float(v) for p, v in pares if v is not None and isinstance(v, (int, float)) and math.isfinite(v)}
        else:
            mm = mensual(pares, agg)
        vals = list(mm.values())
        ult = max(mm) if mm else None
        lim_ult = "2025-09" if ent["f"] == "T" else "2026-05"
        mot = None
        if len(vals) < (16 if ent["f"] == "T" else 36):
            mot = f"muestra corta ({len(vals)} observaciones)"
        elif all(x == 0 for x in vals):
            mot = "todos los valores son cero"
        elif len(set(round(x, 9) for x in vals[-24:])) <= 1:
            mot = "constante en los últimos dos años"
        elif ult < lim_ult:
            mot = f"no vigente: último dato {ult}"
        elif sum(1 for x in vals[-24:] if x == 0) >= 12:
            mot = "mayoría de ceros en los últimos dos años (instrumento sin uso)"
        elif ent["tipo"] == "tasa" and max(abs(x) for x in vals) > 1000:
            mot = "magnitud implausible para una tasa"
        elif ent["unidad"] == "índice dic-2016=100" and not 50 < (mm.get("2016-12") or mm.get("2017-01") or 100) < 150:
            mot = "el índice no vale cerca de 100 en su base"
        if mot:
            excl[k] = mot; del lote[k]; continue
        ent["rango"] = [-1e13, 1e13] if min(vals) < 0 else [0, 1e13]
        verif.setdefault(k, {})["contraste"] = {"observaciones": len(vals), "desde": min(mm), "hasta": ult, "minimo": min(vals), "maximo": max(vals), "ultimo": mm[ult]}
        mens[k] = mm
    # duplicados contra el catálogo estable (data.js) y dentro del lote
    ex = existentes_mensuales()
    for k in sorted(mens, key=lambda z: (lote[z][0]["fuentes"][0]["fuente"] != "datosgob", z)):
        if lote[k][0]["f"] != "M":
            continue
        for k2, b in ex.items():
            d_ = duplicado(mens[k], b)
            if d_ is not None:
                excl[k] = f"duplica la serie estable {k2} (diferencia relativa máxima {d_:.2%} en los meses comunes)"; break
        if k in excl:
            del lote[k]; continue
        for k2 in [z for z in lote if z != k and z in mens and lote[z][0]["f"] == "M" and z < k]:
            d_ = duplicado(mens[k], mens[k2])
            if d_ is not None:
                excl[k] = f"duplica la serie {k2} del mismo lote (diferencia relativa máxima {d_:.2%})"; break
        if k in excl:
            del lote[k]
    for k, (ent, _) in lote.items():
        ent.update({"empalme": {"solapamiento_min": 3, "tolerancia": 0.01}, "politica_na": "na", "lote": "lote2", "alta": str(HOY),
                    "procedencia": {k_: v_ for k_, v_ in (verif.get(k, {}).get("metadatos_fuente") or {}).items() if k_ in ("dataset", "fuente", "publicador", "descripcion", "unidad", "categoria", "tipoSerie", "periodicidad", "moneda", "unidadExpresion")}})
    fam = Counter(verif.get(k, {}).get("familia") or next((s[0] for s in S if s[1] == k), "?") for k in lote)
    informe = {"lote": "2", "fecha": str(HOY), "revision": "11, punto 111", "seleccionadas": len(S), "admitidas": len(lote), "excluidas": len(excl), "por_familia": dict(fam),
               "por_fuente": dict(Counter(e["fuentes"][0]["fuente"] for e, _ in lote.values())), "catalogo_antes": len(CAT["series"]), "catalogo_despues": len(CAT["series"]) + len(lote),
               "exclusiones": excl, "familias_aisladas": FAMILIAS_AISLADAS, "pendientes_lote3": {"FRED": FRED_PENDIENTES, "motivo": "el CSV público de FRED rechazó el 14 de diciembre las consultas con agente identificado; se incorporan con la API oficial y la clave del titular"}, "consultas": {"total": len(consultas), "http_200": sum(1 for c in consultas if c["estado"] == 200), "segundos": round(time.time() - t0, 1)},
               "verificacion": verif, "metodo": __doc__}
    json.dump(informe, open(os.path.join(AQUI, "informe_lote2.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump({"_descripcion": "Lote 2 de expansión (revisión 11, punto 111).", "series": {k: e for k, (e, _) in lote.items()}}, open(os.path.join(AQUI, "catalogo_lote2.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"seleccionadas {len(S)}, admitidas {len(lote)}, excluidas {len(excl)}; por familia {dict(fam)}; catálogo {len(CAT['series'])} → {len(CAT['series']) + len(lote)}")
    for k, m in sorted(excl.items()):
        print(f"  excluida {k}: {m}")
    if promover:
        json.dump(CAT, open(os.path.join(AQUI, "catalogo_antes_lote2.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        CAT["series"].update({k: e for k, (e, _) in lote.items()})
        json.dump(CAT, open(os.path.join(ROOT, "catalogo_series.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"promovidas al catálogo estable: {len(lote)} (vuelta atrás: copiar catalogo_antes_lote2.json sobre catalogo_series.json)")


if __name__ == "__main__":
    main()
