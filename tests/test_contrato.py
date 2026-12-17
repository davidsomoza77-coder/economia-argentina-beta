"""Pruebas de los contratos de resultados (revisión 11, puntos 113 a 115). Uso: python tests/test_contrato.py

Comprueba con los resultados publicados que: (113) cualquier cambio de un campo sustantivo con la huella original se rechaza;
(114) borrar cada campo obligatorio, cambiar tipos, agregar nulos o desalinear métricas y registros se rechaza con la ruta del
campo, y un diagnóstico no calculable legítimo sigue siendo válido; (115) los resultados VECM rechazan límites invertidos,
variables faltantes, dimensiones, rangos, NaN y fechas duplicadas, y un exploratorio no puede traer estimaciones. Python y
JavaScript dan exactamente los mismos errores y la misma huella sobre los mismos vectores y mutaciones."""
import json, math, os, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "motor"))
import contrato as C  # noqa: E402

OK, FAIL = [], []


def check(nombre, cond, detalle=""):
    (OK if cond else FAIL).append(nombre)
    print(("  ok    " if cond else "  FALLA ") + nombre + ("" if cond else f"  → {str(detalle)[:500]}"))


def leer(f, clave):
    t = open(os.path.join(ROOT, f), encoding="utf-8").read()
    return json.loads(t[t.index("=") + 1:].rstrip().rstrip(";"))[clave]


LAB, CO = leer("laboratorio_series.js", "series"), leer("cointegracion_resultados.js", "modelos")
VEC = [v for v in CO.values() if v.get("modelo")]
EXP = [v for v in CO.values() if v.get("orientacion", {}).get("tipo") == "exploratorio"]
BASES = {"badlar": ("arima", LAB["badlar"]), "pibr": ("arima", LAB["pibr"]), "vecm": ("vecm", VEC[0]), "exploratorio": ("vecm", EXP[0])}
ESPECIAL = {"nan": float("nan"), "inf": float("inf")}


def ruta_txt(ruta):
    s = ""
    for k in ruta:
        s += f"[{k}]" if isinstance(k, int) else (f".{k}" if s else str(k))
    return s


def aplicar(o, ruta, op, valor=None):
    """Aplica la mutación en el lugar y devuelve la función que la deshace."""
    x = o
    for k in ruta[:-1]:
        x = x[k]
    k = ruta[-1]
    if op == "del":
        v = x[k]
        if isinstance(x, list):
            del x[k]; return lambda: x.insert(k, v)
        del x[k]; return lambda: x.__setitem__(k, v)
    if op == "agregar":
        x.append(valor); return lambda: x.pop()
    if isinstance(x, dict) and k not in x:
        x[k] = valor; return lambda: x.pop(k)
    prev = x[k]; x[k] = ESPECIAL[valor] if op == "especial" else valor
    return lambda: x.__setitem__(k, prev)


def validar_mut(tipo, r, ruta, op, valor=None):
    deshacer = aplicar(r, ruta, op, valor)
    try:
        return C.validar(r, tipo, exigir_huella=True)
    finally:
        deshacer()


def recorrer(o, ruta=()):
    yield ruta, o
    if isinstance(o, dict):
        for k, v in o.items():
            yield from recorrer(v, ruta + (k,))
    elif isinstance(o, list):
        for i, v in enumerate(o):
            if ruta and ruta[-1] == "registros" and i % 9:  # una de cada nueve filas de registros (son miles de celdas iguales en forma)
                continue
            yield from recorrer(v, ruta + (i,))


def mutaciones(nombre, tipo, r):
    ex = set(C.ESQ["excluidos_huella"][tipo]); out = []
    for ruta, v in recorrer(r):
        if not ruta or ruta[0] in ex:
            continue
        if isinstance(v, bool):
            out.append((ruta, "set", not v))
        elif isinstance(v, (int, float)):
            out.append((ruta, "set", v + 1 if abs(v) < 1e6 else v * 1.001))
        elif isinstance(v, str):
            out.append((ruta, "set", v + "x"))
        elif v is None:
            out.append((ruta, "set", 0))
        elif isinstance(v, list) and v:
            out.append((ruta + (len(v) - 1,), "del", None))
        if isinstance(ruta[-1], str):
            out.append((ruta, "del", None))
    return [{"base": nombre, "ruta": list(rt), "op": op, "valor": val} for rt, op, val in out]


