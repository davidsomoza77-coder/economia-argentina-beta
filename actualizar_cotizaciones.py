"""Cotizaciones de mercado de la versión 30: dólar (histórico diario y foto del día), soberanos en dólares y acciones.

Fuentes públicas, sin clave:
  · dólar histórico diario (oficial minorista, mayorista, MEP, contado con liquidación y blue): ArgentinaDatos
    (api.argentinadatos.com, cotizaciones de venta por día). Se guarda desde 2017 en cotizaciones.js;
  · foto del dólar al momento de la corrida: DolarApi (dolarapi.com). La página consulta la misma fuente al abrirse; esta foto
    es el respaldo cuando la consulta en vivo no responde, y lleva la hora de cada cotización;
  · Bonares y Globales del canje de 2020: cierres diarios de data912.com (/historical/bonds/{ticker}D, precio en dólares MEP),
    con la fecha de cada rueda. TIR, duration, paridad y valor técnico se calculan con los flujos de motor/flujos_soberanos.json
    (cupones por tramo y amortizaciones), liquidación T+1 hábil y convención 30/360 para el interés corrido;
  · acciones del panel líder: cierres diarios de data912.com (/historical/stocks/{ticker}), con la fecha de cada rueda;
  · ADR argentinos en Nueva York: cotización de data912.com sin fecha; se toman solo después del cierre de un día hábil y con
    volumen operado ese día (la fecha la asigna la descarga, como en la tasa fija).
Cada parte se valida por separado; si falla, conserva la última foto válida con su fecha. Escribe de forma atómica.

Uso: python actualizar_cotizaciones.py [--simular DIR] [--ahora AAAA-MM-DDTHH:MM] [--archivo mercado.js] [--cotizaciones cotizaciones.js]
Código de salida: 0 todo actualizado o sin rueda nueva, 1 alguna parte conserva la foto anterior, 2 ninguna parte con dato válido.
"""
import datetime as dt, json, os, sys, math

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import actualizar_mercado as AM  # noqa: E402

COT = os.path.join(HERE, "cotizaciones.js")
FLUJOS = os.path.join(HERE, "motor", "flujos_soberanos.json")
AD = "https://api.argentinadatos.com/v1/cotizaciones/dolares/{casa}"
DOLARAPI = "https://dolarapi.com/v1/dolares"
D912_BONO = "https://data912.com/historical/bonds/{ticker}"
D912_ACCION = "https://data912.com/historical/stocks/{ticker}"
D912_ADRS = "https://data912.com/live/usa_adrs"
CASAS = ["oficial", "mayorista", "bolsa", "contadoconliqui", "blue"]
DESDE = dt.date(2017, 1, 1)
PANEL = ["ALUA", "BBAR", "BMA", "BYMA", "CEPU", "COME", "CRES", "CVH", "EDN", "GGAL", "LOMA", "MIRG", "PAMP", "SUPV", "TECO2",
         "TGNO4", "TGSU2", "TRAN", "TXAR", "VALO", "YPFD"]
ADRS = {"GGAL": "Grupo Financiero Galicia", "YPF": "YPF", "PAM": "Pampa Energía", "BMA": "Banco Macro", "BBAR": "BBVA Argentina",
        "SUPV": "Grupo Supervielle", "CEPU": "Central Puerto", "EDN": "Edenor", "TEO": "Telecom Argentina", "TGS": "Transportadora de Gas del Sur",
        "LOMA": "Loma Negra", "CRESY": "Cresud", "IRS": "IRSA"}
from motor.calendario_ny import poscierre  # hora local de NY
DIAS_ACCIONES = 760  # unos tres años de ruedas para el gráfico histórico


# ---------------------------------------------------------------- dólar
def serie_dolar(registros, hasta):
    """Lista ordenada de (fecha, venta) desde 2017, sin fechas futuras ni precios no positivos; un valor por día (el último)."""
    por_dia = {}
    for r in registros if isinstance(registros, list) else []:
        if not isinstance(r, dict):
            continue
        f = AM._fecha(r.get("fecha")); v = r.get("venta")
        if f and DESDE <= f <= hasta and isinstance(v, (int, float)) and v > 0:
            por_dia[f] = float(v)
    return sorted(por_dia.items())


