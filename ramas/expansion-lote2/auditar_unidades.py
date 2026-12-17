"""Auditoría semántica de unidades del catálogo estable contra los metadatos de la fuente (revisión 11, punto 111).

Para cada serie de datos.gob.ar y del BCRA compara la moneda y la escala que declara el catálogo con las que informa la fuente
(errores críticos: pesos contra dólares, miles contra millones). Con --corregir pone la unidad de la fuente en el catálogo y
agrega unidad_fuente, así el actualizador verifica la unidad en cada corrida y rechaza un cambio. Deja auditoria_unidades.json.
Uso: python ramas/expansion-lote2/auditar_unidades.py [--corregir]
"""
import json, os, re, sys, time, urllib.parse, urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(AQUI))
UA = {"User-Agent": "ECONOMIA-Argentina/auditoria-unidades"}


def get(u):
    for i in range(4):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90))
        except Exception as e:  # noqa: BLE001
            err = e; time.sleep(2 * (i + 1))
    raise RuntimeError(f"{u}: {err}")


def moneda_escala(u):
    """(moneda, escala) de una unidad monetaria, o None si la unidad no es monetaria."""
    u = (u or "").lower().strip()
    mon = "US$" if re.search(r"us\$|usd|dólar|dolar", u) and not re.search(r"por (us\$|dólar|dolar)", u) else "$" if re.search(r"\$|pesos|ars", u) and not re.search(r"por (us\$|dólar|dolar)|por mes|por unidad|por habitante", u) else None
    if mon is None:
        return None
    esc = "miles de millones" if "miles de millones" in u else "millones" if "millones" in u else "miles" if "miles" in u else "unidades"
    return (mon, esc)


def unidad_plataforma(mon, esc):
    return f"{mon} {esc}" if esc != "unidades" else ("$ corrientes" if mon == "$" else "US$")


def main():
    cat = json.load(open(os.path.join(ROOT, "catalogo_series.json"), encoding="utf-8"))
    S = cat["series"]; out = {"criticos": {}, "verificadas": 0, "sin_metadatos": []}
    dg = [(k, c["fuentes"][0]["id"]) for k, c in S.items() if c["fuentes"][0]["fuente"] == "datosgob"]
    meta = {}
    for i in range(0, len(dg), 20):
        ids = [x[1] for x in dg[i:i + 20]]
        j = get("https://apis.datos.gob.ar/series/api/series/?" + urllib.parse.urlencode({"ids": ",".join(ids), "limit": 1, "metadata": "full", "format": "json"}))
        for id_, m in zip(ids, j["meta"][1:]):
            meta[id_] = (m.get("field") or {}).get("units")
        time.sleep(0.3)
    bc = {}
    off = 0
    while True:
        p = get(f"https://api.bcra.gob.ar/estadisticas/v4.0/monetarias?limit=1000&offset={off}")
        bc.update({str(x["idVariable"]): x for x in p["results"]}); off += len(p["results"])
        if len(p["results"]) < 1000:
            break
    for k, c in S.items():
        f0 = c["fuentes"][0]
        uf = meta.get(f0["id"]) if f0["fuente"] == "datosgob" else (bc.get(f0["id"]) or {}).get("unidadExpresion") if f0["fuente"] == "bcra" else None
        if uf is None:
            if f0["fuente"] in ("datosgob", "bcra"):
                out["sin_metadatos"].append(k)
            continue
        out["verificadas"] += 1
        a, b = moneda_escala(c.get("unidad")), moneda_escala(uf)
        if a and b and a != b and c.get("auditoria_semantica"):  # la unidad ya se resolvió con evidencia (por ejemplo depu, revisión 10, punto 103)
            out.setdefault("documentadas", {})[k] = {"catalogo": c.get("unidad"), "fuente": uf, "evidencia": c["auditoria_semantica"][:200]}
            continue
        if a and b and a != b:
            out["criticos"][k] = {"catalogo": c.get("unidad"), "fuente": uf, "corregida": unidad_plataforma(*b), "nombre": c.get("nombre")}
            if "--corregir" in sys.argv:
                c["unidad"] = unidad_plataforma(*b)
                c.setdefault("notas_auditoria", []).append(f"2026-12-14 (revisión 11, punto 111): la unidad del catálogo era «{a[0]} {a[1]}» y la fuente informa «{uf}»; se corrigió la escala.")
        if f0["fuente"] == "datosgob" and "--corregir" in sys.argv and not c.get("unidad_fuente"):
            c["unidad_fuente"] = uf
    json.dump(out, open(os.path.join(AQUI, "auditoria_unidades.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    if "--corregir" in sys.argv:
        json.dump(cat, open(os.path.join(ROOT, "catalogo_series.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"verificadas {out['verificadas']}; errores críticos de moneda o escala: {len(out['criticos'])}; sin metadatos: {len(out['sin_metadatos'])}")
    for k, v in out["criticos"].items():
        print(f"  {k}: catálogo «{v['catalogo']}», fuente «{v['fuente']}» → {v['corregida']}")


if __name__ == "__main__":
    main()
