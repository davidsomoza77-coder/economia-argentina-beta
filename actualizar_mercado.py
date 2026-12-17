"""Actualiza la foto de mercado (mercado.js) con precios públicos del día (versión 26).

Fuentes, sin clave:
  · tasa fija en pesos (LECAP y BONCAP): cierres diarios de data912.com (/historical/bonds/{ticker}), con la fecha de la
    rueda de cada precio. La TIR se calcula con el pago final verificado de motor/instrumentos_mercado.json:
    TIR = (pago final / precio)^(365 / días) − 1, con liquidación a 1 día hábil desde la fecha de la rueda. Solo se usan
    instrumentos verificados y con precio de la misma rueda; si la fecha de un precio no se conoce, ese precio no se usa;
  · dólar futuro: precios de ajuste de A3 Mercados (servicio público de cierres que usa su visor de precios);
  · dólar mayorista de referencia (Comunicación A 3500): API de estadísticas del BCRA.
Las curvas CER y en dólares necesitan los flujos de cada bono y siguen como foto manual: conservan su fecha y su fuente.
Si una fuente falla o los datos no pasan los controles (cantidad mínima, TIR en rango, fechas coherentes), esa parte queda
con la última foto válida y su fecha; el archivo se reescribe de forma atómica. Guarda un historial diario de la forma de la
curva (tasa a 3 y 12 meses, pendiente) para ver si se aplana o se invierte.

Uso: python actualizar_mercado.py [--simular DIR] [--hoy AAAA-MM-DD]     Código de salida: 0 todo, 1 parcial, 2 nada nuevo.
"""
import datetime as dt, json, math, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from actualizar_datos import descargar  # noqa: E402

ARCH = os.path.join(HERE, "mercado.js")
TABLA = os.path.join(HERE, "motor", "instrumentos_mercado.json")
D912 = "https://data912.com/historical/bonds/{ticker}"  # histórico OHLC: solo bonos (no tiene letras ni BONCAP)
# Revisión 15 (169): las letras y los BONCAP se toman de la cotización en vivo de data912 (letras en arg_notes, BONCAP en arg_bonds),
# que no informa la fecha de la rueda. La fecha se asigna por la descarga: solo si corre después del cierre de un día hábil y solo
# para los instrumentos con volumen operado ese día. Antes del cierre, o en un día inhábil, no se toma ningún precio «del día».
D912_VIVO = ["https://data912.com/live/arg_notes", "https://data912.com/live/arg_bonds"]
HORA_POSCIERRE = dt.time(17, 30)  # BYMA cierra la negociación de renta fija a las 17; margen para el cierre de la rueda
A3 = ("https://apicem.matbarofex.com.ar/api/v2/closing-prices?product=DLR&segment=Monedas&type=FUT&excludeEmptyVol=false"
      "&from={desde}&to={hasta}&page=1&pageSize=100&sortDir=ASC&market=ROFX")
BCRA5 = "https://api.bcra.gob.ar/estadisticas/v4.0/monetarias/5?desde={desde}&hasta={hasta}&limit=100&offset=0"
MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"]


def leer_actual(ruta=ARCH):
    code = "global.window={};eval(require('fs').readFileSync(process.argv[1],'utf8'));process.stdout.write(JSON.stringify(window.ECO_MERC))"
    return json.loads(subprocess.run(["node", "-e", code, ruta], capture_output=True, text=True, check=True).stdout)


CAL = os.path.join(HERE, "motor", "calendario_mercado.json")


class Calendario:
    """Revisión 14, punto 159: calendario versionado de días inhábiles. Distingue años oficiales, provisionales y ausentes."""

    def __init__(self, datos=None):
        self.d = datos if datos is not None else json.load(open(CAL, encoding="utf-8"))
        self.inh = {dt.date.fromisoformat(x) for a in self.d["anios"].values() for x in a["no_habiles"]}

    def estado(self, d):
        a = self.d["anios"].get(str(d.year))
        return a["estado"] if a else "ausente"

    def habil(self, d):
        return d.weekday() < 5 and d not in self.inh

    def siguiente(self, d, n=1):
        """n días hábiles después de d."""
        for _ in range(n):
            d += dt.timedelta(days=1)
            while not self.habil(d):
                d += dt.timedelta(days=1)
        return d

    def ajustar(self, d):
        """Fecha de pago: si cae en día inhábil, el día hábil siguiente."""
        while not self.habil(d):
            d += dt.timedelta(days=1)
        return d

    def ultimo_del_mes(self, anio, mes):
        d = dt.date(anio + (mes == 12), mes % 12 + 1, 1) - dt.timedelta(days=1)
        while not self.habil(d):
            d -= dt.timedelta(days=1)
        return d