def validar_dolar(casa, serie, hoy):
    if len(serie) < 200:
        raise RuntimeError(f"{casa}: solo {len(serie)} días")
    ult = serie[-1][0]
    if (hoy - ult).days > 10:
        raise RuntimeError(f"{casa}: el último dato es del {ult.isoformat()}")
    for (f0, v0), (f1, v1) in zip(serie[-60:], serie[-59:]):
        if v1 > v0 * 1.6 or v1 < v0 / 1.6:
            raise RuntimeError(f"{casa}: salto de {v0} a {v1} entre {f0} y {f1}")


def compactar(serie, dec=4):
    """{"d": días desde 2017-01-01, "v": valores}: formato compacto para el navegador."""
    return {"d": [(f - DESDE).days for f, _ in serie], "v": [round(v, dec) for _, v in serie]}


def foto_dolarapi(registros):
    """Lista de [casa, nombre, compra, venta, fechaActualizacion] de las casas válidas."""
    out = []
    for r in registros if isinstance(registros, list) else []:
        if isinstance(r, dict) and r.get("casa") in CASAS + ["tarjeta", "cripto"] and isinstance(r.get("venta"), (int, float)) and r["venta"] > 0:
            out.append([r["casa"], r.get("nombre") or r["casa"], r.get("compra"), r["venta"], r.get("fechaActualizacion")])
    return out


# ---------------------------------------------------------------- soberanos en dólares
def cargar_flujos(ruta=FLUJOS):
    return json.load(open(ruta, encoding="utf-8"))


def _fechas_pago(b):
    y, m = b["primer_pago"]; fy, fm = b["ultimo_pago"]; out = []
    while (y, m) <= (fy, fm):
        out.append(dt.date(y, m, b["dia_pago"])); m, y = (7, y) if m == 1 else (1, y + 1)
    return out


def _tasa(b, pago):
    """Cupón anual del período que termina en «pago»: el tramo vigente al inicio del período."""
    ini = dt.date(pago.year - (pago.month == 1), 7 if pago.month == 1 else 1, b["dia_pago"])
    for hasta, t in b["cupones"]:
        if ini < dt.date.fromisoformat(hasta):
            return t
    return b["cupones"][-1][1]


def flujos(b):
    """[(fecha de pago, interés, amortización, residual al inicio)] por cada 100 de valor nominal original."""
    am = {dt.date.fromisoformat(f): a for f, a in b["amortizaciones"]}; res = 100.0; out = []
    for d in _fechas_pago(b):
        c = res * _tasa(b, d) / 100 / 2; a = am.get(d, 0.0)
        out.append((d, c, a, res)); res = round(res - a, 10)
    return out


def d30360(a, b):
    d1 = min(a.day, 30); d2 = min(b.day, 30) if d1 == 30 else b.day
    return (b.year - a.year) * 360 + (b.month - a.month) * 30 + (d2 - d1)


def metricas(b, precio, liq):
    """TIR efectiva anual (base 365), duration de Macaulay y modificada, valor técnico, paridad y residual a la liquidación."""
    F = [f for f in flujos(b) if f[0] > liq]
    if not F or not precio or precio <= 0:
        return None
    sig = F[0][0]; ant = dt.date(sig.year - (sig.month == 1), 7 if sig.month == 1 else 1, b["dia_pago"])
    res = F[0][3]; corrido = res * _tasa(b, sig) / 100 * d30360(ant, liq) / 360; vt = res + corrido
    cf = [((d - liq).days / 365, c + a) for d, c, a, _ in F]
    if precio >= sum(v for _, v in cf):
        return None  # pagar más que la suma de los flujos implica una TIR negativa: el precio no es válido
    pv = lambda y: sum(v / (1 + y) ** t for t, v in cf)  # noqa: E731
    lo, hi = -0.9, 5.0
    if not (pv(hi) < precio < pv(lo)):
        return None
    for _ in range(200):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if pv(m) > precio else (lo, m)
    y = (lo + hi) / 2
    mac = sum(t * v / (1 + y) ** t for t, v in cf) / precio
    return {"tir": y * 100, "mac": mac, "md": mac / (1 + y), "vt": vt, "paridad": precio / vt * 100, "residual": res, "corrido": corrido,
            "proximo_pago": sig.isoformat(), "vencimiento": F[-1][0].isoformat()}


