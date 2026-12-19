"""Auditoría del directorio final de Pages. La evidencia queda fuera del sitio."""
import argparse
import hashlib
import json
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

from preparar_sitio import DATA, digest
from promover_eph_candidato import read_js, unique_keys, verified_base
from vigencia_eph import nextq

WEB = Path(__file__).resolve().parents[1]


def require(ok, message):
    if not ok:
        raise ValueError(message)


def load(path):
    return json.loads(path.read_text(encoding="utf8"), object_pairs_hook=unique_keys)


class Scripts(HTMLParser):
    def __init__(self, hashes):
        super().__init__()
        self.hashes = hashes
        self.names = set()

    def handle_starttag(self, tag, attrs):
        if tag != "script":
            return
        attrs = unique_keys(attrs)
        if "src" not in attrs:
            return  # La comparación con la plantilla también cubre scripts en línea.
        m = re.fullmatch(r"((?:(?:vendor|nativas)/)?[\w.-]+\.js)\?v=([a-f0-9]{16})", attrs["src"] or "")
        require(m and m[1] in self.hashes and m[1] not in self.names,
                f"Script ausente, externo, repetido o sin versión: {attrs['src']}")
        require(m[2] == self.hashes[m[1]][:16], f"Versión HTML incorrecta: {m[1]}")
        self.names.add(m[1])


def inventory(site):
    require(site.is_dir() and not site.is_symlink(), "Raíz inválida")
    files = {}
    for path in sorted(site.rglob("*")):
        name = path.relative_to(site).as_posix()
        require(not path.is_symlink(), "Enlace no permitido: " + name)
        if path.is_dir():
            require(name in {"vendor", "nativas", "microdatos", "eph-historica",
                             "series-masivas", "series-masivas/bloques"}, "Directorio ajeno: " + name)
            continue
        require(path.is_file() and (name == ".nojekyll" or path.stat().st_size > 0),
                "Archivo vacío o especial: " + name)
        files[name] = digest(path)
    return files


def check_files(site, web, motor, hashes, base, historical, bulk):
    html = (site / "index.html").read_text(encoding="utf8")
    scripts = Scripts(hashes)
    scripts.feed(html)
    scripts.close()
    plain = re.sub(r'(<script[^>]+src="[^"?#]+)\?v=[a-f0-9]{16}(")', r'\1\2', html)
    require(plain == (web / "index.html").read_text(encoding="utf8"), "HTML distinto de la plantilla")
    require({"estado_publico.js", "manifiesto_datos.js", "data.js"} <= scripts.names,
            "Faltan referencias principales")
    expected = {".nojekyll", "index.html", "armonizacion.json", "eph-historica/manifiesto.json",
                "series-masivas/manifiesto.json", *scripts.names, *base["archivos"]}
    expected.update("series-masivas/" + name for name in bulk["archivos"])
    expected.update(x["archivo"] for x in historical["archivos"].values())
    # Ciertas series se cargan a demanda. Los JSON de cortes recientes son opcionales
    # y sólo corresponden a los mismos cortes que los JS certificados.
    copies = {name: motor / name if name in DATA else web / name
              for name in scripts.names if "/" not in name and name != "estado_publico.js"}
    for folder, mask in ((web / "vendor", r"(?:[\w.-]+\.(?:woff2|js)|LICENSE[\w.-]*\.(?:md|txt))"),
                         (motor / "nativas", r"[\w-]+\.js")):
        for src in folder.iterdir():
            require(re.fullmatch(mask, src.name), "Recurso no autorizado: " + src.name)
            copies[folder.name + "/" + src.name] = src
    for name in base["archivos"]:
        if name.startswith("microdatos/eph_"):
            extra = name[:-3] + ".json"
            if (motor / extra).is_file():
                copies[extra] = motor / extra
    expected.update(copies)
    require(expected == set(hashes), "Inventario divergente: " + str(sorted(expected ^ set(hashes))[:10]))
    require((site / ".nojekyll").stat().st_size == 0, "Marcador de Pages con contenido")
    for name, path in copies.items():
        require(not path.is_symlink() and hashes[name] == digest(path), "Copia divergente: " + name)
    return len(scripts.names)


