"""Pruebas de cointegración de Johansen y VECM (motor/cointegracion.py, revisión 09, punto 98). Uso: python tests/test_cointegracion.py"""
import json, os, sys, tempfile, warnings

import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(HERE, "motor"))
warnings.simplefilter("ignore")
import cointegracion as C  # noqa: E402
import series_temporales as M  # noqa: E402

OK, FAIL = [], []


def check(nombre, cond, detalle=""):
    (OK if cond else FAIL).append(nombre)
    print(("  ok    " if cond else "  FALLA ") + nombre + ("" if cond else f"  → {str(detalle)[:400]}"))


rng = np.random.default_rng(98)
n = 240
meses = [2006 * 12 + i for i in range(n)]


def d_de(cols, f="M"):
    return {"meses": meses, "datos": "prueba", "series": {k: {"n": k, "u": "u", "f": f, "v": [float(v) for v in vals]} for k, vals in cols.items()}}


def spec(*ks, **kw):
    return {"id": "t", "nombre": "prueba", "variables": [{"serie": k, "transformacion": "niv"} for k in ks], **kw}


def ids(d, sp):  # el exportador indexa cada variable con el id de la especificación
    d["series"].update({C.var_spec(sp, v)["id"]: d["series"][v["serie"]] for v in sp["variables"]})
    return d


x = np.cumsum(rng.normal(size=n)); u = np.zeros(n)
for t in range(1, n):
    u[t] = 0.5 * u[t - 1] + rng.normal()
y = 2 * x + u
sp = spec("y", "x", justificacion="proceso simulado: x es un paseo aleatorio e y = 2x + AR(1), las dos I(1) por construcción"); r = C.correr(sp, ids(d_de({"y": y, "x": x}), sp))
b = np.array(r["modelo"]["beta"]).ravel()
check("dos series cointegradas sintéticas: la traza al 5% da rango 1", r["rango"]["elegido"] == 1 and r["rango"]["traza_5"] == 1, r["rango"]["tabla"])
check("β normalizada recupera la relación verdadera (1, −2)", abs(b[0] - 1) < 1e-12 and abs(b[1] + 2) < 0.05, b)
check("la velocidad de ajuste de la variable que corrige es negativa y significativa", r["modelo"]["alpha"][0][0] < 0 and abs(r["modelo"]["alpha"][0][0] / r["modelo"]["alpha_ee"][0][0]) > 2, r["modelo"]["alpha"])
check("los niveles ajustados más los residuos reconstruyen los datos", r["modelo"]["reconstruccion_max_error"] < 1e-10, r["modelo"]["reconstruccion_max_error"])
check("el resultado pasa la validación y trae pronóstico en niveles e impulso-respuesta con su identificación", not C.validar(M.limpio(r)) and len(r["pronostico"]["periodos"]) == 12 and "Cholesky" in r["impulso_respuesta"]["identificacion"])
# tamaño y potencia por Monte Carlo (revisión 10, punto 105): un solo sorteo puede rechazar por azar, así que se mide la tasa
R = 200; mc = np.random.default_rng(980); est_d = sim0 = nsim = pot = 0
for _ in range(R):
    a, bb = np.cumsum(mc.normal(size=n)), np.cumsum(mc.normal(size=n))
    _, al = C.rango_simulado(np.column_stack([a, bb]), 1)
    if al:
        nsim += 1; sim0 += al["traza_5"] > 0
    est_d += C.decidir_rango(np.column_stack([np.cumsum(mc.normal(size=n) + 0.3), np.cumsum(mc.normal(size=n) + 0.3)]), 1)[2] > 0
    e_ = np.zeros(n); ee = mc.normal(size=n)
    for t in range(1, n):
        e_[t] = 0.5 * e_[t - 1] + ee[t]
    pot += C.decidir_rango(np.column_stack([2 * a + e_, a]), 1)[2] > 0
check(f"tamaño estándar con deriva: rechaza rango 0 cerca del 5% ({est_d / R:.1%} en {R} sorteos)", 0.01 <= est_d / R <= 0.10, est_d / R)
check(f"alternativa experimental sin deriva: no rechaza de más ({sim0 / nsim:.1%} en {nsim})", nsim > 150 and sim0 / nsim <= 0.09, (sim0, nsim))
check(f"potencia: con series cointegradas rechaza rango 0 casi siempre ({pot / R:.1%})", pot / R >= 0.95, pot / R)
MC = json.load(open(os.path.join(HERE, "motor", "montecarlo_johansen.json"), encoding="utf-8"))
check("el informe Monte Carlo tiene diseños de tamaño y potencia, semillas, réplicas e intervalos, separando estándar y alternativa", len(MC["disenos"]) >= 10 and all("semilla" in x and "ic95_estandar" in x for x in MC["disenos"]) and any("rechazo_simulado" in x for x in MC["disenos"]) and {x["medida"] for x in MC["disenos"]} == {"tamaño", "potencia"})

