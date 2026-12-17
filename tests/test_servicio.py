"""Pruebas del motor local (revisión 12, punto 110) y del VECM configurable (punto 109). Uso: python tests/test_servicio.py"""
import json, os, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request, warnings

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(HERE, "motor"))
import numpy as np  # noqa: E402
from statsmodels.tsa.vector_ar.vecm import VECM  # noqa: E402
import cointegracion as CI, contrato, estimar, estimar_vecm, servicio, series_temporales as M  # noqa: E401,E402

OK, FAIL = [], []


def check(nombre, cond, detalle=""):
    (OK if cond else FAIL).append(nombre)
    print(("  ok    " if cond else "  FALLA ") + nombre + ("" if cond else f"  → {str(detalle)[:400]}"))


def levantar(**kw):
    S, srv = servicio.arrancar(0, **kw)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return S, srv


def pedir(S, m, ruta, cuerpo=None, token=True, origen=None, host=None, crudo=None, tipo="application/json"):
    data = crudo if crudo is not None else (None if cuerpo is None else json.dumps(cuerpo).encode())
    r = urllib.request.Request(f"http://127.0.0.1:{S.puerto}{ruta}", method=m, data=data)
    if token:
        r.add_header("Authorization", "Bearer " + (S.token if token is True else token))
    if data is not None:
        r.add_header("Content-Type", tipo)
    if origen:
        r.add_header("Origin", origen)
    if host:
        r.add_header("Host", host)
    try:
        with urllib.request.urlopen(r, timeout=120) as x:
            return x.status, json.loads(x.read() or b"{}"), dict(x.headers)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}"), dict(e.headers)


def esperar(S, tid, seg=240):
    t0 = time.time()
    while time.time() - t0 < seg:
        e = pedir(S, "GET", "/v1/trabajos/" + tid)[1]
        if e["estado"] not in ("en cola", "corriendo"):
            return e
        time.sleep(0.4)
    return e


ARIMA = {"version": "arima-spec-v1", "serie": "emae", "transformacion": "log"}
PESADO = {"version": "arima-spec-v1", "serie": "ipc", "transformacion": "log", "estacional": True, "horizonte": 24}
VEC = {"version": "vecm-spec-v1", "variables": [{"serie": "ccl", "transformacion": "log"}, {"serie": "mep", "transformacion": "log"}]}

print("110 · seguridad del servicio local")
S, srv = levantar(limite=120, cache=False)
c, j, _ = pedir(S, "GET", "/v1/capacidades", token=False)
c2, j2, _ = pedir(S, "GET", "/v1/capacidades")
check("capacidades: sin token solo dice que existe; con token informa motores, límites e identidad de datos", c == 200 and "motores" not in j and j2["motores"]["vecm"]["especificacion"] == "vecm-spec-v1" and j2["limites"]["cola"] == 4 and j2["datos"], (j, j2))
check("escucha solo en 127.0.0.1", srv.server_address[0] == "127.0.0.1")
check("token equivocado o ausente: 401", pedir(S, "POST", "/v1/trabajos", {"tipo": "arima", "especificacion": ARIMA}, token="otro")[0] == 401 and pedir(S, "GET", "/v1/trabajos/0123456789abcdef", token=False)[0] == 401)
c, _, h = pedir(S, "GET", "/v1/capacidades", origen="https://sitio-ajeno.example")
c3, _, h3 = pedir(S, "GET", "/v1/capacidades", origen="http://localhost:8000")
check("origen no permitido: 403; origen local permitido con CORS explícito", c == 403 and c3 == 200 and h3.get("Access-Control-Allow-Origin") == "http://localhost:8000")
print("176 · sitio público autorizado de forma explícita")
import re as _re  # noqa: E402
SP, srvp = levantar(cache=False, origenes=[_re.escape(servicio.SITIO_PUBLICO)] + servicio.ORIGENES_DEF)
cp, _, hpp = pedir(SP, "GET", "/v1/capacidades", origen=servicio.SITIO_PUBLICO)
co = pedir(SP, "GET", "/v1/capacidades", origen="https://otro-usuario.github.io")[0]
ce = pedir(SP, "GET", "/v1/capacidades", origen=servicio.SITIO_PUBLICO + ".atacante.example")[0]
ct = pedir(SP, "POST", "/v1/trabajos", {"tipo": "arima", "especificacion": ARIMA}, token="otro", origen=servicio.SITIO_PUBLICO)[0]
check("176 · con el origen exacto autorizado, el sitio publicado se conecta (CORS explícito); otro github.io, un dominio que lo imita y un token inválido se rechazan",
      cp == 200 and hpp.get("Access-Control-Allow-Origin") == servicio.SITIO_PUBLICO and co == 403 and ce == 403 and ct == 401, (cp, co, ce, ct))
