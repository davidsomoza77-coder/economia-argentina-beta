"""Arma la carpeta del sitio público de ECONOMÍA Argentina.

Copia solo lo que la página necesita para funcionar en el navegador: index.html, los scripts de la raíz y las carpetas
microdatos, nativas y vendor. Crudos, motores, pruebas, registros y bitácoras quedan en el repositorio pero no se publican
como parte del sitio. Antes de copiar verifica que cada script que carga index.html exista, para no publicar una página rota.

Uso: python armar_sitio.py [carpeta_destino]   (por defecto: _sitio)
"""
import datetime as dt
import json
import pathlib
import re
import shutil
import sys

RAIZ = pathlib.Path(__file__).resolve().parent
CARPETAS = ["microdatos", "nativas", "vendor"]


def scripts_de_index(html):
    return re.findall(r'<script[^>]+src="([^"#?]+)', html)


def _json(nombre):
    try:
        return json.loads((RAIZ / nombre).read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None


def _lineas(nombre):
    try:
        return [json.loads(l) for l in (RAIZ / nombre).read_text(encoding="utf-8").splitlines() if l.strip()]
    except Exception:  # noqa: BLE001
        return []


def estado_publico():
    """Resumen versionado del estado de cada componente: release macro, mercado por parte, modelos, EPH, publicación e incidentes."""
    inv, est, ate, man = _json("inventario.json") or {}, _json("estado_actualizacion.json") or {}, _json("atestacion.json") or {}, _json("manifiesto.json") or {}
    dep = (_lineas("registro_despliegues.jsonl") or [{}])[-1]
    bit = [x for x in _lineas("bitacora_corridas.jsonl") if x.get("tipo") == "estado_integral"]
    inc = [x for x in bit if x.get("codigo")][-1:] or [None]
    eph = sorted(p.stem.replace("eph_", "") for p in (RAIZ / "microdatos").glob("eph_*.js"))
    mods = inv.get("modelos") or {}
    return {"version": 1, "generado": dt.datetime.now(dt.timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds") + "Z",
            "release": inv.get("release_datos"), "datos": inv.get("id_datos"), "paquete": (man.get("paquete") or {}).get("id"),
            "macro": {"series": inv.get("series"), "auditoria": inv.get("auditoria"), "ultima_corrida": est.get("inicio_utc"), "estado": ((est.get("componentes") or {}).get("datos") or {})},
            "modelos": {k: {"motor": v.get("motor") or v.get("version"), "clasificacion": v.get("clasificacion"), "datos": v.get("datos")} for k, v in mods.items() if isinstance(v, dict)},
            "eph": {"bases": eph, "nota": "31 aglomerados urbanos; no equivale a la población nacional"},
            "publicacion": {"paquete": (man.get("paquete") or {}).get("id"), "despliegue": dep.get("inicio_utc"), "commit": dep.get("commit"), "codigo_despliegue": dep.get("codigo"),
                            "verificacion_posterior": est.get("verificacion_posterior"), "atestacion": ate.get("estado"), "atestacion_flujos": ate.get("flujos")},
            "estado_integral": {"estado": est.get("estado"), "componentes": {k: {"estado": v.get("estado"), "causa": v.get("causa")} for k, v in (est.get("componentes") or {}).items()}},
            "incidente": None if inc[0] is None else {"fecha": inc[0].get("inicio_utc"), "estado": inc[0].get("estado"), "causas": {k: v.get("causa") for k, v in (inc[0].get("componentes") or {}).items() if v.get("codigo")}},
            "pruebas": {"fecha": (inv.get("pruebas") or {}).get("fecha"), "total": sum(x.get("pasaron", 0) for x in (inv.get("pruebas") or {}).get("suites", [])), "fallas": sum(x.get("fallaron", 0) for x in (inv.get("pruebas") or {}).get("suites", []))}}


def armar(destino):
    destino = pathlib.Path(destino)
    if destino.exists():
        shutil.rmtree(destino)
    destino.mkdir(parents=True)
    html = (RAIZ / "index.html").read_text(encoding="utf-8")
    faltan = [s for s in scripts_de_index(html) if not s.startswith("http") and not (RAIZ / s).exists()]
    if faltan:
        raise SystemExit("Faltan scripts que carga index.html: " + ", ".join(faltan))
    archivos = 0
    shutil.copy2(RAIZ / "index.html", destino / "index.html")
    archivos += 1
    for js in sorted(RAIZ.glob("*.js")):
        shutil.copy2(js, destino / js.name)
        archivos += 1
    for c in CARPETAS:
        if (RAIZ / c).is_dir():
            shutil.copytree(RAIZ / c, destino / c)
            archivos += sum(1 for p in (destino / c).rglob("*") if p.is_file())
    # Revisión 15 (178): estado público de datos y publicación, generado desde los registros operativos (no forma parte del sello)
    (destino / "estado_publico.js").write_text("// Estado público generado por armar_sitio.py al publicar; no forma parte del artefacto sellado.\nwindow.ECO_ESTADO = "
                                                + json.dumps(estado_publico(), ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    archivos += 1
    # Sin procesamiento de Jekyll: GitHub Pages sirve los archivos tal cual.
    (destino / ".nojekyll").write_text("", encoding="utf-8")
    print(f"Sitio armado en {destino}: {archivos} archivos.")
    return archivos


if __name__ == "__main__":
    armar(sys.argv[1] if len(sys.argv) > 1 else RAIZ / "_sitio")
