"""Cointegración de Johansen y modelos de corrección de error (VECM) de ECONOMÍA Argentina (revisión 09, punto 98).

Para cada especificación de motor/cointegracion.json:
  - arma las series con la plataforma (mismo calendario y derivadas) y exige frecuencia común y un tramo común sin huecos;
  - prueba el orden de integración de cada variable en niveles y en diferencias (ADF y KPSS) y avisa si alguna parece I(0);
  - elige los rezagos del VECM (k_ar_diff) por AIC con statsmodels, salvo que la especificación los fije;
  - contrasta el rango de cointegración con la traza y con el máximo autovalor (constante sin restringir, el caso 3 de Johansen),
    con los valores críticos de 90%, 95% y 99%;
  - si el rango está entre 1 y K − 1, estima el VECM: α, β normalizada (identidad en las primeras r filas), Γ, errores,
    diagnósticos (blancura y normalidad de los residuos), pronósticos en niveles e impulso-respuesta ortogonalizado por Cholesky
    en el orden declarado de las variables (la identificación es explícita: otro orden da otras respuestas);
  - con rango 0 informa que no hay relación de largo plazo (corresponde un VAR en diferencias) y con rango K que las series
    se comportan como estacionarias (corresponde un VAR en niveles).
La cointegración describe una relación de largo plazo entre niveles; no implica causalidad.
Publica como el laboratorio ARIMA: staging, validación, reemplazo atómico y conservación del último resultado válido.
Uso: python motor/cointegracion.py [--salida otro.js]
"""
import hashlib, json, math, os, platform, sys, time, warnings

import numpy as np
import pandas as pd
import scipy
import statsmodels
from statsmodels.tsa.stattools import adfuller, kpss
from statsmodels.tsa.vector_ar.vecm import VECM, coint_johansen, select_coint_rank, select_order

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import series_temporales as M  # noqa: E402
import contrato  # noqa: E402

VERSION = "1.2.0"
HERE = M.HERE; ROOT = M.ROOT
ESTABLE = os.path.join(ROOT, "cointegracion_resultados.js")
PREFIJO = "// Generado por motor/cointegracion.py: no editar a mano.\nwindow.ECO_COINT = "
CRIT = {0.10: 0, 0.05: 1, 0.01: 2}


def var_spec(spec, v):
    """Insumo de una variable: la misma serie, rango y frecuencia común (revisión 12, punto 109) que arma la plataforma."""
    out = {**v, "desde": spec.get("desde"), "hasta": spec.get("hasta"), "id": f"{spec['id']}__{v['serie']}"}
    if spec.get("frecuencia"):
        out["frecuencia"] = spec["frecuencia"]
    return out


def texto_coint(d, spec):
    partes = [M.texto_insumos(d, var_spec(spec, v)) for v in spec["variables"]]
    if any(p is None for p in partes):
        return None
    return "\n".join(partes) + "\ncoint:" + ",".join(f"{c}={M._esp(spec.get(c))}" for c in ("rezagos", "rango", "senal", "deterministico")) + f"|version={VERSION}"


def integracion(x):
    """Orden de integración de una variable (revisión 10, punto 104): ADF y KPSS en niveles, en primeras diferencias y ADF en
    segundas diferencias. Clase: I(0), I(1), posible I(2) o contradictorio (las pruebas no coinciden)."""
    def par(z):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            k = kpss(z, regression="c", nlags="auto")
        a = adfuller(z, autolag="AIC")
        return {"adf_p": float(a[1]), "kpss_p": float(k[1])}
    niv, dif = par(x), par(np.diff(x))
    adf2 = float(adfuller(np.diff(x, 2), autolag="AIC")[1])
    est = lambda t: t["adf_p"] <= 0.05 and t["kpss_p"] >= 0.05  # noqa: E731
    noest = lambda t: t["adf_p"] > 0.05 and t["kpss_p"] < 0.05  # noqa: E731
    if est(niv):
        clase, lect = "I(0)", "I(0): ADF rechaza la raíz unitaria y KPSS no rechaza la estacionariedad en niveles"
    elif noest(niv) and est(dif):
        clase, lect = "I(1)", "I(1): raíz unitaria en niveles y estacionaria en primeras diferencias"
    elif dif["adf_p"] > 0.05 and adf2 <= 0.05:
        clase, lect = "posible I(2)", "posible I(2): las primeras diferencias no parecen estacionarias y las segundas sí (también puede deberse a rupturas)"
    else:
        clase, lect = "contradictorio", "contradictorio: ADF y KPSS no coinciden (posibles rupturas o raíz cercana a 1); el orden de integración no es defendible con estas pruebas"
    return {"niveles": niv, "diferencias": dif, "adf_p_segundas_diferencias": adf2, "clase": clase, "lectura": lect}