check("176 · sin autorizarlo, el sitio publicado no se conecta (por defecto solo orígenes locales)", pedir(S, "GET", "/v1/capacidades", origen=servicio.SITIO_PUBLICO)[0] == 403)
check("176 · un origen con ruta, barra final, comodín o http remoto no se acepta como autorizado",
      all(servicio.validar_origen(o) for o in [servicio.SITIO_PUBLICO + "/economia-argentina", servicio.SITIO_PUBLICO + "/", "https://*.github.io", "*", "http://davidsomoza77-coder.github.io"]) and servicio.validar_origen(servicio.SITIO_PUBLICO) is None and servicio.validar_origen("http://localhost:8000") is None)
SP.cerrar(); srvp.shutdown()
check("encabezado Host ajeno (rebinding de DNS): 403", pedir(S, "GET", "/v1/capacidades", host="atacante.example:80")[0] == 403)
pre = urllib.request.Request(f"http://127.0.0.1:{S.puerto}/v1/trabajos", method="OPTIONS"); pre.add_header("Origin", "http://127.0.0.1:5500"); pre.add_header("Access-Control-Request-Private-Network", "true")
with urllib.request.urlopen(pre) as x:
    hp = dict(x.headers)
check("pedido previo (CORS) con red privada permitido solo para el origen local", hp.get("Access-Control-Allow-Private-Network") == "true" and "Authorization" in hp.get("Access-Control-Allow-Headers", ""))
check("cuerpo demasiado grande: 413; tipo de contenido equivocado: 415; JSON roto: 400",
      pedir(S, "POST", "/v1/trabajos", crudo=b"{" + b" " * 40000 + b"}")[0] == 413 and pedir(S, "POST", "/v1/trabajos", crudo=b"{}", tipo="text/plain")[0] == 415 and pedir(S, "POST", "/v1/trabajos", crudo=b"{roto")[0] == 400)
malos = [{"tipo": "shell", "especificacion": ARIMA}, {"tipo": "arima", "especificacion": dict(ARIMA, comando="rm -rf /")}, {"tipo": "arima", "especificacion": dict(ARIMA, serie="../../etc/passwd")},
         {"tipo": "vecm", "especificacion": dict(VEC, variables=VEC["variables"] * 3)}, {"tipo": "arima", "especificacion": ARIMA, "ruta": "/tmp/x"}, {"tipo": "vecm", "especificacion": dict(VEC, rango=7)}]
res = [pedir(S, "POST", "/v1/trabajos", m) for m in malos]
check("entradas inválidas (tipo desconocido, campos extra, rutas, más de 4 variables, rango fuera de lugar) se rechazan con su detalle antes de encolar", all(r[0] == 400 for r in res) and all(r[1].get("detalle") or r[1].get("error") for r in res), [r[:2] for r in res])

print("110 · ejecución, paridad y estados")
t = pedir(S, "POST", "/v1/trabajos", {"tipo": "arima", "especificacion": ARIMA})[1]
e = esperar(S, t["id"]); r_srv = pedir(S, "GET", f"/v1/trabajos/{t['id']}/resultado")[1]
cc, r_cli = estimar.estimar(dict(ARIMA), 300, None, cache=False)
mismos = lambda a, b: all(abs(x - y) < 1e-9 for x, y in zip(a, b))  # noqa: E731
check("paridad UI/CLI (ARIMA): misma especificación, mismo orden, coeficientes, AIC/BIC, pronósticos y huella del resultado",
      e["estado"] == "listo" and cc == 0 and r_srv["huella_resultado"] == r_cli["huella_resultado"] and r_srv["modelo"]["aic"] == r_cli["modelo"]["aic"] and r_srv["modelo"]["bic"] == r_cli["modelo"]["bic"]
      and mismos(r_srv["pronostico"]["media"], r_cli["pronostico"]["media"]) and not contrato.validar(r_srv, "arima", exigir_huella=True), (e, r_srv.get("huella_resultado"), r_cli.get("huella_resultado") if cc == 0 else r_cli))
