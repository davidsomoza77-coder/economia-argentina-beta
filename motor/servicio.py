"""Servicio local del motor Python (revisiones 12 y 13, puntos 110, 129, 130 y 133). Permite estimar ARIMA/SARIMA y
Johansen/VECM desde la página sin correr comandos a mano. La línea de comandos (motor/estimar.py y motor/estimar_vecm.py)
sigue siendo la ruta reproducible: el servicio llama a las mismas funciones y devuelve el mismo contrato de resultado.

Uso: python motor/servicio.py [--puerto 8765] [--origen URL]... [--sitio-publico] [--cola 4] [--limite 300] [--memoria-mb 2048]
                              [--terminados 100] [--ttl 3600] [--cuota-cache-mb 200]

Seguridad:
  - escucha solo en 127.0.0.1 (no hay opción para exponerlo a la red; una API remota necesita autenticación, autorización,
    aislamiento y límites propios, revisión 13, punto 144);
  - cada pedido lleva el token local (Authorization: Bearer ...), que se genera al arrancar, se muestra en la consola y se
    guarda en motor/.servicio_token con permisos solo para el usuario; se compara en tiempo constante;
  - acepta solo orígenes permitidos (por defecto http://localhost y http://127.0.0.1 en cualquier puerto, y archivos locales)
    y solo el encabezado Host del propio servicio (protege contra el rebinding de DNS);
  - no recibe comandos, rutas ni código: solo solicitudes con esquema versionado (esquemas.json, sección solicitudes), que se
    validan antes de encolar: 400 si no cumplen el esquema, 422 si los datos no alcanzan (serie inexistente, muestra corta);
    las series se leen de los datos publicados en esta computadora, así que ningún CSV privado viaja.
Entrega (punto 130): al pedir un resultado se verifican de forma atómica el archivo (huella SHA-256 guardada al terminar), el
contrato y la vigencia de los insumos contra los datos actuales. Si cambió una serie usada responde 409; con ?historico=1
entrega el resultado viejo envuelto como histórico identificado, nunca como vigente.
Ciclo de vida (punto 133): cola acotada, un trabajo por vez en un proceso aparte (grupo propio, sin huérfanos) con límite de
tiempo y de memoria (RLIMIT_AS donde existe; si no, se informa y se limitan tiempo y tamaño), máximo de trabajos terminados,
vencimiento de resultados no guardados, cuota de la caché por uso más reciente, borrado al cancelar y limpieza al reiniciar.
Endpoints: GET /v1/capacidades · POST /v1/trabajos · POST /v1/asistente/plan · GET /v1/trabajos/<id> · POST /v1/trabajos/<id>/cancelar ·
           GET /v1/trabajos/<id>/resultado[?historico=1]
"""
import atexit, glob, hashlib, hmac, json, os, queue, re, secrets, shutil, signal, subprocess, sys, tempfile, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
VERSION = "1.1.0"
MAX_CUERPO = 32 * 1024
MAX_RESULTADO = 5 * 1024 * 1024
ORIGENES_DEF = [r"http://localhost(:\d+)?", r"http://127\.0\.0\.1(:\d+)?", r"null"]
SITIO_PUBLICO = "https://davidsomoza77-coder.github.io"  # Revisión 15 (176): origen exacto del sitio publicado (sin ruta)


def validar_origen(o):
    """Revisión 15 (176): un origen autorizado es exacto: esquema, host y puerto opcional, sin ruta, sin comodines. Solo https
    (o http://localhost / 127.0.0.1). Devuelve el texto del error o None."""
    if not isinstance(o, str) or not re.fullmatch(r"(https://[a-z0-9-]+(\.[a-z0-9-]+)+|http://(localhost|127\.0\.0\.1))(:\d{1,5})?", o):
        return f"«{o}» no es un origen exacto válido: usá solo esquema y dominio, por ejemplo {SITIO_PUBLICO} (sin ruta, sin barra final, sin comodines)"
    return None
PREFIJO_TMP = "ecoarg_servicio_"


def id_datos():
    """Identidad de los datos publicados en esta computadora (manifiesto_datos.js)."""
    try:
        t = open(os.path.join(ROOT, "manifiesto_datos.js"), encoding="utf-8").read()
        return json.loads(t.split("=", 1)[1].strip().rstrip(";"))["id"]
    except Exception:  # noqa: BLE001
        return None


