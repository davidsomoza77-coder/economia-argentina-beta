"""Estimación de un modelo ARIMA/SARIMA propio (revisión 09, punto 97). Motor local: corre en la computadora del usuario, con las
versiones de requirements.lock, sobre las series publicadas de la plataforma. Los datos no salen de la máquina.

Uso: python motor/estimar.py especificacion.json [--limite 300] [--salida carpeta]

La especificación (arima-spec-v1) la arma la pestaña ARIMA y SARIMA de la plataforma:
  serie o formula, frecuencia (vacía o "T"), desde y hasta (AAAA-MM), transformacion (niv o log), estacional,
  faltantes ("kalman" si hay huecos), seleccion (auto o manual), orden [p, d, q], orden_estacional [P, D, Q],
  tendencia (auto, n, c, t, ct), horizonte, evaluacion {origenes, ventana}, huella_insumos_esperada.
Escribe resultado_<id>.json (para cargar en la página) y arima_<id>.py (script que verifica la huella de los insumos y
reproduce la estimación). Guarda una caché por huella de insumos y especificación: la misma pregunta sobre los mismos datos no
se vuelve a estimar. Respeta un límite de tiempo y se puede cancelar con Ctrl+C sin dejar archivos a medio escribir.
Códigos de salida: 0 resultado, 2 especificación inválida o datos que no coinciden, 3 límite de tiempo, 130 cancelado.
"""
import hashlib, json, os, re, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import series_temporales as M  # noqa: E402

CACHE = os.path.join(M.HERE, "cache")
CAMPOS = {"version", "serie", "formula", "nombre", "frecuencia", "desde", "hasta", "transformacion", "estacional", "faltantes", "seleccion", "orden", "orden_estacional",
          "tendencia", "horizonte", "evaluacion", "huella_insumos_esperada", "datos", "creada", "id"}


def validar_spec(sp):
    """Revisión 13, punto 129: primero el esquema versionado de la solicitud (tipos exactos, calendario, límites)."""
    import contrato
    if not isinstance(sp, dict):
        return ["la especificación no es un objeto"]
    err = contrato.validar_solicitud({k: v for k, v in sp.items() if v is not None}, sp.get("version") if sp.get("version") == "arima-spec-v1" else "arima-spec-v1")
    if err:
        return err
    if sp.get("version") != "arima-spec-v1":
        err.append("versión de especificación desconocida (se espera arima-spec-v1)")
    extra = set(sp) - CAMPOS
    if extra:
        err.append("campos desconocidos: " + ", ".join(sorted(extra)))
    if bool(sp.get("serie")) == bool(sp.get("formula")):
        err.append("hay que indicar una serie o una fórmula, no las dos")
    if sp.get("frecuencia") not in (None, "", "M", "T"):
        err.append("frecuencia inválida")
    for c in ("desde", "hasta"):
        if sp.get(c) and not re.fullmatch(r"\d{4}-\d{2}", sp[c]):
            err.append(f"{c} tiene que ser AAAA-MM")
    if sp.get("transformacion", "niv") not in ("niv", "log"):
        err.append("transformación inválida")
    if sp.get("seleccion", "auto") not in ("auto", "manual"):
        err.append("selección inválida")
    if sp.get("tendencia", "auto") not in ("auto", "n", "c", "t", "ct"):
        err.append("tendencia inválida")
    if sp.get("faltantes") not in (None, "kalman"):
        err.append("política de faltantes no admitida")
    h = sp.get("horizonte", 12)
    if not isinstance(h, int) or not 1 <= h <= 36:
        err.append("el horizonte va de 1 a 36 períodos")
    if sp.get("seleccion") == "manual":
        o = sp.get("orden")
        if not isinstance(o, list) or len(o) != 3 or any(not isinstance(v, int) or v < 0 for v in o) or o[0] > 6 or o[2] > 6 or o[1] > 2:
            err.append("orden (p, d, q) inválido")
        oe = sp.get("orden_estacional")
        if oe is not None and (not isinstance(oe, list) or len(oe) != 3 or any(not isinstance(v, int) or not 0 <= v <= 2 for v in oe)):
            err.append("orden estacional (P, D, Q) inválido")
    return err


