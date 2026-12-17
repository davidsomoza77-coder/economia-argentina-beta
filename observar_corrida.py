"""Corrida supervisada del actualizador con registro en la bitácora (revisión 07, punto 78).

Ejecuta una corrida real, la verifica y agrega una línea a bitacora_corridas.jsonl con la evidencia que pide la puerta de
producción: hora, resultado por serie, estados HTTP, reintentos, latencia de cada consulta, bytes, versión del código, release,
alertas, revisiones, auditoría histórica, verificación del despliegue y duración. Desde la revisión 10 no hay un mínimo de días:
el release actual se aprueba técnicamente (corrida no fallida, auditoría y universo sin diferencias, manifiesto y pruebas hechas
con el código actual). El historial de corridas e incidentes se conserva como registro informativo.

Uso:
  python observar_corrida.py                     corrida real + verificación + bitácora
  python observar_corrida.py --simulacro         en una copia aparte: falla simulada en el despliegue, detección y vuelta atrás
  python observar_corrida.py --resumen           aprobación técnica del release actual, por flujo, e historial informativo
  python observar_corrida.py --atestar           escribe atestacion.json y atestacion.md (fuera del artefacto) vinculadas al manifiesto sellado
  (con --sin-navegacion, el alcance es datos y modelos: no exige las baterías de navegación)
  python observar_corrida.py --codigo            código de la última corrida (0 exitosa, 1 degradada, 2 fallida)
  python observar_corrida.py --evaluar RID TEXTO registra la evaluación escrita de una corrida degradada
  python observar_corrida.py --resolver RID TEXTO cierra una corrida fallida (causa, corrección y prueba de recuperación)
Variables: las mismas de actualizar_datos.py (ECOARG_BASE, ECOARG_PUB, ECOARG_CRUDOS, FRED_API_KEY como secreto).
"""
import datetime as dt, glob, json, os, shutil, statistics, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.environ.get("ECOARG_BASE", HERE)
BITACORA = os.path.join(BASE, "bitacora_corridas.jsonl")


def correr_actualizador(args, env=None):
    t0 = time.time()
    p = subprocess.run([sys.executable, os.path.join(HERE, "actualizar_datos.py")] + args, capture_output=True, text=True, env=env or os.environ.copy())
    return p.returncode, p.stdout + p.stderr, time.time() - t0


def ultima_corrida(base):
    lineas = [json.loads(l) for l in open(os.path.join(base, "registro_actualizaciones.jsonl"), encoding="utf-8")]
    rid = lineas[-1]["corrida"]
    return rid, [l for l in lineas if l["corrida"] == rid]


