"""Cotizaciones de la versión 30: flujos y TIR de los soberanos en dólares, ajuste por división de acciones, validación del
dólar diario y corrida completa simulada con conservación de la última foto válida. Uso: python tests/test_cotizaciones.py"""
import datetime as dt, json, os, shutil, sys, tempfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import actualizar_cotizaciones as AC  # noqa: E402
import actualizar_mercado as AM  # noqa: E402

ok = 0; mal = []
D = dt.date


def check(n, c, d=""):
    global ok
    if c:
        ok += 1; print("  ok    " + n)
    else:
        mal.append(n); print("  FALLA " + n + (f" → {d}" if d != "" else ""))


T = AC.cargar_flujos(); B = T["bonos"]
check("v30 · flujos: 11 bonos y las amortizaciones de cada uno suman 100", len(B) == 11 and all(abs(sum(a for _, a in b["amortizaciones"]) - 100) < 1e-6 for b in B.values()))
f30 = AC.flujos(B["GD30"])
check("v30 · GD30: cupón 0,75% anual en el semestre que termina el 9/1/2027 y 1,75% desde julio de 2027",
      abs(next(c for d, c, a, r in f30 if d == D(2027, 1, 9)) - 64 * 0.0075 / 2) < 1e-9 and abs(next(c for d, c, a, r in f30 if d == D(2028, 1, 9)) - 48 * 0.0175 / 2) < 1e-9)
check("v30 · GD30: residual de 64 a diciembre de 2026 (4 + 4 cuotas de 8 ya pagadas)", next(r for d, c, a, r in f30 if d == D(2027, 1, 9)) == 64)
check("v30 · GD46: amortiza 44 cuotas desde enero de 2025 (residual 90,91 a fines de 2026)", abs(next(r for d, c, a, r in AC.flujos(B["GD46"]) if d == D(2027, 1, 9)) - 100 * 40 / 44) < 1e-6)
# Contraste con la foto manual de BYMA del 10/12/2026 (relevada de nys.com.ar): mismas TIR y durations con los cierres de esa rueda
FOTO = {"GD29": (53.1, 11.5, 1.12), "GD30": (52.95, 13.4, 1.46), "GD38": (73.8, 12.9, 3.68), "GD35": (68.4, 13.2, 4.47), "GD41": (64.51, 12.8, 4.73), "GD46": (60.95, 11.9, 5.09),
        "AL29": (52.32, 12.8, 1.10), "AL30": (51.31, 15.6, 1.41), "AE38": (67.3, 15.5, 3.43), "AL35": (64.4, 14.5, 4.37), "AL41": (60.2, 14.3, 4.51)}
liq = D(2026, 12, 11); dif = {t: (round(AC.metricas(B[t], p, liq)["tir"] - tir, 2), round(AC.metricas(B[t], p, liq)["md"] - md, 3)) for t, (p, tir, md) in FOTO.items()}
check("v30 · TIR de los 11 Bonares y Globales igual a la foto de BYMA del 10/12/2026 (±0,1 punto)", all(abs(a) <= 0.1 for a, _ in dif.values()), dif)
check("v30 · duration modificada igual a la foto (±0,02 años)", all(abs(b) <= 0.02 for _, b in dif.values()), dif)
m = AC.metricas(B["GD30"], 52.95, liq)
pv = sum((c + a) / (1 + m["tir"] / 100) ** ((d - liq).days / 365) for d, c, a, _ in AC.flujos(B["GD30"]) if d > liq)
check("v30 · la TIR descuenta los flujos al precio (error menor a 0,0001)", abs(pv - 52.95) < 1e-4, pv)
check("v30 · paridad = precio / (residual + interés corrido 30/360)", abs(m["paridad"] - 52.95 / (64 + 64 * 0.0075 * 152 / 360) * 100) < 1e-6, m)
check("v30 · un precio imposible (cero o mayor que la suma de los flujos) no da TIR", AC.metricas(B["GD30"], 0, liq) is None and AC.metricas(B["GD30"], 500, liq) is None)
# soberanos(): no mezcla ruedas
h = {"GD30D": {D(2026, 12, 14): 52.3, D(2026, 12, 15): 52.96}, "GD35D": {D(2026, 12, 14): 69.0}, "AL30D": {D(2026, 12, 15): 50.98}}
ru, fil, hist, av = AC.soberanos(h, T, AM.Calendario(), D(2026, 12, 16))
check("v30 · soberanos: solo entran los bonos de la rueda más reciente; el resto se informa", ru == D(2026, 12, 15) and sorted(r[0] for r in fil) == ["AL30", "GD30"] and any("GD35D" in a for a in av), (ru, fil, av))
check("v30 · soberanos: la historia guarda la TIR diaria en formato compacto", set(hist) == {"GD30", "GD35", "AL30"} and len(hist["GD30"]["d"]) == 2)
# divisiones de acciones
adj, ev = AC.ajustar_divisiones({D(2026, 7, 31): 83000.0, D(2026, 8, 3): 8105.0})
check("v30 · división 10 a 1: los cierres anteriores se dividen por 10 y se informa", adj[D(2026, 7, 31)] == 8300 and ev == [["2026-08-03", 10, -90.2]], (adj, ev))
adj, ev = AC.ajustar_divisiones({D(2025, 8, 12): 10.0, D(2025, 8, 13): 101.0})
check("v30 · agrupamiento 1 a 10: los cierres anteriores se multiplican por 10", adj[D(2025, 8, 12)] == 100 and ev[0][1] == -10, (adj, ev))
adj, ev = AC.ajustar_divisiones({D(2025, 8, 12): 132.5, D(2025, 8, 13): 61.0})
check("v30 · un salto que no coincide con un factor entero no se ajusta: se informa", adj[D(2025, 8, 12)] == 132.5 and ev[0][1] is None, (adj, ev))
# dólar diario
s = [(D(2026, 1, 1) + dt.timedelta(days=i), 1000 + i) for i in range(300)]
try:
    AC.validar_dolar("blue", s, D(2026, 10, 28)); v1 = True
