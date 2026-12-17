"""Canastas regionales. La instantánea mensual y sus contrastes no son datos publicados."""
import argparse
import ast
import datetime as dt
import hashlib
import json
import math
import os
from pathlib import Path
import re
import time
import urllib.error
import urllib.parse
import urllib.request

NAMES = {1: "GBA", 40: "Noroeste", 41: "Noreste", 42: "Cuyo", 43: "Pampeana", 44: "Patagonia"}
REGIONS = set(NAMES)
IDS = {kind: {str(r): f"444.1_CANASTA_{prefix}{name}_0_0_26_47" for r, name in NAMES.items()}
       for kind, prefix in (("CBA", "BARIA"), ("CBT", "batot"))}
SOURCE = "INDEC / API Series de Tiempo de Datos Argentina"
API = "https://apis.datos.gob.ar/series/api/series/"
TOL = {"CBA": 0.005, "CBT": 0.5}  # datos_extra.py almacena centavos y pesos respectivamente.


def quarterly(payload, quarters):
    """El promedio se calcula exclusivamente sobre tres niveles mensuales observados."""
    if not isinstance(payload.get("fuente"), str) or not payload["fuente"].strip():
        raise ValueError("Fuente de canastas ausente")
    s = payload.get("series")
    if not isinstance(s, dict) or set(s) != set(IDS):
        raise ValueError("Se requieren CBA y CBT")
    for kind in IDS:
        if not isinstance(s[kind], dict) or set(s[kind]) != set(IDS[kind]):
            raise ValueError("Cobertura regional incompleta")
    out = {k: {r: {} for r in REGIONS} for k in IDS}
    seen = set()
    for q in quarters:
        if not isinstance(q, str) or not re.fullmatch(r"20[0-9]{2}T[1-4]", q) or q in seen:
            raise ValueError("Trimestre inválido o repetido")
        seen.add(q)
        end = int(q[-1]) * 3
        months = [f"{q[:4]}-{m:02d}" for m in range(end - 2, end + 1)]
        for r in REGIONS:
            levels = {}
            for kind in IDS:
                obs = s[kind][str(r)]
                if not isinstance(obs, dict):
                    raise ValueError("Observaciones mal formadas")
                values = [obs.get(m) for m in months]
                if any(type(v) not in (int, float) or not math.isfinite(v) or v <= 0 for v in values):
                    raise ValueError(f"Canasta incompleta: {kind} {r} {q}")
                levels[kind] = values
                out[kind][r][q] = math.fsum(values) / 3
            if any(t < a for t, a in zip(levels["CBT"], levels["CBA"], strict=True)):
                raise ValueError(f"CBT mensual inferior a CBA: {r} {q}")
    if not seen:
        raise ValueError("Sin trimestres de referencia")
    return out


def parse_response(result, sid):
    meta = result.get("meta", [])
    if len(meta) != 2 or meta[1].get("field", {}).get("id") != sid:
        raise ValueError("La API no confirmó el identificador solicitado: " + sid)
    rows = result.get("data")
    if not rows or result.get("count", len(rows)) != len(rows):
        raise ValueError("Serie vacía o respuesta truncada: " + sid)
    obs = {}
    for date, value in rows:
        if not isinstance(date, str) or not re.fullmatch(r"20[0-9]{2}-(?:0[1-9]|1[0-2])-01", date):
            raise ValueError("Fecha mensual inválida: " + str(date))
        month = date[:7]
        if month in obs:
            raise ValueError("Mes duplicado: " + month)
        # Un faltante futuro no invalida meses completos anteriores. Nunca se rellena.
        if value is not None and (type(value) not in (float, int) or not math.isfinite(value) or value <= 0):
            raise ValueError("Nivel mensual inválido: " + sid + " " + month)
        obs[month] = value
    return obs


