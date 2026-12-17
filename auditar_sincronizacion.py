"""Auditoría independiente de una corrida real del actualizador (revisión 06, punto 70).

Para cada serie de la corrida vuelve a leer los crudos guardados con pandas (sin usar el código del actualizador), recalcula el
último período cerrado con la regla de agregación del catálogo y lo compara con lo publicado. También informa la evidencia de
descarga (URL, estado HTTP, bytes y SHA-256 de cada página), los conteos, el rango de fechas, las revisiones y las alertas.

Uso: python auditar_sincronizacion.py CARPETA_BASE CARPETA_PUBLICA [salida.json]
"""
import glob, hashlib, json, os, sys
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import actualizar_datos as ad  # solo para leer data.js publicado (leer_publicado), no para recalcular

base, pub = sys.argv[1], sys.argv[2]
salida = sys.argv[3] if len(sys.argv) > 3 else os.path.join(base, "auditoria_sincronizacion.json")
cat = json.load(open(ad.CATALOGO, encoding="utf-8"))["series"]
reg = [json.loads(l) for l in open(os.path.join(base, "registro_actualizaciones.jsonl"), encoding="utf-8")]
rid = reg[-1]["corrida"]
reg = [l for l in reg if l["corrida"] == rid]
revs = [json.loads(l) for l in open(os.path.join(base, "revisiones.jsonl"), encoding="utf-8")] if os.path.exists(os.path.join(base, "revisiones.jsonl")) else []


