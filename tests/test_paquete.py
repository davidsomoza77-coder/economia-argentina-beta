"""Pruebas del paquete y del manifiesto (revisión 06, punto 67). Uso: python tests/test_paquete.py

Arma el paquete en una carpeta temporal a partir de una copia del proyecto y comprueba que:
- el ZIP recién armado no tiene divergencias con su manifiesto;
- cambiar un byte de cualquier archivo lo invalida;
- un archivo agregado sin declarar lo invalida;
- un archivo declarado que falta lo invalida;
- el manifiesto declara todos los archivos requeridos, incluidos los flujos de GitHub y las dependencias.
"""
import json, os, shutil, subprocess, sys, tempfile, zipfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OK, FAIL = [], []


def check(nombre, cond, detalle=""):
    (OK if cond else FAIL).append(nombre)
    print(("  ok    " if cond else "  FALLA ") + nombre + ("" if cond else f"  → {str(detalle)[:400]}"))


tmp = tempfile.mkdtemp(prefix="ecoarg_paq_")
copia = os.path.join(tmp, "ecoarg")
shutil.copytree(HERE, copia, ignore=shutil.ignore_patterns("__pycache__", "staging", "eph_raw", "*.zip"))
zipp = os.path.join(tmp, "paquete.zip")
r = subprocess.run([sys.executable, os.path.join(copia, "empaquetar.py"), zipp], cwd=copia, capture_output=True, text=True)
check("el paquete se arma y se verifica sin divergencias", r.returncode == 0 and "sin divergencias" in r.stdout, r.stdout + r.stderr)
sys.path.insert(0, copia)
import empaquetar  # noqa: E402

check("verificar el ZIP recién armado no encuentra problemas", empaquetar.verificar(zipp) == [], empaquetar.verificar(zipp)[:5])
m = json.loads(zipfile.ZipFile(zipp).read("ecoarg/manifiesto.json"))
dec = m["paquete"]["archivos"]
check("el manifiesto declara los flujos de GitHub, las dependencias y los archivos requeridos", all(x in dec for x in empaquetar.REQUERIDOS) and "requirements.txt" in dec, [x for x in empaquetar.REQUERIDOS if x not in dec])
check("el manifiesto vincula el paquete con la identidad de los datos", m["paquete"]["id_datos"] and len(m["paquete"]["id"]) == 20, m["paquete"].get("id_datos"))


def alterado(nombre, fn):
    out = os.path.join(tmp, nombre + ".zip")
    with zipfile.ZipFile(zipp) as zi, zipfile.ZipFile(out, "w") as zo:
        fn(zi, zo)
    return empaquetar.verificar(out)


def un_byte(zi, zo):
    for n in zi.namelist():
        b = zi.read(n)
        if n == "ecoarg/core6.js":
            b = b.replace(b"=== 2", b"=== 1", 1)
        zo.writestr(n, b)


p = alterado("byte", un_byte)
check("cambiar un byte del código invalida el paquete", p == ["no coincide core6.js"], p)


def extra(zi, zo):
    for n in zi.namelist():
        zo.writestr(n, zi.read(n))
    zo.writestr("ecoarg/agregado.js", b"// sin declarar\n")


p = alterado("extra", extra)
check("un archivo sin declarar invalida el paquete", p == ["sin declarar agregado.js"], p)


def falta(zi, zo):
    for n in zi.namelist():
        if n != "ecoarg/data.js":
            zo.writestr(n, zi.read(n))


p = alterado("falta", falta)
check("un archivo declarado que falta invalida el paquete", p == ["falta data.js"], p)


def regenerar_encubre(zi, zo):
    """Cambiar un archivo y su huella en el manifiesto sin recalcular el identificador también se detecta."""
    mm = json.loads(zi.read("ecoarg/manifiesto.json"))
    for n in zi.namelist():
        b = zi.read(n)
        if n == "ecoarg/data.js":
            b = b + b"\n"
            mm["paquete"]["archivos"]["data.js"] = {"bytes": len(b), "sha256": empaquetar.sha_bytes(b)}
        if n != "ecoarg/manifiesto.json":
            zo.writestr(n, b)
    zo.writestr("ecoarg/manifiesto.json", json.dumps(mm))


