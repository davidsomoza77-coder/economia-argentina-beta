"""Pruebas del actualizador de series con fuentes simuladas (no usan internet).

Cubren la revisión 05: períodos parciales y cobertura (53), empalmes (54), registro de revisiones (55), paginación, reintentos y
contratos de las fuentes (58), publicación por releases, interrupciones, candado y vuelta atrás (59), política de faltantes (60),
series nuevas del catálogo (61) y reconstrucción desde crudos. Uso: python tests/test_actualizar.py
"""
import hashlib, glob, importlib, json, os, re, shutil, sys, tempfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
OK, FAIL = [], []
AHORA = "2026-12-12T10:00:00"


def check(nombre, cond, detalle=""):
    (OK if cond else FAIL).append(nombre)
    print(("  ok    " if cond else "  FALLA ") + nombre + ("" if cond else f"  → {str(detalle)[:400]}"))


def restaurar_fixture(pub):
    shutil.copy(os.path.join(HERE, "data.js"), os.path.join(pub, "data.js"))
    # Las pruebas simulan una publicación de noviembre de 2026 a partir de octubre.
    # Fijar la ventana de la fixture, no la historia de producción: el avance real
    # de las series no puede alterar la semántica de las pruebas de fechas.
    fixture = os.path.join(pub, "data.js")
    with open(fixture, encoding="utf-8") as fh:
        texto = fh.read()
    def recortar(m):
        body = m.group(1)
        ini = re.search(r'start: "(\d{4})-(\d{2})"', body)
        n = (2026-int(ini[1]))*12 + 10-int(ini[2])+1
        return "ipcnuc: " + re.sub(r"\bv: (\[[^\]]*\])", lambda v: "v: "+json.dumps(json.loads(v[1])[:n],separators=(",",":")), body)
    texto, nsub = re.subn(r"\bipcnuc: (\{[^{}]*\})", recortar, texto)
    assert nsub == 1
    with open(fixture, "w", encoding="utf-8") as fh:
        fh.write(texto)



def entorno(cat_extra=None, cat_mod=None):
    d = tempfile.mkdtemp(prefix="ecoarg_act_")
    pub = os.path.join(d, "pub"); os.makedirs(pub)
    restaurar_fixture(pub)
    cat = json.load(open(os.path.join(HERE, "catalogo_series.json"), encoding="utf-8"))
    if cat_extra:
        cat["series"].update(cat_extra)
    if cat_mod:
        for k, v in cat_mod.items():
            cat["series"][k].update(v)
    json.dump(cat, open(os.path.join(d, "catalogo.json"), "w", encoding="utf-8"), ensure_ascii=False)
    os.environ.update(ECOARG_PUB=pub, ECOARG_BASE=d, ECOARG_CRUDOS=os.path.join(d, "crudos"), ECOARG_CATALOGO=os.path.join(d, "catalogo.json"),
                      ECOARG_SIN_ESPERA="1", ECOARG_AHORA=AHORA, ECOARG_HOY="2026-12-12")
    os.environ.pop("ECOARG_FALLA_EN", None)
    import datajs; importlib.reload(datajs)
    import actualizar_datos as ad; importlib.reload(ad)
    ad._SIM_ESTADO.clear()
    return d, pub, ad


def pubserie(ad, pub, clave):
    return ad.leer_publicado(clave, os.path.join(pub, "data.js"))[0]


def entrada(pub, clave):
    m = re.search(r"\n\s*" + re.escape(clave) + r": (\{[^{}]*\})", open(os.path.join(pub, "data.js"), encoding="utf-8").read())
    return m.group(1) if m else None


def meses(start, n):
    t0 = int(start[:4]) * 12 + int(start[5:7]) - 1
    return [f"{(t0 + k) // 12}-{(t0 + k) % 12 + 1:02d}-01" for k in range(n)]


def sim(d, nombre, pares):
    """pares: lista de (url, contenido o lista de contenidos). Contenido: bytes o 'HTTP 500' / 'TIMEOUT'."""
    dd = os.path.join(d, nombre); os.makedirs(dd, exist_ok=True); mapa = {}
    for i, (url, conts) in enumerate(pares):
        lista = conts if isinstance(conts, list) else [conts]
        nombres = []
        for j, c in enumerate(lista):
            n = f"r{i}_{j}"; open(os.path.join(dd, n), "wb").write(c if isinstance(c, bytes) else c.encode()); nombres.append(n)
        mapa[url] = nombres if isinstance(conts, list) else nombres[0]
    json.dump(mapa, open(os.path.join(dd, "mapa.json"), "w"))
    return dd


def dgob(ad, clave, valores, start, freq="month", unidad=None, pagina=None):
    """Respuestas de datos.gob.ar, paginadas como la API real (limit/start)."""
    cat = json.load(open(ad.CATALOGO, encoding="utf-8"))["series"][clave]
    src = cat["fuentes"][0]; escala = src.get("escala", 1)
    filas = [[f, None if v is None else v / escala] for f, v in zip(meses(start, len(valores)), valores)]
    lim = ad.LIMITE["datosgob"]; out = []; desde = start
    for off in range(0, max(len(filas), 1), lim):
        meta = [{"frequency": freq}, {"field": {"units": unidad or cat.get("unidad_fuente") or "x"}}]  # la fuente simulada informa la unidad que el catálogo espera
        out.append((ad.url_de(src, desde, off), json.dumps({"data": filas[off:off + lim], "count": len(filas) if pagina is None else pagina, "meta": meta}).encode()))
        if len(filas[off:off + lim]) < lim:
            break
    else:
        out.append((ad.url_de(src, desde, len(filas)), json.dumps({"data": [], "count": len(filas), "meta": []}).encode()))
    return out


def registro(d):
    return [json.loads(l) for l in open(os.path.join(d, "registro_actualizaciones.jsonl"), encoding="utf-8")]


def revisiones(d):
    p = os.path.join(d, "revisiones.jsonl")
    return [json.loads(l) for l in open(p, encoding="utf-8")] if os.path.exists(p) else []


