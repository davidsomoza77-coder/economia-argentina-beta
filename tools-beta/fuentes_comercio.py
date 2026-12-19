"""Descargar publicaciones identificadas para el control de comercio exterior. No modifica el catálogo."""
import datetime as dt
import hashlib
import json
from pathlib import Path
import sys
import re
import time
import urllib.request

ICA = "https://www.indec.gob.ar/ftp/cuadros/economia/ica_"
EDICIONES = ("20_10_25", "19_11_25", "20_01_26", "20_07_26", "18_09_26", "19_10_26", "19_11_26", "18_12_26")
DISTRIBUCIONES = {
    "75.1": "exportaciones-anual",
    "75.2": "exportaciones-trimestral",
    "75.3": "exportaciones-mensual",
    "163.2": "importaciones-clasificadas-nomenclador-comun-mercosur-ncm-2-digitos",
    "164.2": "saldo-comercial-clasificado-nomenclador-comun-mercosur-ncm-2-digitos-trimestral",
    "357.1": "exportaciones-por-provincia-por-pais-de-destino-valores-anuales",
}

def fuentes():
    for fecha in EDICIONES:
        for tipo in ("cuadros_", "anexo_cuadros_"):
            if tipo.startswith("anexo") and fecha not in ("18_09_26", "19_10_26", "18_12_26"):
                continue
            nombre = tipo + fecha + ".xls"
            yield nombre, ICA + nombre
    for code, name in DISTRIBUCIONES.items():
        yield code+".csv", ("https://infra.datos.gob.ar/catalog/sspm/dataset/"
            + code.split(".")[0] + "/distribution/" + code + "/download/" + name + ".csv")

def pendientes():
    plan = json.loads(Path(__file__).with_name("distribuciones_sspm.json").read_text())
    for clave, url in plan.items():
        if not re.fullmatch(r"[0-9]+[.][0-9]+", clave):
            raise ValueError("Identificador inválido")
        root = "https://infra.datos.gob.ar/catalog/sspm/dataset/" + clave.split(".")[0]
        root += "/distribution/" + clave + "/download/"
        if not url.startswith(root) or not re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9._-]*[.]csv", url[len(root):]):
            raise ValueError("Ruta inválida")
        yield clave+".csv", url


def descargar(dest, lista):
    dest.mkdir(exist_ok=True, parents=True)
    out = {}
    for name, url in lista:
        rec = out[name] = {"url": url, "consulta": dt.datetime.now(dt.timezone.utc).isoformat()}
        req = urllib.request.Request(url, headers={"User-Agent":"Economia-Argentina-BETA/conciliacion"})
        try:
            with urllib.request.urlopen(req, timeout=18) as res:
                if res.status != 200 or res.url != url:
                    raise ValueError("Destino inesperado")
                raw = res.read(12_000_001)
            if not 100 < len(raw) <= 12_000_000 or (name.endswith(".xls") and raw[:4] != bytes.fromhex("d0cf11e0")):
                raise ValueError("Tamaño o formato no admisible")
            if name.endswith(".csv") and b"indice_tiempo" not in raw[:150]:
                raise ValueError("Falta el índice temporal")
            rec.update(sha256=hashlib.sha256(raw).hexdigest(), bytes=len(raw))
            (dest/name).write_bytes(raw)
        except (OSError, ValueError) as e:
            rec["error"] = str(e)[:180]
        print(name, rec.get("error") or rec["sha256"], flush=True)
        time.sleep(0.35)
    (dest/"fuentes.json").write_text(json.dumps(out,ensure_ascii=False,indent=2))

if __name__ == "__main__":
    descargar(Path(sys.argv[1]), pendientes() if "--distribuciones" in sys.argv else fuentes())
