"""Ensamblar un motor EPH candidato en otro directorio. Nunca publica ni edita el motor."""
import argparse
import json
import shutil
import tempfile
from pathlib import Path
from preparar_sitio import construir, verificar
from promover_eph_candidato import (
    AGGREGATES, MANIFEST, checked_report, file_hash, micro_files, read_js, unique_keys,
    verified_base, verify_candidate,
)
from vigencia_eph import compare_known, nextq, validate_new
from canastas_eph import REGIONS
from recuperar_eph import FIELDS


def require(ok, message):
    if not ok:
        raise ValueError(message)


def copy_motor(source, dest):
    """No compartir inodos de datos, credenciales del checkout ni enlaces con el motor."""
    def exclude(folder, names):
        ignored = {".git", "__pycache__"}
        for name in set(names) - ignored:
            if (Path(folder)/name).is_symlink():
                raise ValueError("Enlace en el motor: " + name)
        return ignored
    shutil.copytree(source, dest, ignore=exclude)


def micro(root, q, kind):
    raw = (root/f"microdatos/{kind}_{q}.js").read_text(encoding="utf8").strip()
    prefix = (f'(window.EPH_Q=window.EPH_Q||{{}})["{q}"]=' if kind == "eph"
              else f"window.EPH_HOG=window.EPH_HOG||{{}};window.EPH_HOG['{q}']=")
    require(raw.startswith(prefix) and raw.endswith(";"), "Trimestre de microdatos divergente")
    data = json.loads(raw[len(prefix):-1], object_pairs_hook=unique_keys)
    expected = ("ag rg sx ed ne es co fo y h w wi pa k5 k14 du jb hh" if kind == "eph"
                else "rg ag itf ae n k k14 may jub el w cbt cba")
    require(set(data) == set(expected.split()), "Esquema de microdatos inesperado")
    n = len(data["w"])
    require(n > 0 and all(isinstance(col, list) and len(col) == n for key, col in data.items()
                         if key not in ("cbt", "cba")), "Columnas de microdatos inconsistentes")
    return data


def compact_hashes(root, manifest):
    """Verificar contra los JS firmados cada columna compartida de los JSON opcionales."""
    known = {name for name in manifest["archivos"] if name.startswith("microdatos/")}
    allowed = {name[:-3] + ".json" for name in known if name.startswith("microdatos/eph_")}
    actual = {p.relative_to(root).as_posix() for p in (root/"microdatos").rglob("*")}
    require(known <= actual <= known | allowed, "Archivos ajenos en microdatos")
    checks = {}
    for name in sorted(actual - known):
        records = json.loads((root/name).read_bytes(), object_pairs_hook=unique_keys)
        people = micro(root, Path(name).stem[4:], "eph")
        require(set(records) == set(FIELDS) | {"h"} and all(people[k] == v for k,v in records.items()),
                "Compacto divergente de personas: " + name)
        checks[name] = file_hash(root, name)
    return checks


