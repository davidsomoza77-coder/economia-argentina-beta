"""Adaptador del proveedor de IA del asistente (revisión 13, punto 137). Usa un proveedor simulado en 127.0.0.1: nunca llama a
un servicio real. Casos: sin configurar, sin clave, proveedor caído, respuesta malformada, presupuesto agotado (día y mes),
tiempo agotado, plan con herramienta ajena, demasiados pasos, plan válido (Anthropic y compatible con OpenAI), registro de uso
sin el texto de la consulta, la clave no aparece en el HTML ni en el paquete, y el endpoint del servicio local."""
import datetime as dt, http.server, json, os, sys, tempfile, threading, time, urllib.error, urllib.request
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(R, "motor"))
import asistente  # noqa: E402

ok, fallos = 0, []
def T(n, f):
    global ok
    try:
        f(); ok += 1
    except Exception as e:  # noqa: BLE001
        fallos.append(f"{n}: {e!r}")

H = [{"nombre": "consultar_serie", "descripcion": "x", "esquema": {"type": "object"}}, {"nombre": "preguntar", "descripcion": "x", "esquema": {"type": "object"}}]
MODO = {"r": "ok"}
class Falso(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0)); cuerpo = json.loads(self.rfile.read(n))
        MODO["ultimo"] = {"cuerpo": cuerpo, "encabezados": dict(self.headers)}
        m = MODO["r"]
        if m == "lento": time.sleep(3)
        if m == "500": self.send_response(500); self.end_headers(); self.wfile.write(b"{}"); return
        if m == "basura": out = b"<html>no es json"
        elif m == "sinbloques": out = json.dumps({"content": "texto suelto"}).encode()
        elif m == "ajena": out = json.dumps({"content": [{"type": "tool_use", "name": "leer_archivo", "input": {"ruta": "/etc/passwd"}}], "usage": {"input_tokens": 10, "output_tokens": 5}}).encode()
        elif m == "muchos": out = json.dumps({"content": [{"type": "tool_use", "name": "preguntar", "input": {"pregunta": "x"}}] * 9, "usage": {"input_tokens": 10, "output_tokens": 5}}).encode()
        elif m == "openai": out = json.dumps({"choices": [{"message": {"tool_calls": [{"function": {"name": "consultar_serie", "arguments": json.dumps({"id": "infm"})}}]}}], "usage": {"prompt_tokens": 120, "completion_tokens": 30}}).encode()
        else: out = json.dumps({"content": [{"type": "text", "text": "plan"}, {"type": "tool_use", "name": "consultar_serie", "input": {"id": "emae"}}], "usage": {"input_tokens": 300, "output_tokens": 40}}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(out)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Falso); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_address[1]}"
tmp = tempfile.mkdtemp()
def conf(**k):
    c = {"proveedor": "anthropic", "modelo": "prueba", "url": URL + "/v1/messages", "max_consultas_dia": 5, "max_tokens_mes": 10000, "timeout_s": 2, "precio_entrada_por_millon": 3, "precio_salida_por_millon": 15}
    c.update(k); p = os.path.join(tmp, "c.json"); json.dump(c, open(p, "w")); return p
USO = os.path.join(tmp, "uso.jsonl")
def limpiar():
    if os.path.exists(USO): os.remove(USO)
CLAVE = "sk-prueba-SECRETA-123"

def sin_config():
    p = os.path.join(tmp, "nada.json")
    c, j = asistente.planificar("hola", H, p, USO, clave=CLAVE); assert c == 503 and "sin proveedor" in j["error"]
T("sin proveedor configurado → 503 y modo sin IA", sin_config)
def sin_clave():
    os.environ.pop("ECOARG_IA_CLAVE", None)
    c, j = asistente.planificar("hola", H, conf(), USO); assert c == 503 and "ECOARG_IA_CLAVE" in j["error"]
T("sin clave → 503", sin_clave)
def entrada():
    assert asistente.planificar("", H, conf(), USO, clave=CLAVE)[0] == 400
    assert asistente.planificar("x" * 2001, H, conf(), USO, clave=CLAVE)[0] == 400
    assert asistente.planificar("hola", [], conf(), USO, clave=CLAVE)[0] == 400
    assert asistente.planificar(123, H, conf(), USO, clave=CLAVE)[0] == 400
T("entrada inválida → 400", entrada)
def caido():
    limpiar(); c, j = asistente.planificar("hola", H, conf(url="http://127.0.0.1:9/v1/messages"), USO, clave=CLAVE); assert c == 503 and "no está disponible" in j["error"], j
T("proveedor caído → 503", caido)
def error500():
    limpiar()
    MODO["r"] = "500"; c, j = asistente.planificar("hola", H, conf(), USO, clave=CLAVE); assert c == 503 and "500" in j["error"]
T("proveedor con error → 503", error500)
def malformada():
    limpiar()
    for m in ("basura", "sinbloques"):
        MODO["r"] = m; c, j = asistente.planificar("hola", H, conf(), USO, clave=CLAVE); assert c == 502 and "malformada" in j["error"], (m, c, j)
T("respuesta malformada → 502", malformada)
def lento():
    limpiar()
    MODO["r"] = "lento"; t = time.time(); c, j = asistente.planificar("hola", H, conf(timeout_s=1), USO, clave=CLAVE); assert c == 504 and time.time() - t < 2.5, (c, j)
