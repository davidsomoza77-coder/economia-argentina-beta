"""Arma el paquete publicable de ECONOMÍA Argentina y lo verifica contra su manifiesto (revisión 06, punto 67).

El manifiesto se genera al final, cuando ya no queda nada por cambiar, y declara cada archivo del paquete con su tamaño y su
SHA-256 (código, datos, metadatos, pruebas, flujos de GitHub, dependencias y, si existen, crudos y releases del actualizador).
Después se arma el ZIP y se vuelve a abrir para comprobar byte por byte que coincide: cero divergencias, ningún archivo sin
declarar y ninguno declarado que falte. Cualquier modificación posterior invalida el paquete.

Revisión 11, punto 117: el artefacto sellado y los registros operativos están separados. Primero se congela la evidencia de la
corrida (evidencia_corrida.json) y se genera el inventario de contenido; después se sella el manifiesto, al final. Los registros
que se escriben después de sellar (bitácora, estado integral, atestación y registro de despliegues; operacion.json,
registros_operativos) no entran en el manifiesto: se nombran sin huella, así escribirlos no altera el artefacto sellado. La
decisión técnica se publica aparte, en la atestación (observar_corrida.py --atestar), vinculada al hash de este manifiesto.

Uso:
  python empaquetar.py [destino.zip]        sella (evidencia, inventario y manifiesto), arma el ZIP y lo verifica (por defecto ../ECONOMIA_Argentina_prototipo.zip)
  python empaquetar.py --verificar RUTA     verifica una carpeta o un ZIP contra el manifiesto que trae adentro
  python empaquetar.py --sellar             congela la evidencia, genera el inventario de contenido y sella el manifiesto, sin armar el ZIP
  python empaquetar.py --registros R.zip    copia aparte de los registros operativos (bitácora, estado integral, atestación, despliegues)
Sale con código 1 si la verificación falla. No regenera huellas para tapar un cambio: si algo no coincide, lo informa.
"""
import fnmatch, hashlib, json, os, sys, time, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
RAIZ = "ecoarg"
REGISTROS = json.load(open(os.path.join(HERE, "operacion.json"), encoding="utf-8")).get("registros_operativos", {}).get("archivos", [])
EXCLUIR = REGISTROS + ["motor/.servicio_token", "motor/asistente_uso.jsonl", "motor/asistente.json", "evidencia_corrida.json.tmp", "__pycache__/*", "motor/cache/*", "*.staging", ".tmp_lab_*", "*/.tmp_lab_*", "*/__pycache__/*", "*.pyc", ".actualizar.lock", "staging/*", "*.zip", "eph_aglo.json", "eph_series.json", ".DS_Store", "eph_raw/*", "manifiesto.json", ".git/*", "_sitio/*", ".venv/*"]
REQUERIDOS = ["index.html", "data.js", "catalogo.js", "manifiesto_datos.js", "catalogo_series.json", "actualizar_datos.py", "reconstruir.py", "empaquetar.py",
              "requirements.txt", "auditar_historia.py", "observar_corrida.py", "auditar_sincronizacion.py", ".github/workflows/actualizar_datos.yml", ".github/workflows/pruebas.yml", ".github/workflows/publicar_sitio.yml", "armar_sitio.py", "verificar_servido.py", "motor/iniciar_motor_windows.bat", "estado_publico.js", "tests/run_tests.js", "tests/test_actualizar.py",
              "tests/test_motor.py", "operacion.json", "laboratorio_series.js", "motor/series_temporales.py", "motor/exportar_series.js", "motor/laboratorio.json",
              "motor/compat.py", "motor/estimar.py", "motor/cointegracion.py", "motor/cointegracion.json", "cointegracion_resultados.js", "requirements.lock",
              "tests/test_cointegracion.py", "tests/test_operacion.py", "tests/correr_todo.py", "inventario.py", "estado_actualizacion.py", "motor/montecarlo_johansen.py", "motor/montecarlo_johansen.json",
              "motor/contrato.py", "motor/esquemas.json", "contrato.js", "esquemas.js", "tests/test_contrato.py", "tests/paridad_contrato.js", "informes.js", "tests/test_informes.py", "tests/generar_informe.js", "servicio.js", "motor/servicio.py", "motor/trabajo.py", "motor/estimar_vecm.py", "tests/test_servicio.py", "registro.js", "asistente.js", "app12.js", "motor/asistente.py", "tests/test_asistente.js", "tests/eval_asistente.json", "tests/test_asistente_proveedor.py", "inventario_guia.md", "vintages.py", "empresas.js", "app13.js", "tests/test_empresas.js", "tests/test_vintages.py", "tests/benchmark_series.js", "actualizar_mercado.py", "motor/instrumentos_mercado.json", "tests/test_mercado.py", "app14.js", "motor/calendario_mercado.json", "navegacion.json", "mapa_navegacion.md"] + \
    [f"core{s}.js" for s in ("", "2", "3", "4", "5", "6", "7")] + [f"app{s}.js" for s in ("", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17")] + ["actualizar_cotizaciones.py", "motor/flujos_soberanos.json", "cotizaciones.js", "tests/test_cotizaciones.py", "tests/test_cotizaciones.js"]


def sha_bytes(b):
    return hashlib.sha256(b).hexdigest()


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def excluido(rel):
    return any(fnmatch.fnmatch(rel, p) or rel.startswith(p.rstrip("*")) and p.endswith("/*") for p in EXCLUIR)


def archivos(base=HERE):
    out = []
    for d, sub, fs in os.walk(base):
        sub[:] = sorted(s for s in sub if s not in ("__pycache__", "staging", "eph_raw", ".git", "_sitio", ".venv"))
        for f in sorted(fs):
            rel = os.path.relpath(os.path.join(d, f), base).replace(os.sep, "/")
            if not excluido(rel):
                out.append(rel)
    return out


def congelar_evidencia():
    """Copia, dentro del artefacto, la entrada de la bitácora de la corrida que produjo el release vigente (la bitácora sigue
    creciendo después de sellar y por eso no forma parte del artefacto)."""
    b = os.path.join(HERE, "bitacora_corridas.jsonl")
    rel = open(os.path.join(HERE, "releases", "ACTUAL"), encoding="utf-8").read().strip() if os.path.exists(os.path.join(HERE, "releases", "ACTUAL")) else None
    E = [json.loads(l) for l in open(b, encoding="utf-8")] if os.path.exists(b) else []
    u = [e for e in E if e.get("tipo") == "corrida" and e.get("release_vigente") == rel]
    dest = os.path.join(HERE, "evidencia_corrida.json")
    if u:
        tmp = dest + ".tmp"
        json.dump({"_doc": "Copia congelada al sellar: la entrada de bitacora_corridas.jsonl de la última corrida del release vigente.", "release": rel, "corrida": u[-1]},
                  open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        os.replace(tmp, dest)


def manifiesto():
    sys.path.insert(0, HERE)
    import reconstruir
    congelar_evidencia()
    reconstruir.escribir_manifiesto_datos()  # primero la identidad de los datos, que también entra en el paquete
    import subprocess
    r = subprocess.run([sys.executable, os.path.join(HERE, "inventario.py")], cwd=HERE, capture_output=True, text=True)  # inventario de contenido, antes del sello
    if r.returncode:
        sys.exit("No se pudo generar el inventario de contenido: " + (r.stderr or r.stdout)[-400:])
    reconstruir.manifiesto(os.environ.get("ECOARG_EPH", os.path.join(HERE, "eph_raw")))  # secciones históricas (entradas, código, salidas)
    m = json.load(open(os.path.join(HERE, "manifiesto.json"), encoding="utf-8"))
    lista = archivos()
    falt = [r for r in REQUERIDOS if r not in lista]
    if falt:
        sys.exit("Faltan archivos requeridos para el paquete: " + ", ".join(falt))
    actual = open(os.path.join(HERE, "releases", "ACTUAL"), encoding="utf-8").read().strip() if os.path.exists(os.path.join(HERE, "releases", "ACTUAL")) else None
    m["paquete"] = {"raiz": RAIZ, "generado": time.strftime("%Y-%m-%d %H:%M:%S"), "release_datos": actual,
                    "id_datos": json.loads(open(os.path.join(HERE, "manifiesto_datos.js"), encoding="utf-8").read().split("=", 1)[1].rstrip().rstrip(";"))["id"],
                    "archivos": {r: {"bytes": os.path.getsize(os.path.join(HERE, r)), "sha256": sha(os.path.join(HERE, r))} for r in lista}}
    m["paquete"]["id"] = sha_bytes(json.dumps(m["paquete"]["archivos"], sort_keys=True).encode())[:20]
    m["paquete"]["registros_operativos"] = {"archivos": REGISTROS, "nota": "registros mutables que se escriben después de sellar: no tienen huella en este manifiesto y no forman parte del artefacto"}
    json.dump(m, open(os.path.join(HERE, "manifiesto.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    return m


def verificar(ruta):
    """Compara una carpeta o un ZIP con el manifiesto que contiene. Devuelve la lista de problemas (vacía si está íntegro)."""
    if zipfile.is_zipfile(ruta):
        z = zipfile.ZipFile(ruta)
        nombres = [n for n in z.namelist() if not n.endswith("/")]
        pref = RAIZ + "/" if all(n.startswith(RAIZ + "/") for n in nombres) else ""
        leer = lambda r: z.read(pref + r)
        presentes = [n[len(pref):] for n in nombres]
    else:
        leer = lambda r: open(os.path.join(ruta, r), "rb").read()
        presentes = archivos(ruta) + (["manifiesto.json"] if os.path.exists(os.path.join(ruta, "manifiesto.json")) else [])
    if "manifiesto.json" not in presentes:
        return ["no hay manifiesto.json"]
    m = json.loads(leer("manifiesto.json"))
    dec = (m.get("paquete") or {}).get("archivos")
    if not dec:
        return ["el manifiesto no declara el contenido del paquete"]
    prob = []
    for r, info in dec.items():
        if r not in presentes:
            prob.append(f"falta {r}")
            continue
        b = leer(r)
        if len(b) != info["bytes"] or sha_bytes(b) != info["sha256"]:
            prob.append(f"no coincide {r}")
    for r in presentes:
        if r != "manifiesto.json" and r not in dec and not excluido(r):
            prob.append(f"sin declarar {r}")
    for r in REGISTROS:
        if r in dec:
            prob.append(f"un registro operativo quedó sellado: {r}")
    for r in REQUERIDOS:
        if r not in dec:
            prob.append(f"requerido no declarado {r}")
    if sha_bytes(json.dumps(dec, sort_keys=True).encode())[:20] != m["paquete"].get("id"):
        prob.append("el identificador del paquete no corresponde a su lista de archivos")
    return prob


def empaquetar(destino):
    m = manifiesto()
    tmp = destino + ".tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        for r in sorted(m["paquete"]["archivos"]) + ["manifiesto.json"]:
            info = zipfile.ZipInfo(f"{RAIZ}/{r}", date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, open(os.path.join(HERE, r), "rb").read())
    prob = verificar(tmp)
    if prob:
        os.remove(tmp)
        sys.exit("El paquete no pasa la verificación: " + "; ".join(prob[:20]))
    os.replace(tmp, destino)
    print(f"Paquete {os.path.basename(destino)}: {len(m['paquete']['archivos'])} archivos declarados, identificador {m['paquete']['id']}, "
          f"datos {m['paquete']['id_datos']}, release de datos {m['paquete']['release_datos'] or 'ninguno'}. Verificación: sin divergencias.")


def registros(destino):
    """Copia aparte de los registros operativos (no forman parte del artefacto sellado)."""
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
        for r in REGISTROS:
            if os.path.exists(os.path.join(HERE, r)):
                z.write(os.path.join(HERE, r), f"{RAIZ}/{r}")
    print(f"{os.path.basename(destino)}: " + ", ".join(r for r in REGISTROS if os.path.exists(os.path.join(HERE, r))))


if __name__ == "__main__":
    a = sys.argv[1:]
    if "--registros" in a:
        registros(a[a.index("--registros") + 1]); sys.exit(0)
    if "--verificar" in a:
        ruta = a[a.index("--verificar") + 1] if len(a) > a.index("--verificar") + 1 else HERE
        p = verificar(ruta)
        print("Sin divergencias." if not p else "\n".join(p))
        sys.exit(1 if p else 0)
    if "--solo-manifiesto" in a or "--sellar" in a:
        m = manifiesto(); print(f"manifiesto.json: {len(m['paquete']['archivos'])} archivos, identificador {m['paquete']['id']}")
        sys.exit(0)
    destino = a[0] if a else os.path.join(os.path.dirname(HERE), "ECONOMIA_Argentina_prototipo.zip")
    empaquetar(destino)