print("53 · períodos parciales y cobertura")
d, pub, ad = entorno(cat_extra={"prueba": {"nombre": "Serie diaria de prueba", "f": "M", "tipo": "precio", "unidad": "$", "fuentes": [{"fuente": "bcra", "id": "999", "frecuencia_nativa": "D"}], "desde": "2026-10", "empalme": {"solapamiento_min": 3, "tolerancia": 0.01}}})
src = {"fuente": "bcra", "id": "999"}
oct_dias = [f"2026-10-{x:02d}" for x in range(1, 32) if __import__("datetime").date(2026, 10, x).weekday() < 5]
det = [{"fecha": f, "valor": 90.0} for f in oct_dias] + [{"fecha": "2026-11-03", "valor": 100.0}, {"fecha": "2026-11-30", "valor": 120.0}, {"fecha": "2026-12-01", "valor": 130.0}]
s1 = sim(d, "s53", [(ad.url_de(src, "2026-10"), json.dumps({"results": [{"idVariable": 999, "detalle": det}], "metadata": {"resultset": {"count": len(det)}}}))])
r = ad.correr(simular=s1, solo={"prueba"})
e = entrada(pub, "prueba"); ps = pubserie(ad, pub, "prueba")
check("diciembre (mes abierto al 12/12) queda como parcial y no como mes cerrado", 'pp: "2026-12"' in e and "pv: 130" in e, e)
check("noviembre con 2 de 21 días hábiles queda como faltante y no como promedio 110", ps["v"] == [90.0, None], ps)
check("el faltante por cobertura queda registrado con su motivo", "cobertura 2 de 21" in json.dumps(registro(d)[-1].get("faltantes")), registro(d)[-1])
check("la serie diaria se guarda en su frecuencia nativa", os.path.exists(os.path.join(pub, "nativas", "prueba.js")) and "2026-12-01" in open(os.path.join(pub, "nativas", "prueba.js")).read())
f = {"tipo": "precio", "f": "M", "cobertura_minima": 0.75}
nov = [f"2026-11-{x:02d}" for x in range(1, 31) if __import__("datetime").date(2026, 11, x).weekday() < 5]
per, parc, falt = ad.agregar([(x, 1.0) for x in nov[:-4]], f, {"frecuencia_nativa": "D"}, __import__("datetime").date(2026, 12, 12))
check("mes con 4 feriados (17 de 21 días) se acepta como cerrado", 24322 in per and not falt, (per, falt))
per, parc, falt = ad.agregar([(x, 1.0) for x in oct_dias + nov], {"tipo": "flujo", "f": "T"}, {"frecuencia_nativa": "D"}, __import__("datetime").date(2026, 12, 12))
check("trimestre abierto (octubre a diciembre al 12/12) queda como parcial", per == {} and 24323 in parc, (per, parc))
per, parc, falt = ad.agregar([("2026-07-01", 1.0), ("2026-08-01", 2.0)], {"tipo": "flujo", "f": "T"}, {"frecuencia_nativa": "M"}, __import__("datetime").date(2026, 12, 12))
check("trimestre cerrado con un mes sin publicar (publicación atrasada) queda como faltante", per == {} and falt, (per, falt))

print("54 · empalmes")
d, pub, ad = entorno()
pubv = pubserie(ad, pub, "tc"); cat = json.load(open(ad.CATALOGO, encoding="utf-8"))["series"]["tc"]
bsrc = {**cat["fuentes"][1]}
import datetime as _dt
r1 = dgob(ad, "tc", pubv["v"][:-2], pubv["start"])
detb = [{"fecha": f, "valor": 10000.0} for f in [_dt.date(2026, 11, x).isoformat() for x in range(1, 31) if _dt.date(2026, 11, x).weekday() < 5]]  # solo noviembre: sin solapamiento con la principal
s = sim(d, "s54a", r1 + [(ad.url_de(bsrc, pubv["start"]), json.dumps({"results": [{"idVariable": 5, "detalle": detb}]}))])
r = ad.correr(simular=s, solo={"tc"})
check("empalme sin períodos en común se rechaza (octubre 100, noviembre 10.000)", r["rechazadas"] == ["tc"] and "períodos en común" in registro(d)[-1]["motivo"] and pubserie(ad, pub, "tc") == pubv, registro(d)[-1])
import datetime as _dt
def dias(y, m):
    return [_dt.date(y, m, x).isoformat() for x in range(1, 32) if x <= __import__("calendar").monthrange(y, m)[1] and _dt.date(y, m, x).weekday() < 5]
detc = [{"fecha": f, "valor": pubv["v"][-5 + i]} for i, (y, m) in enumerate([(2026, 7), (2026, 8), (2026, 9), (2026, 10), (2026, 11)]) for f in dias(y, m)]
s = sim(d, "s54b", r1 + [(ad.url_de(bsrc, pubv["start"]), json.dumps({"results": [{"idVariable": 5, "detalle": detc}]}))])
r = ad.correr(simular=s, solo={"tc"})
meta = json.load(open(os.path.join(d, "releases", ad.release_actual(), "datos_meta.json"), encoding="utf-8"))["series"]["tc"]
check("empalme compatible con 3 meses en común se acepta y conserva el origen por tramo", (r["publicadas"] + r["sin_cambios"]) == ["tc"] and meta["origen"][-1]["fuente"] == "bcra:5" and meta["origen"][-1]["desde"] == "2026-10", meta.get("origen"))
detd = [dict(x, valor=x["valor"] * 1.03) for x in detc]
s = sim(d, "s54c", r1 + [(ad.url_de(bsrc, pubv["start"]), json.dumps({"results": [{"idVariable": 5, "detalle": detd}]}))])
r = ad.correr(simular=s, solo={"tc"})
q = [f for f in os.listdir(os.path.join(d, "cuarentena"))]
check("una diferencia sostenida de 3% en el tramo común se rechaza y queda en cuarentena", r["rechazadas"] == ["tc"] and any("tc" in f for f in q), q)

