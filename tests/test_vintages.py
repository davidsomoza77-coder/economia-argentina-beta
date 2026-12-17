"""Vintages (revisión 13, punto 139). Uso: python tests/test_vintages.py"""
import json, os, shutil, sys, tempfile
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, R)
import vintages as VT  # noqa: E402
OK, FAIL = [], []
def check(n, c, d=""):
    (OK if c else FAIL).append(n); print(("  ok    " if c else "  FALLA ") + n + ("" if c else f"  → {str(d)[:300]}"))

V = VT.vacio()
s1 = {"x": {"start": "2026-09", "f": "M", "v": [1.0, 2.0, None]}, "q": {"start": "2026-01", "f": "T", "v": [5.0, 6.0]}}
s2 = {"x": {"start": "2026-09", "f": "M", "v": [1.0, 2.5, 3.0]}, "q": {"start": "2026-01", "f": "T", "v": [5.0, 6.0, 7.0]}}
print(VT.agregar_release(V, "20261213T120000", s1), VT.agregar_release(V, "20261220T120000", s2))
a = VT.as_of(V, "x", "2026-10", "2026-12-15T00:00"); b = VT.as_of(V, "x", "2026-10", "2026-12-21T00:00")
check("dos vintages del mismo período con distinto valor: la fecha anterior devuelve el original y la posterior la revisión", a["valor"] == 2.0 and b["valor"] == 2.5 and a["revisiones_posteriores"] == 1, (a, b))
c = VT.as_of(V, "x", "2026-10", "2026-12-01T00:00")
check("una fecha anterior a la primera captura no se presenta como historia: responde sin evidencia", c["valor"] is None and "sin evidencia" in c["motivo"] and "primera_captura" in c, c)
check("sin fecha de publicación de la fuente, el rótulo es la captura como límite conservador", a["published_at"] is None and "límite conservador" in a["rotulo"], a)
check("un valor sin cambios no crea un vintage nuevo y un faltante no se registra", len(V["series"]["x"]["2026-09"]) == 1 and V["series"]["x"]["2026-11"][0][1] == "20261220T120000", V["series"]["x"])
check("series trimestrales usan el mes de inicio de cada trimestre", set(V["series"]["q"]) == {"2026-01", "2026-04", "2026-07"}, list(V["series"]["q"]))
check("volver a agregar un release no cambia nada", VT.agregar_release(V, "20261220T120000", s2) == (0, 0))
try:
    VT.agregar_release(V, "20261201T000000", s1); ok_ = False
except ValueError:
    ok_ = True
check("un release anterior al último registrado se rechaza: los vintages solo crecen hacia adelante", ok_)
check("verificación de un archivo coherente", VT.verificar(V) == [], VT.verificar(V))
W = json.loads(json.dumps(V)); W["series"]["x"]["2026-10"][1][3] = "2026-12-19T00:00:00"
check("una fecha de publicación inventada (sin evidencia de la fuente) se detecta", any("published_at" in e for e in VT.verificar(W)))
# integración con una raíz temporal: el actualizador llama a construir() después de publicar
d = tempfile.mkdtemp()
for rid, s in (("20261213T120000", s1), ("20261220T120000", s2)):
    os.makedirs(os.path.join(d, "releases", rid))
    open(os.path.join(d, "releases", rid, "data.js"), "w").write("window.ECO_DATA = " + json.dumps(s) + ";\n")
V1, t1 = VT.construir(d); V2, t2 = VT.construir(d)
check("construcción incremental desde releases/*/data.js (la segunda corrida no agrega nada)", t1[1] == 1 and t2 == [0, 0], (t1, t2))
shutil.rmtree(d)
check("156 · sin el archivo de vintages la consulta explica de dónde se obtiene, sin falla opaca", "registros operativos" in VT.as_of(VT.vacio(), "ipc", "2017-01", "2025-01-01")["motivo"])
if not VT.disponible():
    print("  OMITIDA las pruebas sobre el archivo real: " + VT.FALTA)
    print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron."); sys.exit(1 if FAIL else 0)
real = VT.cargar()
check("el archivo de vintages del proyecto es coherente y empieza en el primer release (sin vintages fabricados de 2017 a 2026)", VT.verificar(real) == [] and real["releases"][0] >= "20261213", (VT.verificar(real)[:3], real["releases"][:1]))
x = VT.as_of(real, "ipc", "2017-01", "2025-01-01T00:00")
check("consultar el IPC de 2017 al 1/1/2025 no devuelve el dato actual: no hay evidencia de esa fecha", x["valor"] is None, x)
print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
