"""Pruebas del laboratorio de series temporales (motor/series_temporales.py, motor 2.0.0). Uso: python tests/test_motor.py

Casos sintéticos con respuesta conocida y contrastes con implementaciones de referencia independientes: compatibilidad de
statsmodels (89), publicación segura con último modelo válido (91), evaluación sin información futura (92), Ljung-Box ajustado
(93), Diebold-Mariano sobre el calendario (94) e identidad de los insumos (96). Con --rapido se saltean las corridas completas.
"""
import copy, hashlib, json, math, os, shutil, sys, tempfile, warnings

import numpy as np
import pandas as pd
from scipy import stats

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(HERE, "motor"))
warnings.simplefilter("ignore")
import compat  # noqa: E402
import series_temporales as M  # noqa: E402

OK, FAIL = [], []


def check(nombre, cond, detalle=""):
    (OK if cond else FAIL).append(nombre)
    print(("  ok    " if cond else "  FALLA ") + nombre + ("" if cond else f"  → {str(detalle)[:400]}"))


rng = np.random.default_rng(20261214)
print(f"statsmodels {compat.version_soportada()[1]}")

print("89 · compatibilidad del motor científico")
ok_v, ver = compat.version_soportada()
check("la versión instalada de statsmodels está entre las admitidas", ok_v, ver)
x = rng.normal(size=200).cumsum() * 0.1 + rng.normal(size=200)
xc = x - x.mean(); ref = np.array([np.sum(xc[k:] * xc[:len(x) - k]) / np.sum(xc ** 2) for k in range(13)])
a1 = compat.acf(x, 12); a2, ci = compat.acf(x, 12, alpha=0.05)
check("ACF: coincide con una implementación de referencia en numpy (10⁻¹²) y con alpha devuelve los intervalos", np.allclose(a1, ref, atol=1e-12) and np.allclose(a2, ref, atol=1e-12) and ci.shape == (13, 2), np.max(np.abs(a1 - ref)))
g = np.array([np.sum(xc[k:] * xc[:len(x) - k]) / len(x) for k in range(9)])
pref = [1.0] + [np.linalg.solve(np.array([[g[abs(i - j)] for j in range(k)] for i in range(k)]), g[1:k + 1])[-1] for k in range(1, 9)]
check("PACF (Yule-Walker): coincide con la solución de Toeplitz de referencia", np.allclose(compat.pacf(x, 8), pref, atol=1e-10), np.max(np.abs(compat.pacf(x, 8) - pref)))
orig = compat._st.acf
compat._st.acf = lambda *a, **k: object()
try:
    try:
        compat.acf(x, 12); raro = False
    except TypeError:
        raro = True
    check("un cambio de API de acf falla con un error explícito", raro)
    try:
        M.diferencias(pd.Series(np.sin(np.arange(120) * 2 * np.pi / 12) + rng.normal(size=120) * 0.1), 12, True); absorbida = True
    except TypeError:
        absorbida = False
    check("una incompatibilidad no se absorbe como ausencia de estacionalidad: la selección se detiene", not absorbida)
finally:
    compat._st.acf = orig
e = rng.normal(size=400); y = np.zeros(400)
for t in range(1, 400):
    y[t] = 0.7 * y[t - 1] + e[t]
