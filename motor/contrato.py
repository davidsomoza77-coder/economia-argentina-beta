"""Contratos de resultados de los motores (revisión 11, puntos 113 a 115).

Una sola definición de esquema (motor/esquemas.json) para Python y para la página, una serialización canónica de todo el
resultado y las reglas de coherencia que un esquema no expresa (fechas consecutivas, intervalos anidados, dimensiones, métricas
que tienen que salir de los registros). La página aplica las mismas reglas con el mismo esquema (ECO.validarContrato en
contrato.js); las pruebas comparan las dos implementaciones sobre los mismos vectores y las mismas mutaciones.

Serialización canónica (huella del resultado):
  null → n · true/false → t/f · número → d + 16 dígitos hexadecimales de sus 64 bits IEEE-754 (−0 se escribe como 0)
  texto → s + largo en bytes UTF-8 + ":" + texto · lista → [a,b,…] · objeto → {clave:valor,…} con las claves en orden de
  puntos de código. Se excluyen solo los metadatos operativos declarados en esquemas.json (excluidos_huella).
La huella detecta cualquier cambio del contenido; no autentica a quien lo calculó ni demuestra que el modelo sea correcto.

Uso: python motor/contrato.py --js      regenera esquemas.js para la página
"""
import hashlib, json, math, os, re, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ESQ = json.load(open(os.path.join(HERE, "esquemas.json"), encoding="utf-8"))
JS = os.path.join(ROOT, "esquemas.js")
PREFIJO_JS = "// Generado por motor/contrato.py --js a partir de motor/esquemas.json: no editar a mano.\nwindow.ECO_ESQUEMAS = "
TOL = 1e-9


# ---------------------------------------------------------------- serialización canónica
def _num(v):
    v = float(v)
    if not math.isfinite(v):
        raise ValueError("número no finito en un resultado")
    return "d" + struct.pack(">d", 0.0 if v == 0 else v).hex()