print("104 · supuestos de Johansen y orientación condicional")
g4 = np.random.default_rng(2104); n4 = 300
def ar_(phi):
    x_ = np.zeros(n4); e_ = g4.normal(size=n4)
    for t in range(1, n4):
        x_[t] = phi * x_[t - 1] + e_[t]
    return x_
import collections  # noqa: E402
tasas = {nm: collections.Counter(C.integracion(f())["clase"] for _ in range(100)) for nm, f in (("I(0)", lambda: ar_(0.5)), ("I(1)", lambda: np.cumsum(g4.normal(size=n4))), ("posible I(2)", lambda: np.cumsum(np.cumsum(g4.normal(size=n4)))))}
check(f"clasificación en 100 sorteos por clase: I(0) {tasas['I(0)']['I(0)']}%, I(1) {tasas['I(1)']['I(1)']}%, I(2) {tasas['posible I(2)']['posible I(2)']}%; los desacuerdos caen en contradictorio", tasas["I(0)"]["I(0)"] >= 85 and tasas["I(1)"]["I(1)"] >= 65 and tasas["posible I(2)"]["posible I(2)"] >= 85 and tasas["I(1)"]["posible I(2)"] <= 2, tasas)
casos = {("I(0)", "I(0)"): (0, "VAR en niveles"), ("I(1)", "I(1)"): (0, "VAR en primeras diferencias"), ("I(1)", "I(1), "): (1, "VECM")}
O_ = C.orientacion
check("todas I(0): VAR en niveles, sin cointegración", O_(["I(0)", "I(0)"], 0, 2)["tipo"] == "VAR en niveles")
o_ = O_(["I(1)", "I(1)"], 0, 2)
check("todas I(1) y rango 0: VAR en diferencias, aclarando que no rechazar no prueba la ausencia de relación", o_["tipo"] == "VAR en primeras diferencias" and "no prueba" in o_["texto"])
check("todas I(1) y 0 < r < K: VECM", O_(["I(1)", "I(1)", "I(1)"], 1, 3)["vecm"])
check("todas I(1) con rango completo: contradicción, sin recomendación", not O_(["I(1)", "I(1)"], 2, 2)["admisible"])
check("mezcla I(0)/I(1), posible I(2) o pruebas contradictorias: exploratorio, sin VECM automático", all(O_(c, 1, 2)["tipo"] == "exploratorio" for c in (["I(0)", "I(1)"], ["I(1)", "posible I(2)"], ["contradictorio", "I(1)"])))
check("con una justificación explícita del usuario se permite el VECM y queda registrada", O_(["I(0)", "I(1)"], 1, 2, "teoría de paridad")["vecm"] and "teoría de paridad" in O_(["I(0)", "I(1)"], 1, 2, "teoría de paridad")["texto"])
spm = spec("y", "x"); dmx = ids(d_de({"y": ar_(0.3)[:n] * 3 + 10, "x": x}), spm)
rmx = C.correr(spm, dmx)
check("una mezcla I(0)/I(1) real del motor: resultado exploratorio y sin VECM", rmx["orientacion"]["tipo"] == "exploratorio" and rmx["modelo"] is None, rmx["orientacion"])

w1, w2 = np.cumsum(rng.normal(size=n)), np.cumsum(rng.normal(size=n))
sp2 = spec("a", "b"); d2 = ids(d_de({"a": w1, "b": w2}), sp2); r2 = C.correr({**sp2, "rango": 0}, d2)
check("con rango 0 no se estima un VECM y la conclusión pide un VAR en diferencias", r2["modelo"] is None and "VAR en primeras diferencias" in r2["conclusion"], r2["conclusion"])
x1, x2 = np.cumsum(rng.normal(size=n)), np.cumsum(rng.normal(size=n)); y3 = x1 + 0.5 * x2 + u
sp3 = spec("y", "x1", "x2", justificacion="proceso simulado I(1) por construcción"); r3 = C.correr(sp3, ids(d_de({"y": y3, "x1": x1, "x2": x2}), sp3))
b3 = np.array(r3["modelo"]["beta"]).ravel()
check("tres variables con una relación: rango 1 y β ≈ (1, −1, −0,5)", r3["rango"]["elegido"] == 1 and abs(b3[1] + 1) < 0.05 and abs(b3[2] + 0.5) < 0.05, (r3["rango"]["traza_5"], b3))
z1, z2 = rng.normal(size=n), rng.normal(size=n)
sp4 = spec("p", "q"); r4 = C.correr(sp4, ids(d_de({"p": z1, "q": z2}), sp4))
check("dos series estacionarias: rango completo, sin VECM y con aviso de I(0)", r4["rango"]["elegido"] == 2 and r4["modelo"] is None and any("I(0)" in a for a in r4["avisos"]), (r4["rango"], r4["avisos"]))
dm = d_de({"y": y, "x": x}); dm["series"]["x"]["f"] = "T"; sp5 = spec("y", "x")
try:
    C.correr(sp5, ids(dm, sp5)); fr = False