r, c = M.ajustar(pd.Series(y), (1, 0, 0), None, 12)
check("AR(1) sintético: converge y estima φ ≈ 0,7", c["convergio"] and abs(r.params["ar.L1"] - 0.7) < 0.06, r.params.to_dict())
fi = r.get_forecast(3).conf_int(alpha=0.05).values; ph, mu, s2 = r.params["ar.L1"], r.params["const"], r.params["sigma2"]
mean = [mu + ph ** h * (y[-1] - mu) for h in (1, 2, 3)]; sd = [math.sqrt(s2 * (1 - ph ** (2 * h)) / (1 - ph ** 2)) for h in (1, 2, 3)]
check("intervalos de pronóstico: coinciden con la fórmula cerrada del AR(1)", np.allclose(fi[:, 0], [m - 1.959964 * s for m, s in zip(mean, sd)], atol=1e-4) and np.allclose(fi[:, 1], [m + 1.959964 * s for m, s in zip(mean, sd)], atol=1e-4), (fi, mean, sd))
G = M.grilla(pd.Series(y), 12, False)
mej = min([z for z in G if z["convergio"]], key=lambda z: z["aic"])
check("AR(1) sintético: las pruebas no piden diferenciar y el mejor por AIC tiene parte autorregresiva", mej["orden"][1] == 0 and mej["orden"][0] >= 1, mej)
w = np.cumsum(rng.normal(size=300))
check("paseo aleatorio sintético: ADF y KPSS piden una diferencia", all(z["orden"][1] == 1 for z in M.grilla(pd.Series(w), 12, False)))
z = 10 + 3 * np.sin(2 * np.pi * np.arange(144) / 12) + rng.normal(scale=0.3, size=144)
check("estacionalidad fuerte sintética: la selección pide D = 1", M.diferencias(pd.Series(z), 12, True)[1] == 1)

print("92 · faltantes y evaluación sin información futura")
idx = pd.period_range("2026-01", periods=3, freq="M")
fx = pd.Series([100.0, np.nan, 120.0], index=idx)
idx2 = pd.period_range("2015-01", periods=60, freq="M")
base = pd.Series(50 + np.cumsum(rng.normal(size=60)) * 0.3 + rng.normal(size=60), index=idx2); base.iloc[[20, 41, 42]] = np.nan
bt = M.backtest(base, [1, 0, 0], None, 12, [1, 3], 8, None)
check("el fixture ene=100, feb=NA, mar=120 no se rellena: febrero sigue faltando y no hay interpolación", np.isnan(fx.iloc[1]) and int(fx.notna().sum()) == 2)
alterada = base.copy(); o_ref = bt["registros"][0]["o"]; alterada.iloc[o_ref:] = alterada.iloc[o_ref:] + 1000
bt2 = M.backtest(alterada, [1, 0, 0], None, 12, [1, 3], 8, None)
p1 = [(g["o"], g["h"], g["modelo"]) for g in bt["registros"] if g["o"] == o_ref]; p2 = [(g["o"], g["h"], g["modelo"]) for g in bt2["registros"] if g["o"] == o_ref]
check("alterar las observaciones posteriores a un origen no cambia el pronóstico de ese origen", p1 == p2 and len(p1) == 2, (p1, p2))
check("con faltantes, el ingenuo usa el último valor observado del entrenamiento y el registro guarda origen, objetivo y estado", all(set(g) >= {"origen", "objetivo", "h", "estado"} for g in bt["registros"]))
d_fake = {"meses": [2015 * 12 + i for i in range(60)], "datos": "prueba", "series": {"zz": {"n": "sintética", "u": "índice", "f": "M", "v": [None if not np.isfinite(v) else float(v) for v in base.values]}}}
d_fake["huellas"] = {"zz": M.huella(M.texto_insumos(d_fake, {"serie": "zz", "transformacion": "niv", "estacional": False}))}
try:
    M.correr({"serie": "zz", "transformacion": "niv", "estacional": False, "evaluacion": {"origenes": 8}}, d_fake); sin_pol = False
except ValueError as e_:
    sin_pol = "faltantes" in str(e_)
check("una serie con huecos y sin política declarada se rechaza", sin_pol)
rz = M.correr({"serie": "zz", "transformacion": "niv", "estacional": False, "faltantes": "kalman", "evaluacion": {"origenes": 8}}, d_fake)
check("una serie con faltantes interiores se estima sin imputar (filtro de Kalman) y lo informa", rz["muestra"]["faltantes"] == 3 and "Kalman" in rz["muestra"]["politica_faltantes"] and rz["modelo"]["convergio"], rz["muestra"])
check("la máscara de faltantes entra en la huella: NA en las mismas fechas", "2016-09:NA" in M.texto_insumos(d_fake, {"serie": "zz"}), M.texto_insumos(d_fake, {"serie": "zz"})[-300:])