except RuntimeError:
    v1 = False
try:
    AC.validar_dolar("blue", s, D(2026, 12, 15)); v2 = True
except RuntimeError as e:
    v2 = str(e)
s3 = s[:-1] + [(s[-1][0], 3000)]
try:
    AC.validar_dolar("blue", s3, D(2026, 10, 28)); v3 = True
except RuntimeError as e:
    v3 = str(e)
check("v30 · dólar: una serie al día pasa; una con el último dato de hace más de 10 días no", v1 is True and "último dato" in str(v2), (v1, v2))
check("v30 · dólar: un salto de más de 60% en un día se rechaza (no se publica la serie)", "salto" in str(v3), v3)
check("v30 · dólar: no entran fechas futuras ni anteriores a 2017 ni precios no positivos", AC.serie_dolar([{"fecha": "2016-12-30", "venta": 1}, {"fecha": "2026-12-20", "venta": 5}, {"fecha": "2026-12-10", "venta": 0}, {"fecha": "2026-12-11", "venta": 7}], D(2026, 12, 15)) == [(D(2026, 12, 11), 7.0)])
# ADR: solo después del cierre de Nueva York y con volumen
reg = [{"symbol": t, "c": 10.0, "v": 100, "pct_change": 1.0} for t in AC.ADRS] + [{"symbol": "GGAL", "c": 9.0, "v": 0}]
check("v30 · ADR: antes de las 18:30 no se toma un precio del día", AC.adrs_en_vivo(reg, dt.datetime(2026, 12, 15, 17, 0), AM.Calendario())[0] is None)
check("v30 · ADR: un sábado no se toma un precio del día", AC.adrs_en_vivo(reg, dt.datetime(2026, 12, 19, 19, 0), AM.Calendario())[0] is None)
r, f = AC.adrs_en_vivo(reg, dt.datetime(2026, 12, 15, 18, 45), AM.Calendario())
check("v30 · ADR: después del cierre, con volumen, la fecha es la del día", r == D(2026, 12, 15) and len(f) == len(AC.ADRS), (r, len(f)))