def historial_cierres(registros):
    """{fecha: cierre} con fecha y precio válidos."""
    out = {}
    for r in registros if isinstance(registros, list) else []:
        if isinstance(r, dict):
            f = AM._fecha(r.get("date")); c = r.get("c")
            if f and isinstance(c, (int, float)) and c > 0:
                out[f] = float(c)
    return out


def soberanos(cierres, tabla, cal, hoy, dias_hist=260):
    """cierres: {ticker: {fecha: precio}}. Devuelve (rueda, filas, historia, avisos). Solo entran los bonos con precio en la
    rueda más reciente común (no se mezclan fechas); la historia guarda la TIR diaria de cada bono para el gráfico."""
    avisos = []; cierres={t:{f:p for f,p in h.items() if isinstance(f,dt.date) and f<=hoy and isinstance(p,(int,float)) and not isinstance(p,bool) and math.isfinite(p) and p>0} for t,h in cierres.items()}; ult = {t: max(h) for t, h in cierres.items() if h}
    if not ult:
        return None, [], {}, ["ningún bono con precio y fecha"]
    rueda = max(f for f in ult.values() if f <= hoy)
    viejos = sorted(t for t, f in ult.items() if f != rueda)
    if viejos:
        avisos.append(f"sin precio en la rueda del {rueda.strftime('%d/%m/%Y')} (no se mezclan fechas): " + ", ".join(viejos))
    filas = []
    for t, h in sorted(cierres.items()):
        b = tabla["bonos"].get(t[:-1] if t.endswith("D") else t)
        if not b or ult.get(t) != rueda:
            continue
        liq = cal.siguiente(rueda, 1); m = metricas(b, h[rueda], liq)
        if not m or not (-5 < m["tir"] < 80):
            avisos.append(f"{t}: TIR fuera de rango con precio {h[rueda]}; no se publica")
            continue
        filas.append([t[:-1], b["ley"], round(h[rueda], 3), round(m["tir"], 2), round(m["md"], 3), round(m["paridad"], 2), round(m["vt"], 3),
                      round(m["residual"], 4), m["proximo_pago"], m["vencimiento"], round(m["mac"], 3)])
    filas.sort(key=lambda r: (r[1], r[4]))
    # historia diaria de TIR (últimas ~dias_hist ruedas comunes a cada bono)
    hist = {}
    for t, h in cierres.items():
        b = tabla["bonos"].get(t[:-1] if t.endswith("D") else t)
        if not b:
            continue
        pts = []
        for f in sorted(h)[-dias_hist:]:
            if not cal.habil(f) and cal.estado(f) != "ausente":
                continue
            m = metricas(b, h[f], cal.siguiente(f, 1))
            if m and -5 < m["tir"] < 80:
                pts.append((f, m["tir"]))
        hist[t[:-1]] = compactar(pts, 2)
    return rueda, filas, hist, avisos


# ---------------------------------------------------------------- acciones
FACTORES = [2, 3, 4, 5, 10, 20, 25, 50, 100]


# Factores documentados en la Rev25. MIRG: cambio de unidad de negociación.
EVENTOS_ACCIONES = {"YPFD": {"2026-08-03": 10}, "MIRG": {"2026-08-03": 10}, "BYMA": {"2025-05-26": 2}}

def ajustar_divisiones(h, tol=0.05, confirmados=None):
    fechas = sorted(h); adj = dict(h); eventos = []; confirmados = confirmados or {}
    for a, b in zip(fechas, fechas[1:]):
        r = h[b] / h[a]
        if 0.6 <= r <= 1.6 and b.isoformat() not in confirmados:
            continue
        confirmado=confirmados.get(b.isoformat())
        f=float(confirmado) if isinstance(confirmado,(int,float)) and not isinstance(confirmado,bool) and math.isfinite(confirmado) and confirmado>0 and confirmado!=1 else None
        if f is not None and 0.6 <= r <= 1.6:
            continue
        if f is not None and abs(r*f-1)>0.35:
            f=None
        eventos.append([b.isoformat(), None if f is None else (round(f) if f >= 1 else round(1 / f) * -1), round((r - 1) * 100, 1)])
        if f is not None:
            for d in fechas:
                if d <= a:
                    adj[d] = adj[d] / f
    return adj, eventos