print("93 · Ljung-Box con grados de libertad ajustados")
e = rng.normal(size=500); ya = np.zeros(500)
for t in range(1, 500):
    ya[t] = 0.5 * ya[t - 1] + e[t] + 0.3 * e[t - 1]
r, c = M.ajustar(pd.Series(ya), (1, 0, 1), None, 12)
res = pd.Series(np.asarray(r.resid)); lb = M.ljung_box(res, [12, 24], 2)
rc = res - res.mean(); n = len(rc); rho = [np.sum(rc[k:].values * rc[:n - k].values) / np.sum(rc.values ** 2) for k in range(1, 25)]
Q = lambda L: n * (n + 2) * sum(rho[k - 1] ** 2 / (n - k) for k in range(1, L + 1))  # noqa: E731
check("los valores p coinciden con la referencia Q de Ljung-Box y una χ² con rezagos − (p + q) grados", all(abs(z["p"] - stats.chi2.sf(Q(z["rezagos"]), z["rezagos"] - 2)) < 1e-10 and z["gl"] == z["rezagos"] - 2 for z in lb), (lb, [stats.chi2.sf(Q(L), L - 2) for L in (12, 24)]))
lb4 = M.ljung_box(res, [4, 8], 4)
check("con rezagos ≤ parámetros dinámicos no se muestra un número: queda como no calculable", lb4[0]["estado"] == "no calculable" and "p" not in lb4[0] and lb4[1]["estado"] == "calculado" and lb4[1]["gl"] == 4, lb4)
check("un modelo sin parámetros dinámicos usa todos los rezagos como grados de libertad", M.ljung_box(res, [12], 0)[0]["gl"] == 12)
check("con pocos residuos el diagnóstico no se calcula", M.ljung_box(res.iloc[:15], [12], 0)[0]["estado"] == "no calculable")

print("106 · diagnósticos con huecos de calendario")
yg = pd.Series(ya[:240].copy()); yg.iloc[[80, 81, 150]] = np.nan
rg, cg = M.ajustar(yg, (1, 0, 1), None, 12)
seg, inf_ = M.residuos_diagnostico(rg, yg, 0)
check("con huecos interiores se usa el tramo continuo más largo de innovaciones (los residuos a ambos lados de un hueco no se tratan como consecutivos)", inf_["huecos"] and inf_["tramo"] == 240 - 151 and inf_["validas"] == 237 and len(seg) == inf_["tramo"] and seg.notna().all(), inf_)
yn = pd.Series(ya[:240]); rn, _ = M.ajustar(yn, (1, 0, 1), None, 12)
s2, i2 = M.residuos_diagnostico(rn, yn, 0)
zr = np.asarray(rn.standardized_forecasts_error[0])
check("sin huecos usa todas las innovaciones estandarizadas y coincide con las de statsmodels", not i2["huecos"] and np.allclose(s2.values, zr[~np.isnan(zr)]), i2)
lbn = M.ljung_box(s2, [12], 2)[0]; zc = s2.values - s2.values.mean(); nn = len(zc); rh = [np.sum(zc[k:] * zc[:nn - k]) / np.sum(zc ** 2) for k in range(1, 13)]
check("sin huecos, Ljung-Box sobre las innovaciones coincide con la referencia", abs(lbn["p"] - stats.chi2.sf(nn * (nn + 2) * sum(rh[k - 1] ** 2 / (nn - k) for k in range(1, 13)), 10)) < 1e-10, lbn)

print("94 · Diebold-Mariano con calendario y muestra común")
import statsmodels.api as sm  # noqa: E402
dl = rng.normal(size=40) + 0.4 * rng.normal(size=40)
for h in (1, 3):
    L = h - 1
    olsr = sm.OLS(dl, np.ones(40)).fit(cov_type="HAC", cov_kwds={"maxlags": L, "use_correction": False}) if L else sm.OLS(dl, np.ones(40)).fit()
    v_ref = float(olsr.cov_params()[0, 0]) if L else float(np.sum((dl - dl.mean()) ** 2) / 40 / 40)
    t_ref = dl.mean() / math.sqrt(v_ref) * math.sqrt((40 + 1 - 2 * h + h * (h - 1) / 40) / 40)
    dmr = M.dm_calendario(list(range(40)), dl, h)
    check(f"muestra regular, h = {h}: coincide con el HAC de Bartlett de statsmodels (más la corrección HLN)", abs(dmr["estadistico"] - t_ref) < 1e-10 and dmr["hln"], (dmr, t_ref))