def _cal(cal=None):
    return cal or Calendario()


def habil_siguiente(d, n=1, cal=None):
    return _cal(cal).siguiente(d, n)


def ultimo_habil(anio, mes, cal=None):
    return _cal(cal).ultimo_del_mes(anio, mes)


def _fecha(v):
    """Fecha de una rueda en un registro histórico: texto AAAA-MM-DD (con o sin hora) o época en segundos o milisegundos."""
    if isinstance(v, str) and len(v) >= 10 and v[4] == "-" and v[7] == "-":
        try:
            return dt.date.fromisoformat(v[:10])
        except ValueError:
            return None
    if isinstance(v, (int, float)) and v > 0:
        return dt.datetime.utcfromtimestamp(v / 1000 if v > 1e11 else v).date()
    return None


def ultimo_cierre(registros):
    """(fecha de la rueda, cierre) del último registro con fecha y precio válidos; None si no hay."""
    mejor = None
    for r in registros if isinstance(registros, list) else []:
        if not isinstance(r, dict):
            continue
        f = next((_fecha(r[k]) for k in ("date", "fecha", "d", "t", "timestamp") if k in r and _fecha(r[k])), None)
        c = next((r[k] for k in ("c", "close", "cierre") if isinstance(r.get(k), (int, float)) and r[k] > 0), None)
        if f and c and (mejor is None or f > mejor[0]):
            mejor = (f, float(c))
    return mejor


def tasa_fija(cierres, tabla, cal=None):
    """cierres: {ticker: (fecha de la rueda, precio)}. Usa la rueda más reciente común; devuelve (fecha, filas, avisos).
    Revisión 14 (159): la liquidación cuenta días hábiles según la convención de cada instrumento (T+1 por defecto, CNV RG 1000/2024)
    y el pago que cae en día inhábil se corre al hábil siguiente. Cada fila lleva su estado: «certificada» si todas sus fechas
    caen en años con calendario oficial; «calendario provisional AAAA» si alguna depende de un año provisional. Un año sin
    calendario impide publicar el instrumento."""
    cal = _cal(cal); avisos = []
    validos = {i["ticker"]: i for i in tabla["fija"] if i.get("verificado")}
    sin_verificar = [i["ticker"] for i in tabla["fija"] if not i.get("verificado")]
    if sin_verificar:
        avisos.append("sin términos verificados (no se publican): " + ", ".join(sin_verificar))
    con_fecha = {t: v for t, v in cierres.items() if t in validos and v}
    if not con_fecha:
        return None, [], avisos + ["ningún instrumento verificado con precio y fecha de rueda"]
    rueda = max(f for f, _ in con_fecha.values())
    if not cal.habil(rueda):
        avisos.append(f"la rueda {rueda.strftime('%d/%m/%Y')} figura como día inhábil en el calendario: se revisa la fuente")
    viejos = sorted(t for t, (f, _) in con_fecha.items() if f != rueda)
    if viejos:
        avisos.append(f"sin precio en la rueda del {rueda.strftime('%d/%m/%Y')} (no se mezclan fechas): " + ", ".join(viejos))
    conv = tabla.get("convencion_liquidacion_habiles") or cal.d["convenciones"]["liquidacion_renta_fija"]["habiles"]
    filas = []
    for t, (f, p) in con_fecha.items():
        if f != rueda:
            continue
        ins = validos[t]; liq = cal.siguiente(rueda, int(ins.get("liquidacion_habiles", conv)))
        pago = cal.ajustar(dt.date.fromisoformat(ins["vencimiento"]))
        ausentes = sorted({str(x.year) for x in (rueda, liq, pago) if cal.estado(x) == "ausente"})
        if ausentes:
            avisos.append(f"{t}: sin calendario para {', '.join(ausentes)}; no se publica")
            continue
        prov = sorted({str(x.year) for x in (rueda, liq, pago) if cal.estado(x) == "provisional"})
        dias = (pago - liq).days
        if dias <= 3:
            continue  # vencido o a punto de vencer: la TIR no es representativa
        tir = ((ins["pago_final"] / p) ** (365 / dias) - 1) * 100
        if not (-5 < tir < 300):
            avisos.append(f"{t}: TIR {tir:.1f}% fuera de rango (precio {p}); se descarta")
            continue
        filas.append([t, ins["vencimiento"], round(p, 3), round(tir, 2), round(dias / 365 / (1 + tir / 100), 3),
                      "calendario provisional " + ", ".join(prov) if prov else "certificada", liq.isoformat(), pago.isoformat()])
    filas.sort(key=lambda r: r[1])
    return rueda, filas, avisos