def estimar(sp, limite=300, salida=None, cache=True):
    """Devuelve (código, resultado o mensaje)."""
    if not isinstance(sp, dict):
        return 2, "especificación inválida: no es un objeto"
    sp = {k: v for k, v in sp.items() if v not in (None, "")}
    err = validar_spec(sp)
    if err:
        return 2, "especificación inválida: " + "; ".join(err)
    sp["id"] = sp.get("id") or ("fx_" + hashlib.sha256(sp["formula"].encode()).hexdigest()[:10] if sp.get("formula") else sp["serie"])
    d = M.exportar([sp])
    k = M.clave_spec(sp)
    if k in (d.get("errores") or {}):
        return 2, "la plataforma no pudo armar la serie: " + d["errores"][k]
    hz = d["huellas"].get(k)
    if sp.get("huella_insumos_esperada") and sp["huella_insumos_esperada"] != hz:
        return 2, ("los datos locales no son los mismos con los que se armó la especificación (huella esperada "
                   f"{sp['huella_insumos_esperada'][:12]}, local {str(hz)[:12]}): actualizá los datos o volvé a armar la especificación")
    clave_cache = hashlib.sha256((hz + json.dumps({c: sp.get(c) for c in sorted(sp) if c not in ("creada", "datos", "nombre", "huella_insumos_esperada")}, sort_keys=True)).encode()).hexdigest()[:24]
    pc = os.path.join(CACHE, clave_cache + ".json")
    if cache and os.path.exists(pc):
        r = json.load(open(pc, encoding="utf-8")); r["desde_cache"] = True
        mot = M.validar(r, hz, exigir_huella=True)  # una entrada de caché alterada o de un contrato anterior no se usa
        if mot:
            os.remove(pc); return estimar(sp, limite, salida, cache)
    else:
        M.LIMITE = time.time() + limite
        try:
            r = M.limpio(M.correr(sp, d))
        except M.LimiteDeTiempo as e:
            return 3, str(e) + f" ({limite} s): probá con selección manual o menos componentes"
        except ValueError as e:
            return 2, str(e)
        finally:
            M.LIMITE = None
        mot = M.validar(r, hz)
        if mot:
            return 2, "el resultado no pasó la validación: " + "; ".join(mot)
        r.update({"version_motor": M.MOTOR_VERSION, "calculado": time.strftime("%Y-%m-%d %H:%M"), "estado_publicacion": "propio", "id": sp["id"], "nombre": sp.get("nombre") or r["nombre"]})
        r["huella_resultado"] = M.huella_resultado(r)
        mot = M.validar(r, hz, exigir_huella=True)
        if mot:
            return 2, "el resultado no pasó la validación: " + "; ".join(mot)
        if cache:
            M.escribir_atomico(pc, json.dumps(r, ensure_ascii=False, allow_nan=False))
    if salida:
        os.makedirs(salida, exist_ok=True)
        base = re.sub(r"[^\w-]+", "_", sp["id"])
        M.escribir_atomico(os.path.join(salida, f"resultado_{base}.json"), json.dumps(r, ensure_ascii=False, allow_nan=False))
        M.escribir_atomico(os.path.join(salida, f"arima_{base}.py"), r["codigo"])
    return 0, r



def validar_semantica(sp):
    """Revisión 13, punto 129: con los datos publicados, sin estimar: la serie o fórmula existe, la muestra alcanza el mínimo,
    los faltantes interiores tienen una política declarada y el logaritmo se aplica a valores positivos."""
    sp = {k: v for k, v in sp.items() if v not in (None, "")}
    sp.setdefault("id", sp.get("serie") or "fx")
    d = M.exportar([sp]); k = M.clave_spec(sp)
    if k in (d.get("errores") or {}):
        return ["la plataforma no pudo armar la serie: " + d["errores"][k]]
    if k not in d["series"]:
        return ["no existe la serie " + str(sp.get("serie") or sp.get("formula"))]
    x, meta = M.serie_pd(d, k)
    per = 4 if meta["f"] == "T" else 12; minimo = max(30, 3 * per + 12); n = int(x.notna().sum())
    err = []
    if n < minimo:
        err.append(f"muestra insuficiente: {n} observaciones (mínimo {minimo})")
    if int(x.isna().sum()) and sp.get("faltantes") != "kalman":
        err.append(f"la serie tiene {int(x.isna().sum())} faltantes interiores y no se declaró cómo tratarlos (faltantes: kalman)")
    if sp.get("transformacion") == "log" and (x.dropna() <= 0).any():
        err.append("logaritmo de valores no positivos")
    return err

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
    m = r["seleccion"]["modelo"]
    print(f"{r['nombre']}: ARIMA{tuple(m['orden'])}" + (f"×{tuple(m['estacional'][:3])}{m['estacional'][3]}" if m["estacional"] else "") + f" · AIC {r['modelo']['aic']:.2f}"
          + (" · desde la caché" if r.get("desde_cache") else "") + f"\nresultado y script en {salida}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