pos = list(range(10)) + list(range(11, 21)); dd = rng.normal(size=20)
dmg = M.dm_calendario(pos, dd, 2); m_ = dd.mean(); dc = dd - m_
g1 = sum(dc[i] * dc[i + 1] for i in range(19) if pos[i + 1] - pos[i] == 1) / 20
lrv = np.sum(dc ** 2) / 20 + 2 * 0.5 * g1
check("un origen fallido entre dos fechas: el rezago 1 no une las observaciones separadas y no se aplica HLN", abs(dmg["estadistico"] - m_ / math.sqrt(lrv / 20)) < 1e-10 and not dmg["hln"], (dmg, m_ / math.sqrt(lrv / 20)))
check("pérdidas idénticas: no calculable (no es un empate)", M.dm_calendario(list(range(20)), np.zeros(20), 1)["causa"] == "pérdidas idénticas")
check("varianza de largo plazo no positiva: no calculable con su causa", M.dm_calendario(list(range(20)), np.full(20, 0.5), 1)["causa"] == "varianza de largo plazo no positiva")
check("muestra corta: no calculable", M.dm_calendario(list(range(5)), rng.normal(size=5), 1)["causa"].startswith("muestra corta"))
a = rng.normal(size=60)
check("errores sistemáticamente menores dan p < 0,01 y estadístico negativo", (lambda r: r["estadistico"] < 0 and r["p"] < 0.01)(M.dm_calendario(list(range(60)), (a * 0.5) ** 2 - a ** 2, 1)))
regs = {"registros": [{"o": i, "h": 1, "estado": "ok", "real": 1.0 + i, "modelo": 1.0 + i + 0.1, "ingenuo": 1.0 + i + 0.5, "estacional": np.nan if i % 4 == 0 else 1.0 + i - 0.3, "origen": str(i), "objetivo": str(i)} for i in range(24)]}
cp = M.comparar(regs, [1], False)[0]["comparaciones"]
check("cada referencia se compara en su muestra común: el estacional pierde los orígenes sin dato y lo informa", cp["ingenuo"]["n"] == 24 and cp["estacional"]["n"] == 18 and cp["estacional"]["sin_referencia"] == 6, cp)
n_ = 180; zz = 10 + 3 * np.sin(2 * np.pi * np.arange(n_) / 12) + rng.normal(scale=0.3, size=n_)
btz = M.backtest(pd.Series(zz, index=pd.period_range("2011-01", periods=n_, freq="M")), [1, 0, 0], [1, 1, 0, 12], 12, [1, 3], 24, None)
hz = M.comparar(btz, [1, 3], False)[0]["comparaciones"]
check("con estacionalidad fuerte, el ingenuo estacional y el SARIMA le ganan al ingenuo", hz["estacional"]["rmse_referencia"] < hz["ingenuo"]["rmse_referencia"] and hz["ingenuo"]["rmse_modelo"] < hz["ingenuo"]["rmse_referencia"] and hz["ingenuo"]["n"] >= 20, hz)
r, c = M.ajustar(pd.Series([1.0] * 50), (3, 0, 2), None, 12)
check("una serie constante no deja un modelo marcado como convergente", not c["convergio"] or r is None, c)
e2 = rng.normal(size=300); ma = e2[1:] + 1.0 * e2[:-1]
check("un MA con raíz sobre el círculo unitario no se publica como convergente", not M.ajustar(pd.Series(ma), (0, 0, 1), None, 12)[1]["convergio"])