def huella_actual(tipo, sp):
    """Huella de los insumos de una solicitud con los datos publicados ahora (la misma que calcula el motor)."""
    import series_temporales as M
    if tipo == "arima":
        q = {k: v for k, v in sp.items() if v not in (None, "")}
        q["id"] = q.get("id") or ("fx_" + hashlib.sha256(q["formula"].encode()).hexdigest()[:10] if q.get("formula") else q["serie"])
        d = M.exportar([q]); return d["huellas"].get(M.clave_spec(q))
    import cointegracion as CI, estimar_vecm  # noqa: E401
    q = estimar_vecm.normalizar(dict(sp))
    return estimar_vecm.huella_insumos(q, M.exportar([CI.var_spec(q, v) for v in q["variables"]]))


def _detalle(errores):
    out = []
    for e in errores:
        r, _, m = str(e).partition(": ")
        out.append({"ruta": r if m else "especificacion", "motivo": m or str(e)})
    return out


def validar_pedido(p, semantica=True):
    """Devuelve (código, detalle). 400: estructura o esquema; 422: los datos no permiten la estimación. 0: válido."""
    import estimar, estimar_vecm  # noqa: E401
    if not isinstance(p, dict) or set(p) - {"tipo", "especificacion"}:
        return 400, [{"ruta": "pedido", "motivo": "solo admite tipo y especificacion"}]
    if p.get("tipo") not in ("arima", "vecm"):
        return 400, [{"ruta": "tipo", "motivo": "arima o vecm"}]
    sp = p.get("especificacion")
    if not isinstance(sp, dict):
        return 400, [{"ruta": "especificacion", "motivo": "falta o no es un objeto"}]
    def prof(x, d=0):
        return d > 6 or any(prof(v, d + 1) for v in (x.values() if isinstance(x, dict) else x if isinstance(x, list) else []))
    if prof(sp):
        return 400, [{"ruta": "especificacion", "motivo": "anidada demasiado profundo"}]
    mod = estimar if p["tipo"] == "arima" else estimar_vecm
    err = mod.validar_spec(sp)
    if err:
        return 400, _detalle(err)
    if semantica:
        try:
            err = mod.validar_semantica(sp)
        except Exception as e:  # noqa: BLE001
            err = ["no se pudieron armar los insumos: " + str(e)[:200]]
        if err:
            return 422, _detalle(err)
    return 0, []


def memoria_efectiva():
    try:
        import resource  # noqa: F401
        return os.name == "posix" and hasattr(resource, "RLIMIT_AS")
    except Exception:  # noqa: BLE001
        return False


def limpiar_restos(base=None):
    """Al arrancar: borra los directorios temporales de servicios anteriores cuyo proceso ya no existe."""
    borrados = 0
    for d in glob.glob(os.path.join(base or tempfile.gettempdir(), PREFIJO_TMP + "*")):
        try:
            pid = int(open(os.path.join(d, "pid")).read())
            os.kill(pid, 0); continue  # el dueño sigue vivo
        except (OSError, ValueError, FileNotFoundError):
            shutil.rmtree(d, ignore_errors=True); borrados += 1
    return borrados