def check_history(site, web, hashes, state):
    approval = web / "tools-beta/eph_historica_aprobada.json"
    authorized = load(approval)
    manifest = load(site / "eph-historica/manifiesto.json")
    require(manifest["version"] == authorized["version"] == 1 and manifest["id"] == digest(approval)
            and manifest["auditoria"] == authorized["auditoria"]
            and manifest["archivos"].keys() == authorized["archivos"].keys(),
            "Manifiesto histórico distinto de la aprobación")
    for q, record in authorized["archivos"].items():
        name = f"eph-historica/eph_{q}.json"
        require(re.fullmatch(r"20\d\dT[1-4]", q) and hashes.get(name) == record["sha256_compacto"]
                and manifest["archivos"][q] == {"archivo": name, "bytes": (site / name).stat().st_size,
                    "fuente": record["url"], "n": record["n"], "sha256": hashes[name]},
                "Histórico alterado: " + q)
    series = read_js(site / "eph_series.js", "EPH_SERIES")
    poverty = read_js(site / "eph_pobreza.js", "EPH_POB")
    calendar = series["q"]
    require(calendar == poverty["q"] == sorted(manifest["archivos"]) + poverty["micro"]
            and state["eph"]["bases"] == poverty["micro"] and len(series["nat"]) == len(calendar)
            and all(nextq(a) == b for a, b in zip(calendar, calendar[1:])), "Calendario EPH incompatible")
    return manifest, {"desde": calendar[0], "hasta": calendar[-1], "trimestres": len(calendar),
                      "compactos": len(manifest["archivos"]), "ampliados": len(poverty["micro"])}


def check_catalog(site, motor, hashes, state):
    root = site / "series-masivas"
    m = load(root / "manifiesto.json")
    values = {k: m[k] for k in ("archivos", "fuentes")}
    identity = hashlib.sha256(json.dumps(values, ensure_ascii=False, sort_keys=True,
                                         separators=(",", ":")).encode()).hexdigest()
    info = state["catalogo_ampliado"]
    require(m["version"] == 2 and identity == m["id"] == info["id"]
            and hashes["series-masivas/manifiesto.json"] == digest(motor / "series-masivas/manifiesto.json"),
            "Identidad masiva incoherente")
    for name, item in m["archivos"].items():
        require(re.fullmatch(r"(?:bloques/[0-9a-f]{2}|catalogo|calidad|alias|revisiones)\.json", name)
                and hashes.get("series-masivas/" + name) == item["sha256"]
                and (root / name).stat().st_size == item["bytes"], "Archivo masivo inválido: " + name)
    require({"catalogo.json", "calidad.json", "alias.json"} <= m["archivos"].keys(), "Catálogo incompleto")
    stats = load(root / "calidad.json")
    require(m["series"] == info["series"] == stats["auditadas"] == sum(stats["vigencia"].values())
            and info["calidad"] == {k: stats[k] for k in ("fecha", "auditadas", "vigencia")},
            "Inventario de vigencia incoherente")
    # Verificar también las claves de los bloques no usados por los pilotos.
    by_block = {}
    for item in load(root / "catalogo.json"):
        block = hashlib.sha256(item["id"].encode()).hexdigest()[:2]
        require(item["bloque"] == block, "Bloque de serie incorrecto")
        by_block.setdefault(block, set()).add(item["id"])
    require(sum(map(len, by_block.values())) == m["series"] > 0 and
            {f"bloques/{k}.json" for k in by_block} == {k for k in m["archivos"] if k.startswith("bloques/")},
            "Cobertura masiva incompleta")
    for block, identifiers in by_block.items():
        require(identifiers == load(root / f"bloques/{block}.json").keys(), "Divergencia en bloque " + block)
    link, report = state["armonizacion"], load(site / "armonizacion.json")
    require(link["version"] == report["version"] == 1 and link["sha256"] == hashes["armonizacion.json"]
            and link["bytes"] == (site / "armonizacion.json").stat().st_size
            and link["masivo"] == report["masivo"] == identity and report["universo_masivo"] == m["series"]
            and link["original"] == report["original"] == state["datos"]
            and link["conteos"] == report["conteos"] == Counter(x["estado"] for x in report["detalle"])
            and link["pilotos"] == len(report["canonicas"])
            and link["alias"] == report["alias_registrados"] == len(load(root / "alias.json")),
            "Armonización incompatible con las versiones publicadas")
    if "vigencia_ui.js" in hashes or "vigencia" in state:
        integrated = report["vigencia"]
        total = integrated["resumen"]
        profiles = integrated["series"]
        require(integrated["version"] == 1 and state["vigencia"] == total and
                total["total"] == len(profiles) == sum(total["origenes"].values()) and
                total["estados"] == Counter(p["estado"] for p in profiles.values()) and
                total["total"] == m["series"] + report["universo_original"] - link["pilotos"] + total["origenes"]["eph"],
                "Inventario de vigencia incompleto")
        require(set.union(*by_block.values()) <= profiles.keys() and
                total["observaciones_masivas"] == sum(p["n"] for p in load(root / "catalogo.json")),
                "Faltan observaciones o series de fuente")
        channel = motor / "beta_cobertura.json"
        if channel.is_file():
            evidence = load(channel)
            require(evidence["masivo"] == identity and total["api"] == evidence["resumen"] and
                    integrated["lotes"] == evidence["lotes"], "Corte distinto del canal directo")
            additions = {k: x["extra"] for k,x in evidence["series"].items() if "extra" in x}
            shown = {k: v["api"]["extra"] for k,v in profiles.items() if v.get("api",{}).get("extra")}
            paused = {k: v["api"]["suspendida"] for k,v in profiles.items() if v.get("api",{}).get("suspendida")}
            require(shown.keys().isdisjoint(paused) and additions == {**shown,**paused} and
                    len(shown) == total["ampliables"] and sum(map(len,shown.values())) == total["nuevos"],
                    "Ampliaciones sin respaldo en la lectura")
            if "conciliacion" in total:
                stats=total["conciliacion"]
                decision=load(motor/"beta_conciliacion.json")
                references=load(WEB/"tools-beta/ica_20261218.json")
                require(decision["masivo"]==identity and integrated["fuentes_ica"]==references["fuentes"],
                        "Edición de los controles de fuente incompatible")
                n=0
                for k,source in decision["series"].items():
                    if k not in profiles:
                        continue
                    record=profiles[k].get("csv")
                    expected={**source,**decision["fuentes"][source["distribucion"]]}
                    expected.pop("respuesta",None)
                    require(record==expected,"Divergencia en CSV "+k)
                    n+=1
                require(stats["csv"]==n==sum("csv" in x for x in profiles.values()) and
                        stats["periodos"]==sum(sum(x.get("csv",{}).get("conteos",{}).values()) for x in profiles.values()),
                        "Recuento incompleto de distribuciones")
                require(stats["suspendidas"]==len(paused) and stats["retenidas"]==sum(map(len,paused.values())),
                        "Divergencia de observaciones suspendidas")
                alerts=set()
                for k,ref in references["agregados"].items():
                    if k not in profiles:
                        continue
                    ficha=profiles[k]
                    original=load(root/("bloques/"+hashlib.sha256(k.encode()).hexdigest()[:2]+".json"))[k]
                    current=dict(original)
                    current.update(additions.get(k,[]))
                    diffs=[(f,current[f],v) for f,v in ref["valores"].items()
                           if current.get(f) is not None and abs(current[f]-v)>1e-6]
                    recorded=ficha.get("contraste_indec",{}).get("diferencias",[])
                    require(diffs==[(x["fecha"],x["valor"],x["oficial"]) for x in recorded],
                            "Control de valores INDEC distinto del anexo "+k)
                    if diffs:
                        alerts.add(k)
                        require(ficha["estado"]=="revision" and k not in shown,"Se habilitó una ampliación con alertas "+k)
                require(stats["alertas"]==len(alerts) and set(paused)==alerts.intersection(additions),
                        "Suspensión sin evidencia del INDEC")
            else:
                require(not paused,"Falta la evidencia de las suspensiones")
    return m