def leer_crudos(clave, src):
    """Devuelve una Serie de pandas con las observaciones nativas de los crudos de esa fuente en esta corrida."""
    pat = os.path.join(base, "crudos", src["fuente"], clave, f"{rid}_{src['fuente']}_*")
    fs = sorted(f for f in glob.glob(pat) if not f.endswith(".meta.json"))
    ev, obs = [], []
    for f in fs:
        b = open(f, "rb").read(); meta = json.load(open(f.rsplit(".", 1)[0] + ".meta.json", encoding="utf-8")) if os.path.exists(f.rsplit(".", 1)[0] + ".meta.json") else {}
        ok = hashlib.sha256(b).hexdigest() == meta.get("sha256")
        ev.append({"archivo": os.path.relpath(f, base), "url": meta.get("url"), "estado": meta.get("estado_http"), "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(), "huella_coincide": ok, "consultado": meta.get("consulta")})
        if src["fuente"] == "datosgob":
            obs += [(r[0], r[1]) for r in json.loads(b)["data"]]
        elif src["fuente"] == "bcra":
            obs += [(x["fecha"], x["valor"]) for x in json.loads(b)["results"][0]["detalle"]]
        elif src["fuente"] == "argdatos":
            j = json.loads(b)
            obs += [(x["fecha"], x.get("venta", x.get("valor"))) for x in j]
        elif src["fuente"] == "bcracamb":
            mon, campo = src["id"].split("#"); cv = "tipoPase" if campo == "pase" else "tipoCotizacion"
            for r in json.loads(b)["results"]:  # un día con cotizaciones distintas se descarta (misma regla que el actualizador)
                vs = {d.get(cv) or None for d in r["detalle"] if d.get("codigoMoneda") == mon}
                if vs:
                    obs.append((r["fecha"], vs.pop() if len(vs) == 1 else None))
    s = pd.Series({pd.Timestamp(d): (None if v is None else float(v) * src.get("escala", 1)) for d, v in obs}, dtype="float64").sort_index()
    return s, ev


filas = []
for l in reg:
    k, c = l["serie"], cat[l["serie"]]
    src = c["fuentes"][-1] if (l.get("hasta") and len(c["fuentes"]) > 1) else c["fuentes"][0]
    fila = {"serie": k, "resultado": l["resultado"], "motivo": l.get("motivo"), "fuentes": [f"{x['fuente']}:{x['id']}" for x in c["fuentes"]]}
    try:
        s, ev = leer_crudos(k, src)
        fila["evidencia"] = ev
        fila["observaciones_nativas"] = int(s.notna().sum()); fila["desde"] = str(s.index.min().date()) if len(s) else None; fila["hasta_nativo"] = str(s.index.max().date()) if len(s) else None
        p = ad.leer_publicado(k, os.path.join(pub, "data.js"))[0]
        if p and l.get("hasta"):
            per = l["hasta"]; t = pd.Period(per, "Q" if c.get("f") == "T" else "M")
            nat = src.get("frecuencia_nativa", "M")
            sub = s[(s.index >= t.start_time) & (s.index <= t.end_time)].dropna()
            tipo = c.get("tipo"); agg = src.get("agregacion")
            regla = "fin" if agg == "end_of_period" or tipo == "stock" else "suma" if tipo == "flujo" and nat != "D" and c.get("f") == "T" else "prom"
            if nat != "D" and c.get("f") == "M":
                regla = "dato mensual"; ind = sub.iloc[-1] if len(sub) else None
            elif nat != "D" and c.get("f") == "T" and (len(sub) == 1):
                regla = "dato trimestral"; ind = sub.iloc[-1]
            else:
                ind = sub.iloc[-1] if regla == "fin" else sub.sum() if regla == "suma" else sub.mean()
            paso = 3 if c.get("f") == "T" else 1
            j = (ad.mi(per) - (2 if paso == 3 else 0) - ad.mi(p["start"])) // paso
            publ = p["v"][j] if 0 <= j < len(p["v"]) else None
            dif = None if ind is None or publ is None else abs(publ - ind) / max(1.0, abs(ind))
            fila.update({"ultimo_periodo": per, "regla": regla, "publicado": publ, "recalculado": None if ind is None else float(ind), "dif_relativa": dif, "coincide": dif is not None and dif < 1e-9, "n_obs_periodo": int(len(sub))})
        rv = [r for r in revs if r.get("serie") == k and r.get("release") == rid]
        fila["revisiones"] = len(rv)
        fila["revision_max"] = max((abs(r["ahora"] - r["antes"]) / max(1, abs(r["antes"])) for r in rv if r.get("antes") is not None and r.get("ahora") is not None), default=0)
        fila["alertas"] = l.get("alertas") or []
        fila["tramo_manual"] = l.get("tramo_manual")
        if fila["tramo_manual"] and fila.get("ultimo_periodo", "") >= fila["tramo_manual"]["desde"]:
            fila.pop("coincide", None); fila["nota"] = "el último período es del tramo cargado a mano que declara el catálogo; la API cubre hasta " + str(fila.get("hasta_nativo"))
    except Exception as e:  # noqa: BLE001
        fila["error_auditoria"] = str(e)
    filas.append(fila)
res = {"corrida": rid, "series": len(filas), "publicadas": sum(1 for f in filas if f["resultado"].startswith("publicada")), "sin_cambios": sum(1 for f in filas if f["resultado"].startswith("sin cambios")),
       "rechazadas": [f["serie"] for f in filas if f["resultado"].startswith("rechazada")], "fallidas": [f["serie"] for f in filas if f["resultado"].startswith("falla")],
       "recalculo_coincide": sum(1 for f in filas if f.get("coincide")), "tramo_manual": [f["serie"] for f in filas if f.get("nota")], "recalculo_difiere": [(f["serie"], f.get("publicado"), f.get("recalculado")) for f in filas if "coincide" in f and not f["coincide"]],
       "huellas_ok": all(e["huella_coincide"] for f in filas for e in f.get("evidencia", [])), "paginas_descargadas": sum(len(f.get("evidencia", [])) for f in filas), "detalle": filas}
json.dump(res, open(salida, "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=float)
print(f"Corrida {rid}: {res['series']} series, {res['publicadas']} publicadas, {res['sin_cambios']} sin cambios, rechazadas {res['rechazadas']}, fallidas {res['fallidas']}. "
      f"Recálculo independiente: coincide en {res['recalculo_coincide']}, difiere en {res['recalculo_difiere']}, tramo manual en {res['tramo_manual']}. {res['paginas_descargadas']} páginas, huellas {'correctas' if res['huellas_ok'] else 'con errores'}.")