# ------------------------------------------------------------------ una sola fuente de esquema
js_txt = open(os.path.join(ROOT, "esquemas.js"), encoding="utf-8").read()
check("esquemas.js es exactamente el que se genera de motor/esquemas.json (una sola fuente para Python y la página)",
      js_txt == C.PREFIJO_JS + json.dumps(C.ESQ, ensure_ascii=False, separators=(",", ":")) + ";\n")

# ------------------------------------------------------------------ resultados publicados
for k, r in LAB.items():
    check(f"113 · ARIMA {k}: cumple el contrato v2 y su huella coincide", not C.validar(r, "arima", True), C.validar(r, "arima", True))
for k, r in CO.items():
    check(f"115 · VECM {k}: cumple el contrato y su huella coincide", not C.validar(r, "vecm", True), C.validar(r, "vecm", True))

# ------------------------------------------------------------------ 113: casos de la auditoría
b = LAB["badlar"]
casos_113 = {
    "error estándar a 12.345": (["modelo", "parametros", 0, "ee"], "set", 12.345),
    "RMSE del modelo a cero": (["evaluacion", "expansiva", "horizontes", 0, "comparaciones", "ingenuo", "rmse_modelo"], "set", 0.0),
    "valor p de un parámetro": (["modelo", "parametros", 0, "p"], "set", 0.5),
    "Jarque-Bera": (["diagnostico", "jarque_bera", "p"], "set", 0.999),
    "un candidato de la selección": (["seleccion", "top", 1, "aic"], "set", -1.0),
    "una celda de los registros": (["evaluacion", "movil", "registros", 5, 5], "set", 1.0),
    "el código exportado": (["codigo"], "set", b["codigo"] + "\nimport os"),
    "la versión de statsmodels": (["versiones", "statsmodels"], "set", "0.13.0"),
}
for n, (ruta, op, val) in casos_113.items():
    e = validar_mut("arima", b, ruta, op, val)
    check(f"113 · con la huella original se rechaza: {n}", bool(e), "aceptado")
e = validar_mut("arima", b, ["evaluacion", "expansiva", "horizontes", 0, "comparaciones", "ingenuo"], "del")
check("114 · eliminar la comparación con el ingenuo se rechaza con su ruta",
      "evaluacion.expansiva.horizontes[0].comparaciones.ingenuo: falta el campo obligatorio" in e, e)
e = validar_mut("arima", b, ["evaluacion", "expansiva", "horizontes", 0, "comparaciones", "ingenuo", "rmse_modelo"], "set", 0.0)
check("114 · un RMSE que no sale de los registros se rechaza aunque tenga el tipo correcto", any("rmse_modelo: no coincide con la que se calcula de los registros" in x for x in e), e)
e = validar_mut("arima", b, ["modelo", "parametros", 0, "ee"], "set", 12.345)
check("113 · un error estándar alterado se detecta por la huella", e == ["huella_resultado: no coincide con el contenido (el resultado cambió después de calcularse)"], e)
v1 = {k: v for k, v in b.items() if k != "contrato"}
check("113 · un resultado del contrato v1 se rechaza de forma visible y pide recalcularlo", "contrato anterior" in C.validar(v1, "arima")[0] and "volver a calcularlo" in C.validar(v1, "arima")[0], C.validar(v1, "arima"))
sin_h = {k: v for k, v in b.items() if k != "huella_resultado"}
check("113 · un resultado publicable sin huella se rechaza", C.validar(sin_h, "arima", True) == ["huella_resultado: falta; un resultado publicado o importado tiene que traer su huella"], C.validar(sin_h, "arima", True))
check("113 · los metadatos operativos declarados no cambian la huella", C.huella({**b, "calculado": "2030-01-01 00:00", "segundos": 99.0, "estado_publicacion": "último válido"}, "arima") == b["huella_resultado"])
reordenado = json.loads(json.dumps(b), object_pairs_hook=lambda kv: dict(reversed(kv)))
check("113 · el orden de las claves no cambia la huella", C.huella(reordenado, "arima") == b["huella_resultado"])