def verify(site, motor, web=WEB):
    hashes = inventory(site)
    state = read_js(site / "estado_publico.js", "ECO_ESTADO")
    base = verified_base(site)
    require(state["version"] == 1 and state["datos"] == state["publicacion"]["candidato"] == base["id"]
            and hashes["manifiesto_datos.js"] == digest(motor / "manifiesto_datos.js")
            and state["release"] == (motor / "releases/ACTUAL").read_text().strip(),
            "Versión de datos divergente")
    historical, eph = check_history(site, web, hashes, state)
    bulk = check_catalog(site, motor, hashes, state)
    scripts = check_files(site, web, motor, hashes, base, historical, bulk)
    return {"version": 1, "datos": state["datos"], "catalogo": bulk["id"], "release": state["release"],
            "eph": eph, "archivos": len(hashes), "scripts": scripts, "series": bulk["series"], "sha256": hashes}


def save(report, dest, site):
    require(not dest.resolve().is_relative_to(site.resolve()), "La evidencia debe quedar fuera del sitio")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for k in ("sitio", "motor", "out"):
        parser.add_argument("--" + k, required=True, type=Path)
    args = parser.parse_args()
    result = verify(args.sitio, args.motor)
    save(result, args.out, args.sitio)
    print("PAQUETE_VERIFICADO", json.dumps({k:v for k,v in result.items() if k != "sha256"}))