def evidencia(base, crudos, rid, lineas, codigo, salida, duracion):
    metas = [json.load(open(f, encoding="utf-8")) for f in glob.glob(os.path.join(crudos, "*", "*", f"{rid}_*.meta.json"))]
    ms = [m["ms"] for m in metas if m.get("ms") is not None]
    est = {}
    for m in metas:
        est[str(m.get("estado_http"))] = est.get(str(m.get("estado_http")), 0) + 1
    rel = os.path.join(base, "releases", rid)
    aud = json.load(open(os.path.join(rel, "auditoria_historica.json"), encoding="utf-8")) if os.path.exists(os.path.join(rel, "auditoria_historica.json")) else None
    alertas = json.load(open(os.path.join(base, "alertas.json"), encoding="utf-8")) if os.path.exists(os.path.join(base, "alertas.json")) else {}
    revs = [json.loads(l) for l in open(os.path.join(base, "revisiones.jsonl"), encoding="utf-8")] if os.path.exists(os.path.join(base, "revisiones.jsonl")) else []
    res = {}
    for l in lineas:
        k = l["resultado"].split(" (")[0]
        res.setdefault(k, []).append(l["serie"])
    actual = open(os.path.join(base, "releases", "ACTUAL"), encoding="utf-8").read().strip() if os.path.exists(os.path.join(base, "releases", "ACTUAL")) else None
    return {"tipo": "corrida", "corrida": rid, "inicio_utc": dt.datetime.now(dt.timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds"), "duracion_s": round(duracion, 1), "codigo_salida": codigo,
            "release_vigente": actual, "release_publicado": actual == rid,
            "series": len(lineas), "resultados": {k: sorted(v) for k, v in res.items()},
            "consultas": len(metas), "estados_http": est, "reintentos": sum(max(0, (m.get("intentos") or 1) - 1) for m in metas), "bytes": sum(m.get("bytes") or 0 for m in metas),
            "latencia_ms": {"mediana": statistics.median(ms), "p95": sorted(ms)[int(0.95 * (len(ms) - 1))], "max": max(ms)} if ms else None,
            "alertas": len(alertas.get("alertas", [])) if alertas.get("corrida") == rid else 0, "revisiones": sum(1 for r in revs if r.get("release") == rid),
            "auditoria_historica": {"periodos_coinciden": aud["periodos_comparados"], "bloqueantes": aud["bloqueantes"]} if aud else None,
            "verificacion": salida.strip().splitlines()[-1] if salida.strip() else None,
            "fuentes_fallidas": sorted({l["serie"] for l in lineas if l["resultado"].startswith("falla")}),
            "estado_por_fuente": estado_por_fuente(metas, lineas), "degradadas": (aud or {}).get("degradadas"), "certificadas": len((aud or {}).get("certificadas") or []),
            "denominadores": (aud or {}).get("denominadores"), "universo": (aud or {}).get("universo"), "huellas": huellas_actuales()}


def estado_por_fuente(metas, lineas):
    """Por conector: consultas, respuestas 200, fallas y series afectadas (para distinguir una caída de FRED de una del BCRA)."""
    cat = json.load(open(os.path.join(HERE, "catalogo_series.json"), encoding="utf-8"))["series"]
    out = {}
    for m in metas:
        f = m.get("fuente") or "?"
        o = out.setdefault(f, {"consultas": 0, "ok": 0, "fallas": 0, "series_fallidas": []})
        o["consultas"] += 1; o["ok"] += m.get("estado_http") == 200; o["fallas"] += m.get("estado_http") != 200
    for l in lineas:
        if l["resultado"].startswith("falla") and l["serie"] in cat:
            f = cat[l["serie"]]["fuentes"][0]["fuente"]
            out.setdefault(f, {"consultas": 0, "ok": 0, "fallas": 0, "series_fallidas": []})["series_fallidas"].append(l["serie"])
    return out


OPER = json.load(open(os.path.join(HERE, "operacion.json"), encoding="utf-8"))


def clasificar(e):
    """Éxito, degradada o fallida (punto 87). Funciona también con entradas viejas de la bitácora, sin estado por fuente."""
    if e.get("tipo") != "corrida":
        return None
    aud = e.get("auditoria_historica") or {}
    if not e.get("verificacion_ok") or aud.get("bloqueantes") or not e.get("release_vigente"):
        return "fallida"
    cat = json.load(open(os.path.join(HERE, "catalogo_series.json"), encoding="utf-8"))["series"]
    fallidas = e.get("fuentes_fallidas") or []
    fuentes = {cat[k]["fuentes"][0]["fuente"] for k in fallidas if k in cat}
    if fuentes & set(OPER["fuentes_criticas"]):
        return "fallida"
    if e.get("codigo_salida") not in (0, None) or fallidas or e.get("degradadas") or not e.get("release_publicado") and fallidas:
        return "degradada"
    return "exitosa"


def corrida():
    crudos = os.environ.get("ECOARG_CRUDOS", os.path.join(BASE, "crudos"))
    codigo, out, dur = correr_actualizador([])
    v_cod, v_out, _ = correr_actualizador(["--verificar"])
    rid, lineas = ultima_corrida(BASE)
    e = evidencia(BASE, crudos, rid, lineas, codigo, v_out, dur)
    e["verificacion_ok"] = v_cod == 0
    e["clasificacion"] = clasificar(e); e["evaluacion"] = None
    with open(BITACORA, "a", encoding="utf-8") as f:
        f.write(json.dumps(e, ensure_ascii=False) + "\n")
    print(json.dumps({k: e[k] for k in ("corrida", "clasificacion", "codigo_salida", "release_publicado", "series", "consultas", "estados_http", "reintentos", "latencia_ms", "alertas", "auditoria_historica", "verificacion_ok", "fuentes_fallidas", "estado_por_fuente")}, ensure_ascii=False))
    return 0 if e["verificacion_ok"] else 1


def simulacro():
    """En una copia aparte (no toca la publicación real): corrida con falla simulada en el despliegue, detección por la
    verificación, vuelta atrás y verificación final. Deja constancia en la bitácora."""
    tmp = tempfile.mkdtemp(prefix="ecoarg_simulacro_")
    pub = os.path.join(tmp, "pub"); os.makedirs(pub)
    for n in ("data.js", "datos_meta.js", "catalogo.js"):
        shutil.copy(os.path.join(os.environ.get("ECOARG_PUB", HERE), n), pub)
    env = dict(os.environ, ECOARG_BASE=tmp, ECOARG_PUB=pub, ECOARG_CRUDOS=os.path.join(tmp, "crudos"))
    paso = {}
    paso["corrida_base"] = correr_actualizador(["--solo", "tc,reservas,ipc"], env)[0]
    env_f = dict(env, ECOARG_FALLA_EN="despliegue")
    paso["corrida_con_falla"] = correr_actualizador(["--solo", "tc,reservas,ipc"], env_f)[0]
    c, out, _ = correr_actualizador(["--verificar"], env); paso["falla_detectada"] = c != 0; paso["detalle_verificacion"] = out.strip().splitlines()[-1] if out.strip() else ""
    c, out, _ = correr_actualizador(["--rollback"], env); paso["rollback"] = out.strip().splitlines()[-1] if out.strip() else ""
    c, out, _ = correr_actualizador(["--verificar"], env); paso["restaurado"] = c == 0; paso["verificacion_final"] = out.strip().splitlines()[-1] if out.strip() else ""
    # corrupción de un crudo guardado: la reconstrucción sin conexión lo detecta por la huella y no publica esa serie
    crudo = sorted(f for f in glob.glob(os.path.join(tmp, "crudos", "bcra", "reservas", "*")) if not f.endswith(".meta.json"))[-1]
    with open(crudo, "ab") as f:
        f.write(b" ")
    c, out, _ = correr_actualizador(["--offline", "--solo", "reservas"], env)
    ult = [json.loads(l) for l in open(os.path.join(tmp, "registro_actualizaciones.jsonl"), encoding="utf-8")][-1]
    paso["corrupcion_detectada"] = c != 0 and ult["serie"] == "reservas" and "huella" in (ult.get("motivo") or "") + json.dumps(ult.get("detalle") or "", ensure_ascii=False)
    # caída de las APIs (punto 87): sin red, ninguna serie se publica, queda el release vigente y la verificación sigue bien
    antes = open(os.path.join(pub, "data.js"), "rb").read()
    env_red = dict(env, HTTPS_PROXY="http://127.0.0.1:9", HTTP_PROXY="http://127.0.0.1:9", https_proxy="http://127.0.0.1:9", http_proxy="http://127.0.0.1:9", ECOARG_SIN_ESPERA="1")
    paso["caida_api_codigo"] = correr_actualizador(["--solo", "tc,reservas,ipc"], env_red)[0]
    despues = open(os.path.join(pub, "data.js"), "rb").read()
    paso["caida_api_conserva_release"] = antes == despues and correr_actualizador(["--verificar"], env)[0] == 0
    e = {"tipo": "simulacro", "inicio_utc": dt.datetime.now(dt.timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds"), **paso}
    with open(BITACORA, "a", encoding="utf-8") as f:
        f.write(json.dumps(e, ensure_ascii=False) + "\n")
    shutil.rmtree(tmp, ignore_errors=True)
    print(json.dumps(e, ensure_ascii=False))
    return 0 if paso["falla_detectada"] and paso["restaurado"] and paso["caida_api_conserva_release"] and paso["corrupcion_detectada"] else 1


def evaluar(rid, texto):
    """Deja constancia de la evaluación de una corrida degradada (quién decide si es aceptable y por qué)."""
    E = [json.loads(l) for l in open(BITACORA, encoding="utf-8")]
    if not any(e.get("corrida") == rid and e.get("tipo") == "corrida" for e in E):
        print("No hay una corrida " + rid + " en la bitácora."); return 1
    with open(BITACORA, "a", encoding="utf-8") as f:
        f.write(json.dumps({"tipo": "evaluacion", "corrida": rid, "inicio_utc": dt.datetime.now(dt.timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds"), "texto": texto}, ensure_ascii=False) + "\n")
    print("Evaluación registrada para " + rid + "."); return 0


def _sha_archivos(nombres):
    import hashlib
    h = hashlib.sha256()
    for n in nombres:
        p = os.path.join(HERE, n)
        h.update(n.encode()); h.update(open(p, "rb").read() if os.path.exists(p) else b"(falta)")
    return h.hexdigest()[:16]


def huellas_actuales():
    """Huellas del código del actualizador, de la configuración y del catálogo (trazabilidad de cada corrida)."""
    return {"codigo": _sha_archivos(OPER["archivos_codigo"]), "configuracion": _sha_archivos(OPER["archivos_configuracion"]), "catalogo": _sha_archivos(["catalogo_series.json"])}


def huellas_software():
    """Huellas de todo lo que prueban las suites: actualizador, configuración, catálogo, motores e interfaz. Las pruebas guardan
    estas huellas; si cambian, las pruebas pertinentes se tienen que repetir antes de aprobar (revisión 10)."""
    return {**huellas_actuales(), "motor": _sha_archivos(OPER.get("archivos_motor", [])), "interfaz": _sha_archivos(OPER.get("archivos_interfaz", []))}


def dia_local(inicio_utc):
    from zoneinfo import ZoneInfo
    return dt.datetime.fromisoformat(inicio_utc).replace(tzinfo=dt.timezone.utc).astimezone(ZoneInfo(OPER.get("zona_horaria", "America/Argentina/Buenos_Aires"))).date()


ORDEN = {"exitosa": 0, "degradada": 1, "fallida": 2}


def historial(E):
    """Registro informativo de la operación: días observados, resultados e incidentes. No es una condición de aprobación."""
    evals = {e["corrida"] for e in E if e.get("tipo") == "evaluacion"}
    resol = {e["corrida"] for e in E if e.get("tipo") == "resolucion"}
    dias, corridas = {}, []
    for e in E:
        c = clasificar(e)
        if c is None:
            continue
        d = dia_local(e["inicio_utc"]).isoformat()
        corridas.append({"corrida": e["corrida"], "dia": d, "clasificacion": c, "evaluada": e["corrida"] in evals, "resuelta": e["corrida"] in resol})
        if d not in dias or ORDEN[c] > ORDEN[dias[d]]:
            dias[d] = c
    return {"dias_observados": len(dias), "dias_exitosos": sum(1 for v in dias.values() if v == "exitosa"), "dias_degradados": sum(1 for v in dias.values() if v == "degradada"),
            "dias_con_falla": sum(1 for v in dias.values() if v == "fallida"), "corridas": corridas,
            "incidentes": [c for c in corridas if c["clasificacion"] != "exitosa"]}


ESTADOS_COMPONENTE = ("éxito", "degradado", "fallo")


def _componente_motor(c, flujo, est, publicados, tipo, specs_esperadas, id_datos):
    """Revisión 11, punto 116: presencia, estructura, recuento coherente, identidad de los datos y contrato de cada resultado."""
    if est is None:
        c(flujo, "el estado del componente está presente", False, "falta el estado del componente: no se puede aprobar sin evidencia"); return
    clave = "especificaciones" if tipo == "arima" else "estados"
    esp = est.get(clave)
    if not isinstance(esp, dict) or not esp:
        c(flujo, "el estado tiene un resultado por especificación", False, "estructura inválida"); return
    estados = {k: (v.get("estado") if isinstance(v, dict) else None) for k, v in esp.items()}
    c(flujo, "cada especificación tiene un estado conocido", all(v in ESTADOS_COMPONENTE for v in estados.values()), ", ".join(f"{k}: {v}" for k, v in estados.items() if v not in ESTADOS_COMPONENTE))
    faltan = sorted(set(specs_esperadas) - set(esp))
    c(flujo, "están todas las especificaciones configuradas", not faltan, ("faltan: " + ", ".join(faltan)) if faltan else "")
    peor = "fallo" if "fallo" in estados.values() else "degradado" if "degradado" in estados.values() else "éxito"
    c(flujo, "la clasificación coincide con el recuento de especificaciones", est.get("clasificacion") == peor, f"declara {est.get('clasificacion')}, el recuento da {peor}")
    c(flujo, "el estado corresponde a los datos del release evaluado", est.get("datos") == id_datos, f"estado de los datos {est.get('datos')}, release {id_datos}")
    c(flujo, "el último cálculo no falló", peor != "fallo", "; ".join(f"{k}: {(v.get('motivos') or ['fallo'])[0]}" for k, v in esp.items() if isinstance(v, dict) and v.get("estado") == "fallo"))
    if publicados is None:
        c(flujo, "los resultados publicados están presentes", False, "falta el archivo de resultados"); return
    sys.path.insert(0, os.path.join(HERE, "motor"))
    import contrato
    malos = {k: contrato.validar(r, tipo, exigir_huella=True) for k, r in publicados.items() if (r.get("modelo") if tipo == "arima" else r.get("rango"))}
    malos = {k: v for k, v in malos.items() if v}
    c(flujo, "cada resultado publicado cumple su contrato y su huella", not malos, "; ".join(f"{k}: {v[0]}" for k, v in malos.items()))
    deg = {k: v for k, v in esp.items() if isinstance(v, dict) and v.get("estado") == "degradado"}
    if deg and peor == "degradado":
        c(flujo, "degradación documentada: se publica el último resultado válido", True,
          "; ".join(f"{k}: {(v.get('motivos') or ['?'])[0]} (se conserva el de {v.get('se_conserva') or 'la corrida anterior'})" for k, v in deg.items()), degradado=True)


def evaluar_release(ultima, auditoria, release_actual, manifiesto_ok, pruebas, huellas, laboratorio=None, cointegracion=None, id_datos=None, publicados=None,
                    alcance="completo", oper=None):
    """Revisiones 10 y 11: aprobación técnica del release actual, sin requisito de días. Cada flujo obligatorio del alcance tiene
    que estar presente con su evidencia (datos, paquete, ARIMA, VECM y pruebas, con la navegación en el alcance completo). Un
    componente ausente, un código de salida distinto de 0, una batería truncada o evidencia de otro release o de otra versión del
    código no aprueban. Una degradación no crítica se aprueba rotulada (alcance, causa y último válido), nunca como éxito completo.
    Devuelve {"estado": aprobado | aprobado con degradaciones | no aprobado, "aprobado", "flujos": {flujo: ok | degradado | falla}, ...}."""
    oper = oper or OPER
    ap = oper.get("aprobacion") or {}
    ch = []

    def c(flujo, nombre, ok, detalle="", degradado=False):
        ch.append({"flujo": flujo, "control": nombre, "ok": bool(ok), "detalle": detalle, "degradado": bool(degradado)})
    cl = clasificar(ultima) if ultima else None
    c("datos", "hay una corrida registrada para el release evaluado", ultima is not None and ultima.get("release_vigente") == release_actual,
      f"la corrida es del release {(ultima or {}).get('release_vigente')}, el evaluado es {release_actual}")
    c("datos", "la última corrida no falló (verificación, auditoría y fuentes críticas)", cl in ("exitosa", "degradada"), f"clasificación {cl}")
    c("datos", "la verificación del despliegue y de las huellas de los datos pasó", bool(ultima and ultima.get("verificacion_ok")))
    au = auditoria or {}; u = au.get("universo") or {}
    c("datos", "la auditoría histórica es del release evaluado y no tiene bloqueantes", au != {} and not au.get("bloqueantes") and au.get("corrida", release_actual) == release_actual,
      ", ".join(au.get("bloqueantes") or []) or (f"auditoría del release {au.get('corrida')}" if au.get("corrida") not in (None, release_actual) else ""))
    c("datos", "ningún período sin explicar", (au.get("denominadores") or {}).get("sin_explicar", 1) == 0)
    c("datos", "el universo esperado reconcilia", u.get("reconcilia") is True, f"{u.get('certificadas')} certificadas de {u.get('esperadas')} esperadas")
    deg = list((ultima or {}).get("degradadas") or []) + list((ultima or {}).get("fuentes_fallidas") or [])
    if cl == "degradada":
        c("datos", "degradación no crítica documentada: se conserva el último valor válido", True, "degradadas: " + ", ".join(dict.fromkeys(deg)), degradado=True)
    c("paquete", "el contenido coincide con el manifiesto sellado", manifiesto_ok is True)
    _componente_motor(c, "arima", laboratorio, (publicados or {}).get("arima"), "arima", ap.get("especificaciones_arima") or [], id_datos)
    _componente_motor(c, "vecm", cointegracion, (publicados or {}).get("vecm"), "vecm", ap.get("especificaciones_vecm") or [], id_datos)
    pr = pruebas or {}
    suites = {s.get("suite"): s for s in (pr.get("suites") or []) if isinstance(s, dict)}
    req = dict(ap.get("suites") or {})
    if alcance == "completo":
        req.update(ap.get("suites_navegacion") or {})
    c("pruebas", "hay resultados de pruebas", bool(pr) and bool(suites), "no hay resultados de pruebas" if not pr else "")
    for nombre, minimo in req.items():
        s_ = suites.get(nombre)
        if s_ is None:
            c("pruebas", f"batería obligatoria presente: {nombre}", False, "falta en los resultados"); continue
        okb = s_.get("codigo") == 0 and s_.get("fallaron") == 0 and isinstance(s_.get("pasaron"), int) and s_["pasaron"] >= minimo
        c("pruebas", f"batería {nombre}: código 0, sin fallas y completa", okb, f"código {s_.get('codigo')}, {s_.get('pasaron')} pasaron (mínimo {minimo}), {s_.get('fallaron')} fallaron")
    tot_p = sum(s_.get("pasaron") or 0 for s_ in suites.values()); tot_f = sum(s_.get("fallaron") or 0 for s_ in suites.values())
    c("pruebas", "los totales coinciden con las baterías", pr.get("total_pasaron") == tot_p and pr.get("total_fallaron") == tot_f, f"totales {pr.get('total_pasaron')}/{pr.get('total_fallaron')}, baterías {tot_p}/{tot_f}")
    distintas = [k for k, v in huellas.items() if (pr.get("huellas") or {}).get(k) != v]
    c("pruebas", "las pruebas corresponden al código evaluado (si cambió, hay que repetirlas)", bool(pr) and not distintas, ("cambió: " + ", ".join(distintas)) if distintas else "")
    if alcance == "completo":
        c("pruebas", "incluyen la navegación en el navegador", pr.get("completo") is True)
    flujos = {}
    for x in ch:
        e = "falla" if not x["ok"] else "degradado" if x["degradado"] else "ok"
        prev = flujos.get(x["flujo"], "ok")
        flujos[x["flujo"]] = max(prev, e, key=lambda z: ("ok", "degradado", "falla").index(z))
    for f in ("datos", "paquete", "arima", "vecm", "pruebas"):
        flujos.setdefault(f, "falla")
    estado = "no aprobado" if "falla" in flujos.values() else "aprobado con degradaciones" if "degradado" in flujos.values() else "aprobado"
    return {"estado": estado, "aprobado": estado != "no aprobado", "flujos": flujos, "controles": ch, "release": release_actual, "id_datos": id_datos, "alcance": alcance,
            "degradaciones": [{"flujo": x["flujo"], "detalle": x["detalle"]} for x in ch if x["degradado"]]}


def _lee(p):
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else None


def _js(p, clave):
    if not os.path.exists(p):
        return None
    t = open(p, encoding="utf-8").read()
    try:
        return json.loads(t[t.index("=") + 1:].rstrip().rstrip(";"))[clave]
    except Exception:  # noqa: BLE001
        return None


def id_datos_actual():
    o = _js(os.path.join(HERE, "manifiesto_datos.js"), "id")
    return o


def estado_tecnico(alcance="completo"):
    """Junta los insumos de evaluar_release desde el disco."""
    sys.path.insert(0, os.path.join(HERE, "motor"))
    E = [json.loads(l) for l in open(BITACORA, encoding="utf-8")] if os.path.exists(BITACORA) else []
    ult = ([e for e in E if e.get("tipo") == "corrida"] or [None])[-1]
    rel = open(os.path.join(HERE, "releases", "ACTUAL"), encoding="utf-8").read().strip() if os.path.exists(os.path.join(HERE, "releases", "ACTUAL")) else None
    aud = _lee(os.path.join(HERE, "releases", rel or "_", "auditoria_historica.json"))
    man = subprocess.run([sys.executable, os.path.join(HERE, "empaquetar.py"), "--verificar", HERE], capture_output=True, text=True).returncode == 0
    pr = _lee(os.path.join(HERE, "pruebas_resultado.json"))
    lab = _lee(os.path.join(HERE, "motor", "estado_laboratorio.json")); co = _lee(os.path.join(HERE, "motor", "estado_cointegracion.json"))
    pub = {"arima": _js(os.path.join(HERE, "laboratorio_series.js"), "series"), "vecm": _js(os.path.join(HERE, "cointegracion_resultados.js"), "modelos")}
    return evaluar_release(ult, aud, rel, man, pr, huellas_software(), lab, co, id_datos_actual(), pub, alcance, oper_con_especificaciones()), historial(E)


def oper_con_especificaciones():
    """Las especificaciones obligatorias de cada motor salen de su propia configuración (no se duplican a mano)."""
    lab = _lee(os.path.join(HERE, "motor", "laboratorio.json")) or {}; co = _lee(os.path.join(HERE, "motor", "cointegracion.json")) or {}
    clave = lambda sp: sp.get("id") or sp.get("serie") or ("fx:" + sp["formula"])  # noqa: E731  (igual que series_temporales.clave_spec)
    ap = dict(OPER.get("aprobacion") or {})
    ap["especificaciones_arima"] = [clave(sp) for sp in lab.get("especificaciones", [])]
    ap["especificaciones_vecm"] = [sp["id"] for sp in co.get("especificaciones", [])]
    return {**OPER, "aprobacion": ap}


def sha_archivo(p):
    import hashlib
    return hashlib.sha256(open(p, "rb").read()).hexdigest() if os.path.exists(p) else None


def atestar(alcance="completo"):
    """Revisión 11, punto 118: la decisión técnica se publica en una atestación separada del artefacto (atestacion.json, que no
    entra en el manifiesto), vinculada al hash del manifiesto sellado, al identificador del paquete y al release. Así la
    decisión no queda dentro del artefacto del que depende."""
    ev, hi = estado_tecnico(alcance)
    pm = os.path.join(HERE, "manifiesto.json")
    man = _lee(pm) or {}
    at = {"tipo": "atestacion-tecnica-v1", "generado": dt.datetime.now(dt.timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds"),
          "paquete_id": (man.get("paquete") or {}).get("id"), "sha256_manifiesto": sha_archivo(pm), "release_datos": ev["release"], "id_datos": ev["id_datos"],
          "sha256_inventario": sha_archivo(os.path.join(HERE, "inventario.json")), "alcance": alcance, "estado": ev["estado"], "aprobado": ev["aprobado"], "flujos": ev["flujos"],
          "degradaciones": ev["degradaciones"], "controles": ev["controles"], "huellas_software": huellas_software(),
          "historial": {k: hi[k] for k in ("dias_observados", "dias_exitosos", "dias_degradados", "dias_con_falla")} | {"incidentes": len(hi["incidentes"])},
          "nota": "Atestación de la evaluación técnica del paquete sellado. No forma parte del artefacto: lo referencia por su manifiesto. No reemplaza la decisión del responsable sobre activar la corrida programada."}
    tmp = os.path.join(HERE, "atestacion.json.tmp")
    json.dump(at, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1); os.replace(tmp, os.path.join(HERE, "atestacion.json"))
    md = [f"Atestación técnica del {at['generado'][:16].replace('T', ' ')} UTC para el paquete {at['paquete_id']} (manifiesto {str(at['sha256_manifiesto'])[:16]}…), release de datos {at['release_datos']}.",
          f"- Decisión ({alcance}): {at['estado']} (" + ", ".join(f"{k} {v}" for k, v in at["flujos"].items()) + ")."]
    if at["degradaciones"]:
        md.append("- Degradaciones aceptadas: " + "; ".join(f"{d_['flujo']}: {d_['detalle']}" for d_ in at["degradaciones"]) + ".")
    fallas = [x for x in at["controles"] if not x["ok"]]
    if fallas:
        md.append("- Controles con falla: " + "; ".join(f"[{x['flujo']}] {x['control']}" + (f" ({x['detalle']})" if x["detalle"] else "") for x in fallas) + ".")
    h_ = at["historial"]
    md.append(f"- Historial de operación (informativo, no es condición): {h_['dias_observados']} días observados, {h_['dias_exitosos']} exitosos, {h_['dias_degradados']} degradados, {h_['dias_con_falla']} con falla; {h_['incidentes']} incidentes registrados.")
    open(os.path.join(HERE, "atestacion.md"), "w", encoding="utf-8").write("\n".join(md) + "\n")
    print("\n".join(md))
    return 0 if at["aprobado"] else 1


def resolver(rid, texto):
    """Cierra formalmente una corrida fallida: qué pasó, cómo se corrigió y cómo se probó la recuperación."""
    E = [json.loads(l) for l in open(BITACORA, encoding="utf-8")]
    if not any(e.get("corrida") == rid and e.get("tipo") == "corrida" for e in E):
        print("No hay una corrida " + rid + " en la bitácora."); return 1
    with open(BITACORA, "a", encoding="utf-8") as f:
        f.write(json.dumps({"tipo": "resolucion", "corrida": rid, "inicio_utc": dt.datetime.now(dt.timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds"), "texto": texto}, ensure_ascii=False) + "\n")
    print("Resolución registrada para " + rid + "."); return 0


def resumen(imprimir=True, alcance="completo"):
    """Revisiones 10 y 11: aprobación técnica del release actual más el historial informativo (sin requisito de días)."""
    ev, hi = estado_tecnico(alcance)
    if imprimir:
        for x in ev["controles"]:
            print(("  ok    " if x["ok"] and not x["degradado"] else "  DEGR  " if x["ok"] else "  FALLA ") + f"[{x['flujo']}] {x['control']}" + (f" · {x['detalle']}" if x["detalle"] else ""))
        print(f"Historial (informativo): {hi['dias_observados']} días observados, {hi['dias_exitosos']} exitosos, {hi['dias_degradados']} degradados, {hi['dias_con_falla']} con falla; "
              f"{len(hi['incidentes'])} incidentes registrados.")
        print(f"Release {ev['release']} (alcance {alcance}): {ev['estado']}" + ("" if ev["estado"] == "aprobado" else " · " + ", ".join(f"{k} {v}" for k, v in ev["flujos"].items() if v != "ok")) + ".")
    return 0 if ev["aprobado"] else 1


if __name__ == "__main__":
    a = sys.argv[1:]
    if "--evaluar" in a:
        i = a.index("--evaluar"); sys.exit(evaluar(a[i + 1], " ".join(a[i + 2:])))
    if "--codigo" in a:  # 0 exitosa, 1 degradada, 2 fallida: código de la última corrida, para el flujo de actualización
        E = [json.loads(l) for l in open(BITACORA, encoding="utf-8")] if os.path.exists(BITACORA) else []
        u = [e for e in E if e.get("tipo") == "corrida"]
        print({"exitosa": 0, "degradada": 1, "fallida": 2}[clasificar(u[-1])] if u else 2); sys.exit(0)
    if "--atestar" in a:
        sys.exit(atestar("datos y modelos" if "--sin-navegacion" in a else "completo"))
    if "--resolver" in a:
        i = a.index("--resolver"); sys.exit(resolver(a[i + 1], " ".join(a[i + 2:])))
    sys.exit(simulacro() if "--simulacro" in a else resumen(alcance="datos y modelos" if "--sin-navegacion" in a else "completo") if "--resumen" in a else corrida())