# ------------------------------------------------------------------ corrida completa simulada
def simulacion(d, salto_blue=False, sin_bonos=False):
    mapa = {}
    def put(url, obj, nombre):
        open(os.path.join(d, nombre), "w").write(json.dumps(obj)); mapa[url] = nombre
    for k, c in enumerate(AC.CASAS):
        filas = [{"casa": c, "compra": 1000 + k, "venta": 1010 + k + i * 0.5, "fecha": (D(2025, 12, 1) + dt.timedelta(days=i)).isoformat()} for i in range(380)]
        if salto_blue and c == "blue":
            filas[-1]["venta"] = 9999
        put(AC.AD.format(casa=c), filas, f"ad_{c}.json")
    put(AC.DOLARAPI, [{"casa": c, "nombre": c, "compra": 1600, "venta": 1650, "fechaActualizacion": "2026-12-15T21:00:00.000Z"} for c in AC.CASAS], "dolarapi.json")
    if not sin_bonos:
        for t, (p, _, _) in FOTO.items():
            put(AC.D912_BONO.format(ticker=t + "D"), [{"date": (D(2026, 12, 1) + dt.timedelta(days=i)).isoformat(), "c": p} for i in range(15) if (D(2026, 12, 1) + dt.timedelta(days=i)).weekday() < 5], f"b_{t}.json")
    for j, t in enumerate(AC.PANEL):
        filas = [{"date": (D(2025, 12, 1) + dt.timedelta(days=i)).isoformat(), "c": 1000.0 + j + i} for i in range(380) if (D(2025, 12, 1) + dt.timedelta(days=i)).weekday() < 5]
        if t == "YPFD":
            for x in filas:
                if x["date"] < "2026-08-03":
                    x["c"] *= 10
        put(AC.D912_ACCION.format(ticker=t), filas, f"s_{t}.json")
    put(AC.D912_ADRS, [{"symbol": t, "c": 10.0, "v": 100, "pct_change": 1.0} for t in AC.ADRS], "adrs.json")
    json.dump(mapa, open(os.path.join(d, "mapa.json"), "w"))


tmp = tempfile.mkdtemp(); sim = os.path.join(tmp, "sim"); os.makedirs(sim)
arch, cot = os.path.join(tmp, "mercado.js"), os.path.join(tmp, "cot.js")
shutil.copy(os.path.join(HERE, "mercado.js"), arch)
simulacion(sim)
c = AC.main(["--simular", sim, "--ahora", "2026-12-15T18:45", "--archivo", arch, "--cotizaciones", cot])
M = AM.leer_actual(arch); C = AC.leer_cot(cot)
check("v30 · corrida simulada: código 0 y las cinco partes actualizadas", c == 0 and all(M["estadoMercado"]["partes"][k]["codigo"] == 0 for k in ("dolar_historico", "dolar_hoy", "soberanos", "acciones", "adrs")), (c, {k: v["estado"] for k, v in M["estadoMercado"]["partes"].items()}))
check("v30 · corrida simulada: 11 soberanos de la rueda del 15/12 y la división de YPFD ajustada", len(M["soberanos"]["filas"]) == 11 and M["soberanos"]["rueda"] == "2026-12-15" and any(e[0] == "YPFD" and e[2] == 10 for e in M["acciones"]["eventos"]))
check("v30 · corrida simulada: la variación anual de YPFD usa los precios ajustados", next(r for r in M["acciones"]["filas"] if r[0] == "YPFD")[3] > 0)
check("v30 · corrida simulada: las horas guardadas llevan la zona de Buenos Aires", M["dolarHoy"]["descarga"].endswith("-03:00") and C["generado"].endswith("-03:00"))
check("v30 · corrida simulada: la tasa fija y los futuros no se tocan", M["fija"] == AM.leer_actual(os.path.join(HERE, "mercado.js"))["fija"])
prev_sob = M["soberanos"]; prev_dol = C["dolar"]
sim2 = os.path.join(tmp, "sim2"); os.makedirs(sim2); simulacion(sim2, salto_blue=True, sin_bonos=True)
c2 = AC.main(["--simular", sim2, "--ahora", "2026-12-16T18:45", "--archivo", arch, "--cotizaciones", cot])
M2 = AM.leer_actual(arch); C2 = AC.leer_cot(cot)
check("v30 · con un salto en el blue y sin bonos: código 1 y se conservan la serie del dólar y los soberanos anteriores",
      c2 == 1 and C2["dolar"] == prev_dol and M2["soberanos"] == prev_sob and M2["estadoMercado"]["partes"]["soberanos"]["codigo"] == 1 and M2["estadoMercado"]["partes"]["dolar_historico"]["codigo"] == 1,
      (c2, M2["estadoMercado"]["partes"]["dolar_historico"]["motivo"]))
shutil.rmtree(tmp)

print(f"\n{ok} pasaron, {len(mal)} fallaron")
sys.exit(1 if mal else 0)