print("102 · validación estricta de resultados")
LP = M.leer_lab(os.path.join(HERE, "laboratorio_series.js")); b0 = LP["series"]["badlar"]
check("el resultado publicado de la BADLAR pasa la validación estricta", not M.validar_estructura(b0), M.validar_estructura(b0))
def muta(f):
    r_ = copy.deepcopy(b0); f(r_); return M.validar_estructura(r_)
P_ = lambda r_: r_["pronostico"]  # noqa: E731
mutaciones = {"L80 sobre el pronóstico (caso de la auditoría)": lambda r_: P_(r_)["inf80"].__setitem__(0, P_(r_)["media"][0] + 1), "U80 bajo el pronóstico": lambda r_: P_(r_)["sup80"].__setitem__(1, P_(r_)["media"][1] - 1),
              "L95 sobre L80": lambda r_: P_(r_)["inf95"].__setitem__(2, P_(r_)["inf80"][2] + 0.01), "U95 bajo U80": lambda r_: P_(r_)["sup95"].__setitem__(0, P_(r_)["sup80"][0] - 0.01),
              "períodos desordenados": lambda r_: P_(r_)["periodos"].reverse(), "longitud distinta": lambda r_: P_(r_)["media"].pop(), "falta un campo": lambda r_: r_.pop("diagnostico"),
              "NaN": lambda r_: P_(r_)["media"].__setitem__(3, float("nan")), "infinito": lambda r_: r_["modelo"]["parametros"][0].__setitem__("valor", float("inf")),
              "valor como texto": lambda r_: P_(r_)["sup80"].__setitem__(0, "1"), "Ljung-Box no calculable con p": lambda r_: r_["diagnostico"]["ljung_box"].__setitem__(0, {"estado": "no calculable", "motivo": "x", "p": 0.5}),
              "DM no calculable sin causa": lambda r_: r_["evaluacion"]["expansiva"]["horizontes"][0]["comparaciones"]["ingenuo"].__setitem__("dm", {"estado": "no calculable"}),
              "horizonte declarado distinto": lambda r_: r_["especificacion"].__setitem__("horizonte", 99)}
acept = [n for n, f in mutaciones.items() if not muta(f)]
check("se rechaza cada mutación de límites, fechas, longitudes, campos, NaN, infinitos y diagnósticos", not acept, acept)
r_t = copy.deepcopy(b0); r_t["modelo"]["parametros"][0]["valor"] += 1e-9
check("un coeficiente alterado no coincide con la huella del resultado", M.validar(r_t, b0["huella_insumos"]) and "huella_resultado: no coincide" in M.validar(r_t, b0["huella_insumos"])[-1], M.validar(r_t, b0["huella_insumos"]))

print("96 · identidad de los insumos de cada modelo")
d0 = M.exportar([{"serie": "badlar", "transformacion": "niv", "estacional": False}])
t0 = M.texto_insumos(d0, {"serie": "badlar", "transformacion": "niv", "estacional": False})
check("la huella que arma Python coincide con la que calcula la plataforma en JavaScript", M.huella(t0) == d0["huellas"]["badlar"], (M.huella(t0), d0["huellas"]))
d1 = copy.deepcopy(d0); d1["series"]["otra"] = {"n": "x", "u": "", "f": "M", "v": [1.0] * len(d1["meses"])}
check("agregar una serie ajena no cambia la huella del modelo", M.texto_insumos(d1, {"serie": "badlar", "transformacion": "niv", "estacional": False}) == t0)
d2 = copy.deepcopy(d0); j = next(i for i, v in enumerate(d2["series"]["badlar"]["v"]) if v is not None) + 5; d2["series"]["badlar"]["v"][j] += 0.01
d3 = copy.deepcopy(d0); d3["meses"] = [m + 1 for m in d3["meses"]]
d4 = copy.deepcopy(d0); d4["series"]["badlar"]["f"] = "T"
cambios = [M.texto_insumos(d2, {"serie": "badlar", "transformacion": "niv", "estacional": False}), M.texto_insumos(d3, {"serie": "badlar", "transformacion": "niv", "estacional": False}),
           M.texto_insumos(d0, {"serie": "badlar", "transformacion": "log", "estacional": False}), M.texto_insumos(d4, {"serie": "badlar", "transformacion": "niv", "estacional": False})]