print("55 · revisiones")
d, pub, ad = entorno()
pv = pubserie(ad, pub, "ipcnuc"); v = list(pv["v"]); v[-5] = round(v[-5] + 0.001, 4)
s = sim(d, "s55", dgob(ad, "ipcnuc", v, pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"}); rv = revisiones(d)
check("un cambio mínimo (debajo de la tolerancia) se registra igual como revisión, sin alerta", r["publicadas"] == ["ipcnuc"] and len(rv) == 1 and rv[0]["periodo"] == "2026-06" and registro(d)[-1]["alertas"] == [], (rv, registro(d)[-1].get("alertas")))
r = ad.correr(simular=s, solo={"ipcnuc"})
check("volver a correr con los mismos datos no registra cambios (idempotencia)", r["sin_cambios"] == ["ipcnuc"] and len(revisiones(d)) == 1, (r, len(revisiones(d))))
v2 = [x * 1.3 for x in v]
s = sim(d, "s55b", dgob(ad, "ipcnuc", v2, pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"})
qf = [f for f in os.listdir(os.path.join(d, "cuarentena")) if "ipcnuc" in f]
ev = json.load(open(os.path.join(d, "cuarentena", qf[-1]), encoding="utf-8")) if qf else {}
check("una revisión masiva se bloquea y deja su evidencia completa en cuarentena", r["rechazadas"] == ["ipcnuc"] and len(ev.get("cambios", [])) == len(v), len(ev.get("cambios", [])))

print("58 · paginación, reintentos y contratos")
d, pub, ad = entorno(); ad.LIMITE["datosgob"] = 40
pv = pubserie(ad, pub, "ipcnuc")
pages = dgob(ad, "ipcnuc", pv["v"] + [2.0], pv["start"])
s = sim(d, "s58a", pages)
r = ad.correr(simular=s, solo={"ipcnuc"})
check(f"paginación: {len(pages)} páginas de 40 se juntan sin perder ni duplicar observaciones", r["publicadas"] == ["ipcnuc"] and len(pubserie(ad, pub, "ipcnuc")["v"]) == len(pv["v"]) + 1 and len(pages) >= 3, (r, len(pages)))
d, pub, ad = entorno()
pages = dgob(ad, "ipcnuc", pv["v"] + [2.0], pv["start"])
s = sim(d, "s58b", [(pages[0][0], ["HTTP 429", "HTTP 503", pages[0][1]])])
r = ad.correr(simular=s, solo={"ipcnuc"})
_man = os.path.join(ad.PUB, "manifiesto_datos.js")
_m = json.loads(open(_man, encoding="utf-8").read().split("=", 1)[1].rstrip().rstrip(";")) if os.path.exists(_man) else {}
check("al desplegar un release se actualiza la identidad de los datos (manifiesto_datos.js) con la huella del data.js publicado", (_m.get("archivos") or {}).get("data.js") == hashlib.sha256(open(os.path.join(ad.PUB, "data.js"), "rb").read()).hexdigest(), _m.get("archivos"))
check("429 y 503 se reintentan con espera y la tercera respuesta se usa", r["publicadas"] == ["ipcnuc"] and registro(d)[-1]["consultas"][0]["intentos"] == 3, registro(d)[-1].get("consultas"))
s = sim(d, "s58c", [(pages[0][0], "HTTP 500")])
r = ad.correr(simular=s, solo={"ipcnuc"})
check("500 persistente: falla registrada, queda la versión anterior y hay alerta", r["fallidas"] == ["ipcnuc"] and "500" in registro(d)[-1]["detalle"] and json.load(open(os.path.join(d, "alertas.json")))["alertas"], registro(d)[-1])
trunc = dgob(ad, "ipcnuc", pv["v"][:50], pv["start"], pagina=len(pv["v"]))
s = sim(d, "s58d", trunc)
r = ad.correr(simular=s, solo={"ipcnuc"})
check("respuesta truncada (declara más observaciones de las que llegan) se rechaza", r["fallidas"] == ["ipcnuc"] and "truncada" in registro(d)[-1]["detalle"], registro(d)[-1])
_c = json.load(open(ad.CATALOGO, encoding="utf-8"))["series"]["ipcnuc"]; _src = _c["fuentes"][0]; _esc = _src.get("escala", 1)
_fil = [[f, v / _esc] for f, v in zip(meses(pv["start"], len(pv["v"])), pv["v"])]
def _resp(filas, fin):
    return [(ad.url_de(_src, pv["start"], 0), json.dumps({"data": filas, "count": len(_fil), "meta": [{"frequency": "month", "end_date": fin}, {"field": {"units": _c.get("unidad_fuente") or "x"}}]}).encode())]
r = ad.correr(simular=sim(d, "s58d2", _resp(_fil[2:], _fil[-1][0])), solo={"ipcnuc"})
check("datos.gob.ar: si faltan solo períodos iniciales (contados por la API pero sin dato) y llegó el último declarado, no es truncamiento", "truncada" not in (registro(d)[-1].get("detalle") or ""), registro(d)[-1])
r = ad.correr(simular=sim(d, "s58d3", _resp(_fil[2:-1], _fil[-1][0])), solo={"ipcnuc"})
check("datos.gob.ar: si además falta el final declarado, sigue siendo truncamiento", r["fallidas"] == ["ipcnuc"] and "truncada" in registro(d)[-1]["detalle"], registro(d)[-1])
s = sim(d, "s58e", [(pages[0][0], json.dumps({"datos": []}))])
r = ad.correr(simular=s, solo={"ipcnuc"})
check("cambio de esquema se detecta", r["fallidas"] == ["ipcnuc"] and "esquema" in registro(d)[-1]["detalle"], registro(d)[-1])
s = sim(d, "s58f", dgob(ad, "ipcnuc", pv["v"], pv["start"], freq="quarter"))
r = ad.correr(simular=s, solo={"ipcnuc"})
check("frecuencia informada por la fuente distinta de la del catálogo se rechaza", r["fallidas"] == ["ipcnuc"] and "frecuencia" in registro(d)[-1]["detalle"], registro(d)[-1])
d, pub, ad = entorno(cat_mod={"ipcnuc": {"unidad_fuente": "Tasa"}})
s = sim(d, "s58g", dgob(ad, "ipcnuc", pv["v"], pv["start"], unidad="Índice"))
r = ad.correr(simular=s, solo={"ipcnuc"})
check("cambio de unidad informado por la fuente se rechaza", r["fallidas"] == ["ipcnuc"] and "unidad" in registro(d)[-1]["detalle"], registro(d)[-1])

print("66 · protección de observaciones históricas")
d, pub, ad = entorno()
pv = pubserie(ad, pub, "ipcnuc"); v = list(pv["v"]); k = len(v) - 6; antes = v[k]; v[k] = None
s = sim(d, "s66a", dgob(ad, "ipcnuc", v + [2.0], pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"}); ps = pubserie(ad, pub, "ipcnuc"); al = json.load(open(os.path.join(d, "alertas.json"), encoding="utf-8"))["alertas"]
check("un valor publicado que la fuente deja vacío se conserva y genera alerta", r["publicadas"] == ["ipcnuc"] and ps["v"][k] == antes and len(ps["v"]) == len(pv["v"]) + 1 and any("se conserva" in a["detalle"] for a in al), (ps["v"][k], antes, al))
rv = [x for x in revisiones(d) if x.get("decision")]
check("la propuesta, el motivo y la decisión quedan en el registro de revisiones", rv and rv[-1]["ahora"] is None and rv[-1]["decision"] == "retenido" and "sin justificación" in rv[-1]["motivo"], rv[-1:] if rv else revisiones(d))
per = ad.lab(ad.mi(pv["start"]) + k)
d, pub, ad = entorno(cat_mod={"ipcnuc": {"retiros": {per: {"motivo": "el INDEC retiró el dato por error de carga", "evidencia": "https://www.indec.gob.ar/ejemplo"}}}})
s = sim(d, "s66b", dgob(ad, "ipcnuc", v + [2.0], pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"}); ps = pubserie(ad, pub, "ipcnuc"); rv = [x for x in revisiones(d) if x.get("decision")]
check("un retiro oficial declarado publica el faltante con su evidencia", r["publicadas"] == ["ipcnuc"] and ps["v"][k] is None and rv and rv[-1]["decision"] == "retiro oficial" and "indec.gob.ar" in rv[-1]["evidencia"], (ps["v"][k], rv[-1:]))
d, pub, ad = entorno()
v3 = list(pv["v"]); 
for j in range(len(v3) - 12, len(v3) - 9): v3[j] = None
s = sim(d, "s66c", dgob(ad, "ipcnuc", v3 + [2.0], pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"}); ps = pubserie(ad, pub, "ipcnuc")
check("un bloque de 3 meses vacíos también se conserva", ps["v"][len(v3) - 12:len(v3) - 9] == pv["v"][len(v3) - 12:len(v3) - 9], ps["v"][len(v3) - 13:len(v3) - 8])
v4 = list(pv["v"])
for j in range(0, len(v4), 2): v4[j] = None
s = sim(d, "s66d", dgob(ad, "ipcnuc", v4 + [2.0], pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"})
check("una respuesta con la mitad de la historia vacía se rechaza entera y va a cuarentena", r["rechazadas"] == ["ipcnuc"] and pubserie(ad, pub, "ipcnuc")["v"][:len(pv["v"])] == pv["v"], r)
pages = dgob(ad, "ipcnuc", v + [2.0], pv["start"])
s = sim(d, "s66e", [(pages[0][0], ["HTTP 503", pages[0][1]])] + pages[1:])
r = ad.correr(simular=s, solo={"ipcnuc"})
check("tras un reintento la historia sigue protegida", pubserie(ad, pub, "ipcnuc")["v"][k] == antes, pubserie(ad, pub, "ipcnuc")["v"][k])

d, pub, ad = entorno(cat_mod={"ipcnuc": {"manual_desde": "2026-09"}})
pv = pubserie(ad, pub, "ipcnuc"); v = list(pv["v"][:-2])
s = sim(d, "s66f", dgob(ad, "ipcnuc", v, pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"}); ps = pubserie(ad, pub, "ipcnuc")
check("una fuente que dejó de publicarse conserva el tramo cargado a mano que el catálogo declara", (r["publicadas"] + r["sin_cambios"]) == ["ipcnuc"] and ps["v"] == pv["v"] and registro(d)[-1]["tramo_manual"]["hasta"] == ad.lab(ad.mi(pv["start"]) + len(pv["v"]) - 1), (r, registro(d)[-1].get("tramo_manual")))
d, pub, ad = entorno()
s = sim(d, "s66g", dgob(ad, "ipcnuc", v, pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"})
check("sin esa declaración, la serie más corta se sigue rechazando", r["rechazadas"] == ["ipcnuc"], r)

d, pub, ad = entorno()
pv = pubserie(ad, pub, "ipcnuc")
s = sim(d, "s66h", dgob(ad, "ipcnuc", pv["v"] + [2.0, 2.1, 2.2, 2.3], pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"}); ps = pubserie(ad, pub, "ipcnuc")
check("el mes en curso y los posteriores no se publican como cerrados y quedan registrados", len(ps["v"]) == len(pv["v"]) + 1 and registro(d)[-1]["futuros_omitidos"] == ["2026-12", "2027-01", "2027-02"], (len(ps["v"]) - len(pv["v"]), registro(d)[-1].get("futuros_omitidos")))

print("76 · auditoría histórica independiente antes de publicar")
d, pub, ad = entorno()
pv = pubserie(ad, pub, "ipcnuc"); antes_js = open(os.path.join(pub, "data.js"), encoding="utf-8").read()
_agregar = ad.agregar
def _con_error(pares, cat, src, corte):  # error inyectado en la normalización: mayo de 2019 queda 1% más alto
    out, parc, falt = _agregar(pares, cat, src, corte)
    t19 = ad.mi("2019-05")
    if t19 in out: out[t19] *= 1.01
    return out, parc, falt
ad.agregar = _con_error
s = sim(d, "s76", dgob(ad, "ipcnuc", pv["v"] + [2.0], pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"}); ad.agregar = _agregar
cq = glob.glob(os.path.join(d, "cuarentena", "*_auditoria_historica.json"))
inf = json.load(open(cq[0], encoding="utf-8")) if cq else {}
dif = (inf.get("detalle", {}).get("ipcnuc", {}).get("diferencias") or [{}])[0]
check("un error inyectado en 2019 bloquea el release, no se publica nada y la evidencia va a cuarentena", r.get("bloqueado") == ["ipcnuc"] and open(os.path.join(pub, "data.js"), encoding="utf-8").read() == antes_js and dif.get("periodo") == "2019-05", (r, dif))
check("el registro deja constancia del bloqueo", registro(d)[-1]["resultado"] == "release bloqueado por la auditoría histórica", registro(d)[-1].get("resultado"))
s = sim(d, "s76b", dgob(ad, "ipcnuc", pv["v"] + [2.0], pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"}); ah = json.load(open(os.path.join(d, "releases", r["release"], "auditoria_historica.json"), encoding="utf-8"))
check("sin el error, la auditoría compara toda la historia y el release se publica con su informe", r["publicadas"] == ["ipcnuc"] and not ah["bloqueantes"] and ah["detalle"]["ipcnuc"]["clases"].get("coincide", 0) >= len([x for x in pv["v"] if x is not None]), ah["detalle"].get("ipcnuc"))


print("86 · completitud: omisiones, huecos, fuente sin crudos y excepciones")
import auditar_historia as AH
d, pub, ad = entorno()
pv = pubserie(ad, pub, "ipcnuc")
s = sim(d, "s86", dgob(ad, "ipcnuc", pv["v"] + [2.0], pv["start"]))
r = ad.correr(simular=s, solo={"ipcnuc"}); rid = r["release"]
dj = os.path.join(pub, "data.js"); txt = open(dj, encoding="utf-8").read()
def con_data(nuevo):
    p2 = os.path.join(d, "data_mod.js"); open(p2, "w", encoding="utf-8").write(nuevo); return p2
ent = entrada(pub, "ipcnuc"); vals = re.search(r"\bv: \[([^\]]*)\]", ent).group(1).split(",")
fin_omitido = txt.replace(ent, ent.replace("v: [" + ",".join(vals) + "]", "v: [" + ",".join(vals[:-1]) + "]"))
ah = lambda js, **kw: AH.auditar(ad.CRUDOS, js, rid, ["ipcnuc"], ahora=ad.dt.datetime.fromisoformat(AHORA), catalogo=ad.CATALOGO, **kw)
a1 = ah(con_data(fin_omitido))
check("un período que la fuente ya tiene y no se publicó al final bloquea la certificación", a1["bloqueantes"] == ["ipcnuc"] and a1["detalle"]["ipcnuc"]["clases"].get("omitido al final") == 1 and a1["detalle"]["ipcnuc"]["denominadores"]["omitidos"] == 1, a1["detalle"]["ipcnuc"].get("denominadores"))
v2 = list(vals); v2[len(v2) // 2] = "null"
a2 = ah(con_data(txt.replace(ent, ent.replace("v: [" + ",".join(vals) + "]", "v: [" + ",".join(v2) + "]"))))
check("un hueco interior sin justificación bloquea", a2["bloqueantes"] == ["ipcnuc"] and a2["detalle"]["ipcnuc"]["clases"].get("hueco interior") == 1, a2["detalle"]["ipcnuc"].get("clases"))
a3 = AH.auditar(ad.CRUDOS, dj, rid, ["ipcnuc", "ipcreg"], ahora=ad.dt.datetime.fromisoformat(AHORA), catalogo=ad.CATALOGO)
check("una serie procesada sin crudos que la respalden bloquea", "ipcreg" in a3["bloqueantes"] and a3["detalle"]["ipcreg"]["certificada"] is False, a3["detalle"].get("ipcreg"))
a4 = ah(dj, fallidas=["ipcreg"])
check("una fuente fallida deja la serie degradada y sin certificar, sin bloquear las demás", a4["degradadas"] == ["ipcreg"] and a4["certificadas"] == ["ipcnuc"] and not a4["bloqueantes"] and a4["denominadores"]["sin_explicar"] == 0, (a4["degradadas"], a4["certificadas"], a4["bloqueantes"]))
ult = ad.lab(ad.mi(pv["start"]) + len(pv["v"]))
cat2 = json.load(open(ad.CATALOGO, encoding="utf-8")); cat2["series"]["ipcnuc"]["excepciones_completitud"] = {ult: "el INDEC anunció una revisión de ese mes; se publica cuando la confirme"}
cp = os.path.join(d, "cat_exc.json"); json.dump(cat2, open(cp, "w", encoding="utf-8"), ensure_ascii=False)
a5 = AH.auditar(ad.CRUDOS, con_data(fin_omitido), rid, ["ipcnuc"], ahora=ad.dt.datetime.fromisoformat(AHORA), catalogo=cp)
check("una excepción declarada no bloquea y queda trazada con su motivo y la corrida", not a5["bloqueantes"] and a5["detalle"]["ipcnuc"]["excepciones"] and a5["detalle"]["ipcnuc"]["excepciones"][0]["corrida"] == rid, a5["detalle"]["ipcnuc"].get("excepciones"))

print("90 · universo esperado: series ausentes, nuevas, retiradas y catálogo vacío")
from functools import reduce
# la serie desaparece de data.js: su clave se renombra a otra que no está en el catálogo (el archivo sigue siendo JS válido)
sin = lambda texto, *claves: con_data(reduce(lambda t, k: re.sub(r"(\n\s*)" + k + r": \{", r"\1zz_borrada_" + k + ": {", t, count=1), claves, texto))
AHO = ad.dt.datetime.fromisoformat(AHORA)
b1 = AH.auditar(ad.CRUDOS, sin(txt, "ipcnuc"), rid, ["ipcnuc"], ahora=AHO, catalogo=ad.CATALOGO)
u = b1["universo"]
check("con ipcnuc ausente: 1 esperada, 0 certificadas y bloqueo explícito con la lista de ausentes", u["esperadas"] == 1 and u["certificadas"] == 0 and u["listas"]["ausentes"] == ["ipcnuc"] and "ipcnuc" in b1["bloqueantes"] and u["reconcilia"], u)
b2 = AH.auditar(ad.CRUDOS, dj, rid, ["ipcnuc", "serie_que_no_existe"], ahora=AHO, catalogo=ad.CATALOGO)
check("una clave que no está en el catálogo bloquea y se informa aparte", b2["universo"]["listas"]["fuera_del_catalogo"] == ["serie_que_no_existe"] and "serie_que_no_existe" in b2["bloqueantes"] and b2["universo"]["certificadas"] == 1, b2["universo"])
b3 = AH.auditar(ad.CRUDOS, sin(txt, "ipcnuc", "ipcreg"), rid, None, ahora=AHO, catalogo=ad.CATALOGO, plan=["ipcnuc", "ipcreg"])
check("varias ausencias en el plan de la corrida: todas bloquean y se listan", b3["universo"]["listas"]["ausentes"] == ["ipcnuc", "ipcreg"] and {"ipcnuc", "ipcreg"} <= set(b3["bloqueantes"]) and b3["universo"]["origen"] == "plan de la corrida", b3["universo"])
b4 = AH.auditar(ad.CRUDOS, dj, rid, None, ahora=AHO, catalogo=ad.CATALOGO, plan=["ipcnuc", "ipcreg"], fallidas=["ipcreg"])
check("una fuente fallida con su última versión válida queda degradada, no bloquea y el universo reconcilia", b4["universo"]["degradadas"] == 1 and b4["universo"]["certificadas"] == 1 and not b4["bloqueantes"] and b4["universo"]["reconcilia"], b4["universo"])
b5 = AH.auditar(ad.CRUDOS, sin(txt, "ipcreg"), rid, None, ahora=AHO, catalogo=ad.CATALOGO, plan=["ipcnuc", "ipcreg"], fallidas=["ipcreg"])
check("una fuente fallida sin versión previa publicada es una ausencia y bloquea", b5["universo"]["listas"]["ausentes"] == ["ipcreg"] and "ipcreg" in b5["bloqueantes"], b5["universo"])
cat3 = json.load(open(ad.CATALOGO, encoding="utf-8")); cat3["series"]["ipcreg"]["retirada"] = {"fecha": "2026-12-14", "motivo": "prueba de retiro autorizado", "autorizo": "David"}
cr = os.path.join(d, "cat_ret.json"); json.dump(cat3, open(cr, "w", encoding="utf-8"), ensure_ascii=False)
b6 = AH.auditar(ad.CRUDOS, sin(txt, "ipcreg"), rid, None, ahora=AHO, catalogo=cr, plan=["ipcnuc", "ipcreg"])
check("un retiro autorizado en el catálogo sale del universo esperado, queda listado y no bloquea", "ipcreg" in b6["universo"]["retiradas"] and b6["universo"]["esperadas"] == 1 and not b6["bloqueantes"], b6["universo"])
cv = os.path.join(d, "cat_vacio.json"); json.dump({"series": {}}, open(cv, "w", encoding="utf-8"))
b7 = AH.auditar(ad.CRUDOS, dj, rid, None, ahora=AHO, catalogo=cv)
check("con el catálogo vacío no hay universo y se bloquea", "universo" in b7["bloqueantes"] and b7["universo"]["esperadas"] == 0 and not b7["universo"]["reconcilia"], b7["universo"])

print("59 · releases, interrupciones y vuelta atrás")
d, pub, ad = entorno()
pv = pubserie(ad, pub, "ipcnuc"); antes = open(os.path.join(pub, "data.js"), "rb").read()
s = sim(d, "s59", dgob(ad, "ipcnuc", pv["v"] + [2.0], pv["start"]))
for etapa in ("publicacion", "puntero"):
    os.environ["ECOARG_FALLA_EN"] = etapa
    try:
        ad.correr(simular=s, solo={"ipcnuc"}); err = None
    except RuntimeError as e:
        err = str(e)
    os.environ.pop("ECOARG_FALLA_EN")
    check(f"interrupción en la etapa de {etapa}: la carpeta pública no cambia", err and open(os.path.join(pub, "data.js"), "rb").read() == antes and not os.path.exists(os.path.join(d, ".actualizar.lock")), err)
os.environ["ECOARG_FALLA_EN"] = "despliegue"
try:
    ad.correr(simular=s, solo={"ipcnuc"})
except RuntimeError:
    pass
os.environ.pop("ECOARG_FALLA_EN")
rid, dif = ad.verificar()
check("interrupción durante el despliegue se detecta al verificar", rid and dif, (rid, dif))
ad.desplegar(); rid, dif = ad.verificar()
check("volver a desplegar deja la carpeta pública igual al release", not dif and len(pubserie(ad, pub, "ipcnuc")["v"]) == len(pv["v"]) + 1, dif)
r2 = ad.release_actual()
os.environ["ECOARG_AHORA"] = "2026-12-13T10:00:00"
s2 = sim(d, "s59b", dgob(ad, "ipcnuc", pv["v"] + [2.0, 2.1], pv["start"]))
ad.correr(simular=s2, solo={"ipcnuc"})
check("un release nuevo apunta al anterior", json.load(open(os.path.join(d, "releases", ad.release_actual(), "release.json")))["previa"] == r2)
prev = ad.rollback()
check("la vuelta atrás recupera el release anterior en la carpeta pública", prev == r2 and len(pubserie(ad, pub, "ipcnuc")["v"]) == len(pv["v"]) + 1 and not ad.verificar()[1])
open(os.path.join(d, ".actualizar.lock"), "w").write("otra")
try:
    ad.correr(simular=s2, solo={"ipcnuc"}); bloqueo = False
except RuntimeError as e:
    bloqueo = "otra corrida" in str(e)
os.remove(os.path.join(d, ".actualizar.lock"))
check("dos corridas simultáneas no se pisan (candado)", bloqueo)
os.environ["ECOARG_AHORA"] = AHORA

print("60 · faltantes")
d, pub, ad = entorno()
pv = pubserie(ad, pub, "fed"); cat = json.load(open(ad.CATALOGO, encoding="utf-8"))["series"]["fed"]
url = ad.url_de({**cat["fuentes"][0]}, pv["start"])
fs_ = meses(pv["start"], len(pv["v"]) + 2); vals = pv["v"] + [None, 3.75]  # hueco en un período nuevo (el histórico lo protege el punto 66)
s = sim(d, "s60", [(url, "observation_date,FEDFUNDS\n" + "\n".join(f"{f},{'.' if x is None else x}" for f, x in zip(fs_, vals)))])
os.environ["ECOARG_AHORA"] = "2027-02-12T10:00:00"  # el hueco y el dato siguiente quedan antes del mes en curso
r = ad.correr(simular=s, solo={"fed"}); os.environ["ECOARG_AHORA"] = AHORA
check("un hueco queda como faltante (null) y no se imputa por defecto", pubserie(ad, pub, "fed")["v"][-2] is None and "ik:" not in entrada(pub, "fed"), entrada(pub, "fed")[-120:])
pu = pubserie(ad, pub, "uscpi"); cu = json.load(open(ad.CATALOGO, encoding="utf-8"))["series"]["uscpi"]
url = ad.url_de({**cu["fuentes"][0]}, pu["start"])
fs_ = meses(pu["start"], len(pu["v"]))
s = sim(d, "s60b", [(url, "observation_date,CPIAUCSL\n" + "\n".join(f"{f},{'.' if x is None else x}" for f, x in zip(fs_, pu["v"])))])
r = ad.correr(simular=s, solo={"uscpi"})
e = entrada(pub, "uscpi")
check("con imputación pedida en el catálogo, el faltante sigue siendo null y el valor imputado va aparte con su período", pubserie(ad, pub, "uscpi")["v"][106] is None and 'ik: ["2025-10"]' in e and "iv: [324.65" in e, e[-150:])

print("FRED · identidad de CSV y trazabilidad de una actualización fallida")
d, pub, ad = entorno()
fed, cpi = pubserie(ad, pub, "fed"), pubserie(ad, pub, "uscpi")
series = json.load(open(ad.CATALOGO, encoding="utf-8"))["series"]
url_fed = ad.url_de(series["fed"]["fuentes"][0], fed["start"])
url_cpi = ad.url_de(series["uscpi"]["fuentes"][0], cpi["start"])
csv_cpi = "DATE,CPIAUCSL\n" + "\n".join(
    f"{f},{'.' if v is None else v}" for f, v in zip(meses(cpi["start"], len(cpi["v"])), cpi["v"])
)
for i, (respuesta, estado, detalle) in enumerate([
    ("HTTP 403", 403, "403"),
    (csv_cpi, 200, "FEDFUNDS"),
    ("", 200, "sin contenido"),
]):
    os.environ["ECOARG_AHORA"] = f"2026-12-12T10:0{i}:00"
    simulacion = sim(d, f"fred_{i}", [(url_fed, respuesta), (url_cpi, csv_cpi)])
    resultado = ad.correr(simular=simulacion, solo={"fed", "uscpi"})
    ultimas = {fila["serie"]: fila for fila in registro(d)[-2:]}
    falla = ultimas["fed"]
    check(f"FRED {estado} ({detalle}): se registra el fallo con su consulta y se conserva FEDFUNDS",
          resultado["fallidas"] == ["fed"] and falla["resultado"].startswith("falla de la fuente")
          and detalle in falla["detalle"] and [q["estado_http"] for q in falla["consultas"]] == [estado]
          and pubserie(ad, pub, "fed") == fed, falla)
    check(f"FRED {estado} ({detalle}): CPIAUCSL sigue pasando el control independiente",
          ultimas["uscpi"]["resultado"] in ("publicada", "sin cambios") and not ad.verificar()[1], ultimas["uscpi"])

print("61 · series nuevas del catálogo")
_c = json.load(open(os.path.join(HERE, "catalogo_series.json"), encoding="utf-8"))["series"]["cer"]
d, pub, ad = entorno(cat_extra={"cernueva": dict(_c, nombre="CER de prueba (serie nueva)")})  # una serie que todavía no está en data.js
cc = json.load(open(ad.CATALOGO, encoding="utf-8"))["series"]["cernueva"]
det = [{"fecha": f, "valor": 800 + i} for i, f in enumerate(dias(2026, 9) + dias(2026, 10) + dias(2026, 11))]
s = sim(d, "s61", [(ad.url_de({**cc["fuentes"][0]}, "2016-01"), json.dumps({"results": [{"idVariable": 30, "detalle": det}]}))])
r = ad.correr(simular=s, solo={"cernueva"})
e = entrada(pub, "cernueva")
check("una serie nueva del catálogo se publica con su unidad, sin tocar código", r["publicadas"] == ["cernueva"] and e and 'u: "índice 2-2-2002=1"' in e and 'start: "2026-09"' in e, e)
catjs = open(os.path.join(pub, "catalogo.js"), encoding="utf-8").read()
check("el catálogo publicado trae la procedencia, el último período y la consulta", '"cernueva"' in catjs and '"ultimo_periodo": "2026-11"' in catjs and "bcra:30" in catjs)

print("Reconstrucción desde crudos")
d, pub, ad = entorno()
pv = pubserie(ad, pub, "ipcnuc")
s = sim(d, "srec", dgob(ad, "ipcnuc", pv["v"] + [2.1], pv["start"]))
ad.correr(simular=s, solo={"ipcnuc"}); nuevo = pubserie(ad, pub, "ipcnuc")
restaurar_fixture(pub)
os.environ["ECOARG_AHORA"] = "2026-12-12T11:00:00"
r = ad.correr(offline=True, solo={"ipcnuc"})
check("desde los crudos guardados se reconstruye la misma serie", pubserie(ad, pub, "ipcnuc") == nuevo, r)
cr = [f for f in os.listdir(os.path.join(d, "crudos", "datosgob", "ipcnuc")) if f.endswith(".json") and not f.endswith(".meta.json")][0]
open(os.path.join(d, "crudos", "datosgob", "ipcnuc", cr), "ab").write(b" ")
restaurar_fixture(pub)
os.environ["ECOARG_AHORA"] = "2026-12-12T12:00:00"
r = ad.correr(offline=True, solo={"ipcnuc"})
check("un crudo modificado se detecta por su huella y no se publica", r["fallidas"] == ["ipcnuc"] and pubserie(ad, pub, "ipcnuc") == pv, r)

print("Catálogo")
cat = json.load(open(os.path.join(HERE, "catalogo_series.json"), encoding="utf-8"))
claves = set(re.findall(r"\n\s*(\w+): \{", open(os.path.join(HERE, "data.js"), encoding="utf-8").read()))
check("toda serie de data.js está en el catálogo o declarada como manual", claves <= set(cat["series"]) | set(cat["manuales"]), claves - set(cat["series"]) - set(cat["manuales"]))
check("toda serie del catálogo declara tipo, unidad, categoría, licencia y política de faltantes", all(all(k in e for k in ("tipo", "unidad", "categoria", "licencia", "politica_na")) for e in cat["series"].values()), [k for k, e in cat["series"].items() if not all(x in e for x in ("tipo", "unidad", "categoria", "licencia", "politica_na"))])

print("111 · conector de cotizaciones del BCRA (estadísticas cambiarias)")
import actualizar_datos as ad2  # noqa: E402
pag = json.dumps({"status": 200, "metadata": {"resultset": {"count": 2, "offset": 0, "limit": 1000}}, "results": [
    {"fecha": "2026-11-05", "detalle": [{"codigoMoneda": "BRL", "tipoPase": 0.1822, "tipoCotizacion": 281.63}, {"codigoMoneda": "EUR", "tipoPase": 1.08, "tipoCotizacion": 1600.0}]},
    {"fecha": "2026-11-04", "detalle": [{"codigoMoneda": "BRL", "tipoPase": 0.1831, "tipoCotizacion": 283.07}]}]}).encode()
p1, t1, _ = ad2.leer_pagina({"fuente": "bcracamb", "id": "BRL#pase"}, pag); p2, _, _ = ad2.leer_pagina({"fuente": "bcracamb", "id": "BRL#cotizacion"}, pag)
check("cotizaciones del BCRA: toma la moneda pedida, el campo pedido (pase en dólares o cotización en pesos) y el total declarado", p1 == [("2026-11-05", 0.1822), ("2026-11-04", 0.1831)] and p2[0] == ("2026-11-05", 281.63) and t1 == 2, (p1, p2, t1))
try:
    ad2.leer_pagina({"fuente": "bcracamb", "id": "BRL#pase"}, json.dumps({"results": [{"fecha": "2026-11-05"}]}).encode()); esq = False
except ad2.FalloFuente as e:
    esq = "esquema" in str(e)
check("cotizaciones del BCRA: un cambio de esquema se detecta", esq)
pag2 = json.dumps({"metadata": {"resultset": {"count": 3}}, "results": [
    {"fecha": "2017-09-07", "detalle": [{"codigoMoneda": "EUR", "tipoPase": 1.2002}]},
    {"fecha": "2017-09-06", "detalle": [{"codigoMoneda": "EUR", "tipoPase": 1.1918}, {"codigoMoneda": "EUR", "tipoPase": 1.162}, {"codigoMoneda": "EUR", "tipoPase": 1.162}]},
    {"fecha": "2017-09-05", "detalle": [{"codigoMoneda": "EUR", "tipoPase": 1.1896}, {"codigoMoneda": "EUR", "tipoPase": 1.1896}]}]}).encode()
ad2.DESCARTES_BCRACAMB.clear(); p3, t3, m3 = ad2.leer_pagina({"fuente": "bcracamb", "id": "EUR#pase"}, pag2)
check("cotizaciones del BCRA: las filas repetidas cuentan para el total declarado (la API cuenta filas, no días)", m3.get("filas_repetidas") == 3 and len(p3) + m3["filas_repetidas"] == 6, m3)
check("cotizaciones del BCRA: un día con cotizaciones contradictorias se descarta y queda registrado; las repetidas iguales cuentan una vez",
      p3 == [("2017-09-07", 1.2002), ("2017-09-06", None), ("2017-09-05", 1.1896)] and ad2.descartes_unicos()[0]["fecha"] == "2017-09-06" and ad2.descartes_unicos()[0]["valores"] == [1.162, 1.1918], (p3, ad2.descartes_unicos()))
import auditar_historia as ah_  # noqa: E402
check("la auditoría histórica aplica la misma regla de descarte (el día contradictorio no entra al promedio)", "vs.pop() if len(vs) == 1 else None" in open(ah_.__file__, encoding="utf-8").read())

print("111 · períodos iniciales sin dato que datos.gob.ar cuenta pero no devuelve")
check("períodos entre la fecha pedida y la primera observación (trimestral y mensual)", ad2.periodos_iniciales("2016-01-01", "2016-04-01", "quarter") == 1 and ad2.periodos_iniciales("2015-10-01", "2016-04-01", "quarter") == 2 and ad2.periodos_iniciales("2016-01", "2016-03-01", "month") == 2)
u = ad2.url_de({"fuente": "bcracamb", "id": "EUR#pase"}, "2016-12", 1000)
check("cotizaciones del BCRA: la consulta pide la moneda, el rango y la página", "/Cotizaciones/EUR?" in u and "fechadesde=2016-12-01" in u and "offset=1000" in u, u)

print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
