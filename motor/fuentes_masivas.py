"""Descargas reanudables de fuentes oficiales para el importador masivo."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
import gzip
import hashlib
import json
from threading import Lock
import time

from actualizar_datos import FalloFuente, descargar, escribir_atomico


def escribir_json(path, value):
    escribir_atomico(str(path), json.dumps(value, ensure_ascii=False, allow_nan=False,
                                     sort_keys=True, separators=(",", ":")))


class Descargas:
    """Índice por URL y archivos originales por contenido, fuera del candidato web."""

    def __init__(self, root, horas, intervalo=0.25, cargar=descargar):
        self.root = root
        self.horas = horas
        self.intervalo = intervalo
        self.cargar = cargar
        self.lock = Lock()
        self.siguiente = 0
        self.solicitudes = 0
        for directory in ("consultas", "originales"):
            (root / directory).mkdir(parents=True, exist_ok=True)

    def consultar(self, url):
        key = hashlib.sha256(url.encode()).hexdigest()
        index = self.root / "consultas" / (key + ".json")
        ahora = datetime.now(timezone.utc)
        if index.is_file():
            proof = json.loads(index.read_text())
            age = ahora - datetime.fromisoformat(proof["consulta"])
            if age.total_seconds() < self.horas * 3600:
                original = self.root / "originales" / (proof["sha256"] + ".gz")
                if original.is_file():
                    raw = gzip.decompress(original.read_bytes())
                    if hashlib.sha256(raw).hexdigest() != proof["sha256"]:
                        raise ValueError("Huella del original en caché inválida")
                    return raw, proof
        with self.lock:
            time.sleep(max(0, self.siguiente - time.monotonic()))
            self.siguiente = time.monotonic() + self.intervalo
            self.solicitudes += 1
        status, raw, attempts = self.cargar(url, timeout=25, intentos=3)
        if status != 200 or not raw:
            raise FalloFuente(f"HTTP {status} tras {attempts} intento(s)")
        digest = hashlib.sha256(raw).hexdigest()
        original = self.root / "originales" / (digest + ".gz")
        with self.lock:
            if not original.exists():
                escribir_atomico(str(original), gzip.compress(raw, mtime=0))
        proof = {"url": url, "sha256": digest, "bytes": len(raw), "consulta": ahora.isoformat()}
        escribir_json(index, proof)
        return raw, proof


def procesar_lote(items, procesar, workers):
    def uno(item):
        try:
            return item, procesar(item), None
        except (FalloFuente, ValueError, KeyError, TypeError, OSError) as error:
            return item, None, f"{type(error).__name__}: {error}"

    with ThreadPoolExecutor(max_workers=workers) as pool:
        yield from pool.map(uno, items)


def periodo(value, frecuencia):
    d = date.fromisoformat(value)
    if d > date.today():
        raise ValueError(f"Fecha futura: {value}")
    if frecuencia == "R/P1D":
        return d.isoformat()
    paso = {"R/P1M": 1, "R/P3M": 3, "R/P6M": 6, "R/P1Y": 12}[frecuencia]
    return d.replace(month=1 + (d.month - 1) // paso * paso, day=1).isoformat()