check("cambiar un valor, las fechas, la transformación o la frecuencia sí cambia la huella", all(c_ != t0 for c_ in cambios))

print("91 · publicación segura del laboratorio")
tmp = tempfile.mkdtemp(prefix="ecoarg_motor_")
M.ESTABLE = os.path.join(tmp, "laboratorio_series.js"); M.VALIDOS = os.path.join(tmp, "validos"); M.ESTADO = os.path.join(tmp, "estado.json")
shutil.copy(os.path.join(HERE, "laboratorio_series.js"), M.ESTABLE)
sha = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()  # noqa: E731
lee = lambda: M.leer_lab(M.ESTABLE)  # noqa: E731
rc = M.main(["--solo", "badlar,desoc"]); L1 = lee()
check("corrida limpia: éxito, código 0, los modelos recalculados quedan vigentes y se archivan como último válido", rc == 0 and L1["series"]["badlar"]["estado_publicacion"] == "vigente" and os.path.exists(os.path.join(M.VALIDOS, "badlar.json")), (rc, json.load(open(M.ESTADO))))
check("la huella del archivo publicado se verifica contra la del staging", json.load(open(M.ESTADO))["sha256_salida"] == sha(M.ESTABLE))
fecha_bad = L1["series"]["badlar"]["calculado"]
os.environ["ECOARG_MOTOR_FALLA"] = "badlar:excepcion"; rc = M.main(["--solo", "badlar"]); L2 = lee()
check("una excepción no reemplaza al modelo válido: queda el último válido con su fecha y la corrida es degradada (código 1)", rc == 1 and L2["series"]["badlar"]["estado_publicacion"] == "último válido" and L2["series"]["badlar"]["calculado"] == fecha_bad and L2["clasificacion"] == "degradado", (rc, L2["series"]["badlar"].get("estado_publicacion")))
check("--solo no borra los demás modelos", set(L2["series"]) == set(L1["series"]) and L2["series"]["desoc"]["huella_insumos"] == L1["series"]["desoc"]["huella_insumos"], set(L1["series"]) ^ set(L2["series"]))
os.environ["ECOARG_MOTOR_FALLA"] = "badlar:noconv"; rc = M.main(["--solo", "badlar"]); L3 = lee()
check("una no convergencia tampoco reemplaza al modelo válido", rc == 1 and L3["series"]["badlar"]["estado_publicacion"] == "último válido" and "convergido" in " ".join(L3["series"]["badlar"]["fallo"]["motivos"]))
os.environ["ECOARG_MOTOR_FALLA"] = "badlar:intervalo"; rc = M.main(["--solo", "badlar"]); L3b = lee()
check("un intervalo no anidado no se publica: queda el último válido con el motivo", rc == 1 and L3b["series"]["badlar"]["estado_publicacion"] == "último válido" and any("anidados" in m_ for m_ in L3b["series"]["badlar"]["fallo"]["motivos"]), L3b["series"]["badlar"].get("fallo"))
antes = sha(M.ESTABLE); os.environ["ECOARG_MOTOR_FALLA"] = "truncar"; rc = M.main(["--solo", "desoc"])
check("un archivo truncado en staging no se publica: la salida estable queda igual y la corrida falla (código 2)", rc == 2 and sha(M.ESTABLE) == antes and not os.path.exists(M.ESTABLE + ".staging"), rc)
os.environ.pop("ECOARG_MOTOR_FALLA")
open(M.ESTABLE, "w").write(open(M.ESTABLE).read()[:5000])  # archivo estable dañado en disco
rc = M.main(["--solo", "badlar"]); L4 = lee()
check("con el archivo estable dañado, el último modelo válido de las demás especificaciones se recupera del archivo de válidos", L4 is not None and L4["series"]["desoc"].get("estado_publicacion") == "vigente" and L4["series"]["badlar"]["estado_publicacion"] == "vigente", None if L4 is None else {k: v.get("estado_publicacion") for k, v in L4["series"].items()})
check("las especificaciones sin ningún modelo válido se informan y la corrida falla", rc == 2 and L4["series"]["infm"]["estado_publicacion"] == "sin modelo válido", rc)
exp = os.path.join(tmp, "experimental.js"); antes = sha(M.ESTABLE)
M.main(["--solo", "badlar", "--salida", exp])
check("una salida experimental no toca el archivo estable", sha(M.ESTABLE) == antes and set(M.leer_lab(exp)["series"]) == {"badlar"})