def orientacion(clases, r, K, justificacion=None):
    """Orientación condicional (punto 104): solo se recomienda VAR o VECM bajo sus supuestos; con órdenes mixtos, posible I(2) o
    pruebas contradictorias el resultado es exploratorio, salvo que el usuario justifique por escrito el supuesto I(1) común."""
    cl = set(clases)
    if cl == {"I(0)"}:
        return {"tipo": "VAR en niveles", "vecm": False, "admisible": True, "texto": "Todas las variables parecen I(0): corresponde un VAR en niveles, sujeto a su especificación y estabilidad. La cointegración no aplica."}
    if cl == {"I(1)"} or justificacion:
        just = "" if cl == {"I(1)"} else f" Supuesto I(1) común justificado por el usuario: {justificacion}"
        if r == 0:
            return {"tipo": "VAR en primeras diferencias", "vecm": False, "admisible": True, "texto": "No se rechaza rango 0: no hay evidencia de cointegración con esta muestra y especificación, lo que no prueba que no exista una relación de largo plazo. Con variables I(1) corresponde un VAR en primeras diferencias." + just}
        if r >= K:
            return {"tipo": "revisar la especificación", "vecm": False, "admisible": False, "texto": "Rango completo con variables I(1) es una contradicción: revisar rezagos, términos determinísticos o rupturas. No se recomienda un modelo." + just}
        return {"tipo": "VECM", "vecm": True, "admisible": True, "texto": f"Rango {r} con variables I(1): corresponde un VECM, con sus diagnósticos y términos determinísticos." + just}
    return {"tipo": "exploratorio", "vecm": False, "admisible": False,
            "texto": "Los órdenes de integración no sostienen el supuesto I(1) común (" + ", ".join(sorted(cl)) + "): el contraste de Johansen se muestra solo como exploración y no se recomienda un modelo. Hacen falta diagnósticos adicionales (rupturas, I(2)) y evaluar alternativas como un ARDL. Se puede estimar el VECM indicando una justificación explícita."}


def deriva_t(x, L=4):
    """t de la media de las primeras diferencias con error de Newey-West: mide si la serie tiene deriva (tendencia en niveles)."""
    dx = np.diff(np.asarray(x, dtype=float)); n = len(dx); m = dx.mean(); e = dx - m
    v = np.sum(e ** 2) / n + 2 * sum((1 - k / (L + 1)) * np.sum(e[k:] * e[:-k]) / n for k in range(1, L + 1))
    return float(m / math.sqrt(v / n)) if v > 0 else 0.0


_CRIT_SIM = {}


def criticos_simulados(T, K, k_ar, R=2000, semilla=20261214, det_order=0):
    """Valores críticos del 95% de la traza y del máximo autovalor para rango 0, simulados con K paseos aleatorios
    independientes sin deriva del mismo largo y con los mismos rezagos. La constante sin restringir del contraste (caso 3) supone
    series con deriva; sin deriva, sus valores tabulados rechazan de más (en simulación, cerca de 11% en lugar de 5%)."""
    clave = (T, K, k_ar, R, det_order)
    if clave not in _CRIT_SIM:
        g = np.random.default_rng(semilla); tr, mx = [], []
        for _ in range(R):
            Z = np.cumsum(g.normal(size=(T, K)), axis=0); cj = coint_johansen(Z, det_order, k_ar)
            tr.append(cj.lr1[0]); mx.append(cj.lr2[0])
        _CRIT_SIM[clave] = {"traza": float(np.quantile(tr, 0.95)), "max_autovalor": float(np.quantile(mx, 0.95)), "replicas": R, "semilla": semilla}
    return _CRIT_SIM[clave]