def validate_history(motor, result, quarantine, report):
    """Comparar prefijos históricos y cruzar cada alta con las tablas y el compacto de origen."""
    def pair(file, name):
        return read_js(motor/file, name), read_js(result/file, name)

    old, series = pair("eph_series.js", "EPH_SERIES")
    before, poverty = pair("eph_pobreza.js", "EPH_POB")
    old_ag, ag = pair("eph_aglo.js", "EPH_AGLO")
    old_tr, transitions = pair("eph_trans.js", "EPH_TRANS")
    old_des, des = pair("eph_desoc.js", "EPH_DESOC")
    added = [x["trimestre"] for x in report["nuevos"]]
    qs = old["q"] + added
    require(all(nextq(a) == b for a, b in zip(qs, qs[1:])), "Calendario discontinuo")
    require(series["q"] == poverty["q"] == des["qs"] == qs
            and poverty["micro"] == before["micro"] + added and poverty["meta"]["ref"] == qs[-1],
            "Calendarios de resultados divergentes")
    require(all(len(x) == len(qs) for x in (series["nat"], poverty["nat"], poverty["reg"])),
            "Faltan agregados nacionales o regionales")
    require([t["q"] for t in transitions] == qs[:-1], "Transiciones incompletas")
    require(set(des) == set(old_des) and all(len(des[k]) == len(des["q"]) for k in des if k != "qs")
            and all(isinstance(i, int) and 0 <= i < len(qs)-1 for i in des["q"]),
            "Columnas longitudinales inconsistentes")
    prefixes = [(old["nat"], series["nat"]), (old_tr, transitions)]
    prefixes += [(before[k], poverty[k]) for k in ("nat", "reg")]
    prefixes += [(old_des[k], des[k]) for k in old_des]
    require(all(y[:len(x)] == x for x, y in prefixes), "Se alteraron observaciones históricas")
    for a, b in [(before["sem"], poverty["sem"])] + [
            (before["meta"][k], poverty["meta"][k]) for k in ("cbt", "pob")]:
        require(all(k in b and b[k] == v for k, v in a.items()), "Se alteraron metadatos históricos")
    for original, merged in ((old_ag, ag), (before["agl"], poverty["agl"])):
        require(len(merged) == len(original) + 32 * len(added), "Cobertura territorial inesperada")
        # Los archivos históricos no están ordenados cronológicamente.
        indexed = {(row["q"],row["ag"]):row for row in merged}
        require(len(indexed) == len(merged) and all(indexed.get((r["q"],r["ag"])) == r for r in original),
                "Aglomerados históricos alterados o duplicados")
    sizes = {}
    for i, item in enumerate(report["nuevos"], start=len(old["q"])):
        q = qs[i]
        rows = json.loads((quarantine/f"eph_{q}.json").read_bytes(), object_pairs_hook=unique_keys)
        validate_new(rows, item)
        require(compare_known(item, series["nat"][i]), "Indicadores distintos del control de origen")
        people, homes = micro(result, q, "eph"), micro(result, q, "hog")
        require(all(people[k] == rows[k] for k in rows), "Personas distintas del compacto de origen")
        for table in (ag, poverty["agl"]):
            ids = [x["ag"] for x in table if x["q"] == q]
            require(len(set(ids)) == len(ids) and set(ids) == set(rows["ag"]), "Aglomerados divergentes")
        regions = set(map(str, REGIONS))
        require(set(poverty["reg"][i]) == set(series["nat"][i]["reg"]) == regions
                and set(homes["rg"]) == REGIONS and set(homes["cbt"]) == set(homes["cba"]) == regions
                and homes["cbt"] == poverty["meta"]["cbt"][q], "Regiones o canastas divergentes")
        population = sum(w * n for w, n in zip(homes["w"], homes["n"], strict=True))
        require(population > 0 and population == poverty["meta"]["pob"][q], "Población de hogares divergente")
        sizes[q] = {"personas":len(people["w"]), "hogares":len(homes["w"]), "poblacion_ponderada":population}
    return sizes


def integrate(motor, quarantine, candidate, dest, web=None):
    roots = [motor, quarantine, candidate] + ([web] if web is not None else [])
    require(not dest.exists() and not dest.is_symlink() and all(
        not p.is_symlink() and not dest.resolve().is_relative_to(p.resolve()) for p in roots),
        "El destino debe ser nuevo y ajeno a los orígenes")
    base = verified_base(motor)
    target = verify_candidate(motor, quarantine, candidate)
    report, digest = checked_report(motor, quarantine)
    added = [item["trimestre"] for item in report["nuevos"]]
    changes = AGGREGATES | micro_files(added) | {MANIFEST}
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as td:
        out = Path(td)/"motor"
        copy_motor(motor, out)
        compact_hashes(out, base)
        for f in changes:
            shutil.copyfile(candidate/f, out/f)
        for q in added:
            shutil.copyfile(quarantine/f"eph_{q}.json", out/f"microdatos/eph_{q}.json")
        require(verified_base(out) == target and verificar(out) == target["id"], "Motor ensamblado divergente")
        sizes = validate_history(motor, out, quarantine, report)
        proof = {"estado":"integrado_en_aislamiento", "base":base["id"], "candidato":target["id"],
                 "sha256_promocion":file_hash(candidate, "promocion.json"), "sha256_vigencia":digest,
                 "archivos":len(target["archivos"]), "altas":sizes, "sitio_verificado":False,
                 "compactos_sha256":compact_hashes(out, target)}
        if web is not None:
            site = Path(td)/"sitio"
            construir(web, out, site, "EPH en aislamiento")
            require(verified_base(site) == target and verificar(site) == target["id"] and
                    compact_hashes(site,target) == proof["compactos_sha256"],
                    "La preparación del sitio alteró los datos")
            proof.update(sitio_verificado=True, sha256_index=file_hash(site, "index.html"))
        require(verified_base(motor) == base and verify_candidate(motor, quarantine, candidate) == target,
                "Los orígenes cambiaron durante la integración")
        (out/"integracion_eph.json").write_text(json.dumps(proof, indent=2), encoding="utf8")
        out.rename(dest)
        return proof


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for key in ("motor", "quarantine", "candidate", "dest", "web"):
        parser.add_argument("--" + key, type=Path, required=key != "web")
    print("EPH_INTEGRACION", json.dumps(integrate(**vars(parser.parse_args()))), flush=True)