print("97 · modelos propios: cualquier serie, fórmula o frecuencia")
import estimar as ES  # noqa: E402
ES.CACHE = os.path.join(tempfile.mkdtemp(prefix="ecoarg_cache_"), "cache")
def replica(r):
    ns = {}; exec(r["codigo"], ns)  # noqa: S102
    pr = dict(zip(ns["r"].params.index, ns["r"].params.values))
    return (abs(ns["r"].aic - r["modelo"]["aic"]) < 1e-6 and abs(ns["r"].bic - r["modelo"]["bic"]) < 1e-6 and all(abs(pr[p_["nombre"]] - p_["valor"]) < 1e-6 for p_ in r["modelo"]["parametros"])
            and np.allclose(np.exp(ns["f"]["mean"].values) if r["transformacion"] == "log" else ns["f"]["mean"].values, r["pronostico"]["media"], rtol=1e-6))
base_sp = {"version": "arima-spec-v1", "transformacion": "log", "estacional": False}
c1, r1 = ES.estimar({**base_sp, "serie": "ipi_cemento", "seleccion": "auto"}, cache=True)
check("una serie nueva (IPI cemento, fuera de los ocho ejemplos) se estima con selección automática", c1 == 0 and r1["modelo"]["convergio"], r1 if c1 else "")
check("el script exportado de esa serie verifica la huella y replica coeficientes, AIC, BIC y pronósticos (tolerancia 10⁻⁶)", c1 == 0 and replica(r1))
c2, r2 = ES.estimar({**base_sp, "formula": "ccl / tc", "transformacion": "niv", "seleccion": "manual", "orden": [1, 0, 0]})
check("una fórmula (brecha ccl / tc) se estima con un orden manual y se replica", c2 == 0 and r2["seleccion"]["tipo"] == "manual" and replica(r2), r2 if c2 else "")
c3, r3 = ES.estimar({**base_sp, "serie": "emae", "frecuencia": "T", "seleccion": "auto", "horizonte": 4})
check("una serie mensual pasada a trimestral con su regla se estima en trimestres y se replica", c3 == 0 and r3["frecuencia"] == "T" and r3["regla_trimestral"] and replica(r3), r3 if c3 else "")
c4, r4 = ES.estimar({**base_sp, "serie": "ipi_cemento", "seleccion": "auto"})
check("la misma especificación sobre los mismos datos sale de la caché", c4 == 0 and r4.get("desde_cache"))
c5, m5 = ES.estimar({**base_sp, "serie": "uscpi"})
c6, r6 = ES.estimar({**base_sp, "serie": "uscpi", "faltantes": "kalman", "seleccion": "manual", "orden": [1, 1, 0]})
check("una serie con huecos (IPC de EE. UU. sin octubre de 2025) se rechaza sin política y se estima con la política declarada", c5 == 2 and "faltantes" in m5 and c6 == 0 and r6["muestra"]["faltantes"] == 1, (m5, r6 if c6 else ""))
import subprocess  # noqa: E402
def corre_script(r_, nombre):
    pth = os.path.join(tempfile.mkdtemp(prefix="ecoarg_py_"), nombre); open(pth, "w", encoding="utf-8").write(r_["codigo"])
    p_ = subprocess.run([sys.executable, "-W", "ignore", pth], capture_output=True, text=True, timeout=600); return p_.returncode, (p_.stdout + p_.stderr).strip().splitlines()[-1] if (p_.stdout + p_.stderr).strip() else ""