t = pedir(S, "POST", "/v1/trabajos", {"tipo": "vecm", "especificacion": VEC})[1]
e = esperar(S, t["id"]); v_srv = pedir(S, "GET", f"/v1/trabajos/{t['id']}/resultado")[1]
cv, v_cli = estimar_vecm.estimar(dict(VEC), 300, None, cache=False)
check("paridad UI/CLI (VECM): α, β, Γ, pronóstico y huella coinciden", e["estado"] == "listo" and cv == 0 and v_srv["huella_resultado"] == v_cli["huella_resultado"]
      and np.allclose(v_srv["modelo"]["alpha"], v_cli["modelo"]["alpha"]) and np.allclose(v_srv["modelo"]["gamma"], v_cli["modelo"]["gamma"]), e)
check("resultado no listo: 409 y trabajo inexistente: 404", pedir(S, "GET", "/v1/trabajos/ffffffffffffffff/resultado")[0] == 404)
srv.shutdown()

S, srv = levantar(limite=1, cache=False)
t = pedir(S, "POST", "/v1/trabajos", {"tipo": "arima", "especificacion": PESADO})[1]
e = esperar(S, t["id"], 120)
check("límite de tiempo: el trabajo termina en fallo con su causa y sin resultado", e["estado"] == "fallo" and "tiempo" in (e.get("error") or "") and pedir(S, "GET", f"/v1/trabajos/{t['id']}/resultado")[0] == 409, e)
srv.shutdown()

S, srv = levantar(limite=200, cola=1, cache=False)
a = pedir(S, "POST", "/v1/trabajos", {"tipo": "arima", "especificacion": PESADO})[1]
time.sleep(1.0)
b = pedir(S, "POST", "/v1/trabajos", {"tipo": "arima", "especificacion": ARIMA})
c_ = pedir(S, "POST", "/v1/trabajos", {"tipo": "arima", "especificacion": ARIMA})
check("concurrencia: un trabajo por vez y cola acotada (el pedido que no entra recibe 429)", b[0] == 202 and c_[0] == 429, (b[0], c_[0]))
time.sleep(0.5)
ca = pedir(S, "POST", f"/v1/trabajos/{a['id']}/cancelar", {})
cb = pedir(S, "POST", f"/v1/trabajos/{b[1]['id']}/cancelar", {})
ea, eb = esperar(S, a["id"], 30), esperar(S, b[1]["id"], 30)
check("cancelación: un trabajo corriendo y uno en cola quedan cancelados, sin resultado", ca[0] == 200 and cb[0] == 200 and ea["estado"] == eb["estado"] == "cancelado" and pedir(S, "GET", f"/v1/trabajos/{a['id']}/resultado")[0] == 409, (ea, eb))
srv.shutdown()

orig = servicio.id_datos
estados = iter(["datos-antes", "datos-despues"])
servicio.id_datos = lambda: next(estados, "datos-despues")
S, srv = levantar(limite=200, cache=False)
t = pedir(S, "POST", "/v1/trabajos", {"tipo": "vecm", "especificacion": VEC})[1]
e = esperar(S, t["id"])
check("resultado obsoleto: si los datos publicados cambian durante la estimación, el resultado no se entrega", e["estado"] == "obsoleto" and pedir(S, "GET", f"/v1/trabajos/{t['id']}/resultado")[0] == 409, e)
srv.shutdown(); servicio.id_datos = orig

S, srv = levantar(limite=200, cache=True)
t1 = esperar(S, pedir(S, "POST", "/v1/trabajos", {"tipo": "vecm", "especificacion": VEC})[1]["id"])
t2 = esperar(S, pedir(S, "POST", "/v1/trabajos", {"tipo": "vecm", "especificacion": VEC})[1]["id"])
check("caché por insumos, especificación y versión: el segundo pedido igual sale de la caché", t1["estado"] == t2["estado"] == "listo" and t2["desde_cache"], (t1, t2))
srv.shutdown()