def canon(v):
    if v is None:
        return "n"
    if v is True:
        return "t"
    if v is False:
        return "f"
    if isinstance(v, (int, float)):
        return _num(v)
    if isinstance(v, str):
        return "s" + str(len(v.encode("utf-8"))) + ":" + v
    if isinstance(v, (list, tuple)):
        return "[" + ",".join(canon(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{" + ",".join(canon(k) + ":" + canon(v[k]) for k in sorted(v)) + "}"
    raise TypeError(f"tipo no serializable: {type(v).__name__}")


def texto_canonico(res, tipo):
    ex = set(ESQ["excluidos_huella"][tipo])
    return ESQ["contratos"][tipo] + "|" + canon({k: v for k, v in res.items() if k not in ex})


def huella(res, tipo):
    return hashlib.sha256(texto_canonico(res, tipo).encode("utf-8")).hexdigest()[:32]


# ---------------------------------------------------------------- esquema
def _ruta(r, k):
    return f"{r}[{k}]" if isinstance(k, int) else (f"{r}.{k}" if r else str(k))


def _es_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def validar_esquema(v, nodo, ruta="", err=None):
    """Devuelve la lista de errores "ruta: motivo"."""
    err = [] if err is None else err
    t = nodo["t"]
    if t == "ref":
        if v is None and nodo.get("nulo"):
            return err
        return validar_esquema(v, ESQ["defs"][nodo["r"]], ruta, err)
    if t == "o":
        mejor = None
        for a in nodo["alt"]:
            e = validar_esquema(v, a, ruta, [])
            if not e:
                return err
            if mejor is None or len(e) < len(mejor):
                mejor = e
        err.extend(mejor); return err
    if v is None:
        if not nodo.get("nulo") and t != "cualq":
            err.append(f"{ruta or 'resultado'}: falta el valor (null)")
        return err
    r = ruta or "resultado"
    if t == "cualq":
        return err
    if t in ("num", "ent"):
        if not _es_num(v) or not math.isfinite(v):
            err.append(f"{r}: tiene que ser un número finito"); return err
        if t == "ent" and (not float(v).is_integer() or (nodo.get("exacto") and isinstance(v, float))):
            err.append(f"{r}: tiene que ser un entero"); return err
        if "min" in nodo and v < nodo["min"]:
            err.append(f"{r}: menor que el mínimo {nodo['min']}")
        if "max" in nodo and v > nodo["max"]:
            err.append(f"{r}: mayor que el máximo {nodo['max']}")
        if "enum" in nodo and v not in nodo["enum"]:
            err.append(f"{r}: valor no admitido")
        return err
    if t == "str":
        if not isinstance(v, str):
            err.append(f"{r}: tiene que ser texto"); return err
        if "enum" in nodo and v not in nodo["enum"]:
            err.append(f"{r}: valor no admitido ({v[:40]})")
        if "re" in nodo and not re.fullmatch(nodo["re"], v):
            err.append(f"{r}: formato inválido")
        if len(v) < nodo.get("min", 0):
            err.append(f"{r}: texto vacío")
        if "max" in nodo and len(v) > nodo["max"]:
            err.append(f"{r}: texto demasiado largo (máximo {nodo['max']} caracteres)")
        return err
    if t == "bool":
        if not isinstance(v, bool):
            err.append(f"{r}: tiene que ser verdadero o falso")
        return err
    if t == "lista":
        if not isinstance(v, list):
            err.append(f"{r}: tiene que ser una lista"); return err
        if len(v) < nodo.get("min", 0):
            err.append(f"{r}: tiene {len(v)} elementos (mínimo {nodo['min']})")
        if "max" in nodo and len(v) > nodo["max"]:
            err.append(f"{r}: tiene {len(v)} elementos (máximo {nodo['max']})")
        for i, x in enumerate(v):
            validar_esquema(x, nodo["i"], _ruta(ruta, i), err)
        return err
    if t == "tupla":
        if not isinstance(v, list) or len(v) != len(nodo["i"]):
            err.append(f"{r}: tiene que ser una lista de {len(nodo['i'])} elementos"); return err
        for i, (x, n) in enumerate(zip(v, nodo["i"])):
            validar_esquema(x, n, _ruta(ruta, i), err)
        return err
    if t == "obj":
        if not isinstance(v, dict):
            err.append(f"{r}: tiene que ser un objeto"); return err
        opc = set(nodo.get("opc", []))
        for k, n in nodo["c"].items():
            if k in v:
                validar_esquema(v[k], n, _ruta(ruta, k), err)
            elif k not in opc:
                err.append(f"{_ruta(ruta, k)}: falta el campo obligatorio")
        for k in v:
            if k not in nodo["c"]:
                if "libre" in nodo:
                    validar_esquema(v[k], nodo["libre"], _ruta(ruta, k), err)
                else:
                    err.append(f"{_ruta(ruta, k)}: campo no previsto en el contrato")
        return err
    if t == "segun":
        if not isinstance(v, dict) or v.get(nodo["campo"]) not in nodo["casos"]:
            err.append(f"{_ruta(ruta, nodo['campo'])}: estado desconocido"); return err
        return validar_esquema(v, nodo["casos"][v[nodo["campo"]]], ruta, err)
    raise ValueError("nodo de esquema desconocido: " + t)


# ---------------------------------------------------------------- reglas de coherencia
def _per(t):
    m = re.fullmatch(r"([0-9]{4})-([0-9]{2})", t)
    if m:
        return ("M", int(m[1]) * 12 + int(m[2]) - 1)
    m = re.fullmatch(r"([0-9]{4})Q([1-4])", t)
    return ("T", int(m[1]) * 4 + int(m[2]) - 1) if m else None


def _consecutivos(per, ruta, err, despues_de=None):
    pp = [_per(t) for t in per]
    if any(p is None for p in pp):
        return
    if any(pp[i + 1] != (pp[i][0], pp[i][1] + 1) for i in range(len(pp) - 1)):
        err.append(f"{ruta}: los períodos no son consecutivos o están repetidos")
    if despues_de and _per(despues_de) and pp and pp[0] != (_per(despues_de)[0], _per(despues_de)[1] + 1):
        err.append(f"{ruta}[0]: el pronóstico no empieza en el período siguiente al último dato ({despues_de})")


def _cerca(a, b):
    return abs(a - b) <= TOL * max(1.0, abs(a), abs(b))


def _fin(v):
    return _es_num(v) and math.isfinite(v)


def coherencia_arima(r):
    err = []
    M, P, S = r["muestra"], r["pronostico"], r["seleccion"]["modelo"]
    if M["faltantes"] != M["periodos_calendario"] - M["n"]:
        err.append("muestra.faltantes: no es la diferencia entre períodos del calendario y observaciones")
    H = len(P["periodos"])
    for c in ("media", "inf80", "sup80", "inf95", "sup95"):
        if len(P[c]) != H:
            err.append(f"pronostico.{c}: tiene {len(P[c])} valores y hay {H} períodos")
    _consecutivos(P["periodos"], "pronostico.periodos", err, M["hasta"])
    if (_per(P["periodos"][0]) or ("",))[0] != {"M": "M", "T": "T"}[r["frecuencia"]]:
        err.append("pronostico.periodos: la frecuencia no coincide con la de la serie")
    hz = (r.get("especificacion") or {}).get("horizonte")
    if hz is not None and hz != H:
        err.append(f"especificacion.horizonte: declara {hz} y el pronóstico tiene {H} períodos")
    if not err:
        for i in range(H):
            if not (P["inf95"][i] <= P["inf80"][i] <= P["media"][i] <= P["sup80"][i] <= P["sup95"][i]):
                err.append(f"pronostico[{i}]: intervalos no anidados (se exige L95 ≤ L80 ≤ pronóstico ≤ U80 ≤ U95)"); break
    Hh = r["historia"]
    if len(Hh["periodos"]) != len(Hh["valores"]):
        err.append("historia: períodos y valores tienen distinto largo")
    else:
        _consecutivos(Hh["periodos"], "historia.periodos", err)
        if Hh["periodos"] and Hh["periodos"][-1] != M["hasta"]:
            err.append("historia.periodos: no termina en el último dato de la muestra")
    # orden del modelo contra los parámetros estimados
    p, d, q = S["orden"]; P_, D_, Q_ = (S["estacional"] or [0, 0, 0, 0])[:3]
    nombres = [z["nombre"] for z in r["modelo"]["parametros"]]
    cuenta = {k: sum(1 for n in nombres if re.fullmatch(rx, n)) for k, rx in (("p", r"ar\.L[0-9]+"), ("q", r"ma\.L[0-9]+"), ("P", r"ar\.S\.L[0-9]+"), ("Q", r"ma\.S\.L[0-9]+"))}
    if (cuenta["p"], cuenta["q"], cuenta["P"], cuenta["Q"]) != (p, q, P_, Q_):
        err.append(f"modelo.parametros: no corresponden al orden declarado (p={p}, q={q}, P={P_}, Q={Q_})")
    if len(set(nombres)) != len(nombres):
        err.append("modelo.parametros: hay nombres repetidos")
    for c in ("aic", "bic"):
        if S.get(c) is None or not _cerca(S[c], r["modelo"][c]):
            err.append(f"modelo.{c}: no coincide con el del modelo seleccionado")
    if r["modelo"]["convergio"] is not True or S["convergio"] is not True:
        err.append("modelo.convergio: el modelo publicado tiene que haber convergido")
    gl_din = p + q + P_ + Q_
    for i, z in enumerate(r["diagnostico"]["ljung_box"]):
        if z["model_df"] != gl_din:
            err.append(f"diagnostico.ljung_box[{i}].model_df: no es p + q + P + Q ({gl_din})")
        if z["estado"] == "calculado" and z["gl"] != z["rezagos"] - z["model_df"]:
            err.append(f"diagnostico.ljung_box[{i}].gl: no es rezagos − (p + q + P + Q)")
    # evaluación: horizontes y métricas tienen que salir de los registros
    ev = r["evaluacion"]; hs = ev["horizontes"]
    if ev["columnas_registros"] != ["origen", "objetivo", "h", "estado", "real", "modelo", "ingenuo", "estacional"]:
        err.append("evaluacion.columnas_registros: columnas inesperadas")
    log = ev["escala"] == "logaritmo"
    if log != (r["transformacion"] == "log"):
        err.append("evaluacion.escala: no coincide con la transformación")
    for tipo in ("expansiva", "movil"):
        E = ev[tipo]; base = f"evaluacion.{tipo}"
        if [h["h"] for h in E["horizontes"]] != hs:
            err.append(f"{base}.horizontes: no coinciden con evaluacion.horizontes"); continue
        regs = E["registros"]
        if any(g[2] not in hs for g in regs):
            err.append(f"{base}.registros: hay horizontes no declarados")
        orig = {g[0] for g in regs}
        if len(orig) > E["origenes"]:
            err.append(f"{base}.origenes: hay más orígenes en los registros ({len(orig)}) que los declarados")
        if len({g[0] for g in regs if g[3] == "fallo de ajuste"}) != E["fallos_de_ajuste"]:
            err.append(f"{base}.fallos_de_ajuste: no coincide con los registros")
        for i, f in enumerate(E["horizontes"]):
            R = [g for g in regs if g[2] == f["h"]]; rb = f"{base}.horizontes[{i}]"
            if f["registros"] != len(R):
                err.append(f"{rb}.registros: declara {f['registros']} y hay {len(R)}")
            for e_ in ("ok", "fallo de ajuste", "objetivo faltante"):
                if f["por_estado"][e_] != sum(1 for g in R if g[3] == e_):
                    err.append(f"{rb}.por_estado.{e_}: no coincide con los registros")
            for j, ref in ((6, "ingenuo"), (7, "estacional")):
                c = f["comparaciones"][ref]; cb = f"{rb}.comparaciones.{ref}"
                V = [g for g in R if g[3] == "ok" and _fin(g[4]) and _fin(g[5]) and _fin(g[j])]
                if c["n"] != len(V):
                    err.append(f"{cb}.n: declara {c['n']} y los registros dan {len(V)}"); continue
                if c["sin_referencia"] != sum(1 for g in R if g[3] == "ok" and not _fin(g[j])):
                    err.append(f"{cb}.sin_referencia: no coincide con los registros")
                if c["dm"].get("n") != len(V):
                    err.append(f"{cb}.dm.n: no coincide con la muestra común")
                if not V:
                    continue
                em = [g[4] - g[5] for g in V]; er = [g[4] - g[j] for g in V]
                calc = {"rmse_modelo": math.sqrt(sum(x * x for x in em) / len(V)), "rmse_referencia": math.sqrt(sum(x * x for x in er) / len(V)),
                        "mae_modelo": sum(abs(x) for x in em) / len(V), "mae_referencia": sum(abs(x) for x in er) / len(V)}
                if log:
                    en = [math.exp(g[4]) - math.exp(g[5]) for g in V]; rn = [math.exp(g[4]) - math.exp(g[j]) for g in V]
                    calc.update({"rmse_modelo_nivel": math.sqrt(sum(x * x for x in en) / len(V)), "rmse_referencia_nivel": math.sqrt(sum(x * x for x in rn) / len(V))})
                elif "rmse_modelo_nivel" in c or "rmse_referencia_nivel" in c:
                    err.append(f"{cb}: métricas en nivel en un modelo sin logaritmo")
                for k, v in calc.items():
                    if k not in c:
                        err.append(f"{cb}.{k}: falta la métrica")
                    elif not _cerca(c[k], v):
                        err.append(f"{cb}.{k}: no coincide con la que se calcula de los registros")
                if c["desde"] != V[0][1] or c["hasta"] != V[-1][1]:
                    err.append(f"{cb}.desde/hasta: no coinciden con la muestra común")
    return err


def coherencia_vecm(r):
    err = []
    K = len(r["variables"]); ser = [v["serie"] for v in r["variables"]]
    if len(set(ser)) != K:
        err.append("variables: hay series repetidas")
    if set(r["integracion"]) != set(ser):
        err.append("integracion: no cubre exactamente las variables")
    if set(r["deriva_t"]) != set(ser):
        err.append("deriva_t: no cubre exactamente las variables")
    M = r["muestra"]
    if M["con_dato_en_todas"] < M["n"]:
        err.append("muestra.n: el tramo continuo no puede superar a los períodos con dato en todas las variables")
    Rg = r["rango"]
    if [f["r0"] for f in Rg["tabla"]] != list(range(K)):
        err.append(f"rango.tabla: tiene que tener una fila por r0 = 0 a {K - 1}")
    for c in ("traza_5", "max_autovalor_5", "elegido"):
        if not 0 <= Rg[c] <= K:
            err.append(f"rango.{c}: fuera de 0 a {K}")
    o = r["orientacion"]; mod = r.get("modelo")
    if o["vecm"] != (mod is not None):
        err.append("orientacion.vecm: no coincide con la presencia del modelo estimado")
    if o["vecm"] and not (0 < Rg["elegido"] < K):
        err.append("rango.elegido: un VECM exige 0 < r < K")
    if mod is None:
        for c in ("diagnostico", "pronostico", "impulso_respuesta"):
            if c in r:
                err.append(f"{c}: un resultado sin modelo estimado no puede traer estimaciones")
        return err
    for c in ("diagnostico", "pronostico", "impulso_respuesta"):
        if c not in r:
            err.append(f"{c}: falta en un resultado con modelo estimado")
    if err:
        return err
    rk, p = Rg["elegido"], r["rezagos"]["k_ar_diff"]

    def dims(nombre, filas, cols):
        A = mod[nombre]
        if len(A) != filas or any(len(f) != cols for f in A):
            err.append(f"modelo.{nombre}: dimensión {len(A)}×{len(A[0]) if A else 0}, se espera {filas}×{cols}")
    for c in ("alpha", "alpha_ee", "beta", "beta_ee"):
        dims(c, K, rk)
    dims("gamma", K, K * p)
    if len(mod["relacion"]) != rk:
        err.append("modelo.relacion: una relación por vector de cointegración")
    ndet = {"n": 0, "co": K, "lo": 2 * K}[r["deterministico_clave"]]
    if mod["constante"] is not None and len(mod["constante"]) != ndet:
        err.append(f"modelo.constante: {len(mod['constante'])} coeficientes, se esperan {ndet}")
    if mod["reconstruccion_max_error"] > 1e-8:
        err.append("modelo.reconstruccion_max_error: los ajustados más los residuos no reconstruyen los datos")
    if any(x < 0 for f in mod["alpha_ee"] + mod["beta_ee"] for x in f):
        err.append("modelo: error estándar negativo")
    P = r["pronostico"]; H = len(P["periodos"])
    _consecutivos(P["periodos"], "pronostico.periodos", err, M["hasta"])
    if set(P["series"]) != set(ser):
        err.append("pronostico.series: no cubre exactamente las variables")
    else:
        for c in ser:
            z = P["series"][c]
            for k in ("media", "inf95", "sup95"):
                if len(z[k]) != H:
                    err.append(f"pronostico.series.{c}.{k}: tiene {len(z[k])} valores y hay {H} períodos")
            if all(len(z[k]) == H for k in ("media", "inf95", "sup95")):
                for i in range(H):
                    if not (z["inf95"][i] <= z["media"][i] <= z["sup95"][i]):
                        err.append(f"pronostico.series.{c}[{i}]: límites invertidos (se exige L95 ≤ pronóstico ≤ U95)"); break
    Hh = P["historia"]
    _consecutivos(Hh["periodos"], "pronostico.historia.periodos", err)
    if set(Hh["series"]) != set(ser) or any(len(v) != len(Hh["periodos"]) for v in Hh["series"].values()):
        err.append("pronostico.historia: series o largos inconsistentes")
    if Hh["periodos"] and Hh["periodos"][-1] != M["hasta"]:
        err.append("pronostico.historia.periodos: no termina en el último dato")
    ir = r["impulso_respuesta"]
    esperadas = {f"{a}←{b}" for a in ser for b in ser}
    if set(ir["respuestas"]) != esperadas:
        err.append("impulso_respuesta.respuestas: tiene que haber una respuesta por par de variables")
    elif any(len(v) != ir["periodos"] for v in ir["respuestas"].values()):
        err.append("impulso_respuesta.respuestas: largo distinto de impulso_respuesta.periodos")
    return err



def coherencia_mco(r):
    """Revisión 13, punto 131: coherencia mínima del resultado MCO (lo calcula la página; el motor lo valida igual)."""
    err, k = [], len(r["coeficientes"])
    if r["muestra"]["n"] <= k:
        err.append("muestra.n: tiene que superar la cantidad de coeficientes")
    if r["muestra"]["desde"] > r["muestra"]["hasta"]:
        err.append("muestra: desde posterior a hasta")
    for i, c in enumerate(r["coeficientes"]):
        if c.get("ee") is not None and c["ee"] < 0:
            err.append(f"coeficientes[{i}].ee: negativo")
        if c.get("p") is not None and not 0 <= c["p"] <= 1:
            err.append(f"coeficientes[{i}].p: fuera de [0, 1]")
    if r.get("r2") is not None and r["r2"] > 1 + 1e-9:
        err.append("r2: mayor que 1")
    return err

def coherencia_escenario(r):
    """Revisión 13, punto 142: las identidades contables del resultado de un escenario de empresa cierran mes a mes."""
    err, f, M = [], r["filas"], len(r["meses"])
    for k in ("ingresos", "costos", "gastos", "ebitda", "cobros", "pagos", "financiamiento", "caja_final", "cxc", "cxp"):
        if k not in f or len(f[k]) != M:
            err.append(f"filas.{k}: tiene que tener un valor por mes"); return err
    tol = 1e-6 * max(1.0, sum(abs(v) for v in f["ingresos"]))
    for m in range(M):
        if abs(f["ebitda"][m] - (f["ingresos"][m] - f["costos"][m] - f["gastos"][m])) > tol:
            err.append(f"filas.ebitda[{m}]: no es ingresos menos costos y gastos")
        if m and abs(f["caja_final"][m] - (f["caja_final"][m - 1] + f["cobros"][m] - f["pagos"][m] + f["financiamiento"][m])) > tol:
            err.append(f"filas.caja_final[{m}]: la identidad de caja no cierra")
        if m and abs(f["cxc"][m] - (f["cxc"][m - 1] + f["ingresos"][m] - f["cobros"][m])) > tol:
            err.append(f"filas.cxc[{m}]: las cuentas por cobrar no cierran con su flujo")
    if not all(r["identidades"].values()):
        err.append("identidades: alguna identidad contable no cierra")
    if r["privado"] is not True:
        err.append("privado: un resultado con datos de una empresa es privado")
    return err


def validar(res, tipo, exigir_huella=False):
    """Esquema + coherencia + huella. Devuelve la lista de errores con la ruta del campo (vacía si el resultado es válido).
    Con exigir_huella (resultados publicados o importados) la falta de huella_resultado es un error."""
    if not isinstance(res, dict):
        return ["resultado: no es un objeto"]
    if res.get("contrato") != ESQ["contratos"][tipo]:
        c = res.get("contrato")
        return [f"contrato: {'falta (resultado de un contrato anterior, cuya huella no cubría todo el contenido)' if c is None else 'desconocido (' + str(c)[:40] + ')'}; "
                f"se espera {ESQ['contratos'][tipo]}: hay que volver a calcularlo"]
    err = validar_esquema(res, ESQ["defs"][tipo])
    if err:
        return list(dict.fromkeys(err))
    err = coherencia_arima(res) if tipo == "arima" else coherencia_vecm(res) if tipo == "vecm" else coherencia_escenario(res) if tipo == "escenario" else coherencia_mco(res)
    if not err and "huella_resultado" not in res and exigir_huella:
        err.append("huella_resultado: falta; un resultado publicado o importado tiene que traer su huella")
    if not err and "huella_resultado" in res and res["huella_resultado"] != huella(res, tipo):
        err.append("huella_resultado: no coincide con el contenido (el resultado cambió después de calcularse)")
    return list(dict.fromkeys(err))


def escribir_js():
    txt = PREFIJO_JS + json.dumps(ESQ, ensure_ascii=False, separators=(",", ":")) + ";\n"
    tmp = JS + ".tmp"
    open(tmp, "w", encoding="utf-8").write(txt); os.replace(tmp, JS)
    return JS


def validar_solicitud(sp, version):
    """Revisión 13, punto 129: valida una solicitud al motor contra su esquema versionado (esquemas.json, sección
    solicitudes) y las reglas que cruzan campos. Devuelve la lista de errores con la ruta del campo."""
    if version not in ESQ["solicitudes"]:
        return [f"version: solicitud desconocida ({str(version)[:40]})"]
    err = validar_esquema(sp, ESQ["solicitudes"][version], "")
    if err or not isinstance(sp, dict):
        return err
    if sp.get("desde") and sp.get("hasta") and sp["desde"] > sp["hasta"]:
        err.append("desde: posterior a hasta (fechas invertidas)")
    if version == "arima-spec-v1":
        if bool(sp.get("serie")) == bool(sp.get("formula")):
            err.append("serie: hay que indicar una serie o una fórmula, no las dos")
        if sp.get("seleccion") == "manual" and sp.get("orden") is None:
            err.append("orden: la selección manual necesita el orden (p, d, q)")
    else:
        vs = [v["serie"] for v in sp["variables"]]
        if len(set(vs)) != len(vs):
            err.append("variables: una variable aparece dos veces")
        if sp.get("rango") is not None and sp["rango"] > len(vs):
            err.append(f"rango: mayor que la cantidad de variables ({len(vs)})")
    return err

if __name__ == "__main__":
    if "--js" in sys.argv:
        print(escribir_js())
    else:
        print(__doc__)