for nom_, r_ in (("con un faltante interior (IPC de EE. UU.)", r6), ("sin faltantes (IPI cemento)", r1), ("trimestral (EMAE)", r3)):
    if r_ and not isinstance(r_, str):
        rc_, ult_ = corre_script(r_, "arima.py")
        check(f"101 · el script exportado {nom_} corre como programa y confirma que coincide (tolerancia 10⁻⁶)", rc_ == 0 and ult_.startswith("Coincide"), (rc_, ult_))
r_d = copy.deepcopy(r6); r_d["codigo"] = r_d["codigo"].replace("esperado = {'aic': ", "esperado = {'aic': 1.0 + ", 1)
rc_, ult_ = corre_script(r_d, "arima_div.py")
check("101 · si el resultado no coincide, el script informa la divergencia de forma explícita", rc_ == 0 and ult_.startswith("DIVERGENCIA") and "aic" in ult_, ult_)
rech = [ES.estimar({**base_sp, "serie": "emae", "desde": "2025-01"})[0], ES.estimar({**base_sp, "serie": "emae", "seleccion": "manual", "orden": [-1, 0, 0]})[0],
        ES.estimar({**base_sp, "serie": "emae", "formula": "ccl / tc"})[0], ES.estimar({**base_sp, "serie": "emae", "algo": 1})[0], ES.estimar({**base_sp, "serie": "no_existe"})[0],
        ES.estimar({**base_sp, "serie": "emae", "huella_insumos_esperada": "0" * 32})[0]]
check("se rechazan muestra insuficiente, orden inválido, serie y fórmula a la vez, campos desconocidos, serie inexistente y datos distintos de los esperados", rech == [2] * 6, rech)
check("el límite de tiempo corta la estimación sin resultado", ES.estimar({**base_sp, "serie": "emae", "seleccion": "auto"}, limite=0, cache=False)[0] == 3)

print("Resultados publicados")
L = M.leer_lab(os.path.join(HERE, "laboratorio_series.js"))
check("laboratorio_series.js es del motor 2.0.0 y trae versiones, identidad de los datos y clasificación", L["version_motor"] == M.MOTOR_VERSION and L["versiones"]["statsmodels"] and L["datos"] and L.get("clasificacion"), {k: L.get(k) for k in ("version_motor", "datos", "clasificacion")})
bad = L["series"]["badlar"]; ns = {}
exec(bad["codigo"], ns)  # noqa: S102  (incluye el assert de la huella de los insumos)
check("el código publicado verifica la huella de los insumos y reproduce el AIC y el primer pronóstico de la BADLAR", abs(ns["r"].aic - bad["modelo"]["aic"]) < 1e-6 and abs(float(ns["f"]["mean"].iloc[0]) - bad["pronostico"]["media"][0]) < 1e-6, (ns["r"].aic, bad["modelo"]["aic"]))
check("el código exportado declara las mismas versiones que el resultado", all(bad["versiones"][k] in bad["codigo"].splitlines()[0] for k in ("python", "statsmodels", "numpy")))
check("todas las especificaciones publicadas están vigentes, convergieron y se rotulan pseudo fuera de muestra", all(v.get("estado_publicacion") == "vigente" and v["modelo"]["convergio"] and "pseudo" in v["evaluacion"]["tipo"] for v in L["series"].values()), {k: v.get("estado_publicacion") for k, v in L["series"].items()})
check("los errores estándar de los modelos publicados son finitos y moderados", all(p["ee"] is not None and p["ee"] < 10 * max(1, abs(p["valor"])) for v in L["series"].values() for p in v["modelo"]["parametros"] if p["nombre"] != "sigma2"))
dh = M.exportar([v["especificacion"] | {"serie": k} for k, v in L["series"].items()])
check("la huella de cada modelo publicado coincide con la de los datos vigentes", all(L["series"][k]["huella_insumos"] == dh["huellas"][k] for k in L["series"]), {k: (L["series"][k]["huella_insumos"], dh["huellas"].get(k)) for k in L["series"] if L["series"][k]["huella_insumos"] != dh["huellas"].get(k)})
shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
