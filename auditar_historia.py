"""Auditoría histórica independiente de las series publicadas (revisión 07, punto 76).

Recalcula con pandas TODA la historia de cada serie a partir de los crudos guardados en una corrida, sin usar el código del
actualizador, y la compara período por período con lo publicado en data.js. Lo publicado se lee ejecutando data.js con Node,
también sin pasar por el actualizador.

Reglas documentadas que se aplican (las mismas que declara el catálogo, implementadas de nuevo):
- escala de la fuente; frecuencia nativa; agregación por tipo (stock: cierre, flujo: suma, resto: promedio) o la que declare
  la fuente (end_of_period, avg, sum);
- cobertura: con fuente diaria, o trimestral armada con meses, un período cerrado necesita al menos la cobertura mínima de
  observaciones (75% de los días hábiles o de los meses); el período abierto queda fuera (dato parcial);
- solo períodos cerrados: nada del mes en curso ni posterior;
- empalme: la primera fuente manda; las siguientes solo agregan períodos posteriores al último de la principal.

Cada período publicado queda en una de estas clases: coincide, tramo manual declarado, valor retenido por la protección de la
historia, retiro oficial, anterior a la cobertura de la fuente, o SIN EXPLICAR. Una diferencia numérica o un período sin
explicar bloquea el release (lo usa actualizar_datos.py antes de publicar) y su evidencia va a cuarentena.

Uso: python auditar_historia.py CARPETA_BASE ARCHIVO_DATA_JS [CORRIDA] [--series a,b,c] [--salida informe.json]
"""
import calendar, datetime as dt, glob, json, os, subprocess, sys
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
TOL = 1e-8  # lo publicado se guarda con 10 cifras significativas


def leer_data_js(path):
    """Evalúa data.js con Node y devuelve el objeto ECO_DATA (independiente del parser del actualizador)."""
    js = "global.window={};eval(require('fs').readFileSync(process.argv[1],'utf8'));process.stdout.write(JSON.stringify(window.ECO_DATA))"
    return json.loads(subprocess.run(["node", "-e", js, path], capture_output=True, text=True, check=True).stdout)


def per_m(ts):
    return ts.year * 12 + ts.month - 1


def lab(t):
    return f"{t // 12:04d}-{t % 12 + 1:02d}"


def habiles(t):
    y, m = t // 12, t % 12 + 1
    return len(pd.bdate_range(dt.date(y, m, 1), dt.date(y, m, calendar.monthrange(y, m)[1])))


