"""Reconstruye desde cero los datos de la plataforma que salen de la EPH y de las series cargadas a mano,
y escribe manifiesto.json con las huellas (SHA-256) de entradas y salidas y las versiones de los paquetes.

Uso:
  python reconstruir.py [carpeta con las bases de la EPH]      (por defecto ./eph_raw o ECOARG_EPH)
  python reconstruir.py --solo-manifiesto                      (no procesa; solo calcula huellas)

Orden: procesar_eph.py → eph_panel.py → procesar_pobreza.py → armar_datos_extra.py → armar_pib.py → procesar_rem.py → datos_v13.py
→ actualizar_datos.py --offline (vuelve a aplicar las respuestas de las fuentes guardadas en crudos/, si las hay).
Para descargar datos nuevos se corre aparte `python actualizar_datos.py` (ver la sección de actualización de la guía).
"""
import glob, hashlib, json, os, platform, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
MICRO_Q = ["2024T2", "2024T3", "2024T4", "2025T1", "2025T2", "2025T3", "2025T4", "2026T1", "2026T2"]
PASOS = [["procesar_eph.py", ",".join(MICRO_Q)], ["eph_panel.py", ",".join(MICRO_Q)], ["procesar_pobreza.py", "{RAW}", HERE],
         ["armar_datos_extra.py"], ["armar_pib.py"], ["procesar_rem.py"], ["datos_v13.py"], ["actualizar_datos.py", "--offline"]]
SALIDAS = ["data.js", "datos_meta.js", "catalogo.js", "mercado.js", "cotizaciones.js", "prov.js", "eph_series.js", "eph_aglo.js", "eph_trans.js", "eph_desoc.js", "eph_pobreza.js"] + \
    [f"microdatos/{p}_{q}.js" for p in ("eph", "hog") for q in MICRO_Q]


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""): h.update(b)
    return h.hexdigest()


def huellas(paths, base):
    return [{"archivo": os.path.relpath(f, base), "bytes": os.path.getsize(f), "sha256": sha(f)} for f in sorted(paths) if os.path.isfile(f)]


DATOS_PUBLICADOS = ["data.js", "mercado.js", "cotizaciones.js", "prov.js", "eph_series.js", "eph_aglo.js", "eph_trans.js", "eph_desoc.js", "eph_pobreza.js"]


def escribir_manifiesto_datos(base=None):
    """Manifiesto canónico de los datos publicados, que la página usa como identidad de los datos de un proyecto:
    SHA-256 de cada archivo, incluidos todos los trimestres de microdatos de personas y de hogares. El identificador
    es la huella de la lista ordenada, así que no depende de qué bloques estén cargados ni del orden de carga."""
    base = base or HERE
    arch = DATOS_PUBLICADOS + sorted(os.path.relpath(f, base) for f in glob.glob(os.path.join(base, "microdatos", "*.js")))
    h = {a: sha(os.path.join(base, a)) for a in arch if os.path.exists(os.path.join(base, a))}
    ident = hashlib.sha256(json.dumps(h, sort_keys=True).encode()).hexdigest()[:20]
    js = "// Generado por reconstruir.py y por actualizar_datos.py: identidad canónica de los datos publicados.\nwindow.ECO_MANIF = " + json.dumps({"id": ident, "archivos": h}, ensure_ascii=False) + ";\n"
    open(os.path.join(base, "manifiesto_datos.js"), "w", encoding="utf-8").write(js)
    return ident


def manifiesto(raw):
    import numpy, pandas
    ent = glob.glob(os.path.join(raw, "**", "*"), recursive=True) if os.path.isdir(raw) else []
    crud = glob.glob(os.path.join(HERE, "crudos", "**", "*"), recursive=True)
    codigo = [f for f in glob.glob(os.path.join(HERE, "*.py")) + glob.glob(os.path.join(HERE, "*.js")) + glob.glob(os.path.join(HERE, "tests", "*"))
              if os.path.basename(f) not in SALIDAS] + [os.path.join(HERE, "index.html"), os.path.join(HERE, "catalogo_series.json")]
    dep = {"python": platform.python_version(), "numpy": numpy.__version__, "pandas": pandas.__version__}
    for mod in ("statsmodels", "linearmodels", "pyreadstat"):
        try:
            dep[mod] = __import__(mod).__version__
        except Exception:  # noqa: BLE001
            dep[mod] = None
    m = {"generado": time.strftime("%Y-%m-%d %H:%M:%S"), "dependencias": dep,
         "requirements": open(os.path.join(HERE, "requirements.txt"), encoding="utf-8").read().split() if os.path.exists(os.path.join(HERE, "requirements.txt")) else [],
         "entradas_eph": huellas(ent, raw) if ent else [],
         "entradas_series_crudos": huellas(crud, HERE),
         "entradas_manuales": huellas([os.path.join(HERE, f) for f in ("datos_v13.py", "datos_extra.py", "mercado.js")], HERE),
         "codigo": huellas(codigo, HERE),
         "salidas": {s: sha(os.path.join(HERE, s)) for s in SALIDAS if os.path.exists(os.path.join(HERE, s))},
         "faltantes": [s for s in SALIDAS if not os.path.exists(os.path.join(HERE, s))],
         "nota": "Si entradas_eph o entradas_series_crudos están vacías, el manifiesto certifica la integridad de las salidas pero no que se hayan reconstruido desde crudos."}
    json.dump(m, open(os.path.join(HERE, "manifiesto.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    escribir_manifiesto_datos()
    print(f"manifiesto.json: {len(m['entradas_eph'])} archivos de la EPH, {len(m['entradas_series_crudos'])} crudos de series, "
          f"{len(m['codigo'])} archivos de código, {len(m['salidas'])} salidas, {len(m['faltantes'])} faltantes")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    raw = args[0] if args else os.environ.get("ECOARG_EPH", os.path.join(HERE, "eph_raw"))
    if "--solo-manifiesto" not in sys.argv:
        if not os.path.isdir(raw): sys.exit(f"No encuentro las bases de la EPH en {raw}. Descargalas del sitio del INDEC y descomprimilas ahí.")
        env = dict(os.environ, ECOARG_EPH=raw, ECOARG_OUT=HERE)
        for paso in PASOS:
            if paso[0] == "actualizar_datos.py" and not os.path.isdir(os.path.join(HERE, "crudos")):
                print("→ actualizar_datos.py --offline: no hay crudos guardados todavía, se omite", flush=True); continue
            cmd = [sys.executable, os.path.join(HERE, paso[0])] + [a.replace("{RAW}", raw) for a in paso[1:]]
            print("→", " ".join(os.path.basename(c) if i < 2 else c for i, c in enumerate(cmd)), flush=True)
            r = subprocess.run(cmd, env=env, cwd=HERE, stdout=subprocess.DEVNULL)
            if r.returncode: sys.exit(f"Falló {paso[0]} (código {r.returncode}).")
    manifiesto(raw)