def tabla_rango(cj, K, T, cv0=None):
    filas = []
    for r in range(K):
        filas.append({"r0": r, "traza": float(cj.lr1[r]), "traza_crit": [float(v) for v in cj.cvt[r]], "max_autovalor": float(cj.lr2[r]), "max_crit": [float(v) for v in cj.cvm[r]],
                      "autovalor": float(np.real(cj.eig[r]))})
    c_t = lambda r: cv0["traza"] if (cv0 and r == 0) else filas[r]["traza_crit"][1]  # noqa: E731
    c_m = lambda r: cv0["max_autovalor"] if (cv0 and r == 0) else filas[r]["max_crit"][1]  # noqa: E731
    if cv0:
        filas[0]["traza_crit_simulado_95"] = cv0["traza"]; filas[0]["max_crit_simulado_95"] = cv0["max_autovalor"]
    rt = next((r for r in range(K) if filas[r]["traza"] < c_t(r)), K)
    rm = next((r for r in range(K) if filas[r]["max_autovalor"] < c_m(r)), K)
    return filas, rt, rm


DET = {"n": (-1, "n", "sin términos determinísticos"), "co": (0, "co", "constante sin restringir (caso 3 de Johansen)"), "lo": (1, "lo", "constante y tendencia lineal sin restringir")}


def decidir_rango(Yv, k_ar, det="co"):
    """Rango estándar (punto 105): traza y máximo autovalor al 5% con los valores críticos tabulados de statsmodels."""
    T, K = Yv.shape
    cj = coint_johansen(Yv, DET[det][0], k_ar)
    filas, rt, rm = tabla_rango(cj, K, T)
    return cj, filas, rt, rm


def rango_simulado(Yv, k_ar, det="co"):
    """Alternativa experimental (punto 105): si ninguna variable tiene deriva significativa, el contraste de rango 0 con valores
    críticos simulados para paseos aleatorios sin deriva. Se informa aparte del resultado estándar; no lo reemplaza."""
    T, K = Yv.shape
    der = [deriva_t(Yv[:, j]) for j in range(K)]
    if det != "co" or any(abs(t) >= 2 for t in der):
        return der, None
    cv0 = criticos_simulados(T, K, k_ar, det_order=0)
    filas, rt, rm = tabla_rango(coint_johansen(Yv, 0, k_ar), K, T, cv0)
    return der, {"criterio": "valores críticos simulados para rango 0 sin deriva (experimental)", "criticos": cv0, "traza_5": rt, "max_autovalor_5": rm,
                 "traza_0": filas[0]["traza"], "max_0": filas[0]["max_autovalor"]}