# ------------------------------------------------------------------ 114: esquema y estados no calculables
lb = next((z for r in LAB.values() for z in r["diagnostico"]["ljung_box"] if z["estado"] == "no calculable"), None)
nc = json.loads(json.dumps(b)); nc["diagnostico"]["ljung_box"][1] = {k: v for k, v in nc["diagnostico"]["ljung_box"][1].items() if k not in ("gl", "estadistico", "p")}
nc["diagnostico"]["ljung_box"][1].update({"estado": "no calculable", "motivo": "muestra de residuos insuficiente"}); nc["huella_resultado"] = C.huella(nc, "arima")
check("114 · un Ljung-Box no calculable con su causa (y sin cifras) es un resultado válido", not C.validar(nc, "arima", True), C.validar(nc, "arima", True))
nc2 = json.loads(json.dumps(nc)); nc2["diagnostico"]["ljung_box"][1]["p"] = 0.4; nc2["huella_resultado"] = C.huella(nc2, "arima")
check("114 · un no calculable con un valor p inventado se rechaza", any("campo no previsto" in x for x in C.validar(nc2, "arima", True)), C.validar(nc2, "arima", True))
dmnc = json.loads(json.dumps(b)); fila = dmnc["evaluacion"]["movil"]["horizontes"][0]["comparaciones"]["estacional"]
fila["dm"] = {"n": fila["n"], "ancho_de_banda": 0, "estimador": fila["dm"]["estimador"], "estado": "no calculable", "causa": "pérdidas idénticas"}; dmnc["huella_resultado"] = C.huella(dmnc, "arima")
check("114 · un Diebold-Mariano no calculable con su causa es válido", not C.validar(dmnc, "arima", True), C.validar(dmnc, "arima", True))
tipos = {
    "un número como texto": (["pronostico", "media", 0], "set", "1.5", "pronostico.media[0]: tiene que ser un número finito"),
    "un nulo en el pronóstico": (["pronostico", "inf95", 3], "set", None, "pronostico.inf95[3]: falta el valor (null)"),
    "NaN en un parámetro": (["modelo", "parametros", 1, "valor"], "especial", "nan", "modelo.parametros[1].valor: tiene que ser un número finito"),
    "infinito en el AIC": (["modelo", "aic"], "especial", "inf", "modelo.aic: tiene que ser un número finito"),
    "un horizonte decimal": (["evaluacion", "horizontes", 0], "set", 1.5, "evaluacion.horizontes[0]: tiene que ser un entero"),
    "un valor p negativo": (["diagnostico", "ljung_box", 0, "p"], "set", -0.1, "diagnostico.ljung_box[0].p: menor que el mínimo 0"),
    "un MAE negativo": (["evaluacion", "movil", "horizontes", 0, "comparaciones", "ingenuo", "mae_modelo"], "set", -1.0, "evaluacion.movil.horizontes[0].comparaciones.ingenuo.mae_modelo: menor que el mínimo 0"),
    "una lista en lugar de un objeto": (["modelo"], "set", [], "modelo: tiene que ser un objeto"),
    "un campo extra": (["pronostico", "comentario"], "set", "x", "pronostico.comentario: campo no previsto en el contrato"),
    "un orden fuera de rango": (["seleccion", "modelo", "orden", 0], "set", 9, "seleccion.modelo.orden[0]: mayor que el máximo 6"),
}
for n, (ruta, op, val, msg) in tipos.items():
    e = validar_mut("arima", b, ruta, op, val)
    check(f"114 · se rechaza con la ruta del campo: {n}", msg in e, e)
coh = {
    "por_estado que no suma": (["evaluacion", "expansiva", "horizontes", 1, "por_estado", "ok"], "set", 1, "evaluacion.expansiva.horizontes[1].por_estado.ok: no coincide con los registros"),
    "n de la comparación": (["evaluacion", "movil", "horizontes", 0, "comparaciones", "estacional", "n"], "set", 3, "evaluacion.movil.horizontes[0].comparaciones.estacional.n: declara 3 y los registros dan"),
    "horizontes distintos": (["evaluacion", "horizontes", 0], "set", 2, "evaluacion.expansiva.horizontes: no coinciden con evaluacion.horizontes"),
    "un parámetro AR de más": (["modelo", "parametros", 0, "nombre"], "set", "ar.L9", "modelo.parametros: no corresponden al orden declarado"),
    "un período del pronóstico repetido": (["pronostico", "periodos", 1], "set", b["pronostico"]["periodos"][0], "pronostico.periodos: los períodos no son consecutivos o están repetidos"),
    "faltantes que no cierran": (["muestra", "faltantes"], "set", 7, "muestra.faltantes: no es la diferencia"),
}
for n, (ruta, op, val, msg) in coh.items():
    e = validar_mut("arima", b, ruta, op, val)
    check(f"114 · coherencia entre métricas, registros y dimensiones: {n}", any(msg in x for x in e), e)