except ValueError as e:
    fr = "frecuencia" in str(e)
check("variables con distinta frecuencia se rechazan", fr)
corto = {"meses": meses[:40], "datos": "p", "series": {"y": {"n": "y", "u": "", "f": "M", "v": list(y[:40])}, "x": {"n": "x", "u": "", "f": "M", "v": list(x[:40])}}}
try:
    C.correr(sp, ids(corto, sp)); co = False
except ValueError as e:
    co = "insuficiente" in str(e)
check("una muestra común corta se rechaza", co)
yh = y.copy(); yh[100] = np.nan
rh = C.correr(sp, ids(d_de({"y": yh, "x": x}), sp))
check("con un hueco se usa el tramo común continuo más largo y se avisa (el contraste no admite huecos)", rh["muestra"]["n"] == n - 101 and any("continuo" in a for a in rh["avisos"]), (rh["muestra"], rh["avisos"]))
mal = json.loads(json.dumps(M.limpio(r))); mal["modelo"]["alpha"][0][0] = float("nan")
check("un α no finito no pasa la validación", bool(C.validar(mal)))

print("Resultados publicados")
L = M.leer_lab(os.path.join(HERE, "cointegracion_resultados.js"))
check("cointegracion_resultados.js trae versión, datos y un estado por especificación", L and L["version"] == C.VERSION and L["datos"] and set(L["estados"]) == set(L["modelos"]), L and {k: L.get(k) for k in ("version", "datos", "estados")})
cm = L["modelos"]["ccl_mep"]; ns = {}
exec(cm["codigo"].replace("print(m.summary())", ""), ns)  # noqa: S102
check("el código publicado reproduce la traza, el máximo autovalor y β del ejemplo CCL y MEP", np.allclose(ns["cj"].lr1, [f["traza"] for f in cm["rango"]["tabla"]], rtol=1e-10) and np.allclose(ns["m"].beta, cm["modelo"]["beta"], rtol=1e-10), (list(ns["cj"].lr1), cm["rango"]["tabla"]))
specs = json.load(open(os.path.join(HERE, "motor", "cointegracion.json"), encoding="utf-8"))["especificaciones"]
d = M.exportar([C.var_spec(s, v) for s in specs for v in s["variables"]])
check("la huella combinada de cada especificación publicada coincide con los datos vigentes", all(L["modelos"][s["id"]]["huella_insumos"] == __import__("hashlib").sha256(C.texto_coint(d, s).encode()).hexdigest()[:32] for s in specs))
check("cada ejemplo real informa la sensibilidad del rango a los rezagos", all("sensibilidad_rezagos" in L["modelos"][s["id"]]["rango"] for s in specs))
print("115 · publicación con validación del contrato")
with tempfile.TemporaryDirectory() as tmp:
    sal = os.path.join(tmp, "coint.js")
    rc1 = C.main(["--salida", sal]); L1 = M.leer_lab(sal)
    check("115 · cada resultado publicado trae contrato y huella del resultado, y cumple el contrato", rc1 == 0 and all(m["contrato"] == "ecoarg-resultado-vecm-v1" and not C.validar(m, exigir_huella=True) for m in L1["modelos"].values()))
    os.environ["ECOARG_COINT_FALLA"] = "ccl_mep:limites"
    try:
        rc2 = C.main(["--salida", sal]); L2 = M.leer_lab(sal)
    finally:
        os.environ.pop("ECOARG_COINT_FALLA", None)
    m2 = L2["modelos"]["ccl_mep"]
    check("115 · límites invertidos no se publican: queda el último válido, con el motivo y la corrida degradada", rc2 == 1 and m2["estado_publicacion"] == "último válido" and any("límites invertidos" in x for x in m2["fallo"]["motivos"]) and m2["huella_resultado"] == L1["modelos"]["ccl_mep"]["huella_resultado"], (rc2, m2.get("fallo")))
    v1 = json.loads(open(sal, encoding="utf-8").read().split("=", 1)[1].rstrip().rstrip(";"))
    for m in v1["modelos"].values():
        m.pop("contrato", None); m.pop("huella_resultado", None)
    open(sal, "w", encoding="utf-8").write(C.PREFIJO + json.dumps(v1, ensure_ascii=False) + ";\n")
    os.environ["ECOARG_COINT_FALLA"] = "ccl_mep:limites"
    try:
        rc3 = C.main(["--salida", sal]); L3 = M.leer_lab(sal)
    finally:
        os.environ.pop("ECOARG_COINT_FALLA", None)
    check("115 · un resultado anterior sin contrato no se conserva como último válido", rc3 == 2 and L3["modelos"]["ccl_mep"]["estado_publicacion"] == "sin modelo válido", (rc3, L3["modelos"]["ccl_mep"].get("estado_publicacion")))
print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