def correr(spec, d):
    K = len(spec["variables"])
    if K < 2:
        raise ValueError("hacen falta al menos dos variables")
    cols, fr, nombres, unidades = {}, set(), [], []
    for v in spec["variables"]:
        vs = var_spec(spec, v); x, meta = M.serie_pd(d, M.clave_spec(vs)); fr.add(meta["f"])
        if v.get("transformacion", "niv") == "log":
            if (x.dropna() <= 0).any():
                raise ValueError(f"logaritmo de valores no positivos en {v['serie']}")
            x = np.log(x)
        cols[v["serie"]] = x; nombres.append(meta["n"]); unidades.append(("log de " if v.get("transformacion") == "log" else "") + (meta.get("u") or ""))
    if len(fr) > 1:
        raise ValueError("las variables tienen distinta frecuencia: llevalas a la misma antes de contrastar cointegración")
    df = pd.concat(cols, axis=1)
    com = df.dropna()
    tramo = M.tramo_continuo(df.notna().all(axis=1).replace(False, np.nan))  # tramo común sin huecos
    Y = df.loc[tramo.index]
    s = 12 if fr.pop() == "M" else 4
    T = len(Y); minimo = 60 if s == 12 else 40
    if T < minimo:
        raise ValueError(f"muestra común continua insuficiente: {T} períodos (mínimo {minimo})")
    det = spec.get("deterministico", "co")
    if det not in DET:
        raise ValueError("término determinístico inválido: n (ninguno), co (constante) o lo (constante y tendencia)")
    integ = {k: integracion(Y[k].values) for k in Y.columns}
    aviso_det = {"lo": "con constante y tendencia lineal, en simulación el contraste rechaza cerca del 19% con la hipótesis nula verdadera (informe Monte Carlo): no usarlo para decidir el rango",
                 "n": "sin términos determinísticos solo es adecuado si las series no tienen media ni deriva"}.get(det)
    avisos = [f"{k}: {v['lectura']}" for k, v in integ.items() if v["clase"] != "I(1)"] + ([aviso_det] if aviso_det else [])
    if len(com) > T:
        avisos.append(f"se usa el tramo común continuo más largo ({T} de {len(com)} períodos con dato en todas las variables): el contraste no admite huecos")
    maxl = min(12 if s == 12 else 8, T // 10)
    so = select_order(Y.values, maxlags=maxl, deterministic=DET[det][1])
    k_ar = int(spec["rezagos"]) if spec.get("rezagos") is not None else int(so.aic)
    cj, filas, rt, rm = decidir_rango(Y.values, k_ar, det)
    der, alt = rango_simulado(Y.values, k_ar, det)
    if alt:
        avisos.append(f"ninguna variable tiene deriva significativa (t de Newey-West: {', '.join(f'{c} {t:.1f}' for c, t in zip(Y.columns, der))}): en simulación, los valores críticos tabulados con constante sin restringir rechazan de más en ese caso (ver el informe Monte Carlo). Se informa aparte, como alternativa experimental, el rango con valores críticos simulados: {alt['traza_5']}")
    sens = {}
    for crit, kk in (("AIC", int(so.aic)), ("BIC", int(so.bic)), ("HQ", int(so.hqic))):
        _, _, a_, b_ = decidir_rango(Y.values, kk, det)
        sens[crit] = {"k_ar_diff": kk, "rango_traza": a_, "rango_max_autovalor": b_}
    r = int(spec["rango"]) if spec.get("rango") is not None else rt
    ori = orientacion([v["clase"] for v in integ.values()], r, K, spec.get("justificacion"))
    out = {"contrato": contrato.ESQ["contratos"]["vecm"], "id": spec["id"], "nombre": spec["nombre"], "variables": [{"serie": k, "nombre": n, "unidad": u, "transformacion": v.get("transformacion", "niv")} for k, n, u, v in zip(Y.columns, nombres, unidades, spec["variables"])],
           "frecuencia": "M" if s == 12 else "T", "muestra": {"desde": str(Y.index[0]), "hasta": str(Y.index[-1]), "n": T, "con_dato_en_todas": len(com)},
           "integracion": integ, "rezagos": {"k_ar_diff": k_ar, "criterio": "fijado en la especificación" if spec.get("rezagos") is not None else "AIC", "aic": int(so.aic), "bic": int(so.bic), "hqic": int(so.hqic), "maximo": maxl},
           "deterministico": DET[det][2], "deterministico_clave": det, "orientacion": ori, "justificacion": spec.get("justificacion"),
           "deriva_t": {c: t for c, t in zip(Y.columns, der)}, "alternativa_experimental": alt,
           "rango": {"tabla": filas, "traza_5": rt, "max_autovalor_5": rm, "elegido": r, "criterio": "fijado en la especificación" if spec.get("rango") is not None else "traza al 5% con valores críticos tabulados", "coinciden": rt == rm,
                     "sensibilidad_rezagos": sens, "robusto": len({v["rango_traza"] for v in sens.values()}) == 1},
           "avisos": avisos, "interpretacion": "La cointegración describe una relación de largo plazo entre niveles; no implica causalidad ni identifica shocks estructurales."}
    if not ori["vecm"]:
        out["modelo"] = None; out["conclusion"] = ori["texto"]
    else:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            m = VECM(Y.values, k_ar_diff=k_ar, coint_rank=r, deterministic=DET[det][1]).fit()
        H = int(spec.get("horizonte", 12 if s == 12 else 4))
        pr = m.predict(steps=H, alpha=0.05); media, inf, sup = np.asarray(pr[0]), np.asarray(pr[1]), np.asarray(pr[2])
        per = pd.period_range(Y.index[-1] + 1, periods=H, freq=Y.index.freq)
        logs = [v.get("transformacion") == "log" for v in spec["variables"]]
        back = lambda a, j: (np.exp(a) if logs[j] else a).tolist()  # noqa: E731
        irf = m.irf(24 if s == 12 else 12).orth_irfs
        w = m.test_whiteness(nlags=max(k_ar + 2, 12 if s == 12 else 8)); nt = m.test_normality()
        rec = float(np.max(np.abs(Y.values[k_ar + 1:] - m.resid - m.fittedvalues)))
        out["modelo"] = {"alpha": np.real(m.alpha).tolist(), "alpha_ee": np.real(m.stderr_alpha).tolist(), "beta": np.real(m.beta).tolist(), "beta_ee": np.real(m.stderr_beta).tolist(),
                         "gamma": np.real(m.gamma).tolist(), "constante": np.real(m.det_coef).ravel().tolist() if getattr(m, "det_coef", None) is not None else None,
                         "loglik": float(np.real(m.llf)), "normalizacion": "β con la identidad en las primeras r filas (la primera variable normalizada a 1)",
                         "relacion": [" ".join(f"{'+' if b >= 0 and i else ''}{b:.4f}·{c}" for i, (b, c) in enumerate(zip(np.real(m.beta)[:, j], Y.columns))) for j in range(r)],
                         "reconstruccion_max_error": rec}
        out["diagnostico"] = {"blancura": {"estadistico": float(w.test_statistic), "p": float(w.pvalue), "gl": int(w.df), "rezagos": int(max(k_ar + 2, 12 if s == 12 else 8))},
                              "normalidad": {"estadistico": float(nt.test_statistic), "p": float(nt.pvalue)}}
        out["pronostico"] = {"periodos": [str(p) for p in per], "series": {c: {"media": back(media[:, j], j), "inf95": back(inf[:, j], j), "sup95": back(sup[:, j], j)} for j, c in enumerate(Y.columns)},
                             "historia": {"periodos": [str(p) for p in Y.index[-48:]], "series": {c: (np.exp(Y[c].values[-48:]) if logs[j] else Y[c].values[-48:]).tolist() for j, c in enumerate(Y.columns)}},
                             "nota": "En niveles; para las variables en logaritmo se muestra la exponencial (mediana). Los intervalos suponen el modelo correcto."}
        out["impulso_respuesta"] = {"identificacion": "Cholesky en el orden declarado de las variables: " + " → ".join(Y.columns) + ". Otro orden da otras respuestas.",
                                    "periodos": int(irf.shape[0]), "respuestas": {f"{Y.columns[j]}←{Y.columns[i]}": irf[:, j, i].tolist() for i in range(K) for j in range(K)}}
        out["conclusion"] = ori["texto"] + f" Hay {'una relación' if r == 1 else str(r) + ' relaciones'} de largo plazo entre los niveles; el VECM corrige los desvíos con la velocidad α."
    vers = {"python": platform.python_version(), "statsmodels": statsmodels.__version__, "numpy": np.__version__, "pandas": pd.__version__, "scipy": scipy.__version__}
    out["versiones"] = vers
    out["especificacion"] = {c: spec.get(c) for c in ("desde", "hasta", "rezagos", "rango", "senal", "deterministico", "justificacion")}
    if spec.get("frecuencia"):
        out["especificacion"]["frecuencia"] = spec["frecuencia"]
    if spec.get("horizonte") is not None:
        out["especificacion"]["horizonte"] = int(spec["horizonte"])
    vals = {c: [None if not np.isfinite(v) else float(v) for v in (np.exp(Y[c].values) if logs_c else Y[c].values)] for c, logs_c in zip(Y.columns, [v.get("transformacion") == "log" for v in spec["variables"]])}
    out["codigo"] = (f"# ECONOMÍA Argentina · cointegración {VERSION} · Python {vers['python']} · statsmodels {vers['statsmodels']} · numpy {vers['numpy']}\n"
                     "# Para usar las mismas versiones: pip install -r requirements.lock\n"
                     "import numpy as np, pandas as pd\nfrom statsmodels.tsa.vector_ar.vecm import VECM, coint_johansen\n"
                     f"fechas = {[str(p) for p in Y.index]!r}\n"
                     f"datos = pd.DataFrame({vals!r}, index=fechas)\n"
                     + "".join(f"datos[{c!r}] = np.log(datos[{c!r}])\n" for c, v in zip(Y.columns, spec["variables"]) if v.get("transformacion") == "log")
                     + f"cj = coint_johansen(datos.values, {DET[det][0]}, {k_ar})\nprint('traza', cj.lr1, 'máximo autovalor', cj.lr2)\n"
                     + (f"m = VECM(datos.values, k_ar_diff={k_ar}, coint_rank={r}, deterministic={DET[det][1]!r}).fit()\nprint(m.summary())\n" if out.get("modelo") else ""))
    out["huella_insumos"] = hashlib.sha256(texto_coint(d, spec).encode("utf-8")).hexdigest()[:32]
    return out


def validar(res, exigir_huella=False):
    """Revisión 11, punto 115: contrato resultado-vecm-v1 (motor/esquemas.json, compartido con ARIMA y con la página):
    dimensiones K×horizonte, fechas consecutivas, L95 ≤ media ≤ U95, α y β de K×r, Γ de K×K·rezagos, rango admisible,
    diagnósticos y huella. Un resultado exploratorio es válido sin modelo, pero no puede traer estimaciones."""
    return contrato.validar(res, "vecm", exigir_huella)


def valido_previo(r):
    return bool(r) and r.get("estado_publicacion") in ("vigente", "último válido") and not validar(r, exigir_huella=True)


def falla_inyectada(clave, etapa):
    """Para las pruebas: ECOARG_COINT_FALLA=ccl_mep:limites invierte los límites del pronóstico antes de validar."""
    return f"{clave}:{etapa}" in os.environ.get("ECOARG_COINT_FALLA", "").split(",")


def main(argv=None):
    a = sys.argv[1:] if argv is None else argv
    salida = os.path.abspath(a[a.index("--salida") + 1]) if "--salida" in a else ESTABLE
    specs = json.load(open(os.path.join(HERE, "cointegracion.json"), encoding="utf-8"))["especificaciones"]
    previo = (M.leer_lab(salida) or {}).get("modelos", {}) if os.path.exists(salida) else {}
    d = M.exportar([var_spec(sp, v) for sp in specs for v in sp["variables"]])
    res, estados, ahora = {}, {}, time.strftime("%Y-%m-%d %H:%M")
    for sp in specs:
        t1 = time.time()
        try:
            r = M.limpio(correr(sp, d))
            # la huella de cada variable tiene que coincidir con la que calcula la plataforma
            if any(M.huella(M.texto_insumos(d, var_spec(sp, v))) != d["huellas"].get(var_spec(sp, v)["id"]) for v in sp["variables"]):
                raise ValueError("la huella de los insumos no coincide con la de la plataforma")
            if falla_inyectada(sp["id"], "limites") and r.get("pronostico"):
                z = next(iter(r["pronostico"]["series"].values())); z["inf95"][0], z["sup95"][0] = z["sup95"][0], z["inf95"][0]
            mot = validar(r)
            if not mot:
                r["huella_resultado"] = contrato.huella(r, "vecm"); mot = validar(r, exigir_huella=True)
        except Exception as e:  # noqa: BLE001
            r, mot = None, [str(e)[:250]]
        if not mot:
            res[sp["id"]] = {**r, "estado_publicacion": "vigente", "calculado": ahora}; estados[sp["id"]] = "éxito"
        elif valido_previo(previo.get(sp["id"])):
            res[sp["id"]] = {**previo[sp["id"]], "estado_publicacion": "último válido", "fallo": {"fecha": ahora, "motivos": mot}}; estados[sp["id"]] = "degradado"
        else:
            res[sp["id"]] = {"id": sp["id"], "nombre": sp["nombre"], "estado_publicacion": "sin modelo válido", "fallo": {"fecha": ahora, "motivos": mot}}; estados[sp["id"]] = "fallo"
        print(f"  {sp['id']}: {estados[sp['id']]} en {round(time.time() - t1, 1)} s" + ("" if not mot else " · " + "; ".join(mot)), flush=True)
    cl = "fallo" if "fallo" in estados.values() else "degradado" if "degradado" in estados.values() else "éxito"
    out = {"motor": "ECONOMÍA Argentina · cointegración", "version": VERSION, "version_motor_insumos": M.MOTOR_VERSION, "generado": ahora, "datos": d.get("datos"), "clasificacion": cl, "estados": estados,
           "versiones": {"python": platform.python_version(), "statsmodels": statsmodels.__version__}, "modelos": res}
    txt = PREFIJO + json.dumps(M.limpio(out), ensure_ascii=False, allow_nan=False) + ";\n"
    stg = salida + ".staging"; M.escribir_atomico(stg, txt)
    if M.leer_lab(stg) is None:
        os.remove(stg); print("fallo: el staging no se pudo leer"); return 2
    os.replace(stg, salida)
    if salida == ESTABLE:  # revisión 10, punto 108: estado propio del componente, con las causas
        M.escribir_atomico(os.path.join(HERE, "estado_cointegracion.json"), json.dumps({"corrida": ahora, "version": VERSION, "datos": d.get("datos"), "clasificacion": cl,
                           "estados": {k: {"estado": v, "motivos": (res[k].get("fallo") or {}).get("motivos")} for k, v in estados.items()}}, ensure_ascii=False, indent=1))
    print(f"{salida}: {len(res)} especificaciones · {cl}")
    return {"éxito": 0, "degradado": 1}.get(cl, 2)


if __name__ == "__main__":
    sys.exit(main())
