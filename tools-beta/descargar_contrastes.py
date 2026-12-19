"""Contraste de fuentes de la BETA. Descarga por separado sin promover datos."""
import datetime as dt
import hashlib
import json
from pathlib import Path
import re
import time
import urllib.request

CLAVES = """101.1_I2NG_2016_M_22
101.2_I2016_NRAL_2016_T_22
102.1_I2NG_ABRI_M_22
102.2_I2016_NRAL_ABRI_T_22
103.1_I2N_2016_M_19
103.2_I2016_NRAL_2016_T_19
104.1_I2NG_2016_M_20
104.2_I2016_NERA_2016_T_20
439.1_AHORRORRO_DEVE_0_6_15
439.2_AHORRORRO_DEVE_0_6_92
439.3_AHORRORRO_DEVE_0_6_47
439.4_AHORRORRO_DEVE_0_6_11""".split()
OTRAS = """432.1_AHORRORRO_DEVE_0_6_6
432.2_AHORRORRO_DEVE_0_6_6
432.3_AHORRORRO_DEVE_0_6_61
432.4_AHORRORRO_DEVE_0_6_14
433.1_AHORRORRO_DEVE_0_6_43
433.2_AHORRORRO_DEVE_0_6_34
433.3_AHORRORRO_DEVE_0_6_100
433.4_AHORRORRO_DEVE_0_6_83
434.1_AHORRORRO_DEVE_0_6_45
434.2_AHORRORRO_DEVE_0_6_76
434.3_AHORRORRO_DEVE_0_6_71
434.4_AHORRORRO_DEVE_0_6_8
435.1_AHORRORRO_DEVE_0_6_66
435.2_AHORRORRO_DEVE_0_6_3
435.3_AHORRORRO_DEVE_0_6_58
435.4_AHORRORRO_DEVE_0_6_32
436.1_AHORRORRO_DEVE_0_6_28
436.2_AHORRORRO_DEVE_0_6_11
436.3_AHORRORRO_DEVE_0_6_80
436.4_AHORRORRO_DEVE_0_6_15
437.1_AHORRORRO_DEVE_0_6_40
437.2_AHORRORRO_DEVE_0_6_98
437.3_AHORRORRO_DEVE_0_6_39
437.4_AHORRORRO_DEVE_0_6_37
438.1_AHORRORRO_DEVE_0_6_30
438.2_AHORRORRO_DEVE_0_6_69
438.3_AHORRORRO_DEVE_0_6_39
438.4_AHORRORRO_DEVE_0_6_14""".split()
SALIDA = Path("evidencia")
API = "https://apis.datos.gob.ar/series/api/series/?ids="
INDEC = "https://www.indec.gob.ar/ftp/cuadros/economia/"
BASE = "https://infra.datos.gob.ar/catalog/sspm/dataset/"
log = []


def obtener(url, archivo):
    reg = {"url":url, "archivo":archivo, "fecha":dt.datetime.now(dt.timezone.utc).isoformat()}
    log.append(reg)
    for intento in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent":"Economia-Argentina-BETA/contraste"})
            with urllib.request.urlopen(req, timeout=15) as res:
                if res.status != 200 or res.url != url:
                    raise ValueError("Destino inesperado")
                contenido = res.read(12000001)
            if not 32 < len(contenido) <= 12000000 or b"<html" in contenido[:500].lower():
                raise ValueError("Formato o tamaño inesperado")
            if archivo.endswith(".json"):
                json.loads(contenido)
            (SALIDA / archivo).write_bytes(contenido)
            reg.update(bytes=len(contenido), sha256=hashlib.sha256(contenido).hexdigest(), intentos=intento+1)
            print(archivo,len(contenido),flush=True)
            return contenido
        except (OSError, ValueError) as exc:
            reg.setdefault("incidencias", []).append(str(exc)[:140])
            time.sleep(1+intento)
    print("Falta",archivo,flush=True)


def ejecutar(adicionales=False):
    SALIDA.mkdir(exist_ok=True)
    for archivo in ([] if adicionales else ["serie_ipc_divisiones.csv","serie_ipc_aperturas.csv"]):
        obtener(INDEC+archivo, archivo)
    for clave in (OTRAS if adicionales else CLAVES):
        prefijo = clave.split("_")[0]
        raw = obtener(API+clave+"&format=json&metadata=full&limit=1000",prefijo+".json")
        if not raw:
            continue
        meta = json.loads(raw)["meta"][1]
        if meta["field"]["id"] != clave:
            raise ValueError(clave)
        url = meta["distribution"]["downloadURL"]
        codigo = meta["distribution"]["identifier"]
        grupo = "432" if clave.startswith("432.") else "442" if clave.startswith("43") else "101"
        if (not re.fullmatch(grupo+r"[.]\d+",codigo) or
                not url.startswith(BASE+grupo+"/distribution/"+codigo+"/download/") or
                not re.fullmatch(r"[a-zA-Z0-9._-]+[.]csv",url.rsplit("/",1)[1]) or
                url.count("/") != 10):
            print("Verificar ruta de la distribución",codigo)
            continue
        obtener(url,prefijo+".csv")
        time.sleep(.35)


if __name__ == "__main__":
    try:
        import sys
        ejecutar("--resto" in sys.argv)
    finally:
        (SALIDA/"consultas.json").write_text(json.dumps(log,indent=2))
