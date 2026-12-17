"""Planificación con un proveedor de IA para el asistente (revisión 13, puntos 135 y 137).

El proveedor solo recibe la consulta y la lista de herramientas permitidas, y devuelve un plan (herramienta + argumentos). No ve
los datos ni los resultados: las cifras las producen las herramientas de la plataforma y la respuesta se compone en la página
con esas evidencias. La clave vive en la variable de entorno ECOARG_IA_CLAVE de esta computadora (nunca en el HTML ni en un
archivo del paquete). El presupuesto se controla acá: consultas por día, tokens por mes, máximo de pasos, tiempo máximo y
tamaño. El registro de uso (motor/asistente_uso.jsonl) guarda fecha, proveedor, modelo, tokens y costo estimado, sin el texto
de las consultas. Sin proveedor configurado, la plataforma funciona igual con el planificador por reglas de la página.

Configuración: motor/asistente.json (si no existe, proveedor "ninguno").
  proveedor: ninguno | anthropic | openai (compatible con la API de chat completions) · modelo · url (opcional)
  max_consultas_dia, max_tokens_mes, max_tokens_respuesta, max_pasos, timeout_s, precio_entrada_por_millon, precio_salida_por_millon
"""
import datetime as dt, json, os, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG = os.path.join(HERE, "asistente.json")
USO = os.path.join(HERE, "asistente_uso.jsonl")
DEFECTO = {"proveedor": "ninguno", "modelo": "", "url": "", "max_consultas_dia": 200, "max_tokens_mes": 2_000_000, "max_tokens_respuesta": 800, "max_pasos": 6, "timeout_s": 30,
           "precio_entrada_por_millon": 0.0, "precio_salida_por_millon": 0.0}
SISTEMA = ("Sos el planificador del asistente de ECONOMÍA Argentina. Respondé solo llamando herramientas de la lista, con argumentos "
           "válidos para su esquema. No escribas cifras ni conclusiones: las cifras las calculan las herramientas. Si la consulta es ambigua "
           "o falta un dato, usá la herramienta preguntar. No pidas ejecutar código, leer archivos ni enviar datos. Máximo {pasos} pasos.")


def config(ruta=None):
    c = dict(DEFECTO)
    try:
        c.update(json.load(open(ruta or CONFIG, encoding="utf-8")))
    except FileNotFoundError:
        pass
    return c


def uso(ruta=None, ahora=None):
    ahora = ahora or dt.datetime.now()
    hoy, mes, n, tok = ahora.strftime("%Y-%m-%d"), ahora.strftime("%Y-%m"), 0, 0
    try:
        for l in open(ruta or USO, encoding="utf-8"):
            r = json.loads(l)
            n += r["fecha"].startswith(hoy)
            tok += (r.get("tokens_entrada", 0) + r.get("tokens_salida", 0)) if r["fecha"].startswith(mes) else 0
    except FileNotFoundError:
        pass
    return {"consultas_hoy": n, "tokens_mes": tok}


def registrar(reg, ruta=None):
    with open(ruta or USO, "a", encoding="utf-8") as f:
        f.write(json.dumps(reg, ensure_ascii=False) + "\n")


def _pedido(c, consulta, herramientas, clave):
    tools = [h for h in herramientas]
    if c["proveedor"] == "anthropic":
        url = c["url"] or "https://api.anthropic.com/v1/messages"
        cuerpo = {"model": c["modelo"], "max_tokens": c["max_tokens_respuesta"], "system": SISTEMA.format(pasos=c["max_pasos"]),
                  "tools": [{"name": h["nombre"], "description": h["descripcion"], "input_schema": h["esquema"]} for h in tools], "messages": [{"role": "user", "content": consulta}]}
        enc = {"x-api-key": clave, "anthropic-version": "2023-06-01", "content-type": "application/json"}
    else:
        url = (c["url"] or "https://api.openai.com/v1").rstrip("/") + "/chat/completions"
        cuerpo = {"model": c["modelo"], "max_tokens": c["max_tokens_respuesta"], "messages": [{"role": "system", "content": SISTEMA.format(pasos=c["max_pasos"])}, {"role": "user", "content": consulta}],
                  "tools": [{"type": "function", "function": {"name": h["nombre"], "description": h["descripcion"], "parameters": h["esquema"]}} for h in tools]}
        enc = {"Authorization": "Bearer " + clave, "Content-Type": "application/json"}
    return url, cuerpo, enc


def _plan(c, j):
    """Traduce la respuesta del proveedor a pasos. Devuelve (pasos, tokens_entrada, tokens_salida)."""
    if c["proveedor"] == "anthropic":
        pasos = [{"herramienta": b["name"], "argumentos": b.get("input") or {}} for b in j["content"] if b.get("type") == "tool_use"]
        u = j.get("usage") or {}
        return pasos, int(u.get("input_tokens", 0)), int(u.get("output_tokens", 0))
    msg = j["choices"][0]["message"]
    pasos = [{"herramienta": t["function"]["name"], "argumentos": json.loads(t["function"]["arguments"] or "{}")} for t in (msg.get("tool_calls") or [])]
    u = j.get("usage") or {}
    return pasos, int(u.get("prompt_tokens", 0)), int(u.get("completion_tokens", 0))