def obs_de_crudos(crudos, rid, clave, src):
    if rid == "ultima":  # reconstrucción sin conexión: los crudos de la última corrida guardada de esa serie (como hace el actualizador)
        metas = sorted(glob.glob(os.path.join(crudos, src["fuente"], clave, "*.meta.json")))
        if not metas:
            return pd.Series(dtype="float64")
        rid = os.path.basename(metas[-1]).split("_")[0]
    pat = os.path.join(crudos, src["fuente"], clave, f"{rid}_{src['fuente']}_*")
    if src.get("formato_cuentas"):
        return obs_cuentas_indec(crudos, pat, src)
    obs = []
    for f in sorted(x for x in glob.glob(pat) if not x.endswith(".meta.json")):
        mf = f.rsplit(".", 1)[0] + ".meta.json"
        meta = json.load(open(mf, encoding="utf-8")) if os.path.exists(mf) else {}
        if meta.get("estado_http") not in (None, 200):
            continue  # respuestas de error (se reintentó): no son datos
        if src["fuente"] == "indec":
            if src["id"] in ("pibn","pibr"):
                import xlrd
                t=xlrd.open_workbook(f).sheet_by_name("cuadro 8" if src["id"]=="pibn" else "cuadro 1")
                fila=next(i for i in range(t.nrows) if str(t.cell_value(i,0)).strip()=="B1b")
                year=None
                for col in range(2,t.ncols):
                    cab=str(t.cell_value(3,col)).strip()[:4]
                    if cab.isdigit(): year=int(cab)
                    etiqueta=str(t.cell_value(4,col)).strip().lower()
                    if year and etiqueta and etiqueta[0] in "1234" and "trimestre" in etiqueta:
                        val=t.cell_value(fila,col)
                        if isinstance(val,(int,float)):
                            obs.append((f"{year:04d}-{3*int(etiqueta[0])-2:02d}-01",float(val)))
            elif src["id"] == "ipc":
                import csv
                raw = open(f,"rb").read()
                try: txt = raw.decode("utf-8-sig")
                except UnicodeDecodeError: txt = raw.decode("cp1252")
                dialect = csv.Sniffer().sniff(txt[:8192], delimiters=";,\t")
                for row in csv.DictReader(txt.splitlines(), dialect=dialect):
                    if row["Codigo"].strip()==src.get("codigo","0") and row["Region"].strip().casefold()==src.get("region","Nacional").casefold():
                        d=row["Periodo"]; valor=row[src.get("columna","Indice_IPC")].strip()
                        if valor in ("NA","") and src.get("columna")=="v_m_IPC" and d=="201612":
                            continue
                        obs.append((d[:4]+"-"+d[4:6]+"-01",float(valor.replace(",","."))))
            else:
                import xlrd
                libro=xlrd.open_workbook(f)
                hoja,yc,mc,vc=("Tabla",0,1,4) if src["id"]=="emae" else ("Cuadro 1",1,2,7)
                t=libro.sheet_by_name(hoja)
                months="enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
                year=None
                for i in range(t.nrows):
                    y=t.cell_value(i,yc); m=str(t.cell_value(i,mc)).strip().lower().split()[0] if str(t.cell_value(i,mc)).strip() else ""
                    m=m.strip("()*0123456789.")
                    ys=str(y).strip()[:4]
                    if ys.isdigit() and 2000<=int(ys)<=2100: year=int(ys)
                    if year and m in months:
                        v=t.cell_value(i,vc)
                        if v not in ("",None): obs.append((f"{year:04d}-{months.index(m)+1:02d}-01",float(v)))
            continue
        if f.endswith(".xlsx"):  # planilla del BCRA: se lee con pandas, de forma independiente del actualizador
            archivo, hoja, col = src["id"].split("#")
            t = pd.read_excel(f, sheet_name=hoja, header=None)
            enc = [i for i in range(10) if str(t.iloc[i, 0]).strip().lower().startswith("período")][0]
            j = [str(x).strip() for x in t.iloc[enc]].index(col)
            fechas = pd.to_datetime(t.iloc[enc + 1:, 0], errors="coerce")
            obs += [(str(d)[:10], float(v)) for d, v in zip(fechas, t.iloc[enc + 1:, j]) if pd.notna(d) and pd.notna(v)]
            continue
        txt = open(f, encoding="utf-8").read()
        if not txt.strip():
            continue
        if txt.lstrip().startswith(("{", "[")):
            j = json.loads(txt)
        else:  # CSV de FRED (fredgraph): fecha,valor
            filas = [l.split(",") for l in txt.strip().splitlines()[1:]]
            obs += [(a, None if b.strip() in (".", "") else float(b)) for a, b in filas]
            continue
        if src["fuente"] == "datosgob":
            obs += [(r[0], r[1]) for r in j["data"]]
        elif src["fuente"] == "bcra":
            obs += [(x["fecha"], x["valor"]) for x in j["results"][0]["detalle"]]
        elif src["fuente"] == "argdatos":
            obs += [(x["fecha"], x.get("venta", x.get("valor"))) for x in j]
        elif src["fuente"] == "bcracamb":  # cotizaciones del BCRA por moneda: pase (US$ por unidad) o cotización ($ por unidad)
            mon, campo = src["id"].split("#"); cv = "tipoPase" if campo == "pase" else "tipoCotizacion"
            for r in j["results"]:  # misma regla que el actualizador: un día con cotizaciones distintas se descarta
                vs = {d.get(cv) or None for d in r["detalle"] if d.get("codigoMoneda") == mon}
                if vs:
                    obs.append((r["fecha"], vs.pop() if len(vs) == 1 else None))
        elif src["fuente"] == "fred":
            obs += [(x["date"], None if x["value"] in (".", "") else float(x["value"])) for x in j.get("observations", [])]
    s = pd.Series({pd.Timestamp(d): (None if v is None else float(v) * src.get("escala", 1)) for d, v in obs}, dtype="float64").sort_index().dropna()
    if src.get("transformacion") == "variacion_mensual":
        if not s.empty and any(d != 1 for d in s.index.to_period("M").asi8[1:] - s.index.to_period("M").asi8[:-1]):
            raise ValueError("INDEC IPC: meses no consecutivos")
        s = (s.pct_change(fill_method=None) * 100).dropna()
    return s