# borrar cada campo obligatorio: rechazo con la ruta
borrados, sin_ruta = 0, []
for nombre, (tipo, r) in BASES.items():
    for m in mutaciones(nombre, tipo, r):
        if m["op"] != "del" or not isinstance(m["ruta"][-1], str):
            continue
        e = validar_mut(tipo, r, m["ruta"], "del")
        borrados += 1
        if not e:
            sin_ruta.append(ruta_txt(m["ruta"]) + " (aceptado)")
check(f"114 · borrar cualquier campo de los cuatro resultados base se rechaza ({borrados} campos)", not sin_ruta, sin_ruta[:8])

# ------------------------------------------------------------------ 115: VECM
v = BASES["vecm"][1]; K = len(v["variables"]); s0 = v["variables"][0]["serie"]
casos_115 = {
    "límites invertidos": ([("pronostico", "series", s0, "inf95", 0), ("pronostico", "series", s0, "sup95", 0)], "límites invertidos"),
    "una variable eliminada del pronóstico": ([("pronostico", "series", s0)], "pronostico.series: no cubre exactamente las variables"),
    "α con una fila de menos": ([("modelo", "alpha", K - 1)], "modelo.alpha: dimensión"),
    "Γ con una columna de menos": ([("modelo", "gamma", 0, 0)], "modelo.gamma: dimensión"),
    "rango igual a K": ([("rango", "elegido")], "rango.elegido: un VECM exige 0 < r < K"),
    "NaN en β": ([("modelo", "beta", 0, 0)], "modelo.beta[0][0]: tiene que ser un número finito"),
    "fecha duplicada": ([("pronostico", "periodos", 1)], "pronostico.periodos: los períodos no son consecutivos o están repetidos"),
    "un período de más en la media": ([("pronostico", "series", s0, "media")], "tiene 13 valores y hay 12 períodos" if len(v["pronostico"]["periodos"]) == 12 else "valores y hay"),
}
for n, (rutas, msg) in casos_115.items():
    r = json.loads(json.dumps(v))
    if n == "límites invertidos":
        z = r["pronostico"]["series"][s0]; z["inf95"][0], z["sup95"][0] = z["sup95"][0], z["inf95"][0]
    elif n == "una variable eliminada del pronóstico":
        del r["pronostico"]["series"][s0]
    elif n == "α con una fila de menos":
        r["modelo"]["alpha"].pop()
    elif n == "Γ con una columna de menos":
        r["modelo"]["gamma"][0].pop()
    elif n == "rango igual a K":
        r["rango"]["elegido"] = K
    elif n == "NaN en β":
        r["modelo"]["beta"][0][0] = float("nan")
    elif n == "fecha duplicada":
        r["pronostico"]["periodos"][1] = r["pronostico"]["periodos"][0]
    elif n == "un período de más en la media":
        r["pronostico"]["series"][s0]["media"].append(1.0)
    e = C.validar(r, "vecm", True)
    check(f"115 · VECM: se rechaza {n}", any(msg in x for x in e), e)
ex = BASES["exploratorio"][1]
r = json.loads(json.dumps(ex)); r["pronostico"] = json.loads(json.dumps(v["pronostico"]))
check("115 · un resultado exploratorio con un pronóstico inventado se rechaza", any("un resultado sin modelo estimado no puede traer estimaciones" in x for x in C.validar(r, "vecm")), C.validar(r, "vecm"))
r = json.loads(json.dumps(ex)); r["modelo"] = json.loads(json.dumps(v["modelo"]))
check("115 · un exploratorio con coeficientes estimados no coincide con su orientación", any("orientacion.vecm" in x for x in C.validar(r, "vecm")), C.validar(r, "vecm"))
check("115 · un exploratorio sin estimaciones es un resultado válido", not C.validar(ex, "vecm", True), C.validar(ex, "vecm", True))