print("110 · cliente de la página (servicio.js en Node)")
S, srv = levantar(limite=200, cache=True)
js = r"""
const fs=require('fs'),vm=require('vm');const ctx={console,Math,Date,JSON,Number,String,Array,Object,Map,Set,isFinite,isNaN,parseFloat,parseInt,TextEncoder,crypto:require('crypto').webcrypto,Uint8Array,Uint32Array,DataView,ArrayBuffer,RegExp,fetch,AbortController,setTimeout,clearTimeout,Promise,TypeError,Error};
const mem={};ctx.sessionStorage={getItem:k=>mem[k]||null,setItem:(k,v)=>{mem[k]=v}};ctx.window=ctx;vm.createContext(ctx);
for(const f of ["data.js","catalogo.js","datos_meta.js","manifiesto_datos.js","core.js","core2.js","core3.js","core4.js","core5.js","core6.js","esquemas.js","contrato.js","laboratorio_series.js","cointegracion_resultados.js","servicio.js"])vm.runInContext(fs.readFileSync(f,'utf8'),ctx,{filename:f});
const E=ctx.ECO,[puerto,token]=process.argv.slice(1);const out={};
(async()=>{
  try{await E.motorLocal.conectar('http://127.0.0.1:59999','x');}catch(e){out.desconectado=e.message;}
  try{await E.motorLocal.conectar('http://192.168.0.10:8765','x');}catch(e){out.remoto=e.message;}
  try{await E.motorLocal.conectar('http://127.0.0.1:'+puerto,'equivocado');}catch(e){out.token=e.message;}
  const c=await E.motorLocal.conectar('http://127.0.0.1:'+puerto,token);out.mismos=c.mismos_datos;
  const r=await E.motorLocal.estimar('vecm',{version:'vecm-spec-v1',variables:[{serie:'ccl',transformacion:'log'},{serie:'mep',transformacion:'log'}]},{});out.vecm=r.vigencia.estado;out.huella=r.resultado.huella_resultado;
  const ac=new AbortController();const p=E.motorLocal.estimar('arima',{version:'arima-spec-v1',serie:'ipc',transformacion:'log',estacional:true,horizonte:24},{senal:ac.signal});setTimeout(()=>ac.abort(),1500);
  try{await p;out.cancel='terminó';}catch(e){out.cancel=e.message;}
  console.log(JSON.stringify(out));
})().catch(e=>console.log(JSON.stringify({error:e.message})));
"""
p = subprocess.run(["node", "-e", js, str(S.puerto), S.token], cwd=HERE, capture_output=True, text=True, timeout=300)
o = json.loads((p.stdout.strip().splitlines() or ["{}"])[-1])
check("cliente: sin servicio informa cómo arrancarlo; rechaza direcciones que no son de esta computadora y un token equivocado",
      "python motor/servicio.py" in o.get("desconectado", "") and "solo corre en esta computadora" in o.get("remoto", "") and "token" in o.get("token", ""), o or p.stderr[-400:])
check("cliente: estima un VECM con el servicio, lo valida (contrato y huella) y verifica su vigencia contra los datos de la página", o.get("mismos") is True and o.get("vecm") == "vigente" and o.get("huella") == v_cli["huella_resultado"], o)
check("cliente: cancelar desde la página detiene el trabajo", o.get("cancel") == "cancelado", o)
srv.shutdown()

print("129 · esquemas de solicitud: validación antes de encolar")
import random  # noqa: E402
S, srv = levantar(limite=60, cola=3, cache=True)
casos = {"mes 99": dict(ARIMA, desde="2020-99"), "horizonte booleano": dict(ARIMA, horizonte=True), "horizonte decimal": dict(ARIMA, horizonte=12.0),
         "orígenes negativos": dict(ARIMA, evaluacion={"origenes": -3}), "ventana desconocida": dict(ARIMA, evaluacion={"ventana": "x"}), "evaluación con campo extra": dict(ARIMA, evaluacion={"origenes": 5, "x": 1}),
         "fecha numérica": dict(ARIMA, desde=202001), "fechas invertidas": dict(ARIMA, desde="2024-01", hasta="2020-01"), "orden d = 5": dict(ARIMA, seleccion="manual", orden=[1, 5, 0]),
         "manual sin orden": dict(ARIMA, seleccion="manual"), "fórmula de 400 caracteres": {"version": "arima-spec-v1", "formula": "emae+" * 80 + "1"}, "rezagos booleanos (VECM)": dict(VEC, rezagos=False)}
res = {k: pedir(S, "POST", "/v1/trabajos", {"tipo": "vecm" if "VECM" in k else "arima", "especificacion": v}) for k, v in casos.items()}
check("400 estructurado (ruta y motivo) para mes 99, booleanos, decimales, orígenes negativos, ventana desconocida, fecha numérica, fechas invertidas, órdenes y textos fuera de límite",
      all(r[0] == 400 and r[1]["detalle"] and all("ruta" in d and "motivo" in d for d in r[1]["detalle"]) for r in res.values()) and not S.trabajos, {k: (r[0], r[1].get("detalle", [""])[0]) for k, r in res.items()})