p = alterado("encubre", regenerar_encubre)
check("retocar una huella del manifiesto para tapar un cambio se detecta", p == ["el identificador del paquete no corresponde a su lista de archivos"], p)
r = subprocess.run([sys.executable, os.path.join(copia, "empaquetar.py"), "--verificar", copia], capture_output=True, text=True)
check("la carpeta de trabajo coincide con el manifiesto recién generado", r.returncode == 0, r.stdout[:300])
open(os.path.join(copia, "core6.js"), "a").write("\n")
r = subprocess.run([sys.executable, os.path.join(copia, "empaquetar.py"), "--verificar", copia], capture_output=True, text=True)
check("una edición posterior al manifiesto se detecta en la carpeta", r.returncode == 1 and "no coincide core6.js" in r.stdout, r.stdout[:300])

# ------------------------------------------------------------------ revisión 11, puntos 117 y 118
print("117 · artefacto sellado y registros operativos")
copia2 = os.path.join(tmp, "b", "ecoarg"); shutil.copytree(HERE, copia2, ignore=shutil.ignore_patterns("__pycache__", "staging", "eph_raw", "*.zip"))
zip2 = os.path.join(tmp, "b", "p.zip")
py = lambda *a, **k: subprocess.run([sys.executable, *a], cwd=copia2, capture_output=True, text=True, **k)  # noqa: E731
r = py("empaquetar.py", zip2)
check("117 · se sella: evidencia congelada, inventario de contenido y manifiesto al final; el ZIP verifica", r.returncode == 0 and os.path.exists(os.path.join(copia2, "evidencia_corrida.json")), r.stdout[-300:] + r.stderr[-300:])
m2 = json.load(open(os.path.join(copia2, "manifiesto.json"), encoding="utf-8")); dec2 = m2["paquete"]["archivos"]
regs = json.load(open(os.path.join(copia2, "operacion.json"), encoding="utf-8"))["registros_operativos"]["archivos"]
check("117 · los registros operativos no tienen huella en el manifiesto y se nombran como no sellados", not any(x in dec2 for x in regs) and m2["paquete"]["registros_operativos"]["archivos"] == regs
      and all(x in dec2 for x in ("inventario.json", "inventario.md", "evidencia_corrida.json")), [x for x in regs if x in dec2])
zbytes = open(zip2, "rb").read()
r = py("estado_actualizacion.py", "datos=0", "mercado=0", "arima=0", "vecm=0", "paquete=0", "despliegue=0")
e_int = json.load(open(os.path.join(copia2, "estado_actualizacion.json"), encoding="utf-8"))
r2 = py("empaquetar.py", "--verificar", copia2)
check("117 · escribir el estado integral y la bitácora después de sellar no modifica el artefacto: la carpeta y el ZIP siguen verificando",
      r.returncode == 0 and r2.returncode == 0 and empaquetar.verificar(zip2) == [] and open(zip2, "rb").read() == zbytes and e_int["verificacion_posterior"] == "sin divergencias"
      and e_int["artefacto"]["paquete_id"] == m2["paquete"]["id"], (r.stdout[-300:], r2.stdout[-300:], e_int.get("verificacion_posterior")))
r = py("estado_actualizacion.py", "--despliegue", "verificacion=0", "push=1")
dl = json.loads(open(os.path.join(copia2, "registro_despliegues.jsonl"), encoding="utf-8").read().splitlines()[-1])
r3 = py("estado_actualizacion.py", "datos=0", "mercado=0", "arima=0", "vecm=0", "paquete=0", f"despliegue={r.returncode}")
e3 = json.load(open(os.path.join(copia2, "estado_actualizacion.json"), encoding="utf-8"))
check("117 · un fallo del push se registra fuera del artefacto con el ID y el hash del manifiesto, y el estado integral es fallo con esa causa",
      r.returncode == 2 and dl["paquete_id"] == m2["paquete"]["id"] and len(dl["sha256_manifiesto"]) == 64 and "push" in dl["causa"] and r3.returncode == 2 and "push" in e3["componentes"]["despliegue"]["causa"], (dl, e3["componentes"]["despliegue"]))