def futuros(registros, cal=None):
    """Último día con precios de ajuste: (fecha, filas [contrato, vencimiento, ajuste, interés abierto])."""
    por_dia = {}
    for r in registros:
        try:
            sym, dia, aj = r["symbol"], str(r["dateTime"])[:10], r["settlement"]
        except (KeyError, TypeError):
            continue
        if not (isinstance(sym, str) and sym.startswith("DLR") and len(sym) == 9 and sym[3:9].isdigit() and isinstance(aj, (int, float)) and aj > 0):
            continue
        por_dia.setdefault(dia, []).append(r)
    if not por_dia:
        return None, []
    cal = _cal(cal); dia = max(por_dia)
    filas = []
    for r in sorted(por_dia[dia], key=lambda r: (int(r["symbol"][5:9]), int(r["symbol"][3:5]))):
        m, a = int(r["symbol"][3:5]), int(r["symbol"][5:9])
        filas.append([f"DLR/{MESES[m - 1]}{str(a)[2:]}", ultimo_habil(a, m, cal).isoformat(), float(r["settlement"]), int(r.get("openInterest") or 0)])
    return dia, filas


PLAZOS = {"t3": 0.25, "t6": 0.5, "t12": 1.0}


def forma_curva(fija, fecha):
    """Tasas a plazo constante (3, 6 y 12 meses) interpoladas linealmente solo dentro del rango de plazos con bonos; fuera del
    rango no hay dato. Pendiente 12−3 meses y, como medida de respaldo rotulada, 6−3 meses. Guarda los plazos extremos."""
    pts = sorted(((dt.date.fromisoformat(f[1]) - fecha).days / 365, f[3]) for f in fija)
    def en(x):
        if len(pts) < 2 or x < pts[0][0] or x > pts[-1][0]:
            return None
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            if x0 <= x <= x1:
                return y0 + (y1 - y0) * (x - x0) / (x1 - x0) if x1 > x0 else y0
        return None
    out = {k: (None if en(x) is None else round(en(x), 2)) for k, x in PLAZOS.items()}
    out["pendiente"] = None if out["t12"] is None or out["t3"] is None else round(out["t12"] - out["t3"], 2)
    out["pendiente_6_3"] = None if out["t6"] is None or out["t3"] is None else round(out["t6"] - out["t3"], 2)
    out["plazo_min"] = round(pts[0][0], 3) if pts else None
    out["plazo_max"] = round(pts[-1][0], 3) if pts else None
    return out


def CALV():
    try:
        return json.load(open(CAL, encoding="utf-8"))["version"]
    except Exception:  # noqa: BLE001
        return None


def historia_curva(M):
    if not M.get("fechaBonos") or not M.get("fija"):
        return M.get("historia", [])
    f = forma_curva(M["fija"], dt.date.fromisoformat(M["fechaBonos"]))
    h = [{k: v for k, v in x.items() if k != "fut1"} for x in M.get("historia", []) if x.get("fecha") != M["fechaBonos"]]
    h.append({"fecha": M["fechaBonos"], **f})
    return sorted(h, key=lambda x: x["fecha"])[-400:]


def historia_futuros(M):
    if not M.get("fut") or not M.get("fechaFut"):
        return M.get("historiaFut", [])
    e = {"fecha": M["fechaFut"], "contrato1": M["fut"][0][0], "fut1": M["fut"][0][2]}
    if M.get("spotFecha") == M["fechaFut"]:
        e["spot"] = M.get("spot")
    h = [x for x in M.get("historiaFut", []) if x.get("fecha") != M["fechaFut"]] + [e]
    return sorted(h, key=lambda x: x["fecha"])[-400:]


def escribir(M, ruta=ARCH):
    cab = ("// Foto del mercado de bonos y de futuros de dólar. La tasa fija y los futuros los actualiza actualizar_mercado.py con\n"
           "// precios públicos del día (data912.com, A3 Mercados y BCRA); las curvas CER y en dólares son una foto manual con su fecha.\n")
    txt = cab + "window.ECO_MERC = " + json.dumps(M, ensure_ascii=False, separators=(",", ":")) + ";\n"
    tmp = ruta + ".tmp"; open(tmp, "w", encoding="utf-8").write(txt); os.replace(tmp, ruta)


def json_de(url, simular):
    est, body, _ = descargar(url, simular)
    if est != 200:
        raise RuntimeError(f"respuesta {est}")
    return json.loads(body.decode("utf-8"))