# ------------------------------------------------------------------ 113: todas las mutaciones con la huella original
muts = [m for nombre, (tipo, r) in BASES.items() for m in mutaciones(nombre, tipo, r)]
t0 = time.time(); aceptadas = []; py = []
for m in muts:
    tipo, r = BASES[m["base"]]
    e = validar_mut(tipo, r, m["ruta"], m["op"], m["valor"])
    py.append(e)
    if not e:
        aceptadas.append(m["base"] + ":" + ruta_txt(m["ruta"]) + " " + m["op"])
check(f"113 · {len(muts)} mutaciones de todos los campos sustantivos con la huella original: ninguna se acepta", not aceptadas, aceptadas[:10])
print(f"  ({len(muts)} mutaciones en Python en {time.time() - t0:.1f} s)")

# ------------------------------------------------------------------ paridad con JavaScript
vectores = [
    {"b": 1, "a": [1.5, None, True, False, "año"]}, {"a": [1.5, None, True, False, "año"], "b": 1},
    [0.1, 0.2, 0.30000000000000004, 1e-300, 5e-324, 1.7976931348623157e308, -0.0, 0.0, -1.5, 2 ** 53 + 1, 12, 12.0],
    {"fecha": "2026-12", "trimestre": "2027Q1", "na": None, "texto": "comillas \" y barra \\ y\nsalto", "emoji": "😀", "ñ": "é", "Z": 1, "a": 2, "orígenes_consecutivos": True},
    {}, [], [[], {}], "", {"control": "\u0001\u001f", "tab": "\t"},
]
entrada = {"bases": {k: {"tipo": t, "resultado": r} for k, (t, r) in BASES.items()}, "mutaciones": muts, "vectores": vectores}
for k, (t, r) in BASES.items():
    entrada["mutaciones"].append({"base": k, "ruta": ["contrato"], "op": "set", "valor": "ecoarg-resultado-arima-v1"})
    py.append(C.validar({**r, "contrato": "ecoarg-resultado-arima-v1"}, t, True))
especiales = [("badlar", ["pronostico", "media", 2], "especial", "nan"), ("vecm", ["modelo", "beta", 0, 0], "especial", "inf"), ("badlar", ["modelo", "parametros", 0, "ee"], "set", 12.345)]
for base, ruta, op, val in especiales:
    entrada["mutaciones"].append({"base": base, "ruta": ruta, "op": op, "valor": val}); py.append(validar_mut(BASES[base][0], BASES[base][1], ruta, op, val))
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as fh:
    json.dump(entrada, fh, ensure_ascii=False); ruta_in = fh.name
t0 = time.time()
p = subprocess.run(["node", os.path.join(ROOT, "tests", "paridad_contrato.js"), ruta_in], capture_output=True, text=True, encoding="utf-8")
os.remove(ruta_in)
if p.returncode:
    check("paridad: el validador de la página corre", False, p.stderr[-800:])
else:
    js = json.loads(p.stdout)
    import hashlib
    vec_py = [hashlib.sha256(C.canon(x).encode("utf-8")).hexdigest() for x in vectores]
    check("113 · vectores comunes: misma serialización canónica en Python y JavaScript (fechas, decimales, NA, orden de claves, Unicode)", vec_py == js["vectores"], list(zip(vec_py, js["vectores"])))
    check("113 · el orden de las claves no cambia la serialización (Python y JavaScript)", vec_py[0] == vec_py[1] == js["vectores"][1])
    check("113 · 12 y 12.0 se serializan igual; −0 como 0; 2⁵³ + 1 con el mismo redondeo", C.canon(12) == C.canon(12.0) and C.canon(-0.0) == C.canon(0.0))
    hb = {k: js["bases"][k]["huella"] for k in BASES}
    check("113 · las cuatro bases tienen la misma huella en Python y JavaScript y ninguna da error", all(hb[k] == C.huella(r, t) and not js["bases"][k]["errores"] for k, (t, r) in BASES.items()), js["bases"])
    distintos = [(muts[i]["base"] + ":" + ruta_txt(muts[i]["ruta"]) + " " + muts[i]["op"] if i < len(muts) else i, a, b_) for i, (a, b_) in enumerate(zip(py, js["mutaciones"])) if a != b_]
    check(f"113 a 115 · paridad: JavaScript da exactamente los mismos errores que Python en {len(py)} mutaciones", not distintos and len(py) == len(js["mutaciones"]), distintos[:4])
    print(f"  (paridad en JavaScript en {time.time() - t0:.1f} s)")

print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron")
sys.exit(1 if FAIL else 0)