def download(sid):
    url = API + "?" + urllib.parse.urlencode({"ids": sid, "start_date": "2016-04-01", "limit": 1000})
    request = urllib.request.Request(url, headers={"User-Agent": "ECONOMIA-Argentina/actualizador",
                                                    "Accept": "application/json"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                if not response.url.startswith(API):
                    raise ValueError("Redirección a un origen inesperado")
                raw = response.read(2_000_001)
                if len(raw) > 2_000_000:
                    raise ValueError("Respuesta excesiva para una serie mensual")
            return parse_response(json.loads(raw), sid)
        except (TimeoutError, urllib.error.URLError) as exc:
            if isinstance(exc, urllib.error.HTTPError) and exc.code not in (408, 429, 500, 502, 503, 504):
                raise
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def fetch_official():
    path, sha = os.getenv("EPH_CANASTAS_ARCHIVO"), os.getenv("EPH_CANASTAS_SHA256")
    if path or sha:
        if not path or not sha:
            raise ValueError("Referencia incompleta a la instantánea de canastas")
        raw = Path(path).read_bytes()
        if hashlib.sha256(raw).hexdigest() != sha:
            raise ValueError("La instantánea de canastas cambió")
        report = json.loads(raw)
        if report.get("ids") != IDS or report.get("fuente") != SOURCE or not report.get("contraste", {}).get("aprobado"):
            raise ValueError("Canastas sin contraste histórico aprobado")
        return report
    series = {kind: {r: download(sid) for r, sid in mapping.items()} for kind, mapping in IDS.items()}
    return {"fuente": SOURCE, "url": API, "series": series, "ids": IDS,
            "descarga_utc": dt.datetime.now(dt.timezone.utc).isoformat()}


def reference(path):
    # No ejecutar el módulo de datos para extraer las dos tablas literales.
    tree = ast.parse(path.read_text(encoding="utf8"))
    tables = {e.targets[0].id: ast.literal_eval(e.value) for e in tree.body
              if isinstance(e, ast.Assign) and getattr(e.targets[0], "id", None) in IDS}
    if set(tables) != set(IDS) or any(set(d) != REGIONS for d in tables.values()):
        raise ValueError("Tablas regionales históricas incompletas")
    qs = [f"{2016 + i // 4}T{i % 4 + 1}" for i in range(1, 42)]
    return {k: {r: dict(zip(qs, map(float, v.split()), strict=True)) for r, v in d.items()}
            for k, d in tables.items()}


def compare(values, history):
    differences, n = [], 0
    for kind, regions in history.items():
        for region, series in regions.items():
            for q, expected in series.items():
                actual = values[kind][region][q]
                if not math.isfinite(expected) or expected <= 0:
                    raise ValueError("Valor de referencia inválido")
                n += 1
                if abs(expected - actual) > TOL[kind] + 1e-9:
                    differences.append({"serie": kind, "region": region, "trimestre": q,
                                        "historico": expected, "api": actual})
    if n == 0:
        raise ValueError("Sin referencia")
    return {"comparaciones": n, "tolerancia_por_redondeo": TOL, "diferencias": differences,
            "aprobado": not differences}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--quarter", default="2026T2")
    p.add_argument("--historico", type=Path)
    p.add_argument("--vigencia", type=Path)
    args = p.parse_args()
    history = reference(args.historico) if args.historico else None
    qs = set(history["CBA"][1]) if history else set()
    qs.add(args.quarter)
    if args.vigencia:
        release = json.loads(args.vigencia.read_text(encoding="utf8"))
        qs.add(release["ultimo_certificado"])
        qs.update(item["trimestre"] for item in release["nuevos"])
    payload = fetch_official()
    values = quarterly(payload, sorted(qs))
    result = {**payload, "quarter": args.quarter, "trimestres": sorted(qs), "values": values}
    if history:
        result["contraste"] = compare(values, history)
        print("CANASTAS_CONTRASTE", json.dumps(result["contraste"]), flush=True)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(result, indent=2, allow_nan=False, sort_keys=True).encode()
    args.out.write_bytes(data)
    if history and not result["contraste"]["aprobado"]:
        raise ValueError("Hay revisiones o divergencias en las canastas históricas. Se conserva la base.")
    sha = hashlib.sha256(data).hexdigest()
    print("CANASTAS_OFICIALES", len(qs), "trimestres", min(qs), max(qs), "SHA256", sha, flush=True)
    if history and os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf8") as f:
            print("sha256=" + sha, file=f)


if __name__ == "__main__":
    main()