class Servicio:
    def __init__(self, puerto=8765, origenes=None, cola=4, limite=300, memoria_mb=2048, token=None, archivo_token=None, cache=True,
                 terminados=100, ttl=3600, cuota_cache_mb=200, dir_cache=None, comando=None, semantica=True, base_tmp=None, config_asistente=None, uso_asistente=None):
        self.config_asistente, self.uso_asistente = config_asistente, uso_asistente
        self.puerto, self.limite, self.memoria_mb, self.cache, self.semantica = puerto, limite, memoria_mb, cache, semantica
        self.terminados, self.ttl, self.cuota = terminados, ttl, cuota_cache_mb * 1024 * 1024
        self.dir_cache = dir_cache or os.path.join(HERE, "cache")
        self.comando = comando
        self.origenes = [re.compile("^" + o + "$") for o in (origenes or ORIGENES_DEF)]
        self.token = token or secrets.token_urlsafe(24)
        self.trabajos, self.lock = {}, threading.RLock()
        self.cola = queue.Queue(maxsize=cola)
        self.restos_borrados = limpiar_restos(base_tmp)
        self.dir = tempfile.mkdtemp(prefix=PREFIJO_TMP, dir=base_tmp)
        open(os.path.join(self.dir, "pid"), "w").write(str(os.getpid()))
        self.fallos_proceso = 0
        if archivo_token:
            fd = os.open(archivo_token, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w") as f:
                f.write(self.token)
        self.cerrado = False
        self.hilo = threading.Thread(target=self._trabajador, daemon=True); self.hilo.start()
        atexit.register(self.cerrar)

    # ---------- ejecución ----------
    def _trabajador(self):
        while True:
            tid = self.cola.get()
            if tid is None:
                return
            t = self.trabajos.get(tid)
            if not t or t["estado"] == "cancelado":
                continue
            try:
                self._correr(t)
            except Exception as e:  # noqa: BLE001  el hilo sigue atendiendo la cola aunque un trabajo falle de forma inesperada
                with self.lock:
                    t.update(estado="fallo", error="error interno del servicio: " + str(e)[:300])
            finally:
                self.limpiar()

    def _archivos(self, t):
        return os.path.join(self.dir, t["id"] + ".json"), os.path.join(self.dir, t["id"] + ".resultado.json")

    def _correr(self, t):
        entrada, salida = self._archivos(t)
        json.dump(t["pedido"], open(entrada, "w", encoding="utf-8"))
        cmd = self.comando(entrada, salida, self.limite) if self.comando else \
            [sys.executable, "-W", "ignore", os.path.join(HERE, "trabajo.py"), entrada, salida, str(self.limite)] + ([] if self.cache else ["--sin-cache"])
        lim = self.memoria_mb * 1024 * 1024
        def limites():
            try:
                import resource
                resource.setrlimit(resource.RLIMIT_AS, (lim, lim))
            except Exception:  # noqa: BLE001
                pass
        with self.lock:
            if t["estado"] == "cancelado":
                return
            t.update(estado="corriendo", inicio=time.time(), progreso="estimando con el motor Python")
            t["proceso"] = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                            preexec_fn=limites if os.name == "posix" else None, start_new_session=(os.name == "posix"))
        try:
            out, errt = t["proceso"].communicate(timeout=self.limite + 30)
            codigo = t["proceso"].returncode
        except subprocess.TimeoutExpired:
            self._matar(t["proceso"]); t["proceso"].communicate(); codigo, out, errt = 3, "", "se superó el límite de tiempo del servicio"
        with self.lock:
            t.pop("proceso", None); t["fin"] = time.time()
            if t["estado"] == "cancelado":
                self._borrar(t); return
            if codigo is not None and codigo < 0:
                self.fallos_proceso += 1
                t.update(estado="fallo", error=f"el proceso del motor terminó por la señal {-codigo}" + (" (posible falta de memoria)" if -codigo in (6, 9, 11) else ""), codigo=codigo); self._borrar(t); return
            if codigo != 0 or not os.path.exists(salida):
                t.update(estado="fallo", error=(out or errt or "el motor terminó con código " + str(codigo)).strip()[-600:], codigo=codigo); self._borrar(t); return
            if os.path.getsize(salida) > MAX_RESULTADO:
                t.update(estado="fallo", error="el resultado supera el tamaño máximo"); self._borrar(t); return
            b = open(salida, "rb").read()
            try:
                r = json.loads(b.decode("utf-8"))
            except Exception:  # noqa: BLE001
                t.update(estado="fallo", error="el motor escribió un resultado que no es JSON válido"); self._borrar(t); return
            mot = self._validar_resultado(t["pedido"]["tipo"], r)
            if mot:
                t.update(estado="fallo", error="el resultado no pasó la validación: " + "; ".join(mot[:4])); self._borrar(t); return
            if id_datos() != t["datos"]:
                t.update(estado="obsoleto", error="los datos publicados cambiaron mientras se estimaba: el resultado no corresponde a los datos actuales y no se entrega"); self._borrar(t); return
            t.update(estado="listo", resultado=salida, sha256=hashlib.sha256(b).hexdigest(), huella_insumos=r.get("huella_insumos"), huella_resultado=r.get("huella_resultado"),
                     version_motor=r.get("version_motor") or (r.get("versiones") or {}).get("statsmodels"), progreso="listo", desde_cache=bool(r.get("desde_cache")))

    @staticmethod
    def _matar(p):
        try:
            if os.name == "posix":
                os.killpg(p.pid, signal.SIGKILL)
            else:
                p.kill()
        except Exception:  # noqa: BLE001
            pass

    def _borrar(self, t):
        for f in self._archivos(t):
            try:
                os.remove(f)
            except FileNotFoundError:
                pass

    @staticmethod
    def _validar_resultado(tipo, r):
        import contrato
        return contrato.validar(r, "arima" if tipo == "arima" else "vecm", exigir_huella=True)

    # ---------- ciclo de vida (punto 133) ----------
    def limpiar(self, ahora=None):
        """Vence los resultados no guardados, recorta los trabajos terminados y aplica la cuota de la caché."""
        ahora = ahora or time.time()
        with self.lock:
            fin = sorted((t for t in self.trabajos.values() if t["estado"] not in ("en cola", "corriendo")), key=lambda t: t.get("fin") or t["creado"])
            vencidos = [t for t in fin if ahora - (t.get("fin") or t["creado"]) > self.ttl]
            sobran = fin[:max(0, len(fin) - self.terminados)]
            for t in {id(x): x for x in vencidos + sobran}.values():
                self._borrar(t); self.trabajos.pop(t["id"], None)
        self.podar_cache()

    def podar_cache(self):
        try:
            fs = [os.path.join(self.dir_cache, f) for f in os.listdir(self.dir_cache) if f.endswith(".json")]
        except FileNotFoundError:
            return 0
        fs.sort(key=lambda f: os.stat(f).st_mtime)
        total, borrados = sum(os.path.getsize(f) for f in fs), 0
        while fs and total > self.cuota:
            f = fs.pop(0); total -= os.path.getsize(f); os.remove(f); borrados += 1
        return borrados

    def cerrar(self):
        """Cierre controlado: termina los procesos en curso y borra los archivos temporales."""
        if self.cerrado:
            return
        self.cerrado = True
        with self.lock:
            for t in self.trabajos.values():
                if t.get("proceso"):
                    self._matar(t["proceso"])
                if t["estado"] in ("en cola", "corriendo"):
                    t["estado"] = "cancelado"
        try:
            self.cola.put_nowait(None)
        except queue.Full:
            pass
        shutil.rmtree(self.dir, ignore_errors=True)

    # ---------- API ----------
    def crear(self, pedido):
        codigo, det = validar_pedido(pedido, self.semantica)
        if codigo:
            return codigo, {"error": "especificación inválida" if codigo == 400 else "los datos no permiten esta estimación", "detalle": det[:8]}
        tid = uuid.uuid4().hex[:16]
        t = {"id": tid, "tipo": pedido["tipo"], "pedido": pedido, "estado": "en cola", "creado": time.time(), "datos": id_datos(), "progreso": "en cola"}
        with self.lock:
            if self.cola.full():
                return 429, {"error": "la cola está llena: esperá a que termine un trabajo"}
            self.trabajos[tid] = t
            self.cola.put_nowait(tid)
        return 202, {"id": tid, "estado": t["estado"]}

    def estado(self, tid):
        t = self.trabajos.get(tid)
        if not t:
            return 404, {"error": "no existe el trabajo (o venció y se borró)"}
        return 200, {k: t.get(k) for k in ("id", "tipo", "estado", "progreso", "error", "desde_cache", "datos", "huella_insumos", "huella_resultado")} | {"segundos": round((t.get("fin") or time.time()) - (t.get("inicio") or t["creado"]), 1)}

    def cancelar(self, tid):
        with self.lock:
            t = self.trabajos.get(tid)
            if not t:
                return 404, {"error": "no existe el trabajo"}
            if t["estado"] in ("listo", "fallo", "obsoleto", "cancelado"):
                return 409, {"error": "el trabajo ya terminó (" + t["estado"] + ")"}
            t["estado"] = "cancelado"; t["progreso"] = "cancelado"; t["fin"] = time.time()
            p = t.get("proceso")
            if p:
                self._matar(p)
            else:
                self._borrar(t)
        return 200, {"id": tid, "estado": "cancelado"}

    def resultado(self, tid, historico=False):
        """Revisión 13, punto 130: archivo, contrato y vigencia se verifican juntos en el momento de entregar."""
        with self.lock:
            t = self.trabajos.get(tid)
            if not t:
                return 404, {"error": "no existe el trabajo (o venció y se borró)"}
            if t["estado"] != "listo":
                return 409, {"error": "el trabajo no tiene un resultado entregable (" + t["estado"] + ")"}
            try:
                b = open(t["resultado"], "rb").read()
            except FileNotFoundError:
                return 409, {"error": "dañado", "motivo": "el archivo del resultado ya no existe"}
            if hashlib.sha256(b).hexdigest() != t["sha256"]:
                return 409, {"error": "dañado", "motivo": "el archivo del resultado cambió o está truncado desde que terminó la estimación"}
            try:
                r = json.loads(b.decode("utf-8"))
            except Exception:  # noqa: BLE001
                return 409, {"error": "dañado", "motivo": "el archivo del resultado no es JSON válido"}
            mot = self._validar_resultado(t["tipo"], r)
            if mot:
                return 409, {"error": "dañado", "motivo": "el resultado no cumple su contrato: " + mot[0]}
            try:
                h = huella_actual(t["tipo"], t["pedido"]["especificacion"])
            except Exception as e:  # noqa: BLE001
                h = None; err_h = str(e)[:200]
            if h != r.get("huella_insumos"):
                motivo = ("los insumos cambiaron desde la estimación (huella del resultado " + str(r.get("huella_insumos"))[:12] + ", actual " + str(h)[:12] + ")") if h else "no se pudo verificar la vigencia: " + err_h
                if historico:
                    return 200, {"estado": "histórico", "advertencia": "Resultado histórico: no corresponde a los datos actuales y no debe presentarse como vigente. " + motivo,
                                 "huella_insumos_resultado": r.get("huella_insumos"), "huella_insumos_actual": h, "datos_al_estimar": t["datos"], "resultado": r}
                return 409, {"error": "obsoleto", "motivo": motivo, "historico_disponible": True}
            return 200, r

    def capacidades(self, autenticado):
        base = {"servicio": "ECONOMÍA Argentina · motor local", "version": VERSION, "requiere_token": True}
        if not autenticado:
            return base
        import series_temporales as M, cointegracion as CI, contrato  # noqa: E401
        mem = memoria_efectiva()
        return base | {"motores": {"arima": {"especificacion": "arima-spec-v1", "version_motor": M.MOTOR_VERSION}, "vecm": {"especificacion": "vecm-spec-v1", "version": CI.VERSION}},
                       "solicitudes": sorted(k for k in contrato.ESQ["solicitudes"] if not k.startswith("_")),
                       "limites": {"cola": self.cola.maxsize, "segundos": self.limite, "cuerpo_bytes": MAX_CUERPO, "resultado_bytes": MAX_RESULTADO, "terminados": self.terminados, "ttl_segundos": self.ttl,
                                   "cuota_cache_mb": round(self.cuota / 1048576), "memoria": {"mb": self.memoria_mb, "efectivo": mem,
                                   "metodo": "RLIMIT_AS por proceso" if mem else "no disponible en este sistema: se limitan el tiempo, la cola y el tamaño del resultado"}},
                       "fallos_de_proceso": self.fallos_proceso, "datos": id_datos()}