def cierres_en_vivo(listas, tickers, rueda):
    """{ticker: (rueda, último precio)} para los instrumentos con precio y volumen operado; lista de los que no operaron."""
    cierres, sin_op = {}, []
    for reg in listas:
        for r in reg if isinstance(reg, list) else []:
            if not isinstance(r, dict) or r.get("symbol") not in tickers:
                continue
            c, v, q = r.get("c"), r.get("v"), r.get("q_op")
            if isinstance(c, (int, float)) and c > 0 and ((isinstance(v, (int, float)) and v > 0) or (isinstance(q, (int, float)) and q > 0)):
                cierres[r["symbol"]] = (rueda, float(c))
            else:
                sin_op.append(r["symbol"])
    return cierres, sorted(set(sin_op) - set(cierres))


def _estado(codigo, motivo, rueda=None, descarga=None, metodo=None, ultimo=None):
    return {"codigo": codigo, "estado": {0: "actualizado", 1: "se conserva el último válido", 2: "sin dato válido"}[codigo] if codigo or rueda else "sin rueda nueva",
            "motivo": motivo, "rueda": rueda, "descarga": descarga, "metodo_fecha": metodo, "ultimo_valido": ultimo}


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
    hoy = dt.date.fromisoformat(argv[argv.index("--hoy") + 1]) if "--hoy" in argv else ahora.date()
    ruta = argv[argv.index("--archivo") + 1] if "--archivo" in argv else ARCH
    M = leer_actual(ruta); tabla = json.load(open(TABLA, encoding="utf-8")); avisos = []
    cal = Calendario(json.load(open(argv[argv.index("--calendario") + 1], encoding="utf-8"))) if "--calendario" in argv else Calendario()
    est = {}
    # tasa fija: cotización en vivo, con fecha asignada por una descarga posterior al cierre de un día hábil
    ult_fija = M.get("fechaBonos")
    if not cal.habil(ahora.date()):
        est["tasa_fija"] = _estado(0, f"el {ahora.date().strftime('%d/%m/%Y')} no es día hábil: no hubo rueda; sigue la del {ult_fija}", None, hoy.isoformat(), None, ult_fija)
    elif ahora.time() < HORA_POSCIERRE:
        est["tasa_fija"] = _estado(0, f"descarga a las {ahora.strftime('%H:%M')}, antes del cierre: no se toma un precio del día; sigue la rueda del {ult_fija}", None, hoy.isoformat(), None, ult_fija)
    else:
        try:
            rueda = ahora.date(); tickers = {i["ticker"] for i in tabla["fija"] if i.get("verificado")}; listas, fallas = [], 0
            for u in D912_VIVO:
                try:
                    listas.append(json_de(u, simular))
                except Exception:  # noqa: BLE001
                    fallas += 1
            if fallas == len(D912_VIVO):
                raise RuntimeError("data912 no respondió")
            cierres, sin_op = cierres_en_vivo(listas, tickers, rueda)
            if sin_op:
                avisos.append(f"tasa fija: sin operaciones en la rueda del {rueda.strftime('%d/%m/%Y')} (no se publica un precio sin evidencia del día): " + ", ".join(sin_op))
            faltan = sorted(tickers - set(cierres) - set(sin_op))
            if faltan:
                avisos.append("tasa fija: la fuente no informa " + ", ".join(faltan))
            ru, fija, av = tasa_fija(cierres, tabla, cal); avisos += av
            if len(fija) < 4:
                raise RuntimeError(f"solo {len(fija)} instrumentos con precio y volumen de la rueda (mínimo 4)")
            M.setdefault("fechaManual", M["fechaBonos"]); M.setdefault("fuenteManual", M["fuenteBonos"])  # las curvas CER y en dólares conservan su foto
            M.update(fija=fija, fechaBonos=rueda.isoformat(), descargaBonos=ahora.isoformat(timespec="minutes"), fijaAuto=True, metodoFechaBonos="asignada por la descarga",
                     fuenteBonos=f"último precio de la rueda del {rueda.strftime('%d/%m/%Y')} (data912.com, cotización descargada a las {ahora.strftime('%H:%M')}, después del cierre; la fecha la asigna la descarga y solo entran instrumentos con volumen operado ese día); TIR con el pago final verificado, liquidación T+1 hábil y calendario de feriados")
            est["tasa_fija"] = _estado(0, f"{len(fija)} instrumentos con volumen operado", rueda.isoformat(), ahora.isoformat(timespec="minutes"), "asignada por la descarga poscierre", rueda.isoformat())
        except Exception as e:  # noqa: BLE001
            avisos.append("tasa fija: queda la foto anterior (" + str(e)[:160] + ")")
            est["tasa_fija"] = _estado(1 if ult_fija else 2, str(e)[:200], None, hoy.isoformat(), None, ult_fija)
    # futuros: A3 informa la fecha de cada precio de ajuste
    ult_fut = M.get("fechaFut")
    try:
        j = json_de(A3.format(desde=(hoy - dt.timedelta(days=7)).isoformat(), hasta=hoy.isoformat()), simular)
        dia, fut = futuros((j.get("data") if isinstance(j, dict) else None) or [], cal)
        if len(fut) < 3:
            raise RuntimeError(f"solo {len(fut)} contratos con precio de ajuste")
        if any(b[2] < a[2] * 0.97 for a, b in zip(fut, fut[1:])):
            raise RuntimeError("precios de ajuste incoherentes entre vencimientos")
        if dt.date.fromisoformat(dia) > hoy:
            raise RuntimeError(f"rueda {dia} posterior a la descarga")
        M.update(fut=fut, fechaFut=dia, descargaFut=hoy.isoformat(), fuenteFut=f"precios de ajuste de A3 Mercados de la rueda del {dt.date.fromisoformat(dia).strftime('%d/%m/%Y')}")
        est["futuros"] = _estado(0, f"{len(fut)} contratos" + ("" if dia != ult_fut else "; la última rueda informada es la misma que la anterior"), dia, hoy.isoformat(), "informada por la fuente", dia)
        try:
            jb = json_de(BCRA5.format(desde=(hoy - dt.timedelta(days=10)).isoformat(), hasta=hoy.isoformat()), simular)
            res = jb.get("results") or []
            det = res[0].get("detalle") if res and isinstance(res[0], dict) and "detalle" in res[0] else res
            ult = [d for d in det if isinstance(d, dict) and isinstance(d.get("valor"), (int, float)) and d.get("fecha", "")[:10] == dia]
            if not ult:
                raise RuntimeError(f"el BCRA no publicó el mayorista del {dia}: no se mezcla con un spot de otra fecha")
            M.update(spot=float(ult[0]["valor"]), spotFecha=dia, fuenteFut=M["fuenteFut"] + f"; spot: mayorista A3500 del {dia[8:10]}/{dia[5:7]}/{dia[:4]} (BCRA)")
            est["spot"] = _estado(0, "mayorista A3500 de la misma rueda", dia, hoy.isoformat(), "informada por la fuente", dia)
        except Exception as e:  # noqa: BLE001
            M["spotFecha"] = M.get("spotFecha") or "desconocida"
            avisos.append("spot mayorista: queda el anterior, con su fecha (" + str(e)[:140] + ")")
            est["spot"] = _estado(1, str(e)[:200], None, hoy.isoformat(), None, M.get("spotFecha"))
    except Exception as e:  # noqa: BLE001
        avisos.append("futuros: queda la foto anterior (" + str(e)[:160] + ")")
        est["futuros"] = _estado(1 if ult_fut else 2, str(e)[:200], None, hoy.isoformat(), None, ult_fut)
        est["spot"] = _estado(1 if M.get("spotFecha") else 2, "sin futuros nuevos no se actualiza el spot de referencia", None, hoy.isoformat(), None, M.get("spotFecha"))
    # Revisión 14 (160): historias separadas. La curva se registra con la fecha de su rueda de bonos y los futuros y el spot con la
    # suya; una actualización de bonos no toca la rueda de futuros. Las vistas conjuntas unen fechas de forma explícita.
    M["historia"] = historia_curva(M)
    M["historiaFut"] = historia_futuros(M)
    M["calendario"] = {"version": CALV(), "provisionales": sorted({p for f in M["fija"] if len(f) > 5 and f[5].startswith("calendario provisional") for p in f[5].split()[-1].split(",")})}
    M["avisos"] = avisos
    codigo = max(v["codigo"] for v in est.values())
    M["estadoMercado"] = {"corrida": ahora.isoformat(timespec="minutes"), "codigo": codigo, "partes": est}
    escribir(M, ruta)
    if os.path.abspath(ruta) == os.path.abspath(ARCH):  # mercado.js es parte de la identidad de los datos: se recalcula el manifiesto
        import reconstruir
        reconstruir.escribir_manifiesto_datos()
    print("Mercado: " + "; ".join(f"{k} {v['estado']}" + (f" ({v['motivo']})" if v["motivo"] else "") for k, v in est.items()) + (" | " + " | ".join(avisos) if avisos else ""))
    if os.environ.get("GITHUB_OUTPUT") and "--simular" not in argv:
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"mercado={codigo}\n")
    return codigo


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