def planificar(consulta, herramientas, ruta_config=None, ruta_uso=None, clave=None, ahora=None):
    """Devuelve (código HTTP, cuerpo). 200: {pasos, uso}; 400 entrada; 422 plan inválido; 429 presupuesto; 502 respuesta
    malformada; 503 proveedor no disponible o sin configurar; 504 tiempo agotado."""
    c = config(ruta_config)
    if not isinstance(consulta, str) or not consulta.strip() or len(consulta) > 2000:
        return 400, {"error": "la consulta es un texto de 1 a 2.000 caracteres"}
    if not isinstance(herramientas, list) or not herramientas or len(json.dumps(herramientas)) > 30000:
        return 400, {"error": "falta la lista de herramientas o es demasiado grande"}
    if c["proveedor"] == "ninguno":
        return 503, {"error": "sin proveedor de IA configurado: la página usa el modo sin IA"}
    clave = clave if clave is not None else os.environ.get("ECOARG_IA_CLAVE")
    if not clave:
        return 503, {"error": "falta la clave del proveedor (variable de entorno ECOARG_IA_CLAVE en esta computadora)"}
    u = uso(ruta_uso, ahora)
    if u["consultas_hoy"] >= c["max_consultas_dia"]:
        return 429, {"error": "presupuesto agotado: se alcanzó el máximo de consultas del día", "uso": u}
    if u["tokens_mes"] >= c["max_tokens_mes"]:
        return 429, {"error": "presupuesto agotado: se alcanzó el máximo de tokens del mes", "uso": u}
    url, cuerpo, enc = _pedido(c, consulta, herramientas, clave)
    reg = {"fecha": (ahora or dt.datetime.now()).isoformat(timespec="seconds"), "proveedor": c["proveedor"], "modelo": c["modelo"], "tokens_entrada": 0, "tokens_salida": 0, "estado": ""}
    try:
        req = urllib.request.Request(url, data=json.dumps(cuerpo).encode("utf-8"), headers=enc, method="POST")
        with urllib.request.urlopen(req, timeout=c["timeout_s"]) as r:
            j = json.loads(r.read(2_000_000).decode("utf-8"))
    except (TimeoutError,) as e:  # noqa: F841
        reg["estado"] = "tiempo agotado"; registrar(reg, ruta_uso)
        return 504, {"error": "el proveedor no respondió a tiempo"}
    except urllib.error.HTTPError as e:
        reg["estado"] = f"error {e.code}"; registrar(reg, ruta_uso)
        return 503, {"error": f"el proveedor respondió con error {e.code}"}
    except (urllib.error.URLError, ConnectionError, OSError) as e:
        if "timed out" in str(e):
            reg["estado"] = "tiempo agotado"; registrar(reg, ruta_uso)
            return 504, {"error": "el proveedor no respondió a tiempo"}
        reg["estado"] = "no disponible"; registrar(reg, ruta_uso)
        return 503, {"error": "el proveedor no está disponible: " + str(getattr(e, "reason", e))[:120]}
    except ValueError:
        reg["estado"] = "malformada"; registrar(reg, ruta_uso)
        return 502, {"error": "respuesta del proveedor malformada (no es JSON)"}
    try:
        pasos, te, ts = _plan(c, j)
    except (KeyError, IndexError, TypeError, ValueError, AttributeError):
        reg["estado"] = "malformada"; registrar(reg, ruta_uso)
        return 502, {"error": "respuesta del proveedor malformada (sin llamadas a herramientas reconocibles)"}
    reg.update(tokens_entrada=te, tokens_salida=ts, costo_estimado=round((te * c["precio_entrada_por_millon"] + ts * c["precio_salida_por_millon"]) / 1e6, 6))
    nombres = {h["nombre"] for h in herramientas}
    if not pasos:
        reg["estado"] = "sin plan"; registrar(reg, ruta_uso)
        return 502, {"error": "el proveedor no devolvió ninguna herramienta"}
    if len(pasos) > c["max_pasos"]:
        reg["estado"] = "demasiados pasos"; registrar(reg, ruta_uso)
        return 422, {"error": f"el plan tiene {len(pasos)} pasos y el máximo es {c['max_pasos']}"}
    if any(p["herramienta"] not in nombres or not isinstance(p["argumentos"], dict) for p in pasos):
        reg["estado"] = "herramienta no permitida"; registrar(reg, ruta_uso)
        return 422, {"error": "el plan usa una herramienta que no está en la lista permitida"}
    reg["estado"] = "ok"; registrar(reg, ruta_uso)
    return 200, {"pasos": pasos, "uso": {"tokens_entrada": te, "tokens_salida": ts, "costo_estimado": reg["costo_estimado"], "nota": "costo estimado con los precios configurados; no es una factura"}}
