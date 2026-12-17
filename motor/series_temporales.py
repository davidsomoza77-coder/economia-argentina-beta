"""Laboratorio de series temporales de ECONOMÍA Argentina. Motor 2.0.0 (revisión 09, puntos 89 a 97).

Motor Python versionado sobre statsmodels, separado de la interfaz. Para cada especificación:
  - toma la serie (o la fórmula) exactamente como la calcula la plataforma (motor/exportar_series.js: mismo calendario, mismas
    derivadas, misma conversión a trimestral) y verifica que la huella canónica de los insumos coincida con la del exportador;
  - conserva el calendario y la máscara de faltantes: no imputa. Los faltantes interiores los trata el filtro de Kalman de
    statsmodels como no observados (punto 92); ADF, KPSS, ACF y PACF se calculan en el tramo continuo más largo;
  - busca un ARIMA o SARIMA por AIC en una grilla acotada (con d y D fijados antes por pruebas) o ajusta un orden manual;
  - diagnostica los residuos de innovación descartando los d + D·s primeros, con Ljung-Box ajustado por los parámetros
    dinámicos (model_df = p + q + P + Q) y sin informar rezagos que no los superan (punto 93);
  - pronostica con intervalos de 80% y 95%;
  - evalúa pronósticos pseudo fuera de muestra origen por origen, guardando cada error con su origen, fecha objetivo, horizonte
    y estado; compara contra cada referencia en su muestra común, con Diebold-Mariano sobre el calendario real y varianza HAC de
    Bartlett (punto 94).
Publica en dos pasos (punto 91): escribe en staging, valida cada modelo (esquema, finitud, convergencia, huella) y recién
entonces reemplaza el archivo estable de forma atómica. Un modelo que falla no reemplaza al último válido, que se conserva con su
fecha y su estado. Código de salida: 0 éxito, 1 degradado (algún modelo quedó con su última versión válida), 2 fallo.

Uso: python motor/series_temporales.py [--solo clave,clave] [--salida otro_archivo.js]
  --solo recalcula solo esas especificaciones y conserva las demás; --salida distinta del archivo estable es una salida
  experimental que nunca toca laboratorio_series.js.
"""
import hashlib, json, math, os, platform, subprocess, sys, tempfile, time, warnings

import numpy as np
import pandas as pd
import scipy
import statsmodels
from scipy import stats
from statsmodels.stats.diagnostic import acorr_ljungbox
from statsmodels.tsa.arima.model import ARIMA
from statsmodels.tsa.stattools import adfuller, kpss

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compat  # noqa: E402
import contrato  # noqa: E402

MOTOR_VERSION = "2.1.0"
POLITICA_NA = "kalman"
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ESTABLE = os.path.join(ROOT, "laboratorio_series.js")
VALIDOS = os.path.join(HERE, "validos")
ESTADO = os.path.join(HERE, "estado_laboratorio.json")
ESPEC_INSUMOS = ["transformacion", "estacional", "seleccion", "orden", "orden_estacional", "tendencia", "desde", "hasta", "frecuencia"]
PREFIJO = "// Generado por motor/series_temporales.py: no editar a mano.\nwindow.ECO_LAB = "


# ---------------------------------------------------------------- insumos e identidad
def exportar(specs):
    """specs: lista de especificaciones (o de claves). Devuelve series, calendario y huellas calculadas por la plataforma."""
    specs = [s if isinstance(s, dict) else {"serie": s} for s in specs]
    p = subprocess.run(["node", os.path.join(HERE, "exportar_series.js"), "-"], input=json.dumps({"version": MOTOR_VERSION, "specs": specs}),
                       capture_output=True, text=True)
    if p.returncode:
        raise RuntimeError("el exportador de series falló: " + p.stderr.strip()[:300])
    return json.loads(p.stdout)


def clave_spec(sp):
    return sp.get("id") or sp.get("serie") or ("fx:" + sp["formula"])


def ym(t):
    return f"{t // 12}-{t % 12 + 1:02d}"


def f10(v):
    r = format(v, ".10f")
    return "0.0000000000" if r == "-0.0000000000" else r


def _esp(v):
    if v is None:
        return ""
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (list, tuple)):
        return ",".join(str(x) for x in v)
    return str(v)


def texto_insumos(d, sp):
    """Mismo texto canónico que ECO.textoInsumos (core6.js)."""
    k = clave_spec(sp); s = d["series"][k]; T = s["f"] == "T"
    ident = sp.get("serie") or ("fx:" + sp["formula"])
    pos = [i for i, t in enumerate(d["meses"]) if not T or t % 12 % 3 == 2]
    ok = lambda i: s["v"][i] is not None and math.isfinite(s["v"][i])  # noqa: E731
    vi = [i for i in pos if ok(i)]
    if not vi:
        return None
    a, b = pos.index(vi[0]), pos.index(vi[-1])
    esp = ",".join(f"{c}={_esp(sp.get(c))}" for c in ESPEC_INSUMOS)
    cuerpo = ";".join(ym(d["meses"][i]) + ":" + (f10(s["v"][i]) if ok(i) else "NA") for i in pos[a:b + 1])
    return "|".join(["ecoarg-insumos-v1", "serie=" + ident, "f=" + ("T" if T else "M"), "u=" + (s.get("u") or ""), "espec=" + esp, "na=" + POLITICA_NA, "motor=" + MOTOR_VERSION, cuerpo])


