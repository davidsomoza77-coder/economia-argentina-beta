"""Johansen y VECM configurables (revisión 12, punto 109). Motor local: corre en la computadora del usuario, con las versiones de
requirements.lock, sobre las series publicadas de la plataforma. Los datos no salen de la máquina.

Uso: python motor/estimar_vecm.py especificacion.json [--limite 300] [--salida carpeta] [--sin-cache]

La especificación (vecm-spec-v1) la arma la pestaña Cointegración y VECM de la plataforma, o la envía el servicio local:
  variables: de 2 a 4, cada una {serie, transformacion: niv o log}, en el orden de identificación (Cholesky);
  desde y hasta (AAAA-MM), frecuencia común (vacía, "M" o "T"), rezagos (k_ar_diff, 0 a 12, vacío: AIC), rango (0 a K, vacío:
  traza al 5%), deterministico (n, co o lo), horizonte (1 a 36), justificacion (texto, solo para estimar con órdenes de
  integración que no sostienen el supuesto I(1) común) y huella_insumos_esperada.
El motor conserva las pruebas I(0), I(1) y posible I(2), la sensibilidad a los rezagos y la salida exploratoria: elegir un rango no
fuerza un VECM si los supuestos no se cumplen; la excepción requiere una justificación escrita que queda visible en el resultado.
Escribe resultado_vecm_<id>.json (para cargar en la página) y vecm_<id>.py (script que reproduce el contraste y la estimación).
Códigos de salida: 0 resultado, 2 especificación inválida o datos que no coinciden, 3 límite de tiempo, 130 cancelado.
La cointegración describe una relación de largo plazo; no implica causalidad.
"""
import hashlib, json, os, re, signal, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import series_temporales as M  # noqa: E402
import cointegracion as CI  # noqa: E402
import contrato  # noqa: E402

CACHE = os.path.join(M.HERE, "cache")
CAMPOS = {"version", "id", "nombre", "variables", "desde", "hasta", "frecuencia", "rezagos", "rango", "deterministico", "horizonte", "justificacion",
          "huella_insumos_esperada", "datos", "creada"}


class LimiteDeTiempo(Exception):
    pass