def obs_cuentas_indec(crudos, pat, src):
    """Reconstrucción independiente de los niveles publicados desde el cuadro oficial."""
    import hashlib
    from cuentas_nacionales import ruta_crudo

    archivos = sorted(glob.glob(pat + ".meta.json"))
    if len(archivos) != 1:
        return pd.Series(dtype="float64")
    with open(archivos[0], encoding="utf-8") as f:
        meta = json.load(f)
    if meta["estado_http"] != 200 or not meta["archivo"]:
        return pd.Series(dtype="float64")
    path = ruta_crudo(os.path.dirname(archivos[0]), meta["archivo"], crudos)
    if hashlib.sha256(path.read_bytes()).hexdigest() != meta["sha256"]:
        raise ValueError(f"Huella divergente en {path.name}")
    anual = src.get("frecuencia_nativa") == "A"
    if src["formato_cuentas"] == "empalme_indec_1980_2005":
        hoja = pd.read_excel(path, sheet_name=0, header=None, engine="xlrd")
        periodos = hoja.iloc[:, 0]
        anios = pd.to_numeric(periodos, errors="coerce").ffill()
        meses = periodos.map({"I": 1, "II": 4, "III": 7, "IV": 10})
        if anual:
            meses = pd.to_numeric(periodos, errors="coerce").where(lambda a: a.isna(), 1)
        niveles = hoja.iloc[:, 26]
    else:
        hoja = pd.read_excel(path, sheet_name="cuadro 1", header=None, engine="xlrd")
        anios = pd.to_numeric(hoja.iloc[3].astype(str).str.extract(r"^(20\d{2})", expand=False), errors="coerce").ffill()
        meses = pd.to_numeric(hoja.iloc[4].astype(str).str.extract(r"^([1-4]).*trimestre", expand=False), errors="coerce") * 3 - 2
        niveles = hoja.loc[hoja.iloc[:, 0].astype(str).str.strip().eq(src["codigo"])].iloc[0]
    validas = anios.notna() & meses.notna() & niveles.notna()
    fechas = pd.to_datetime({"year": anios[validas].astype(int), "month": meses[validas].astype(int), "day": 1})
    return pd.Series(niveles[validas].astype(float).to_numpy(), index=fechas, dtype="float64").sort_index()