def acciones(cierres, ccl, hoy):
    """cierres: {ticker: {fecha: precio}}; ccl: {fecha: venta}. Filas del panel líder en la rueda más reciente común y su historia."""
    avisos = []; cierres={t:{f:p for f,p in h.items() if isinstance(f,dt.date) and f<=hoy and isinstance(p,(int,float)) and not isinstance(p,bool) and math.isfinite(p) and p>0} for t,h in cierres.items()}; ult = {t: max(h) for t, h in cierres.items() if h}
    if len(ult) < 10:
        return None, [], {}, [f"solo {len(ult)} acciones con precio"]
    rueda = max(f for f in ult.values() if f <= hoy)
    filas, hist, eventos = [], {}, []
    for t in PANEL:
        h, ev = ajustar_divisiones(cierres.get(t) or {}, confirmados=EVENTOS_ACCIONES.get(t, {}))
        for e in ev:
            eventos.append([t] + e)
        fechas = sorted(f for f in h if f <= hoy)
        if not fechas:
            continue
        hist[t] = compactar([(f, h[f]) for f in fechas[-DIAS_ACCIONES:]], 4)
        if fechas[-1] != rueda:
            avisos.append(f"{t}: sin precio en la rueda del {rueda.strftime('%d/%m/%Y')}")
            continue
        p = h[rueda]; prev = h[fechas[-2]] if len(fechas) > 1 else None
        hace = [f for f in fechas if f <= rueda - dt.timedelta(days=365)]
        p_anio = h[hace[-1]] if hace else None
        c = ccl.get(rueda)
        sin_confirmar = [e[0] for e in ev if e[1] is None]
        dia_dudoso=rueda.isoformat() in sin_confirmar
        anio_dudoso=bool(hace) and any(hace[-1].isoformat()<f<=rueda.isoformat() for f in sin_confirmar)
        filas.append([t, round(p, 4), None if not prev or dia_dudoso else round((p / prev - 1) * 100, 2), None if not p_anio or anio_dudoso else round((p / p_anio - 1) * 100, 1),
                      None if not isinstance(c,(int,float)) or isinstance(c,bool) or not math.isfinite(c) or c<=0 else round(p / c, 4)])
    if len(filas) < 10:
        return None, [], hist, avisos + [f"solo {len(filas)} acciones con precio en la última rueda"]
    acciones.eventos = [e for e in eventos if e[1] >= (rueda - dt.timedelta(days=3 * 366)).isoformat()]
    return rueda, filas, hist, avisos


def adrs_en_vivo(registros, ahora, cal):
    rueda=poscierre(ahora)
    if rueda is None:
        return None, []
    filas = []
    for r in registros if isinstance(registros, list) else []:
        if isinstance(r, dict) and r.get("symbol") in ADRS and isinstance(r.get("c"), (int, float)) and not isinstance(r["c"],bool) and math.isfinite(r["c"]) and r["c"] > 0 and isinstance(r.get("v"),(int,float)) and not isinstance(r["v"],bool) and math.isfinite(r["v"]) and r["v"] > 0:
            filas.append([r["symbol"], ADRS[r["symbol"]], round(float(r["c"]), 4), r.get("pct_change")])
    filas.sort(key=lambda r: r[0])
    return (rueda, filas) if len(filas) >= 5 else (None, [])


# ---------------------------------------------------------------- escritura
def leer_cot(ruta):
    if not os.path.exists(ruta):
        return {}
    code = "global.window={};eval(require('fs').readFileSync(process.argv[1],'utf8'));process.stdout.write(JSON.stringify(window.ECO_COT||{}))"
    import subprocess
    return json.loads(subprocess.run(["node", "-e", code, ruta], capture_output=True, text=True, check=True).stdout)


def escribir_cot(C, ruta):
    cab = ("// Cotizaciones diarias (versión 30): dólar desde 2017 (ArgentinaDatos), TIR diaria de Bonares y Globales y cierres del panel líder\n"
           "// (data912.com). Lo genera actualizar_cotizaciones.py; la página lo carga al abrir Mercados y finanzas.\n")
    txt = cab + "window.ECO_COT = " + json.dumps(C, ensure_ascii=False, separators=(",", ":")) + ";\n"
    tmp = ruta + ".tmp"; open(tmp, "w", encoding="utf-8").write(txt); os.replace(tmp, ruta)


