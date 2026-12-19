"""Cotejar el contenido servido por Pages con el inventario del mismo run."""
import argparse
import hashlib
import json
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = "https://davidsomoza77-coder.github.io/economia-argentina-beta/"
REQUIRED = ("index.html", "estado_publico.js", "manifiesto_datos.js", "data.js",
            "mercado.js", "cotizaciones.js", "eph_series.js", "eph_pobreza.js", "motor_nativo.js", "masivo_ui.js",
            "denton.js", "chow_lin.js", "comparador_frecuencias.js", "comparador_ui.js",
            "acceso_masivo.js", "clasificacion_variables.js", "variables.js", "variables_ui.js", "equivalencias_ui.js", "vigencia_ui.js", "app15.js", "observatorio_beta.js", "biblioteca_beta.js",
            "eph-historica/manifiesto.json", "series-masivas/manifiesto.json", "armonizacion.json")


def fetch(name, expected):
    suffix = "" if name == "index.html" else name
    # Solicitar las mismas versiones de JS que carga el usuario.
    if name.endswith(".js"):
        suffix += "?v=" + expected[:16]
    elif name == "armonizacion.json":
        suffix += "?v=" + expected[:20]
    req = urllib.request.Request(BASE + suffix, headers={"Cache-Control": "no-cache",
                                                         "User-Agent": "Economia-Argentina-BETA/verificacion"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        if resp.status != 200 or not resp.url.startswith(BASE):
            raise ValueError("Destino distinto de la BETA")
        return resp.read(32 * 1024 * 1024 + 1)


def verify(report, reader=fetch, delays=(3, 6, 12, 24, 45)):
    hashes = report["sha256"]
    for name in REQUIRED:
        if not re.fullmatch("[0-9a-f]{64}", hashes.get(name, "")):
            raise ValueError("Falta la huella de " + name)

    def check(name):
        try:
            data = reader(name, hashes[name])
            if hashlib.sha256(data).hexdigest() != hashes[name]:
                return name, "contenido distinto"
        except (OSError, ValueError) as err:
            return name, str(err)
        return name, None

    # Durante la propagación de Pages puede quedar más de una versión en caché.
    # Repetir el conjunto completo hasta observar una única versión coherente.
    for attempt in range(1 + len(delays)):
        with ThreadPoolExecutor(max_workers=4) as pool:
            failed = {k:v for k,v in pool.map(check, REQUIRED) if v}
        if not failed:
            return {"verificados": len(REQUIRED), "datos": report["datos"], "catalogo": report["catalogo"],
                    "intento": attempt + 1, "index": hashes["index.html"]}
        print("Divergencias", json.dumps(failed), flush=True)
        if attempt == len(delays):
            raise ValueError("El sitio servido difiere del paquete en " + ", ".join(failed))
        time.sleep(delays[attempt])


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--paquete", required=True, type=Path)
    p.add_argument("--local", type=Path, help="Directorio de la prueba local, sin acceso a la red.")
    args = p.parse_args()
    report = json.loads(args.paquete.read_text(encoding="utf8"))
    if args.local:
        result = verify(report, lambda name, _: (args.local / name).read_bytes(), ())
        print("VERIFICACION_LOCAL", json.dumps(result))
    else:
        print("PAGES_VERIFICADO", json.dumps(verify(report)), flush=True)