def recalcular(cat, s, src, corte):
    """Serie nativa → {período (mes de cierre): valor} con la regla documentada. corte: fecha de la consulta."""
    f = cat.get("f", "M")
    agg = src.get("agregacion") or cat.get("agregacion") or {"stock": "fin", "flujo": "suma"}.get(cat.get("tipo"), "prom")
    agg = {"end_of_period": "fin", "avg": "prom", "sum": "suma"}.get(agg, agg)
    nat = src.get("frecuencia_nativa", cat.get("frecuencia_nativa", "auto"))
    if nat not in ("D", "M", "T", "A") and len(s) > 1:  # "auto": se deduce del espaciado de las fechas
        gap = pd.Series(s.index).diff().dt.days.median()
        nat = "D" if gap <= 7 else "M" if gap <= 45 else "T"
    minc = cat.get("cobertura_minima", 0.75)
    tope = corte.year * 12 + corte.month - 2  # último mes cerrado
    if s.empty:
        return {}
    paso = {"M": 1, "T": 3, "A": 12}[f]
    k = s.index.map(lambda d: per_m(d) // paso * paso + paso - 1)
    out = {}
    for t, g in s.groupby(k):
        if t > tope:
            continue
        g = g.sort_index()
        val = g.iloc[-1] if agg == "fin" else g.sum() if agg == "suma" else g.mean()
        if nat == "D" or (f == "T" and nat == "M"):
            meses = [t] if f == "M" else [t - 2, t - 1, t]
            esp = sum(habiles(mm) for mm in meses) if nat == "D" else 3
            if len(g) / esp < minc:
                continue
        out[int(t)] = float(val)
    return out


def auditar(crudos, data_js, rid, series=None, revs=None, ahora=None, catalogo=None, fallidas=None, plan=None, rechazadas=None):
    """Revisión 08, punto 86: separa exactitud (los valores coinciden) de completitud (no falta ningún período que la fuente
    ya tiene). Una omisión al final o un hueco interior sin excepción declarada bloquean; una serie cuya fuente falló queda
    degradada (se conserva la versión previa) y no se certifica."""
    cat = json.load(open(catalogo or os.path.join(HERE, "catalogo_series.json"), encoding="utf-8"))["series"]
    D = leer_data_js(data_js)
    corte = (ahora or dt.datetime.now()).date()
    base = os.path.dirname(os.path.abspath(crudos))
    revs = revs if revs is not None else ([json.loads(l) for l in open(os.path.join(base, "revisiones.jsonl"), encoding="utf-8")] if os.path.exists(os.path.join(base, "revisiones.jsonl")) else [])
    retenidos = {(r["serie"], r["periodo"]) for r in revs if r.get("decision") == "retenido"}
    informe, bloqueo = {}, []
    # Revisión 09, punto 90: el universo esperado sale del plan de la corrida y del catálogo, nunca de lo que ya está publicado.
    # Una serie esperada que falta en data.js sin un retiro autorizado bloquea; los conjuntos tienen que reconciliar.
    fallidas, rechazadas = set(fallidas or []), set(rechazadas or [])
    retiradas = sorted(k for k, c in cat.items() if c.get("retirada"))
    if plan is not None:
        esperadas = [k for k in plan if k not in retiradas]
    elif series is not None:  # las series pedidas más las que fallaron o se rechazaron en la misma corrida
        esperadas = list(series) + sorted(fallidas) + sorted(rechazadas)
    else:
        esperadas = [k for k in cat if k not in retiradas]
    esperadas = list(dict.fromkeys(esperadas))
    if not esperadas:
        bloqueo.append("universo")
        informe["universo"] = {"estado": "universo vacío", "certificada": False, "sin_explicar": [{"motivo": "no hay ninguna serie esperada: catálogo o plan vacío"}]}
    a_verificar = []
    for clave in esperadas:
        if clave not in cat:
            informe[clave] = {"estado": "fuera del catálogo", "certificada": False, "sin_explicar": [{"motivo": "se pidió una serie que no está en el catálogo"}]}
            bloqueo.append(clave); continue
        if clave not in D:
            motivo = ("la fuente falló y no hay una versión previa publicada" if clave in fallidas else "la serie fue rechazada y no hay una versión previa publicada" if clave in rechazadas
                      else "la serie está en el catálogo y en el plan de la corrida pero no aparece en data.js, sin un retiro autorizado")
            informe[clave] = {"estado": "ausente", "certificada": False, "sin_explicar": [{"motivo": motivo}]}
            bloqueo.append(clave); continue
        if clave in fallidas:
            informe[clave] = {"estado": "degradada", "certificada": False, "motivo": "la fuente falló en esta corrida; se conserva la última versión válida, que no se vuelve a certificar"}
            continue
        if clave in rechazadas:
            informe[clave] = {"estado": "rechazada", "certificada": False, "motivo": "la validación rechazó los datos nuevos; se conserva la última versión válida, que no se vuelve a certificar"}
            continue
        a_verificar.append(clave)
    for clave in a_verificar:
        c, p = cat[clave], D[clave]
        f = c.get("f", "M"); paso = {"M": 1, "T": 3, "A": 12}[f]
        t0 = int(p["start"][:4]) * 12 + int(p["start"][5:7]) - 1 + (paso - 1)
        pub = {t0 + paso * j: v for j, v in enumerate(p["v"])}
        partes = []
        for src in c["fuentes"]:
            s = obs_de_crudos(crudos, rid, clave, src)
            if not s.empty:
                partes.append((f"{src['fuente']}:{src['id']}", recalcular(c, s, src, corte), s.index.min()))
        if not partes:
            # la serie figura como procesada pero no hay crudos que la respalden: no se puede certificar y bloquea
            informe[clave] = {"estado": "sin crudos en esta corrida", "certificada": False, "sin_explicar": [{"motivo": "serie procesada sin crudos que la respalden"}]}
            bloqueo.append(clave)
            continue
        # contraste de las fuentes de empalme en su superposición con la principal (informativo; el actualizador ya lo exige)
        empalmes = []
        for nombre, extra, _ in partes[1:]:
            com = [t for t in extra if t in partes[0][1]]
            if com:
                mx = max(abs(extra[t] - partes[0][1][t]) / max(1.0, abs(partes[0][1][t])) for t in com)
                empalmes.append({"fuente": nombre, "periodos_superpuestos": len(com), "max_dif_relativa": mx})
        rec, origen = dict(partes[0][1]), {t: partes[0][0] for t in partes[0][1]}
        for nombre, extra, _ in partes[1:]:
            u = max(rec) if rec else -1
            for t, v in extra.items():
                if t > u:
                    rec[t] = v; origen[t] = nombre
        ini_fuente = min(rec) if rec else None
        fin_fuente = max(rec) if rec else None
        retiros = {k: v for k, v in (c.get("retiros") or {}).items()}
        excep = {k: v for k, v in (c.get("excepciones_completitud") or {}).items()}  # período → motivo, declarado en el catálogo
        excep_usadas = []
        manual = c.get("manual_desde")
        md = int(manual[:4]) * 12 + int(manual[5:7]) - 1 if manual else None
        clases, difs, sinexp = {}, [], []
        for t in sorted(set(pub) | set(rec)):
            a, b = pub.get(t), rec.get(t)
            if a is not None and b is not None:
                d = abs(a - b) / max(1.0, abs(b))
                if d <= TOL:
                    cl = "coincide"
                else:
                    cl = "diferencia"; difs.append({"periodo": lab(t), "publicado": a, "recalculado": b, "dif_relativa": d, "fuente": origen.get(t)})
            elif a is not None:
                if (clave, lab(t)) in retenidos:
                    cl = "retenido por protección de la historia"
                elif md is not None and t >= md and t > fin_fuente:
                    cl = "tramo manual declarado"
                elif ini_fuente is not None and t < ini_fuente:
                    cl = "anterior a la cobertura de la fuente"
                else:
                    cl = "sin explicar"; sinexp.append({"periodo": lab(t), "publicado": a, "recalculado": None})
            elif b is not None:
                if lab(t) in retiros:
                    cl = "retiro oficial"
                elif t0 > t:
                    cl = "anterior al inicio publicado"
                elif lab(t) in excep:
                    cl = "excepción declarada"; excep_usadas.append({"periodo": lab(t), "motivo": excep[lab(t)], "corrida": rid})
                elif t > max(pub):
                    cl = "omitido al final"; sinexp.append({"periodo": lab(t), "publicado": None, "recalculado": b, "motivo": "la fuente ya tiene este período y no se publicó"})
                else:
                    cl = "hueco interior"; sinexp.append({"periodo": lab(t), "publicado": None, "recalculado": b, "motivo": "la fuente tiene el período y lo publicado está vacío"})
            else:
                cl = "faltante en ambos"
            clases[cl] = clases.get(cl, 0) + 1
        excl = sum(clases.get(k, 0) for k in ("anterior al inicio publicado", "anterior a la cobertura de la fuente", "tramo manual declarado", "retiro oficial", "excepción declarada"))
        denominadores = {"esperados": len([t for t in rec if t >= t0]) + sum(1 for t, v in pub.items() if v is not None and t not in rec),
                         "comparados": clases.get("coincide", 0) + clases.get("diferencia", 0), "omitidos": clases.get("omitido al final", 0) + clases.get("hueco interior", 0),
                         "retenidos": clases.get("retenido por protección de la historia", 0), "excluidos": excl, "sin_explicar": len(sinexp) + len(difs)}
        fila = {"estado": "certificada" if not (difs or sinexp) else "bloqueada", "certificada": not (difs or sinexp), "denominadores": denominadores, "empalmes": empalmes, "excepciones": excep_usadas,
                "periodos_publicados": sum(1 for v in pub.values() if v is not None), "periodos_recalculados": len(rec), "clases": clases,
                "max_dif_relativa": max([x["dif_relativa"] for x in difs], default=0.0), "diferencias": difs[:20], "sin_explicar": sinexp[:20],
                "fuentes": [x[0] for x in partes], "desde_fuente": lab(ini_fuente) if ini_fuente is not None else None, "hasta_fuente": lab(fin_fuente) if fin_fuente is not None else None}
        informe[clave] = fila
        if difs or sinexp:
            bloqueo.append(clave)
    tot = {k: sum((v.get("denominadores") or {}).get(k, 0) for v in informe.values()) for k in ("esperados", "comparados", "omitidos", "retenidos", "excluidos", "sin_explicar")}
    grupos = {"certificadas": sorted(k for k in esperadas if informe.get(k, {}).get("certificada")),
              "degradadas": sorted(k for k in esperadas if informe.get(k, {}).get("estado") == "degradada"),
              "rechazadas": sorted(k for k in esperadas if informe.get(k, {}).get("estado") == "rechazada"),
              "ausentes": sorted(k for k in esperadas if informe.get(k, {}).get("estado") == "ausente"),
              "fuera_del_catalogo": sorted(k for k in esperadas if informe.get(k, {}).get("estado") == "fuera del catálogo"),
              "bloqueadas": sorted(k for k in esperadas if informe.get(k, {}).get("estado") in ("bloqueada", "sin crudos en esta corrida"))}
    asignadas = [k for g in grupos.values() for k in g]
    reconcilia = bool(esperadas) and sorted(asignadas) == sorted(esperadas)
    if not reconcilia and "universo" not in bloqueo:
        bloqueo.append("universo")
    universo = {"esperadas": len(esperadas), **{k: len(v) for k, v in grupos.items()}, "retiradas": retiradas, "reconcilia": reconcilia,
                "listas": {k: v for k, v in grupos.items() if k != "certificadas"},
                "origen": "plan de la corrida" if plan is not None else "series pedidas" if series is not None else "catálogo"}
    return {"corrida": rid, "corte": corte.isoformat(), "series": len(informe), "bloqueantes": bloqueo, "detalle": informe, "universo": universo,
            "certificadas": sorted(k for k, v in informe.items() if v.get("certificada")), "degradadas": sorted(k for k, v in informe.items() if v.get("estado") == "degradada"),
            "denominadores": tot, "periodos_comparados": sum(v.get("clases", {}).get("coincide", 0) for v in informe.values())}


if __name__ == "__main__":
    a = sys.argv[1:]
    base, data_js = a[0], a[1]
    rid = a[2] if len(a) > 2 and not a[2].startswith("--") else json.loads(open(os.path.join(base, "registro_actualizaciones.jsonl"), encoding="utf-8").readlines()[-1])["corrida"]
    series = a[a.index("--series") + 1].split(",") if "--series" in a else None
    salida = a[a.index("--salida") + 1] if "--salida" in a else os.path.join(base, "auditoria_historica.json")
    ahora = dt.datetime.fromisoformat(rid[:4] + "-" + rid[4:6] + "-" + rid[6:8] + "T12:00:00") if len(rid) >= 8 and rid[:8].isdigit() else None
    fall = None
    reg = os.path.join(base, "registro_actualizaciones.jsonl")
    if series is None and os.path.exists(reg):  # por defecto, las series de esa corrida: procesadas y fallidas por separado
        L = [json.loads(l) for l in open(reg, encoding="utf-8") if json.loads(l).get("corrida") == rid]
        series = [l["serie"] for l in L if l["resultado"].startswith(("publicada", "sin cambios"))] or None
        fall = [l["serie"] for l in L if l["resultado"].startswith("falla")]
        rech = [l["serie"] for l in L if l["resultado"].startswith("rechazada")]
        plan = [l["serie"] for l in L] or None
    else:
        rech = plan = None
    r = auditar(os.environ.get("ECOARG_CRUDOS", os.path.join(base, "crudos")), data_js, rid, None if plan else series, ahora=ahora, fallidas=fall, plan=plan, rechazadas=rech)
    json.dump(r, open(salida, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    tot = {}
    for v in r["detalle"].values():
        for k, n in v.get("clases", {}).items():
            tot[k] = tot.get(k, 0) + n
    print(f"Corrida {rid}: {r['series']} series ({len(r['certificadas'])} certificadas, {len(r['degradadas'])} degradadas), {r['periodos_comparados']} períodos coinciden. Denominadores: {r['denominadores']}. Clases: {tot}. Bloqueantes: {r['bloqueantes'] or 'ninguna'}.")
    sys.exit(1 if r["bloqueantes"] else 0)