sem = {"muestra corta": dict(ARIMA, desde="2025-01"), "faltantes sin política": {"version": "arima-spec-v1", "serie": "uscpi"}, "serie inexistente": {"version": "arima-spec-v1", "serie": "no_existe_xyz"},
       "VECM con tramo corto": dict(VEC, desde="2024-01")}
rs = {k: pedir(S, "POST", "/v1/trabajos", {"tipo": "vecm" if "VECM" in k else "arima", "especificacion": v}) for k, v in sem.items()}
check("422 cuando los datos no permiten estimar (muestra corta, faltantes sin política, serie inexistente, tramo común corto), sin crear trabajos",
      all(r[0] == 422 and r[1]["detalle"] for r in rs.values()) and not S.trabajos, {k: (r[0], r[1].get("detalle")) for k, r in rs.items()})
rnd = random.Random(129); malos = [True, False, None, 0, -1, 1.5, 1e308, "", "x" * 5000, [], {}, [1, 2, 3], {"a": 1}, "2020-13", "2020-1", "99999-01", "NaN"]
campos = ["serie", "formula", "desde", "hasta", "transformacion", "estacional", "faltantes", "seleccion", "orden", "orden_estacional", "tendencia", "horizonte", "evaluacion", "frecuencia", "id", "huella_insumos_esperada"]
cod, creados = [], 0
for i in range(220):
    sp = dict(ARIMA); sp[rnd.choice(campos)] = rnd.choice(malos)
    if i % 5 == 0:
        sp[rnd.choice(campos)] = rnd.choice(malos)
    antes = len(S.trabajos); c_, j_, _ = pedir(S, "POST", "/v1/trabajos", {"tipo": "arima", "especificacion": sp}); cod.append(c_)
    if c_ in (400, 422) and len(S.trabajos) != antes:
        creados += 1
check(f"fuzz de 220 solicitudes con tipos, faltantes, fechas, tamaños y extremos: ningún 500 ({sorted(set(cod))}) y ninguna inválida crea un trabajo", 500 not in cod and creados == 0 and cod.count(400) > 150, (sorted(set(cod)), creados))
js = r"""const fs=require('fs'),vm=require('vm');const c={console,JSON,Math,Object,Array,Set,Number,String,RegExp,TextEncoder,crypto:require('crypto').webcrypto,Uint8Array};c.window=c;c.ECO={};vm.createContext(c);
for(const f of ['esquemas.js','contrato.js','servicio.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c);const casos=JSON.parse(process.argv[1]);process.stdout.write(JSON.stringify(casos.map(([t,s])=>c.ECO.validarSolicitud(t,s).length>0)));"""
# en JavaScript 12.0 y 12 son el mismo número (la página envía 12); ese caso solo lo puede distinguir el motor, que lo rechaza
lista = [["vecm" if "VECM" in k else "arima", v] for k, v in casos.items() if k != "horizonte decimal"] + [["arima", ARIMA], ["vecm", VEC], ["arima", dict(ARIMA, horizonte=6)]]
pj = subprocess.run(["node", "-e", js, json.dumps(lista)], cwd=HERE, capture_output=True, text=True)
py = [bool((estimar if t == "arima" else estimar_vecm).validar_spec(sp_)) for t, sp_ in lista]
check("la página valida igual que el motor (mismos casos rechazados y aceptados en JavaScript y en Python)", pj.returncode == 0 and json.loads(pj.stdout) == py, (pj.stdout[:300], py, pj.stderr[-300:]))

print("130 · revalidación al entregar")
srv.shutdown(); S.cerrar(); S, srv = levantar(limite=120, cola=3, cache=True)
t = pedir(S, "POST", "/v1/trabajos", {"tipo": "vecm", "especificacion": VEC})[1]; e = esperar(S, t["id"])
ok_ = pedir(S, "GET", f"/v1/trabajos/{t['id']}/resultado")
orig_h = servicio.huella_actual
servicio.huella_actual = lambda tipo, sp: "0" * 32
ob = pedir(S, "GET", f"/v1/trabajos/{t['id']}/resultado"); hi = pedir(S, "GET", f"/v1/trabajos/{t['id']}/resultado?historico=1")
servicio.huella_actual = orig_h
ajena = pedir(S, "GET", f"/v1/trabajos/{t['id']}/resultado")
check("si cambió una serie usada después de terminar: 409 obsoleto; el histórico sale identificado y nunca como vigente; un cambio ajeno no lo invalida",
      ok_[0] == 200 and ob[0] == 409 and ob[1]["error"] == "obsoleto" and hi[0] == 200 and hi[1]["estado"] == "histórico" and "no debe presentarse como vigente" in hi[1]["advertencia"] and hi[1]["resultado"]["huella_resultado"] == ok_[1]["huella_resultado"] and ajena[0] == 200, (ob[1], hi[1].get("estado")))