def main(argv):
    simular = argv[argv.index("--simular") + 1] if "--simular" in argv else None
    if "--ahora" in argv:
        ahora = dt.datetime.fromisoformat(argv[argv.index("--ahora") + 1])
    else:
        try:
            from zoneinfo import ZoneInfo
            ahora = dt.datetime.now(ZoneInfo("America/Argentina/Buenos_Aires")).replace(tzinfo=None)
        except Exception:  # noqa: BLE001
            ahora = dt.datetime.utcnow() - dt.timedelta(hours=3)
    hoy = ahora.date()
    ruta = argv[argv.index("--archivo") + 1] if "--archivo" in argv else AM.ARCH
    ruta_cot = argv[argv.index("--cotizaciones") + 1] if "--cotizaciones" in argv else COT
    M = AM.leer_actual(ruta); C = leer_cot(ruta_cot); tabla = cargar_flujos(); cal = AM.Calendario(); est = {}; avisos = []
    desc = ahora.isoformat(timespec="minutes"); desc_tz = desc + "-03:00"  # hora de Buenos Aires con su zona explícita (revisión 16, 181)
    # dólar histórico
    try:
        nuevo = {}
        for casa in CASAS:
            s = serie_dolar(AM.json_de(AD.format(casa=casa), simular), hoy); validar_dolar(casa, s, hoy); nuevo[casa] = s
        C["dolar"] = {"base": DESDE.isoformat(), "fuente": "ArgentinaDatos (api.argentinadatos.com), cotización de venta por día", "descarga": desc_tz,
                      "casas": {c: compactar(s) for c, s in nuevo.items()}}
        u = min(s[-1][0] for s in nuevo.values())
        est["dolar_historico"] = AM._estado(0, f"{sum(len(s) for s in nuevo.values())} cotizaciones diarias", u.isoformat(), desc, "informada por la fuente", u.isoformat())
    except Exception as e:  # noqa: BLE001
        ult = (C.get("dolar") or {}).get("descarga")
        avisos.append("dólar histórico: queda la serie anterior (" + str(e)[:160] + ")")
        est["dolar_historico"] = AM._estado(1 if ult else 2, str(e)[:200], None, desc, None, ult)
    # foto del dólar (respaldo de la consulta en vivo)
    try:
        foto = foto_dolarapi(AM.json_de(DOLARAPI, simular))
        if len(foto) < 4:
            raise RuntimeError(f"solo {len(foto)} cotizaciones")
        M["dolarHoy"] = {"descarga": desc_tz, "fuente": "DolarApi (dolarapi.com)", "casas": foto}
        est["dolar_hoy"] = AM._estado(0, f"{len(foto)} cotizaciones", desc[:10], desc, "hora informada por la fuente", desc[:10])
    except Exception as e:  # noqa: BLE001
        ult = (M.get("dolarHoy") or {}).get("descarga")
        avisos.append("foto del dólar: queda la anterior (" + str(e)[:160] + ")")
        est["dolar_hoy"] = AM._estado(1 if ult else 2, str(e)[:200], None, desc, None, ult)
    # soberanos en dólares
    try:
        cierres = {}
        for t in tabla["bonos"]:
            try:
                cierres[t + "D"] = historial_cierres(AM.json_de(D912_BONO.format(ticker=t + "D"), simular))
            except Exception as e:  # noqa: BLE001
                avisos.append(f"{t}D: sin precios ({str(e)[:80]})")
        rueda, filas, hist, av = soberanos(cierres, tabla, cal, hoy); avisos += ["soberanos: " + a for a in av]
        if len(filas) < 6:
            raise RuntimeError(f"solo {len(filas)} bonos con precio de la misma rueda (mínimo 6)")
        M["soberanos"] = {"rueda": rueda.isoformat(), "descarga": desc_tz, "filas": filas,
                          "columnas": ["bono", "ley", "precio (USD por 100 VN original)", "TIR (%)", "duration modificada", "paridad (%)", "valor técnico", "residual", "próximo pago", "vencimiento", "duration de Macaulay"],
                          "fuente": f"cierre de la rueda del {rueda.strftime('%d/%m/%Y')} (data912.com, precio en dólares MEP); TIR con los flujos del canje 2020, liquidación T+1 hábil"}
        C["base"] = DESDE.isoformat(); C["soberanos"] = hist
        est["soberanos"] = AM._estado(0, f"{len(filas)} bonos", rueda.isoformat(), desc, "informada por la fuente", rueda.isoformat())
    except Exception as e:  # noqa: BLE001
        ult = (M.get("soberanos") or {}).get("rueda")
        avisos.append("soberanos: queda la foto anterior (" + str(e)[:160] + ")")
        est["soberanos"] = AM._estado(1 if ult else 2, str(e)[:200], None, desc, None, ult)
    # acciones del panel líder
    try:
        cierres = {}
        for t in PANEL:
            try:
                cierres[t] = historial_cierres(AM.json_de(D912_ACCION.format(ticker=t), simular))
            except Exception as e:  # noqa: BLE001
                avisos.append(f"{t}: sin precios ({str(e)[:80]})")
        ccl = {}
        cas = ((C.get("dolar") or {}).get("casas") or {}).get("contadoconliqui")
        if cas:
            ccl = {DESDE + dt.timedelta(days=d): v for d, v in zip(cas["d"], cas["v"])}
        rueda, filas, hist, av = acciones(cierres, ccl, hoy); avisos += ["acciones: " + a for a in av]
        if not rueda:
            raise RuntimeError("; ".join(av)[:200] or "sin acciones")
        M["acciones"] = {"rueda": rueda.isoformat(), "descarga": desc_tz, "filas": filas, "eventos": getattr(acciones, "eventos", []),
                         "columnas": ["acción", "precio (ARS)", "variación del día (%)", "variación en un año (%)", "precio en dólares CCL"],
                         "fuente": f"cierre de la rueda del {rueda.strftime('%d/%m/%Y')} en BYMA (data912.com); en dólares, al contado con liquidación del mismo día (ArgentinaDatos)"}
        C["base"] = DESDE.isoformat(); C["acciones"] = hist
        est["acciones"] = AM._estado(0, f"{len(filas)} acciones del panel líder", rueda.isoformat(), desc, "informada por la fuente", rueda.isoformat())
    except Exception as e:  # noqa: BLE001
        ult = (M.get("acciones") or {}).get("rueda")
        avisos.append("acciones: queda la foto anterior (" + str(e)[:160] + ")")
        est["acciones"] = AM._estado(1 if ult else 2, str(e)[:200], None, desc, None, ult)
    # ADR
    try:
        rueda, filas = adrs_en_vivo(AM.json_de(D912_ADRS, simular), ahora, cal)
        if rueda:
            M["adrs"] = {"rueda": rueda.isoformat(), "descarga": desc_tz, "filas": filas,
                         "fuente": f"último precio de la rueda del {rueda.strftime('%d/%m/%Y')} en Nueva York (data912.com, descargado a las {ahora.strftime('%H:%M')}, después del cierre; solo con volumen operado)"}
            est["adrs"] = AM._estado(0, f"{len(filas)} ADR con volumen", rueda.isoformat(), desc, "asignada por la descarga poscierre", rueda.isoformat())
        else:
            ult = (M.get("adrs") or {}).get("rueda")
            est["adrs"] = AM._estado(0, f"descarga fuera del horario poscierre o sin volumen: sigue la rueda del {ult}", None, desc, None, ult)
    except Exception as e:  # noqa: BLE001
        ult = (M.get("adrs") or {}).get("rueda")
        est["adrs"] = AM._estado(1 if ult else 2, str(e)[:200], None, desc, None, ult)
    em = M.get("estadoMercado") or {"partes": {}}
    em.setdefault("partes", {}).update(est); em["cotizaciones"] = desc; M["estadoMercado"] = em
    M["avisosCotizaciones"] = avisos
    AM.escribir(M, ruta); C["generado"] = desc_tz; escribir_cot(C, ruta_cot)
    if os.path.abspath(ruta) == os.path.abspath(AM.ARCH):
        import reconstruir
        reconstruir.escribir_manifiesto_datos()
    codigo = max(v["codigo"] for v in est.values())
    print("Cotizaciones: " + "; ".join(f"{k} {v['estado']}" + (f" ({v['motivo']})" if v["motivo"] else "") for k, v in est.items()) + (" | " + " | ".join(avisos[:8]) if avisos else ""))
    if os.environ.get("GITHUB_OUTPUT") and not simular:
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"cotizaciones={codigo}\n")
    return codigo


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