def manejador(S):
    class H(BaseHTTPRequestHandler):
        server_version = "ecoarg-motor/" + VERSION
        sys_version = ""

        def log_message(self, *a):
            pass

        def _origen_ok(self):
            o = self.headers.get("Origin")
            return o is None or any(p.match(o) for p in S.origenes)

        def _host_ok(self):
            return self.headers.get("Host") in (f"127.0.0.1:{S.puerto}", f"localhost:{S.puerto}")

        def _auth(self):
            a = self.headers.get("Authorization", "")
            return a.startswith("Bearer ") and hmac.compare_digest(a[7:].encode(), S.token.encode())

        def _responder(self, codigo, cuerpo):
            b = json.dumps(cuerpo, ensure_ascii=False).encode("utf-8")
            self.send_response(codigo)
            o = self.headers.get("Origin")
            if o and self._origen_ok():
                self.send_header("Access-Control-Allow-Origin", o); self.send_header("Vary", "Origin")
            self.send_header("Content-Type", "application/json; charset=utf-8"); self.send_header("Content-Length", str(len(b)))
            self.send_header("Cache-Control", "no-store"); self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers(); self.wfile.write(b)

        def _control(self, auth=True):
            if not self._host_ok():
                self._responder(403, {"error": "host no permitido"}); return False
            if not self._origen_ok():
                self._responder(403, {"error": "origen no permitido"}); return False
            if auth and not self._auth():
                self._responder(401, {"error": "falta el token local o no coincide"}); return False
            return True

        def _seguro(self, f):
            try:
                f()
            except Exception as e:  # noqa: BLE001  ningún pedido devuelve un 500 sin causa
                self._responder(500, {"error": "error interno del servicio", "motivo": str(e)[:200]})

        def do_OPTIONS(self):
            if not self._host_ok() or not self._origen_ok():
                self._responder(403, {"error": "origen no permitido"}); return
            self.send_response(204)
            o = self.headers.get("Origin")
            if o:
                self.send_header("Access-Control-Allow-Origin", o); self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS"); self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true"); self.send_header("Access-Control-Max-Age", "600"); self.end_headers()

        def do_GET(self):
            self._seguro(self._get)

        def _get(self):
            if self.path == "/v1/capacidades":
                if self._control(auth=False):
                    self._responder(200, S.capacidades(self._auth()))
                return
            if not self._control():
                return
            m = re.fullmatch(r"/v1/trabajos/([0-9a-f]{16})(/resultado(\?historico=1)?)?", self.path)
            if not m:
                self._responder(404, {"error": "ruta desconocida"}); return
            self._responder(*(S.resultado(m.group(1), bool(m.group(3))) if m.group(2) else S.estado(m.group(1))))

        def do_POST(self):
            self._seguro(self._post)

        def _post(self):
            if not self._control():
                return
            try:
                n = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                self._responder(400, {"error": "Content-Length inválido"}); return
            if n > MAX_CUERPO:
                self._responder(413, {"error": "el pedido supera el tamaño máximo"}); return
            cuerpo = self.rfile.read(n) if n else b""
            m = re.fullmatch(r"/v1/trabajos/([0-9a-f]{16})/cancelar", self.path)
            if m:
                self._responder(*S.cancelar(m.group(1))); return
            if self.path == "/v1/asistente/plan":  # revisión 13, punto 137: el proveedor de IA solo planifica; la clave y el presupuesto quedan acá
                try:
                    p = json.loads(cuerpo.decode("utf-8"))
                except Exception:  # noqa: BLE001
                    self._responder(400, {"error": "el pedido no es JSON válido"}); return
                import asistente
                p = p if isinstance(p, dict) else {}
                self._responder(*asistente.planificar(p.get("consulta"), p.get("herramientas"), S.config_asistente, S.uso_asistente)); return
            if self.path != "/v1/trabajos":
                self._responder(404, {"error": "ruta desconocida"}); return
            if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                self._responder(415, {"error": "se espera application/json"}); return
            try:
                p = json.loads(cuerpo.decode("utf-8"))
            except Exception:  # noqa: BLE001
                self._responder(400, {"error": "el pedido no es JSON válido"}); return
            self._responder(*S.crear(p))
    return H