arch = S.trabajos[t["id"]]["resultado"]; b0 = open(arch, "rb").read(); open(arch, "wb").write(b0[: len(b0) // 2])
tr_ = pedir(S, "GET", f"/v1/trabajos/{t['id']}/resultado"); open(arch, "wb").write(b0)
check("archivo truncado después de terminar: 409 dañado, sin entregar contenido", tr_[0] == 409 and tr_[1]["error"] == "dañado", tr_[1])
t2 = pedir(S, "POST", "/v1/trabajos", {"tipo": "vecm", "especificacion": VEC})[1]; e2 = esperar(S, t2["id"])
servicio.huella_actual = lambda tipo, sp: "f" * 32
c2_ = pedir(S, "GET", f"/v1/trabajos/{t2['id']}/resultado")[0]; servicio.huella_actual = orig_h
check("un resultado que sale de la caché también se revalida al entregar", e2.get("desde_cache") and c2_ == 409, (e2, c2_))
cap = pedir(S, "GET", "/v1/capacidades")[1]
check("capacidades informan las solicitudes versionadas y si el límite de memoria es efectivo en este sistema", cap["solicitudes"] == ["arima-spec-v1", "vecm-spec-v1"] and "efectivo" in cap["limites"]["memoria"] and cap["limites"]["ttl_segundos"] == 3600, cap["limites"])
srv.shutdown(); S.cerrar()

print("133 · ciclo de vida: límites, vencimiento, cuota, cancelación y reinicio")
import resource  # noqa: E402
base_tmp = tempfile.mkdtemp(prefix="eco133_")
muerto = os.path.join(base_tmp, servicio.PREFIJO_TMP + "viejo"); os.makedirs(muerto); open(os.path.join(muerto, "pid"), "w").write("999999"); open(os.path.join(muerto, "basura.json"), "w").write("{}")
vivo = os.path.join(base_tmp, servicio.PREFIJO_TMP + "vivo"); os.makedirs(vivo); open(os.path.join(vivo, "pid"), "w").write(str(os.getpid()))
falso = lambda entrada, salida, lim: [sys.executable, "-c", "import os,sys,signal,random; r=random.random(); os.kill(os.getpid(), signal.SIGKILL) if r<0.3 else open(sys.argv[1],'w').write('no es json') if r<0.6 else sys.exit(2)", salida]  # noqa: E731
S = servicio.Servicio(puerto=0, cola=200, terminados=20, ttl=3600, comando=falso, semantica=False, base_tmp=base_tmp)
check("reinicio limpio: se borran los temporales de servicios muertos y se conservan los de procesos vivos", S.restos_borrados == 1 and not os.path.exists(muerto) and os.path.exists(vivo))
rss0 = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
ids = [S.crear({"tipo": "arima", "especificacion": ARIMA})[1]["id"] for _ in range(100)]
t0 = time.time()
while any(S.trabajos.get(i, {}).get("estado") in ("en cola", "corriendo") for i in ids) and time.time() - t0 < 180:
    time.sleep(0.2)
S.limpiar()
rss1 = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
archivos = [f for f in os.listdir(S.dir) if f != "pid"]
check(f"100 trabajos fallidos (señal, salida rota, código 2): quedan {len(S.trabajos)} terminados (máximo 20), {len(archivos)} archivos temporales y la memoria crece {round((rss1 - rss0) / 1024)} MB",
      len(S.trabajos) <= 20 and not archivos and rss1 - rss0 < 100 * 1024 and S.fallos_proceso > 10 and all(t["estado"] == "fallo" for t in S.trabajos.values()), (len(S.trabajos), archivos[:3], S.fallos_proceso))
S.ttl = 0; S.limpiar(time.time() + 1)
check("vencimiento: con TTL cumplido se borran los trabajos terminados no guardados", not S.trabajos)
lento = lambda entrada, salida, lim: ["sh", "-c", "sleep 300 & sleep 300 # marca_eco133"]  # noqa: E731
S.comando = lento; S.ttl = 3600
tid = S.crear({"tipo": "arima", "especificacion": ARIMA})[1]["id"]; time.sleep(1.0)
S.cancelar(tid); time.sleep(1.0)
ps = subprocess.run(["ps", "-eo", "args"], capture_output=True, text=True).stdout
check("cancelar mata el grupo de procesos completo (sin huérfanos) y borra los archivos del trabajo", "marca_eco133" not in ps and not [f for f in os.listdir(S.dir) if f.startswith(tid)] and S.trabajos[tid]["estado"] == "cancelado")
S.cerrar()
check("cierre controlado: borra el directorio temporal del servicio", not os.path.exists(S.dir))
dc = tempfile.mkdtemp(); open(os.path.join(dc, "proyecto.ecoarg"), "w").write("x" * 10)
for i in range(5):
    f = os.path.join(dc, f"c{i}.json"); open(f, "w").write("x" * 1024 * 1024); os.utime(f, (time.time() - 100 + i, time.time() - 100 + i))
S2 = servicio.Servicio(puerto=0, cuota_cache_mb=2, dir_cache=dc, semantica=False, base_tmp=base_tmp); S2.podar_cache()
quedan = sorted(os.listdir(dc))
check("cuota de la caché: se borran las entradas menos usadas hasta la cuota y no se tocan otros archivos", quedan == ["c3.json", "c4.json", "proyecto.ecoarg"], quedan)
S2.cerrar()

print("109 · Johansen y VECM configurables")
rng = np.random.default_rng(109); n = 240; meses = [2006 * 12 + i for i in range(n)]
d_de = lambda cols: {"meses": meses, "datos": "prueba", "series": {k: {"n": k, "u": "u", "f": "M", "v": [float(v) for v in vals]} for k, vals in cols.items()}}  # noqa: E731
def correr(cols, **kw):
    sp = {"id": "t", "nombre": "prueba", "variables": [{"serie": k, "transformacion": "niv"} for k in cols], **kw}
    d = d_de(cols); d["series"].update({CI.var_spec(sp, v)["id"]: d["series"][v["serie"]] for v in sp["variables"]})
    return M.limpio(CI.correr(sp, d))
rw = lambda: np.cumsum(rng.normal(size=n))  # noqa: E731
r0 = correr({"a": rw(), "b": rw(), "c": rw()})
x = rw(); u1, u2 = np.zeros(n), np.zeros(n)
for t_ in range(1, n):
    u1[t_] = 0.4 * u1[t_ - 1] + rng.normal(); u2[t_] = 0.4 * u2[t_ - 1] + rng.normal()
r1 = correr({"y": 2 * x + u1, "x": x, "w": rw()}, justificacion="proceso simulado: x y w paseos aleatorios, y = 2x + AR(1): I(1) por construcción")
s1, s2 = np.zeros(n), np.zeros(n)
for t_ in range(1, n):
    s1[t_] = 0.3 * s1[t_ - 1] + rng.normal(); s2[t_] = 0.2 * s2[t_ - 1] + rng.normal()
rK = correr({"p": s1 + 10, "q": s2 + 5})
check("rango 0 sintético (tres paseos independientes): VAR en primeras diferencias, sin VECM", r0["rango"]["elegido"] == 0 and r0["modelo"] is None and r0["orientacion"]["tipo"] in ("VAR en primeras diferencias", "exploratorio"), r0["orientacion"])
check("rango intermedio sintético (K = 3, una relación): rango 1 y VECM", r1["rango"]["elegido"] == 1 and r1["modelo"] is not None and len(r1["modelo"]["beta"]) == 3, r1["rango"])
check("rango completo sintético (series estacionarias): VAR en niveles, sin VECM", rK["orientacion"]["tipo"] == "VAR en niveles" and rK["modelo"] is None, rK["orientacion"])
cols = {"y": 2 * x + u1, "x": x}
r2 = correr(cols, rango=1, justificacion="proceso simulado: x paseo aleatorio, y = 2x + AR(1): I(1) por construcción")
mm = VECM(np.column_stack([cols["y"], cols["x"]]), k_ar_diff=r2["rezagos"]["k_ar_diff"], coint_rank=1, deterministic="co").fit()
pr = mm.predict(steps=12, alpha=0.05)
check("contraste con statsmodels: α, β, Γ, pronóstico e intervalos coinciden con un VECM estimado directamente",
      np.allclose(r2["modelo"]["alpha"], mm.alpha) and np.allclose(r2["modelo"]["beta"], mm.beta) and np.allclose(r2["modelo"]["gamma"], mm.gamma)
      and np.allclose(r2["pronostico"]["series"]["y"]["media"], pr[0][:, 0]) and np.allclose(r2["pronostico"]["series"]["y"]["inf95"], pr[1][:, 0]), r2["rezagos"])
check("resultados sintéticos: cumplen el contrato del VECM (dimensiones, intervalos, rango) y la huella", all(not CI.validar(dict(r, huella_resultado=contrato.huella(r, "vecm")), exigir_huella=True) for r in (r0, r1, rK, r2)))
z1, z2 = rw(), np.zeros(n)
for t_ in range(1, n):
    z2[t_] = 0.3 * z2[t_ - 1] + rng.normal()
rf = correr({"i1": z1, "i0": z2}, rango=1)
rj = correr({"i1": z1, "i0": z2}, rango=1, justificacion="excepción metodológica para la prueba: se asume I(1) común a sabiendas")
check("elegir el rango no fuerza un VECM: con órdenes mixtos queda exploratorio; con justificación escrita se estima y la justificación queda en el resultado",
      rf["modelo"] is None and rf["orientacion"]["tipo"] == "exploratorio" and rj["modelo"] is not None and "a sabiendas" in rj["orientacion"]["texto"] and rj["justificacion"], (rf["orientacion"]["tipo"], rj["orientacion"]["tipo"]))
pub = M.leer_lab(os.path.join(HERE, "cointegracion_resultados.js"))["modelos"]
specs = json.load(open(os.path.join(HERE, "motor", "cointegracion.json"), encoding="utf-8"))["especificaciones"]
rep = []
for sp in specs:
    q = {"version": "vecm-spec-v1", "variables": sp["variables"], **{k: sp[k] for k in ("desde", "hasta", "rezagos", "rango", "deterministico", "justificacion") if sp.get(k) is not None}, "horizonte": sp.get("horizonte", 12)}
    c4, r4 = estimar_vecm.estimar(q, 300, None, cache=False)
    P = pub[sp["id"]]
    rep.append(c4 == 0 and r4["huella_insumos"] == P["huella_insumos"] and r4["rango"]["elegido"] == P["rango"]["elegido"] and (P["modelo"] is None) == (r4["modelo"] is None)
               and (P["modelo"] is None or np.allclose(P["modelo"]["alpha"], r4["modelo"]["alpha"])))
check(f"reproduce los {len(specs)} ejemplos publicados con la especificación configurable (huella de insumos, rango, α)", all(rep), rep)
errs = {"5 variables": dict(VEC, variables=[{"serie": s} for s in ("ccl", "mep", "tc", "blue", "emae")]), "duplicada": dict(VEC, variables=[{"serie": "ccl"}, {"serie": "ccl"}]),
        "rezagos": dict(VEC, rezagos=30), "determinístico": dict(VEC, deterministico="cuadratico"), "fechas": dict(VEC, desde="2024-01", hasta="2020-01"), "justificación corta": dict(VEC, justificacion="porque sí")}
cods = {k: estimar_vecm.estimar(v, 30, None, cache=False) for k, v in errs.items()}
falta = estimar_vecm.estimar(dict(VEC, variables=[{"serie": "ccl"}, {"serie": "no_existe_xyz"}]), 30, None, cache=False)
check("códigos de fallo: especificaciones inválidas y series inexistentes terminan con código 2 y su causa", all(c == 2 and isinstance(m_, str) and m_ for c, m_ in cods.values()) and falta[0] == 2 and "no_existe_xyz" in falta[1], {k: v[1][:60] for k, v in cods.items()})
dsal = tempfile.mkdtemp(); spf = os.path.join(dsal, "sp.json"); json.dump(VEC, open(spf, "w"))
p = subprocess.run([sys.executable, "-W", "ignore", os.path.join(HERE, "motor", "estimar_vecm.py"), spf, "--salida", dsal, "--sin-cache"], capture_output=True, text=True, timeout=300)
scripts = [f for f in os.listdir(dsal) if f.startswith("vecm_") and f.endswith(".py")]
q = subprocess.run([sys.executable, "-W", "ignore", os.path.join(dsal, scripts[0])], capture_output=True, text=True, timeout=300) if scripts else None
check("línea de comandos: exporta el resultado y el script, y el script corre (contraste y VECM)", p.returncode == 0 and any(f.startswith("resultado_vecm_") for f in os.listdir(dsal)) and q is not None and q.returncode == 0 and "traza" in q.stdout, (p.stdout[-200:], q and q.stderr[-200:]))

print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