check("117 · los registros operativos no rompen la verificación del artefacto", py("empaquetar.py", "--verificar", copia2).returncode == 0)
print("118 · inventario de contenido y atestación separada")
r = py("observar_corrida.py", "--atestar")
at = json.load(open(os.path.join(copia2, "atestacion.json"), encoding="utf-8"))
import hashlib  # noqa: E402
check("118 · la atestación queda fuera del artefacto y se vincula al hash del manifiesto, al paquete y al release",
      "atestacion.json" not in dec2 and at["sha256_manifiesto"] == hashlib.sha256(open(os.path.join(copia2, "manifiesto.json"), "rb").read()).hexdigest() and at["paquete_id"] == m2["paquete"]["id"]
      and at["release_datos"] == m2["paquete"]["release_datos"] and at["estado"] in ("aprobado", "aprobado con degradaciones", "no aprobado"), at.get("estado"))
inv2 = json.load(open(os.path.join(copia2, "inventario.json"), encoding="utf-8"))
check("118 · el inventario de contenido no contiene la decisión técnica ni el identificador del paquete (sin circularidad)", not ({"aprobacion_tecnica", "paquete", "historial"} & set(inv2)), sorted(inv2))
VINC = ("otro manifiesto", "paquete ", "la atestación es del release", "otro inventario", "inventario:", "inventario.md", "selló el manifiesto")
def errores_vinculo():
    r_ = py("inventario.py", "--verificar")
    return r_.returncode, [l[2:] for l in r_.stdout.splitlines() if l.startswith("- ") and any(v in l for v in VINC)], r_.stdout
c0, e0, t0 = errores_vinculo()
check("118 · recalculado, el inventario coincide con el sellado (conteos, estados, versiones, release, insumos) y la atestación corresponde a este artefacto", not e0, t0[-600:])
inv_alt = dict(inv2); inv_alt["series"] = dict(inv2["series"], actualizador=inv2["series"]["actualizador"] + 1)
open(os.path.join(copia2, "inventario.json"), "w", encoding="utf-8").write(json.dumps(inv_alt, ensure_ascii=False, indent=1))
c1, e1, t1 = errores_vinculo()
check("118 · un inventario alterado se detecta (diferencia de campo y no es el que selló el manifiesto)", c1 == 1 and any("series.actualizador" in x for x in e1) and any("selló el manifiesto" in x for x in e1), t1[-500:])
open(os.path.join(copia2, "inventario.json"), "w", encoding="utf-8").write(json.dumps(inv2, ensure_ascii=False, indent=1))
at_alt = dict(at, release_datos="20261201T000000")
open(os.path.join(copia2, "atestacion.json"), "w", encoding="utf-8").write(json.dumps(at_alt, ensure_ascii=False))
c2, e2, t2 = errores_vinculo()
check("118 · una atestación vinculada a otro release se detecta", c2 == 1 and any("la atestación es del release 20261201T000000" in x for x in e2), t2[-400:])
open(os.path.join(copia2, "atestacion.json"), "w", encoding="utf-8").write(json.dumps(at, ensure_ascii=False))
open(os.path.join(copia2, "data.js"), "a", encoding="utf-8").write("\n")
r = py("empaquetar.py", "--sellar"); c3, e3_, t3 = errores_vinculo()
check("118 · después de un cambio y un nuevo sello, la atestación anterior ya no corresponde (no se regeneran huellas para ocultarlo)", c3 == 1 and any("otro manifiesto" in x for x in e3_), t3[-400:])
print("117 · vuelta atrás y verificación posterior")
rels = sorted(d for d in os.listdir(os.path.join(copia2, "releases")) if d[:1].isdigit())
open(os.path.join(copia2, "releases", "ACTUAL"), "w").write(rels[-2])
r = py("estado_actualizacion.py", "datos=0", "mercado=0", "arima=0", "vecm=0", "paquete=0", "despliegue=0"); e4 = json.load(open(os.path.join(copia2, "estado_actualizacion.json"), encoding="utf-8"))
c4, e4b, t4 = errores_vinculo()
check("117 · una vuelta atrás posterior al sello hace fallar la verificación posterior del estado integral y el vínculo de la atestación",
      r.returncode == 2 and "verificación posterior" in e4["componentes"]["paquete"]["causa"] and c4 == 1 and any("la atestación es del release" in x or "otro manifiesto" in x for x in e4b), (e4["componentes"]["paquete"], t4[-300:]))
shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