def huella(texto):
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()[:32]


def serie_pd(d, k):
    s = d["series"][k]
    t = pd.PeriodIndex([pd.Period(year=m // 12, month=m % 12 + 1, freq="M") for m in d["meses"]], freq="M")
    x = pd.Series([np.nan if v is None else v for v in s["v"]], index=t, dtype="float64")
    if s["f"] == "T":
        x = x[[p.month % 3 == 0 for p in x.index]]
        x.index = pd.PeriodIndex([pd.Period(year=p.year, quarter=(p.month - 1) // 3 + 1, freq="Q") for p in x.index], freq="Q")
    x = x.loc[x.first_valid_index():x.last_valid_index()]
    return x, s


def tramo_continuo(y):
    """El tramo sin faltantes más largo (para pruebas que no admiten huecos)."""
    m = y.notna().values; mejor, ini = (0, 0), None
    for i, v in enumerate(list(m) + [False]):
        if v and ini is None:
            ini = i
        elif not v and ini is not None:
            if i - ini > mejor[1] - mejor[0]:
                mejor = (ini, i)
            ini = None
    return y.iloc[mejor[0]:mejor[1]]


# ---------------------------------------------------------------- estimación
def tendencia_de(orden, est, tendencia="auto"):
    if tendencia and tendencia != "auto":
        return tendencia
    return "c" if orden[1] + (est[1] if est else 0) == 0 else "n"


class LimiteDeTiempo(Exception):
    pass


LIMITE = None  # hora (time.time()) después de la cual no se empieza otro ajuste; lo fija motor/estimar.py


def ajustar(y, orden, est, s, tendencia="auto"):
    """Ajusta un ARIMA/SARIMA (los faltantes los trata el filtro de Kalman). Devuelve el resultado o None y el diagnóstico."""
    if LIMITE is not None and time.time() > LIMITE:
        raise LimiteDeTiempo("se alcanzó el límite de tiempo de la estimación")
    with warnings.catch_warnings(record=True) as w:
        warnings.simplefilter("always")
        try:
            m = ARIMA(y, order=tuple(orden), seasonal_order=(est[0], est[1], est[2], s) if est else (0, 0, 0, 0), trend=tendencia_de(orden, est, tendencia))
            r = m.fit(method_kwargs={"maxiter": 500})
        except Exception as e:  # noqa: BLE001
            return None, {"convergio": False, "error": str(e)[:200]}
    conv = bool(r.mle_retvals.get("converged", True)) if isinstance(r.mle_retvals, dict) else True
    avisos = sorted({str(x.message)[:120] for x in w if "Convergence" in type(x.message).__name__ or "converge" in str(x.message).lower()})
    ok = conv and np.all(np.isfinite(r.params)) and np.isfinite(r.aic)
    raices = []
    try:
        raices = list(np.abs(r.arroots)) + list(np.abs(r.maroots))
    except Exception:  # noqa: BLE001
        pass
    if ok and (any(z < 1.01 for z in raices) or not np.all(np.isfinite(r.bse))):
        ok = False; avisos.append("modelo no estacionario o no invertible (raíz sobre el círculo unitario) o con errores estándar no finitos")
    return r, {"convergio": bool(ok), "avisos": avisos}


def diferencias(y, s, estacional):
    """d con ADF y KPSS juntas y D con la autocorrelación estacional, sobre el tramo continuo más largo. El AIC no es
    comparable entre distintos órdenes de diferenciación, por eso se fijan antes de comparar."""
    yc = tramo_continuo(y)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        p0 = kpss(yc, regression="c", nlags="auto")[1]
    pa = adfuller(yc, autolag="AIC")[1]
    d = 1 if (p0 < 0.05 and pa > 0.05) else 0
    D, rho = 0, None
    if estacional:
        z = yc.diff(1).dropna() if d else yc
        if len(z) > 3 * s:
            rho = float(compat.acf(z, s)[s])  # un error de API se propaga: no se toma como "sin estacionalidad"
            D = 1 if abs(rho) > 0.5 else 0
    return d, D, {"kpss_p_nivel": float(p0), "adf_p_nivel": float(pa), "d": d, "D": D, "acf_estacional": rho, "tramo_n": len(yc),
                  "regla": "d = 1 si ADF no rechaza la raíz unitaria y KPSS rechaza estacionariedad (5%); D = 1 si la autocorrelación estacional de la serie diferenciada supera 0,5"}


def grilla(y, s, estacional, tendencia="auto"):
    d, D, info = diferencias(y, s, estacional)
    res = []
    for p in range(0, 4):
        for q in range(0, 3):
            r, c = ajustar(y, (p, d, q), (0, D, 0) if D else None, s, tendencia)
            res.append({"orden": [p, d, q], "estacional": [0, D, 0, s] if D else None, "aic": None if r is None else float(r.aic), "bic": None if r is None else float(r.bic), **c})
    if estacional:
        top = sorted([z for z in res if z["convergio"]], key=lambda z: z["aic"])[:3]
        for z in top:
            for P in (0, 1):
                for Q in (0, 1):
                    if P == Q == 0:
                        continue
                    r, c = ajustar(y, tuple(z["orden"]), (P, D, Q), s, tendencia)
                    res.append({"orden": z["orden"], "estacional": [P, D, Q, s], "aic": None if r is None else float(r.aic), "bic": None if r is None else float(r.bic), **c})
    for z in res:
        z["diferencias"] = info
    return res


def residuos_diagnostico(r, yr, burn):
    """Revisión 10, punto 106: innovaciones estandarizadas del filtro de Kalman, con la máscara del calendario y sin los primeros
    d + D·s períodos. Si quedan huecos interiores, el diagnóstico de autocorrelación usa el tramo continuo más largo: nunca se
    tratan como consecutivas dos innovaciones separadas por un faltante (dropna comprimiría la distancia temporal)."""
    z = np.asarray(r.standardized_forecasts_error[0], dtype=float).copy()
    z[~yr.notna().values] = np.nan
    z = pd.Series(z[burn:])
    a, b = z.first_valid_index(), z.last_valid_index()
    z = z.loc[a:b] if a is not None else z.iloc[0:0]
    huecos = bool(z.isna().any())
    seg = tramo_continuo(z) if huecos else z
    return seg.reset_index(drop=True), {"tipo": "innovaciones estandarizadas", "validas": int(z.notna().sum()), "tramo": int(len(seg)), "huecos": huecos,
                                         "descartados": int(burn)}


def ljung_box(resid, lags, model_df):
    """Punto 93: grados de libertad = rezagos − (p + q + P + Q). Sin grados de libertad positivos o sin muestra suficiente, el
    diagnóstico se informa como no calculable en lugar de un valor p."""
    out = []
    for L in lags:
        base = {"rezagos": int(L), "model_df": int(model_df), "n_residuos": int(len(resid))}
        if L <= model_df:
            out.append({**base, "estado": "no calculable", "motivo": f"los rezagos ({L}) no superan los parámetros dinámicos estimados ({model_df})"})
        elif len(resid) < L + 10:
            out.append({**base, "estado": "no calculable", "motivo": "muestra de residuos insuficiente"})
        else:
            lb = acorr_ljungbox(resid, lags=[L], model_df=model_df, return_df=True)
            out.append({**base, "estado": "calculado", "gl": int(L - model_df), "estadistico": float(lb["lb_stat"].iloc[0]), "p": float(lb["lb_pvalue"].iloc[0])})
    return out


def dm_calendario(pos, d, h):
    """Diebold-Mariano sobre el calendario real (punto 94). pos: posición de cada origen en el calendario; d: diferencial de
    pérdidas (cuadráticas). Varianza de largo plazo HAC con núcleo de Bartlett y ancho de banda L = h − 1 (los errores de un
    pronóstico a h pasos siguen un MA(h − 1)): la autocovarianza de rezago k usa solo pares de orígenes que están a k períodos
    en el calendario, así un origen fallido no une observaciones separadas. La corrección de Harvey, Leybourne y Newbold se
    aplica solo con orígenes consecutivos; con huecos se usa la t de Student sin corrección y se informa."""
    pos = np.asarray(pos, dtype=int); d = np.asarray(d, dtype=float); n = len(d)
    base = {"n": int(n), "ancho_de_banda": int(max(h - 1, 0)), "estimador": "HAC de Bartlett sobre el calendario de orígenes"}
    if n < 8:
        return {**base, "estado": "no calculable", "causa": "muestra corta (menos de 8 orígenes comunes)"}
    if np.allclose(d, 0):
        return {**base, "estado": "no calculable", "causa": "pérdidas idénticas"}
    m = d.mean(); dc = d - m; L = max(h - 1, 0)
    lrv = float(np.sum(dc ** 2) / n)
    ix = {p: i for i, p in enumerate(pos)}
    for k in range(1, L + 1):
        g = sum(dc[i] * dc[ix[p + k]] for i, p in enumerate(pos) if p + k in ix) / n
        lrv += 2 * (1 - k / (L + 1)) * g
    if lrv <= 0:
        return {**base, "estado": "no calculable", "causa": "varianza de largo plazo no positiva"}
    est = m / math.sqrt(lrv / n)
    regular = int(pos.max() - pos.min() + 1) == n
    if regular:
        est *= math.sqrt((n + 1 - 2 * h + h * (h - 1) / n) / n)
    return {**base, "estado": "calculado", "estadistico": float(est), "p": float(2 * stats.t.sf(abs(est), n - 1)), "hln": regular, "orígenes_consecutivos": regular,
            "perdida_media_diferencia": float(m)}


def backtest(y, orden, est, s, hs, n_or, ventana, tendencia="auto"):
    """Origen por origen sobre el calendario: el entrenamiento usa solo y[:o] (nada posterior al origen, y no se imputa: los
    faltantes quedan como no observados). Guarda cada pronóstico con su origen, fecha objetivo, horizonte y estado."""
    N = len(y); H = max(hs)
    origenes = list(range(max(1, N - n_or - H), N - H + 1))
    regs, fallos = [], 0
    for o in origenes:
        ini = max(0, o - ventana) if ventana else 0
        tr = y.iloc[ini:o]; obs = tr.dropna()
        r, c = ajustar(tr.reset_index(drop=True), tuple(orden), tuple(est[:3]) if est else None, s, tendencia)
        fc = np.asarray(r.forecast(H), dtype=float) if r is not None and c["convergio"] else None
        if fc is None:
            fallos += 1
        ing = float(obs.iloc[-1]) if len(obs) else np.nan
        for h in hs:
            t = o + h - 1
            if t >= N:
                continue
            real = float(y.iloc[t]); js = t - s * math.ceil(h / s)
            estv = float(y.iloc[js]) if ini <= js < o and np.isfinite(y.iloc[js]) else np.nan
            estado = "fallo de ajuste" if fc is None else "objetivo faltante" if not np.isfinite(real) else "ok"
            regs.append({"o": o, "origen": str(y.index[o - 1]), "objetivo": str(y.index[t]), "h": h, "estado": estado, "real": real,
                         "modelo": float(fc[h - 1]) if fc is not None else np.nan, "ingenuo": ing, "estacional": estv})
    return {"origenes": len(origenes), "fallos_de_ajuste": fallos, "registros": regs}


def comparar(bt, hs, log):
    """Métricas y Diebold-Mariano por horizonte y referencia, sobre la muestra común de cada comparación (mismas fechas y
    misma escala para el modelo y la referencia)."""
    out = []
    for h in hs:
        R = [r for r in bt["registros"] if r["h"] == h]
        fila = {"h": h, "registros": len(R), "por_estado": {e: sum(1 for r in R if r["estado"] == e) for e in ("ok", "fallo de ajuste", "objetivo faltante")}, "comparaciones": {}}
        for ref in ("ingenuo", "estacional"):
            V = [r for r in R if r["estado"] == "ok" and np.isfinite(r["modelo"]) and np.isfinite(r[ref])]
            c = {"n": len(V), "sin_referencia": sum(1 for r in R if r["estado"] == "ok" and not np.isfinite(r[ref]))}
            if V:
                em = np.array([r["real"] - r["modelo"] for r in V]); er = np.array([r["real"] - r[ref] for r in V])
                c.update({"rmse_modelo": float(np.sqrt(np.mean(em ** 2))), "rmse_referencia": float(np.sqrt(np.mean(er ** 2))),
                          "mae_modelo": float(np.mean(np.abs(em))), "mae_referencia": float(np.mean(np.abs(er))),
                          "desde": V[0]["objetivo"], "hasta": V[-1]["objetivo"]})
                if log:  # también en la escala original (mediana del pronóstico = exponencial del pronóstico del logaritmo)
                    en = np.array([math.exp(r["real"]) - math.exp(r["modelo"]) for r in V]); rn = np.array([math.exp(r["real"]) - math.exp(r[ref]) for r in V])
                    c.update({"rmse_modelo_nivel": float(np.sqrt(np.mean(en ** 2))), "rmse_referencia_nivel": float(np.sqrt(np.mean(rn ** 2)))})
                c["dm"] = dm_calendario([r["o"] for r in V], em ** 2 - er ** 2, h)
            else:
                c["dm"] = {"estado": "no calculable", "causa": "sin pronósticos comunes válidos", "n": 0}
            fila["comparaciones"][ref] = c
        out.append(fila)
    return out


def correr(spec, d):
    k = clave_spec(spec)
    x, meta = serie_pd(d, k)
    s = 12 if meta["f"] == "M" else 4
    tr = spec.get("transformacion", "niv")
    if tr == "log":
        if (x.dropna() <= 0).any():
            raise ValueError("logaritmo de valores no positivos")
        y = np.log(x)
    else:
        y = x.copy()
    n_obs = int(y.notna().sum()); n_cal = len(y); falt = n_cal - n_obs
    minimo = max(30, 3 * s + 12)
    if n_obs < minimo:
        raise ValueError(f"muestra insuficiente: {n_obs} observaciones (mínimo {minimo})")
    if falt and spec.get("faltantes") != POLITICA_NA:
        raise ValueError(f"la serie tiene {falt} faltantes interiores y la especificación no declara cómo tratarlos (faltantes: \"kalman\")")
    yr = y.reset_index(drop=True)
    yc = tramo_continuo(y); nl = min(24 if s == 12 else 12, len(yc) // 2 - 1)
    tend = spec.get("tendencia", "auto")
    estacional = bool(spec.get("estacional", False))
    if spec.get("seleccion", "auto") == "manual":
        o = list(spec["orden"]); oe = spec.get("orden_estacional")
        if len(o) != 3 or any((not isinstance(v, int)) or v < 0 for v in o) or o[0] > 6 or o[2] > 6 or o[1] > 2:
            raise ValueError("orden (p, d, q) inválido")
        if oe and (len(oe) != 3 or any((not isinstance(v, int)) or v < 0 or v > 2 for v in oe)):
            raise ValueError("orden estacional (P, D, Q) inválido")
        r0, c0 = ajustar(yr, o, oe, s, tend)
        mej = {"orden": o, "estacional": [*oe, s] if oe else None, "aic": None if r0 is None else float(r0.aic), "bic": None if r0 is None else float(r0.bic), **c0,
               "diferencias": diferencias(y, s, estacional)[2]}
        G, ok_ = [mej], [mej] if c0["convergio"] else []
        if not ok_:
            raise ValueError("el modelo indicado no converge o no es estacionario e invertible")
        mej_bic = mej
    else:
        G = grilla(yr, s, estacional, tend)
        ok_ = [z for z in G if z["convergio"]]
        if not ok_:
            raise ValueError("ningún modelo de la grilla converge")
        mej = min(ok_, key=lambda z: z["aic"]); mej_bic = min(ok_, key=lambda z: z["bic"])
    est3 = tuple(mej["estacional"][:3]) if mej["estacional"] else None
    r, c = ajustar(yr, tuple(mej["orden"]), est3, s, tend)
    if r is None or not c["convergio"]:
        raise ValueError("el modelo elegido no convergió al reestimarlo")
    D = mej["estacional"][1] if mej["estacional"] else 0
    burn = mej["orden"][1] + D * s
    resid, info_res = residuos_diagnostico(r, yr, burn)
    model_df = mej["orden"][0] + mej["orden"][2] + (mej["estacional"][0] + mej["estacional"][2] if mej["estacional"] else 0)
    lb = ljung_box(resid, [12, 24] if s == 12 else [4, 8], model_df)
    if info_res["huecos"]:
        for z in lb:
            z["nota"] = f"hay huecos de calendario: se usa el tramo continuo más largo de innovaciones ({info_res['tramo']} de {info_res['validas']}); los huecos no se unen"
    jb = stats.jarque_bera(resid)
    H = int(spec.get("horizonte", 12 if s == 12 else 4))
    f = r.get_forecast(H); m80 = f.conf_int(alpha=0.2); m95 = f.conf_int(alpha=0.05)
    per = pd.period_range(y.index[-1] + 1, periods=H, freq=y.index.freq)
    back = lambda a: (np.exp(a) if tr == "log" else a).tolist()  # noqa: E731
    ev_cfg = spec.get("evaluacion", {}) or {}
    n_or = int(ev_cfg.get("origenes", 36 if s == 12 else 12)); hs = [h for h in ([1, 3, 6, 12] if s == 12 else [1, 2, 4]) if h <= max(H, 1)] or [1]
    ventana = int(ev_cfg.get("ventana") or (10 * s if s == 12 else 8 * s))
    corte = n_cal - n_or - max(hs)
    if corte < max(20, 2 * s + 8):
        raise ValueError("muestra insuficiente para separar la selección del orden de la evaluación")
    # el orden de la evaluación se elige con los datos anteriores al primer origen (muestra de selección separada)
    if spec.get("seleccion", "auto") == "manual":
        mt = mej
    else:
        Gtr = grilla(yr.iloc[:corte].reset_index(drop=True), s, estacional, tend)
        okt = [z for z in Gtr if z["convergio"]]
        if not okt:
            raise ValueError("ningún modelo converge con los datos anteriores a la evaluación")
        mt = min(okt, key=lambda z: z["aic"])
    bt_exp = backtest(y, mt["orden"], mt["estacional"], s, hs, n_or, None, tend)
    bt_mov = backtest(y, mt["orden"], mt["estacional"], s, hs, n_or, ventana, tend)
    acf_v, _ = compat.acf(yc, nl, alpha=0.05)
    pacf_v = compat.pacf(yc, nl)
    pars = [{"nombre": kk, "valor": float(v), "ee": float(r.bse[kk]) if kk in r.bse.index else None, "p": float(r.pvalues[kk]) if kk in r.pvalues.index else None} for kk, v in r.params.items()]
    texto = texto_insumos(d, spec); hz = huella(texto)
    fechas = [(f"{p.year}-{(p.quarter * 3 if s == 4 else p.month):02d}") for p in y.index]
    vals = [None if not np.isfinite(v) else float(v) for v in x.values]
    vers = {"python": platform.python_version(), "statsmodels": statsmodels.__version__, "numpy": np.__version__, "pandas": pd.__version__, "scipy": scipy.__version__}
    trend = tendencia_de(mej["orden"], mej["estacional"], tend)
    so = tuple(mej["estacional"]) if mej["estacional"] else (0, 0, 0, 0)
    codigo = (f"# ECONOMÍA Argentina · motor {MOTOR_VERSION} · Python {vers['python']} · statsmodels {vers['statsmodels']} · numpy {vers['numpy']} · pandas {vers['pandas']} · scipy {vers['scipy']}\n"
              f"# Para usar las mismas versiones: pip install -r requirements.lock\n"
              f"# Serie: {spec.get('serie') or spec.get('formula')} ({meta['n']}), {('logaritmo' if tr == 'log' else 'nivel')}, frecuencia {'mensual' if s == 12 else 'trimestral'}\n"
              f"import hashlib, math\nimport numpy as np, pandas as pd\nfrom statsmodels.tsa.arima.model import ARIMA\n"
              f"fechas = {fechas!r}\nvalores = {vals!r}  # None = faltante (máscara del calendario, sin imputar)\n"
              f"# huella de los insumos: el mismo texto canónico que arma la plataforma\n"
              f"def f10(v):\n    r = format(v, '.10f')\n    return '0.0000000000' if r == '-0.0000000000' else r\n"
              f"texto = {json.dumps(texto.rsplit('|', 1)[0] + '|')} + ';'.join(f + ':' + ('NA' if v is None else f10(v)) for f, v in zip(fechas, valores))\n"
              f"assert hashlib.sha256(texto.encode()).hexdigest()[:32] == {hz!r}, 'los datos no son los del modelo publicado'\n"
              f"y = pd.Series([np.nan if v is None else v for v in valores], dtype='float64')\n"
              + ("y = np.log(y)\n" if tr == "log" else "")
              + f"r = ARIMA(y, order={tuple(mej['orden'])}, seasonal_order={so}, trend={trend!r}).fit(method_kwargs={{'maxiter': 500}})\n"
              f"f = r.get_forecast({H}).summary_frame()\n"
              f"# resultado publicado por el motor, para comparar (tolerancia 1e-6)\n"
              f"esperado = {{'aic': {float(r.aic)!r}, 'bic': {float(r.bic)!r}, 'parametros': {dict((p_['nombre'], p_['valor']) for p_ in pars)!r}, 'pronostico': {[float(v) for v in back(f.predicted_mean.values)]!r}}}\n"
              f"def verificar(tol=1e-6):\n"
              f"    div = []\n"
              f"    for c in ('aic', 'bic'):\n"
              f"        if abs(getattr(r, c) - esperado[c]) > tol: div.append(f'{{c}}: {{getattr(r, c)!r}} contra {{esperado[c]!r}}')\n"
              f"    for k, v in esperado['parametros'].items():\n"
              f"        if k not in r.params.index or abs(r.params[k] - v) > tol: div.append(f'parámetro {{k}}')\n"
              f"    media = {'np.exp(f[\'mean\'].values)' if tr == 'log' else 'f[\'mean\'].values'}\n"
              f"    for i, (a, b) in enumerate(zip(media, esperado['pronostico'])):\n"
              f"        if abs(a - b) > tol * max(1.0, abs(b)): div.append(f'pronóstico {{i + 1}}: {{a!r}} contra {{b!r}}')\n"
              f"    return 'Coincide con el resultado publicado (tolerancia 1e-6).' if not div else 'DIVERGENCIA: ' + '; '.join(div)\n"
              f"if __name__ == '__main__':\n    print(r.summary()); print(f); print(verificar())\n")
    return {
        "contrato": contrato.ESQ["contratos"]["arima"],
        "serie": k, "id": k, "formula": spec.get("formula"), "nombre": spec.get("nombre") or meta["n"], "unidad": meta["u"], "frecuencia": meta["f"], "transformacion": tr, "estacional": estacional,
        "especificacion": {c_: spec.get(c_) for c_ in ESPEC_INSUMOS + ["serie", "formula", "horizonte", "evaluacion"] if spec.get(c_) is not None},
        "regla_trimestral": meta.get("regla"), "avisos_formula": meta.get("avisos"),
        "muestra": {"desde": str(y.index[0]), "hasta": str(y.index[-1]), "n": n_obs, "periodos_calendario": n_cal, "faltantes": falt, "politica_faltantes": "filtro de Kalman: los faltantes interiores se tratan como no observados, sin imputar",
                    "tramo_continuo_pruebas": len(yc)},
        "huella_insumos": hz, "datos_globales": d.get("datos"),
        "estacionariedad": {"adf": dict(zip(("estadistico", "p", "rezagos"), (lambda a: (float(a[0]), float(a[1]), int(a[2])))(adfuller(yc, autolag="AIC")))),
                            "kpss": (lambda kp: {"estadistico": float(kp[0]), "p": float(kp[1])})(kpss_silencioso(yc))},
        "acf": [float(v) for v in acf_v], "pacf": [float(v) for v in pacf_v], "banda": 1.96 / math.sqrt(len(yc)),
        "seleccion": {"tipo": spec.get("seleccion", "auto"), "criterio": "AIC con d y D fijados antes por pruebas (el AIC no es comparable entre distintos órdenes de diferenciación)" if spec.get("seleccion", "auto") != "manual" else "orden indicado en la especificación",
                      "diferencias": mej.get("diferencias"), "modelo": mej, "mejor_bic": mej_bic, "coinciden": mej["orden"] == mej_bic["orden"] and mej["estacional"] == mej_bic["estacional"],
                      "ajustes": len(G), "no_convergieron": sum(1 for z in G if not z["convergio"]), "top": sorted(ok_, key=lambda z: z["aic"])[:8], "tendencia": trend},
        "modelo": {"convergio": c["convergio"], "parametros": pars, "aic": float(r.aic), "bic": float(r.bic), "loglik": float(r.llf), "sigma2": float(r.params.get("sigma2", np.nan))},
        "diagnostico": {"ljung_box": lb, "residuos_descartados": burn, "residuos": info_res, "jarque_bera": {"estadistico": float(jb.statistic), "p": float(jb.pvalue)}, "acf_residuos": [float(v) for v in compat.acf(resid, min(nl, len(resid) // 2 - 1))]},
        "pronostico": {"periodos": [str(p) for p in per], "media": back(f.predicted_mean.values), "inf80": back(m80.iloc[:, 0].values), "sup80": back(m80.iloc[:, 1].values),
                       "inf95": back(m95.iloc[:, 0].values), "sup95": back(m95.iloc[:, 1].values), "nota": "mediana en la escala original (exponencial del pronóstico del logaritmo)" if tr == "log" else None},
        "historia": {"periodos": [str(p) for p in y.index[-60:]], "valores": [None if not np.isfinite(v) else float(v) for v in (np.exp(y.values[-60:]) if tr == "log" else y.values[-60:])]},
        "evaluacion": {"tipo": "pseudo fuera de muestra con datos revisados (no hay vintages: no es una evaluación en tiempo real)",
                       "orden_fijo": {"orden": mt["orden"], "estacional": mt["estacional"], "elegido_hasta": str(y.index[corte - 1])}, "horizontes": hs,
                       "expansiva": {"origenes": bt_exp["origenes"], "fallos_de_ajuste": bt_exp["fallos_de_ajuste"], "horizontes": comparar(bt_exp, hs, tr == "log"),
                                     "registros": [[g["origen"], g["objetivo"], g["h"], g["estado"], g["real"], g["modelo"], g["ingenuo"], g["estacional"]] for g in bt_exp["registros"]]},
                       "movil": {"ventana": ventana, "origenes": bt_mov["origenes"], "fallos_de_ajuste": bt_mov["fallos_de_ajuste"], "horizontes": comparar(bt_mov, hs, tr == "log"),
                                 "registros": [[g["origen"], g["objetivo"], g["h"], g["estado"], g["real"], g["modelo"], g["ingenuo"], g["estacional"]] for g in bt_mov["registros"]]},
                       "columnas_registros": ["origen", "objetivo", "h", "estado", "real", "modelo", "ingenuo", "estacional"],
                       "escala": "logaritmo" if tr == "log" else "nivel"},
        "versiones": vers, "codigo": codigo,
    }


def kpss_silencioso(y):
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return kpss(y, regression="c", nlags="auto")


def limpio(o):
    """NaN e infinitos pasan a null (JSON válido); los tipos de numpy, a tipos de Python."""
    if isinstance(o, dict):
        return {k: limpio(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [limpio(v) for v in o]
    if isinstance(o, (np.floating, float)):
        return float(o) if math.isfinite(float(o)) else None
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, np.bool_):
        return bool(o)
    return o


# ---------------------------------------------------------------- validación y publicación (punto 91)
def validar_estructura(res):
    """Revisión 11, puntos 113 y 114: contrato resultado-arima-v2 (motor/esquemas.json, el mismo que usa la página): campos
    obligatorios, tipos, órdenes, dimensiones, estados calculado/no calculable con su causa, métricas que salen de los
    registros e intervalos anidados. Devuelve los errores con la ruta del campo; si el resultado trae huella, la verifica."""
    return contrato.validar(res, "arima")


def texto_resultado(res):
    """Texto canónico de todo el resultado salvo los metadatos operativos declarados (contrato.py)."""
    return contrato.texto_canonico(res, "arima")


def huella_resultado(res):
    return contrato.huella(res, "arima")


def validar(res, huella_exportador, exigir_huella=False):
    mot = contrato.validar(res, "arima", exigir_huella)
    if not mot and (not huella_exportador or res["huella_insumos"] != huella_exportador):
        mot.append("huella_insumos: no coincide con la que calcula la plataforma para los datos publicados")
    return mot


def valido_previo(r):
    """Un resultado anterior se conserva como último válido solo si cumple el contrato actual y su huella."""
    return bool(r) and bool(r.get("modelo")) and not contrato.validar(r, "arima", exigir_huella=True)


def leer_lab(ruta):
    try:
        t = open(ruta, encoding="utf-8").read()
        return json.loads(t.split("=", 1)[1].rstrip().rstrip(";"))
    except Exception:  # noqa: BLE001
        return None


def escribir_atomico(ruta, texto):
    dirn = os.path.dirname(os.path.abspath(ruta)); os.makedirs(dirn, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=dirn, prefix=".tmp_lab_")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(tmp, ruta)


def falla_inyectada(clave, etapa):
    """Para las pruebas: ECOARG_MOTOR_FALLA=serie:excepcion | serie:noconv | truncar."""
    v = os.environ.get("ECOARG_MOTOR_FALLA", "")
    return any(x == f"{clave}:{etapa}" or x == etapa for x in v.split(",") if x)


def main(argv=None):
    a = sys.argv[1:] if argv is None else argv
    ok_v, ver = compat.version_soportada()
    cfg = json.load(open(os.path.join(HERE, "laboratorio.json"), encoding="utf-8"))
    todas = cfg["especificaciones"]
    salida = os.path.abspath(a[a.index("--salida") + 1]) if "--salida" in a else os.path.abspath(ESTABLE)
    experimental = salida != os.path.abspath(ESTABLE)
    sol = a[a.index("--solo") + 1].split(",") if "--solo" in a else None
    correr_ahora = [s for s in todas if sol is None or clave_spec(s) in sol]
    if sol and len(correr_ahora) != len(sol):
        print("especificaciones desconocidas: " + ", ".join(set(sol) - {clave_spec(s) for s in todas})); return 2
    ahora = time.strftime("%Y-%m-%d %H:%M")
    estado = {"corrida": ahora, "motor": MOTOR_VERSION, "statsmodels": ver, "version_soportada": ok_v, "especificaciones": {}, "experimental": experimental}
    if not ok_v:
        estado["clasificacion"] = "fallo"; estado["motivo"] = f"statsmodels {ver} no está entre las versiones admitidas {compat.SOPORTADAS}"
        print(estado["motivo"]); escribir_atomico(ESTADO, json.dumps(estado, ensure_ascii=False, indent=1)) if not experimental else None
        return 2
    previo = (leer_lab(ESTABLE) or {}).get("series", {}) if not experimental else {}
    try:
        d = exportar(correr_ahora)
    except Exception as e:  # noqa: BLE001
        estado["clasificacion"] = "fallo"; estado["motivo"] = str(e)
        if not experimental:
            escribir_atomico(ESTADO, json.dumps(estado, ensure_ascii=False, indent=1))
        print("fallo: " + str(e)); return 2
    estado["datos"] = d.get("datos")  # revisión 11, punto 116: el estado del componente se ata a la identidad de los datos
    t0 = time.time(); res = {}
    for sp in correr_ahora:
        k = clave_spec(sp); t1 = time.time(); motivos = []
        try:
            if falla_inyectada(k, "excepcion"):
                raise RuntimeError("falla inyectada para la prueba")
            r = limpio(correr(sp, d))
            if falla_inyectada(k, "noconv"):
                r["modelo"]["convergio"] = False
            if falla_inyectada(k, "intervalo"):
                r["pronostico"]["inf80"][0] = r["pronostico"]["media"][0] + 1.0
            motivos = validar(r, (d.get("huellas") or {}).get(k))
            if not motivos:
                r["huella_resultado"] = huella_resultado(r)
                motivos = validar(r, (d.get("huellas") or {}).get(k), exigir_huella=True)
        except Exception as e:  # noqa: BLE001
            r, motivos = None, [f"error: {str(e)[:250]}"]
        seg = round(time.time() - t1, 1)
        if not motivos:
            r.update({"estado_publicacion": "vigente", "calculado": ahora, "segundos": seg})
            res[k] = r
            if not experimental:
                escribir_atomico(os.path.join(VALIDOS, k.replace("/", "_").replace(":", "_") + ".json"), json.dumps(r, ensure_ascii=False, allow_nan=False))
            estado["especificaciones"][k] = {"estado": "éxito", "segundos": seg, "huella_insumos": r["huella_insumos"]}
        else:
            ult = previo.get(k) if valido_previo(previo.get(k)) else cargar_valido(k)
            ult = ult if valido_previo(ult) else None
            if ult and not experimental:
                res[k] = {**ult, "estado_publicacion": "último válido", "fallo": {"fecha": ahora, "motivos": motivos}}
                estado["especificaciones"][k] = {"estado": "degradado", "motivos": motivos, "se_conserva": ult.get("calculado")}
            else:
                res[k] = {"serie": k, "estado_publicacion": "sin modelo válido", "fallo": {"fecha": ahora, "motivos": motivos}}
                estado["especificaciones"][k] = {"estado": "fallo", "motivos": motivos}
        print(f"  {k}: {estado['especificaciones'][k]['estado']} en {seg} s" + ("" if not motivos else " · " + "; ".join(motivos)), flush=True)
    if not experimental:  # las especificaciones que no se recalcularon se conservan tal cual (--solo no borra los demás modelos)
        for sp in todas:
            k = clave_spec(sp)
            if k not in res:
                ult = previo.get(k) if valido_previo(previo.get(k)) else cargar_valido(k)
                ult = ult if valido_previo(ult) else None
                res[k] = ult if ult else {"serie": k, "estado_publicacion": "sin modelo válido", "fallo": {"fecha": ahora, "motivos": ["no hay una versión válida previa"]}}
                if not ult:
                    estado["especificaciones"][k] = {"estado": "fallo", "motivos": ["no hay una versión válida previa"]}
        faltan = [clave_spec(s) for s in todas if clave_spec(s) not in res]
        if faltan:
            estado["especificaciones"].update({k: {"estado": "fallo", "motivos": ["falta en la salida"]} for k in faltan})
    est = [v["estado"] for v in estado["especificaciones"].values()]
    estado["clasificacion"] = "fallo" if "fallo" in est else "degradado" if "degradado" in est else "éxito"
    out = {"motor": "ECONOMÍA Argentina · laboratorio de series temporales", "version_motor": MOTOR_VERSION, "generado": ahora, "datos": d.get("datos"),
           "versiones": {"python": platform.python_version(), "statsmodels": statsmodels.__version__, "numpy": np.__version__, "pandas": pd.__version__, "scipy": scipy.__version__},
           "segundos": round(time.time() - t0, 1), "clasificacion": estado["clasificacion"], "series": res}
    txt = PREFIJO + json.dumps(limpio(out), ensure_ascii=False, allow_nan=False) + ";\n"
    # staging: se escribe aparte, se vuelve a leer y se verifica antes de reemplazar el archivo de salida
    stg = salida + ".staging"
    escribir_atomico(stg, txt)
    if falla_inyectada("", "truncar"):
        with open(stg, "r+", encoding="utf-8") as fh:
            fh.truncate(len(txt) // 2)
    rel = leer_lab(stg); sha_stg = hashlib.sha256(open(stg, "rb").read()).hexdigest()
    if rel is None or sha_stg != hashlib.sha256(txt.encode("utf-8")).hexdigest() or set(rel.get("series", {})) != set(res):
        os.remove(stg)
        estado["clasificacion"] = "fallo"; estado["motivo"] = "el archivo en staging no pasó la verificación (ilegible o truncado): no se reemplazó la salida"
        if not experimental:
            escribir_atomico(ESTADO, json.dumps(estado, ensure_ascii=False, indent=1))
        print("fallo: " + estado["motivo"]); return 2
    os.replace(stg, salida)
    estado["sha256_salida"] = hashlib.sha256(open(salida, "rb").read()).hexdigest()
    if estado["sha256_salida"] != sha_stg:
        estado["clasificacion"] = "fallo"; estado["motivo"] = "la huella del archivo publicado no coincide con la del staging"
    if not experimental:
        escribir_atomico(ESTADO, json.dumps(estado, ensure_ascii=False, indent=1))
    print(f"{salida}: {len(res)} especificaciones en {out['segundos']} s · {estado['clasificacion']}")
    return {"éxito": 0, "degradado": 1}.get(estado["clasificacion"], 2)


def cargar_valido(k):
    p = os.path.join(VALIDOS, k.replace("/", "_").replace(":", "_") + ".json")
    try:
        return json.load(open(p, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None


if __name__ == "__main__":
    sys.exit(main())