def arrancar(puerto=8765, **kw):
    S = Servicio(puerto=puerto, **kw)
    srv = ThreadingHTTPServer(("127.0.0.1", puerto), manejador(S))
    S.puerto = srv.server_address[1]
    return S, srv


def main():
    a = sys.argv[1:]
    op = lambda k, d=None: a[a.index(k) + 1] if k in a else d  # noqa: E731
    if "--host" in a or "--ayuda" in a:
        print(__doc__); return 2
    pedidos = [a[i + 1] for i, x in enumerate(a) if x == "--origen"] + ([SITIO_PUBLICO] if "--sitio-publico" in a else [])
    for o in pedidos:
        e = validar_origen(o)
        if e:
            print("No arranca: " + e); return 2
    origenes = [re.escape(o) for o in pedidos] or None
    if origenes:
        print("Orígenes autorizados además de los locales: " + ", ".join(pedidos))
        origenes += ORIGENES_DEF
    S, srv = arrancar(int(op("--puerto", 8765)), origenes=origenes, cola=int(op("--cola", 4)), limite=int(op("--limite", 300)), memoria_mb=int(op("--memoria-mb", 2048)),
                      terminados=int(op("--terminados", 100)), ttl=int(op("--ttl", 3600)), cuota_cache_mb=int(op("--cuota-cache-mb", 200)),
                      archivo_token=os.path.join(HERE, ".servicio_token"))
    def salir(*_):
        S.cerrar(); srv.shutdown()
    for s_ in (signal.SIGINT, signal.SIGTERM):
        try:
            signal.signal(s_, lambda *x: threading.Thread(target=salir).start())
        except Exception:  # noqa: BLE001
            pass
    print(f"Motor local de ECONOMÍA Argentina en http://127.0.0.1:{S.puerto} (solo esta computadora).\nToken local: {S.token}\n"
          f"(también en motor/.servicio_token). Pegalo en la página, en «Motor local». Ctrl+C para detenerlo."
          + ("" if memoria_efectiva() else "\nAviso: este sistema no permite limitar la memoria por proceso; se limitan el tiempo, la cola y el tamaño del resultado."), flush=True)
    srv.serve_forever()
    S.cerrar()
    return 0


if __name__ == "__main__":
    sys.exit(main())