def validar_spec(sp):
    err = []
    if not isinstance(sp, dict):
        return ["la especificación no es un objeto"]
    e0 = contrato.validar_solicitud({k: v for k, v in sp.items() if v is not None}, "vecm-spec-v1")  # revisión 13, punto 129
    if e0:
        return e0
    if sp.get("version") != "vecm-spec-v1":
        err.append("versión de especificación desconocida (se espera vecm-spec-v1)")
    extra = set(sp) - CAMPOS
    if extra:
        err.append("campos desconocidos: " + ", ".join(sorted(extra)))
    vs = sp.get("variables")
    if not isinstance(vs, list) or not 2 <= len(vs) <= 4:
        err.append("hacen falta de 2 a 4 variables")
        vs = []
    series = []
    for i, v in enumerate(vs):
        if not isinstance(v, dict) or set(v) - {"serie", "transformacion"}:
            err.append(f"variables[{i}]: solo admite serie y transformacion"); continue
        if not isinstance(v.get("serie"), str) or not re.fullmatch(r"[A-Za-z0-9_]{1,60}", v["serie"]):
            err.append(f"variables[{i}].serie: clave de serie inválida")
        if v.get("transformacion", "niv") not in ("niv", "log"):
            err.append(f"variables[{i}].transformacion: niv o log")
        series.append(v.get("serie"))
    if len(set(series)) != len(series):
        err.append("una variable aparece dos veces")
    for c in ("desde", "hasta"):
        if sp.get(c) and not (isinstance(sp[c], str) and re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", sp[c])):
            err.append(f"{c} tiene que ser AAAA-MM")
    if sp.get("desde") and sp.get("hasta") and sp["desde"] > sp["hasta"]:
        err.append("las fechas están invertidas")
    if sp.get("frecuencia") not in (None, "", "M", "T"):
        err.append("frecuencia inválida (vacía, M o T)")
    r = sp.get("rezagos")
    if r is not None and (not isinstance(r, int) or isinstance(r, bool) or not 0 <= r <= 12):
        err.append("rezagos: un entero de 0 a 12, o vacío para elegirlos por AIC")
    g = sp.get("rango")
    if g is not None and (not isinstance(g, int) or isinstance(g, bool) or not 0 <= g <= len(vs)):
        err.append(f"rango: un entero de 0 a {len(vs)}, o vacío para la traza al 5%")
    if sp.get("deterministico", "co") not in CI.DET:
        err.append("deterministico: n (ninguno), co (constante) o lo (constante y tendencia)")
    h = sp.get("horizonte", 12)
    if not isinstance(h, int) or isinstance(h, bool) or not 1 <= h <= 36:
        err.append("el horizonte va de 1 a 36 períodos")
    j = sp.get("justificacion")
    if j is not None and (not isinstance(j, str) or not 20 <= len(j.strip()) <= 600):
        err.append("la justificación es un texto de 20 a 600 caracteres")
    return err


def normalizar(sp):
    sp = {k: v for k, v in sp.items() if v not in (None, "")}
    sp["variables"] = [{"serie": v["serie"], "transformacion": v.get("transformacion", "niv")} for v in sp["variables"]]
    sp["horizonte"] = int(sp.get("horizonte", 12))
    sp["id"] = sp.get("id") or "vecm_" + hashlib.sha256(json.dumps([sp["variables"], sp.get("desde"), sp.get("hasta"), sp.get("frecuencia")], sort_keys=True).encode()).hexdigest()[:10]
    sp["nombre"] = sp.get("nombre") or "VECM propio: " + ", ".join(v["serie"] for v in sp["variables"])
    return sp


def huella_insumos(sp, d):
    t = CI.texto_coint(d, sp)
    return None if t is None else hashlib.sha256(t.encode("utf-8")).hexdigest()[:32]


def estimar(sp, limite=300, salida=None, cache=True):
    """Devuelve (código, resultado o mensaje)."""
    err = validar_spec(sp)
    if err:
        return 2, "especificación inválida: " + "; ".join(err)
    sp = normalizar(sp)
    d = M.exportar([CI.var_spec(sp, v) for v in sp["variables"]])
    errs = [f"{v['serie']}: {d['errores'][CI.var_spec(sp, v)['id']]}" for v in sp["variables"] if CI.var_spec(sp, v)["id"] in (d.get("errores") or {})]
    if errs:
        return 2, "la plataforma no pudo armar las series: " + "; ".join(errs)
    hz = huella_insumos(sp, d)
    if hz is None:
        return 2, "falta alguna serie en los datos publicados"
    if sp.get("huella_insumos_esperada") and sp["huella_insumos_esperada"] != hz:
        return 2, ("los datos locales no son los mismos con los que se armó la especificación (huella esperada "
                   f"{sp['huella_insumos_esperada'][:12]}, local {hz[:12]}): actualizá los datos o volvé a armar la especificación")
    clave = hashlib.sha256((hz + json.dumps({c: sp.get(c) for c in sorted(sp) if c not in ("creada", "datos", "nombre", "huella_insumos_esperada")}, sort_keys=True)).encode()).hexdigest()[:24]
    pc = os.path.join(CACHE, "vecm_" + clave + ".json")
    if cache and os.path.exists(pc):
        r = json.load(open(pc, encoding="utf-8"))
        if not CI.validar(r, exigir_huella=True) and r.get("huella_insumos") == hz:
            r["desde_cache"] = True
            return _salida(0, r, sp, salida)
        os.remove(pc)
    viejo = signal.signal(signal.SIGALRM, lambda *_: (_ for _ in ()).throw(LimiteDeTiempo("se superó el límite de tiempo"))) if hasattr(signal, "SIGALRM") else None
    if viejo is not None:
        signal.alarm(int(limite))
    try:
        r = M.limpio(CI.correr(sp, d))
    except LimiteDeTiempo as e:
        return 3, str(e) + f" ({limite} s): probá con menos rezagos o menos variables"
    except ValueError as e:
        return 2, str(e)
    finally:
        if viejo is not None:
            signal.alarm(0); signal.signal(signal.SIGALRM, viejo)
    mot = CI.validar(r)
    if mot:
        return 2, "el resultado no pasó la validación: " + "; ".join(mot)
    r.update({"estado_publicacion": "propio", "calculado": time.strftime("%Y-%m-%d %H:%M")})
    r["huella_resultado"] = contrato.huella(r, "vecm")
    mot = CI.validar(r, exigir_huella=True)
    if mot:
        return 2, "el resultado no pasó la validación: " + "; ".join(mot)
    if cache:
        os.makedirs(CACHE, exist_ok=True)
        M.escribir_atomico(pc, json.dumps(r, ensure_ascii=False, allow_nan=False))
    return _salida(0, r, sp, salida)


def _salida(c, r, sp, salida):
    if salida:
        os.makedirs(salida, exist_ok=True)
        base = re.sub(r"[^\w-]+", "_", sp["id"])
        M.escribir_atomico(os.path.join(salida, f"resultado_vecm_{base}.json"), json.dumps(r, ensure_ascii=False, allow_nan=False))
        M.escribir_atomico(os.path.join(salida, f"vecm_{base}.py"), r["codigo"])
    return c, r



def validar_semantica(sp):
    """Revisión 13, punto 129: las series existen y tienen un tramo común continuo de al menos 60 meses o 40 trimestres."""
    import numpy as np
    sp = normalizar(dict(sp))
    d = M.exportar([CI.var_spec(sp, v) for v in sp["variables"]])
    errs = [f"{v['serie']}: {d['errores'][CI.var_spec(sp, v)['id']]}" for v in sp["variables"] if CI.var_spec(sp, v)["id"] in (d.get("errores") or {})]
    if errs:
        return errs
    import pandas as pd
    cols, fr = {}, set()
    for v in sp["variables"]:
        x, meta = M.serie_pd(d, M.clave_spec(CI.var_spec(sp, v))); cols[v["serie"]] = x; fr.add(meta["f"])
    if len(fr) > 1:
        return ["las variables tienen distinta frecuencia: elegí una frecuencia común"]
    df = pd.concat(cols, axis=1)
    tramo = M.tramo_continuo(df.notna().all(axis=1).replace(False, np.nan))
    minimo = 60 if fr.pop() == "M" else 40
    return [] if len(tramo) >= minimo else [f"muestra común continua insuficiente: {len(tramo)} períodos (mínimo {minimo})"]

def main():
    a = sys.argv[1:]
    if not a or a[0].startswith("-"):
        print(__doc__); return 2
    limite = int(a[a.index("--limite") + 1]) if "--limite" in a else 300
    salida = a[a.index("--salida") + 1] if "--salida" in a else os.path.dirname(os.path.abspath(a[0]))
    try:
        sp = json.load(open(a[0], encoding="utf-8"))
        c, r = estimar(sp, limite, salida, cache="--sin-cache" not in a)
    except KeyboardInterrupt:
        print("cancelado: no se escribió ningún archivo"); return 130
    if c:
        print(r); return c
    print(f"{r['nombre']}: orientación {r['orientacion']['tipo']}, rango {r['rango']['elegido']}, rezagos {r['rezagos']['k_ar_diff']}"
          + (" · desde la caché" if r.get("desde_cache") else "") + f"\nresultado y script en {salida}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