T("tiempo agotado → 504", lento)
def ajena():
    limpiar()
    MODO["r"] = "ajena"; c, j = asistente.planificar("hola", H, conf(), USO, clave=CLAVE); assert c == 422 and "permitida" in j["error"]
T("herramienta ajena → 422", ajena)
def muchos():
    limpiar()
    MODO["r"] = "muchos"; c, j = asistente.planificar("hola", H, conf(), USO, clave=CLAVE); assert c == 422 and "máximo" in j["error"]
T("demasiados pasos → 422", muchos)
def valido():
    limpiar(); MODO["r"] = "ok"
    c, j = asistente.planificar("¿cuánto creció la actividad? dato confidencial XYZ", H, conf(), USO, clave=CLAVE)
    assert c == 200 and j["pasos"] == [{"herramienta": "consultar_serie", "argumentos": {"id": "emae"}}], j
    assert abs(j["uso"]["costo_estimado"] - (300 * 3 + 40 * 15) / 1e6) < 1e-12, j
    e = {k.lower(): v for k, v in MODO["ultimo"]["encabezados"].items()}; assert e.get("x-api-key") == CLAVE
    assert MODO["ultimo"]["cuerpo"]["tools"][0]["name"] == "consultar_serie" and len(MODO["ultimo"]["cuerpo"]["messages"]) == 1  # solo la consulta: ningún dato ni resultado
    log = open(USO).read(); assert "XYZ" not in log and "confidencial" not in log and CLAVE not in log and '"tokens_entrada": 300' in log, log
T("plan válido (Anthropic), costo y registro de uso sin la consulta ni la clave", valido)
def openai():
    limpiar()
    MODO["r"] = "openai"; c, j = asistente.planificar("hola", H, conf(proveedor="openai", url=URL + "/v1"), USO, clave=CLAVE)
    assert c == 200 and j["pasos"][0]["argumentos"] == {"id": "infm"} and {k.lower(): v for k, v in MODO["ultimo"]["encabezados"].items()}.get("authorization") == "Bearer " + CLAVE
T("plan válido (compatible con OpenAI)", openai)
def presupuesto_dia():
    limpiar(); MODO["r"] = "ok"; p = conf(max_consultas_dia=2)
    assert asistente.planificar("a", H, p, USO, clave=CLAVE)[0] == 200 and asistente.planificar("b", H, p, USO, clave=CLAVE)[0] == 200
    c, j = asistente.planificar("c", H, p, USO, clave=CLAVE); assert c == 429 and "día" in j["error"]
    manana = dt.datetime.now() + dt.timedelta(days=1)
    if manana.month == dt.datetime.now().month: assert asistente.planificar("d", H, p, USO, clave=CLAVE, ahora=manana)[0] == 200
T("presupuesto diario agotado → 429", presupuesto_dia)
def presupuesto_mes():
    limpiar(); MODO["r"] = "ok"; p = conf(max_tokens_mes=300)
    r = asistente.planificar("a", H, p, USO, clave=CLAVE); assert r[0] == 200, r
    c, j = asistente.planificar("b", H, p, USO, clave=CLAVE); assert c == 429 and "mes" in j["error"], (c, j)
T("presupuesto mensual de tokens agotado → 429", presupuesto_mes)
def clave_fuera():
    for f in ("index.html", "asistente.js", "servicio.js", "app12.js"):
        ruta = os.path.join(R, f)
        if os.path.exists(ruta):
            s = open(ruta, encoding="utf-8").read(); assert "ECOARG_IA_CLAVE" not in s or f != "index.html"; assert "sk-" not in s and "x-api-key" not in s, f
    emp = open(os.path.join(R, "empaquetar.py"), encoding="utf-8").read(); assert "motor/asistente_uso.jsonl" in emp and "motor/asistente.json" in emp
T("la clave no está en la página y la configuración y el uso no entran al paquete", clave_fuera)
def endpoint():
    import servicio
    limpiar(); MODO["r"] = "ok"
    os.environ["ECOARG_IA_CLAVE"] = CLAVE
    S, httpd = servicio.arrancar(0, config_asistente=conf(), uso_asistente=USO, base_tmp=tmp)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        def post(cuerpo, tok=None):
            req = urllib.request.Request(f"http://127.0.0.1:{S.puerto}/v1/asistente/plan", data=cuerpo, headers={"Content-Type": "application/json", "Authorization": "Bearer " + (tok or S.token)}, method="POST")
            try:
                with urllib.request.urlopen(req, timeout=10) as r: return r.status, json.loads(r.read())
            except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
        c, j = post(json.dumps({"consulta": "hola", "herramientas": H}).encode()); assert c == 200 and j["pasos"], (c, j)
        assert post(b"no json")[0] == 400
        assert post(json.dumps([1, 2]).encode())[0] == 400
        assert post(json.dumps({"consulta": "hola", "herramientas": H}).encode(), tok="malo")[0] == 401
    finally:
        httpd.shutdown(); S.cerrar(); os.environ.pop("ECOARG_IA_CLAVE", None)
T("endpoint /v1/asistente/plan del servicio local (token obligatorio)", endpoint)
srv.shutdown()
for f in fallos: print("FALLA", f)
print(f"{ok} pasaron, {len(fallos)} fallaron")
sys.exit(1 if fallos else 0)
