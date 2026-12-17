"""Actualizador de la foto de mercado (v27: fecha efectiva de rueda, términos verificados, plazo constante y fechas compatibles)
con respuestas simuladas de data912, A3 Mercados y el BCRA. Uso: python tests/test_mercado.py"""
import datetime as dt, json, os, shutil, sys, tempfile
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, R)
import actualizar_mercado as AM  # noqa: E402
OK, FAIL = [], []
def check(n, c, d=""):
    (OK if c else FAIL).append(n); print(("  ok    " if c else "  FALLA ") + n + ("" if c else f"  → {str(d)[:300]}"))
HOY = dt.date(2026, 12, 15)
tabla = json.load(open(AM.TABLA, encoding="utf-8"))
def hist(rueda="2026-12-14", tasa=1.30, factor=1.0, omitir=(), otra_fecha=(), sin_volumen=()):
    """Revisión 15: cotización en vivo de data912 (letras en arg_notes, BONCAP en arg_bonds), sin fecha. «otra_fecha» y
    «sin_volumen» simulan instrumentos sin operaciones en la rueda (volumen 0)."""
    notas, bonos = [], []
    for i in tabla["fija"]:
        if i["ticker"] in omitir: continue
        dias = (dt.date.fromisoformat(i["vencimiento"]) - AM.habil_siguiente(dt.date.fromisoformat(rueda))).days
        p = i["pago_final"] / (tasa ** (dias / 365)) * factor
        vol = 0 if i["ticker"] in otra_fecha or i["ticker"] in sin_volumen else 1e6
        (notas if i["ticker"].startswith("S") else bonos).append({"symbol": i["ticker"], "c": p, "v": vol, "q_op": 0 if not vol else 12, "px_bid": p * 0.999, "px_ask": p * 1.001})
    return {AM.D912_VIVO[0]: notas + [{"symbol": "BAS27", "c": 97.0, "v": 1, "q_op": 1}], AM.D912_VIVO[1]: bonos}
def a3(dias=("2026-12-11", "2026-12-14")):
    d = []
    for dia in dias:
        for k, (m, a) in enumerate([(12, 2026), (1, 2027), (2, 2027), (3, 2027)]):
            d.append({"dateTime": dia + "T00:00:00", "symbol": f"DLR{m:02d}{a}", "settlement": 1640 + 40 * k + (5 if dia == dias[-1] else 0), "openInterest": 1000 - k})
    return {"data": d}
BCRA = {"results": [{"idVariable": 5, "detalle": [{"fecha": "2026-12-14", "valor": 1633.5}, {"fecha": "2026-12-11", "valor": 1629.0}]}]}
U_A3, U_BC = AM.A3.format(desde="2026-12-08", hasta="2026-12-15"), AM.BCRA5.format(desde="2026-12-05", hasta="2026-12-15")
def correr(resp, hoy="2026-12-15", ahora=None):
    d = tempfile.mkdtemp(); mapa = {}
    for i, (url, cuerpo) in enumerate(resp.items()):
        f = f"r{i}.json"; open(os.path.join(d, f), "wb").write(cuerpo if isinstance(cuerpo, bytes) else json.dumps(cuerpo).encode()); mapa[url] = f
    json.dump(mapa, open(os.path.join(d, "mapa.json"), "w")); arch = os.path.join(d, "mercado.js"); shutil.copy(AM.ARCH, arch)
    antes = AM.leer_actual(arch); c = AM.main(["--simular", d, "--hoy", hoy, "--ahora", ahora or "2026-12-14T18:40", "--archivo", arch]); return c, antes, AM.leer_actual(arch)
AM.descargar.__globals__["ESPERA"] = 0
c, antes, M = correr({**hist(), U_A3: a3(), U_BC: BCRA})
check("169 · tasa fija: la rueda es el día hábil de la descarga poscierre (14/12 a las 18:40) y queda rotulada como fecha asignada", M["fechaBonos"] == "2026-12-14" and M["descargaBonos"] == "2026-12-14T18:40" and M["metodoFechaBonos"] == "asignada por la descarga" and "después del cierre" in M["fuenteBonos"] and c == 0, (M["fechaBonos"], M.get("descargaBonos"), c))
check("TIR calculada con el pago final verificado (todas al 30% en la muestra)", all(abs(r[3] - 30) < 0.05 for r in M["fija"]) and len(M["fija"]) == 8, M["fija"][:2])
check("futuros y spot de la misma rueda, con la fecha del spot guardada", M["fechaFut"] == "2026-12-14" and M["spotFecha"] == "2026-12-14" and M["spot"] == 1633.5)
c, antes, M = correr({**hist(), U_A3: a3(), U_BC: BCRA}, ahora="2026-12-15T09:17")
check("169 · antes del cierre no se toma un precio del día: la curva conserva su rueda y el estado lo dice", M["fija"] == antes["fija"] and M["fechaBonos"] == antes["fechaBonos"] and M["estadoMercado"]["partes"]["tasa_fija"]["estado"] == "sin rueda nueva" and "antes del cierre" in M["estadoMercado"]["partes"]["tasa_fija"]["motivo"], M["estadoMercado"]["partes"]["tasa_fija"])
c, antes, M = correr({**hist(rueda="2026-12-07"), U_A3: a3(), U_BC: BCRA}, ahora="2026-12-07T18:40")
check("169 · en un día inhábil (07/12/2026) no hay rueda y no se asigna fecha", M["fechaBonos"] == antes["fechaBonos"] and "no es día hábil" in M["estadoMercado"]["partes"]["tasa_fija"]["motivo"], M["estadoMercado"]["partes"]["tasa_fija"])
c, antes, M = correr({**hist(sin_volumen=("S29E7",)), U_A3: a3(), U_BC: BCRA})
check("un precio sin operaciones en la rueda no se usa", not any(x[0] == "S29E7" for x in M["fija"]) and len(M["fija"]) == 7 and any("sin operaciones" in a for a in M["avisos"]), [x[0] for x in M["fija"]])
c, antes, M = correr({**hist(omitir=("T30J7",)), U_A3: a3(), U_BC: BCRA})
check("un instrumento que la fuente no informa se excluye y se informa", not any(x[0] == "T30J7" for x in M["fija"]) and any("no informa T30J7" in a for a in M["avisos"]), M["avisos"])
tabla2 = json.loads(json.dumps(tabla)); tabla2["fija"][0]["verificado"] = False
orig = AM.TABLA; t2 = os.path.join(tempfile.mkdtemp(), "t.json"); json.dump(tabla2, open(t2, "w")); AM.TABLA = t2
c, antes, M = correr({**hist(), U_A3: a3(), U_BC: BCRA}); AM.TABLA = orig
check("un instrumento sin términos verificados no se publica", not any(x[0] == tabla2["fija"][0]["ticker"] for x in M["fija"]) and any("sin términos verificados" in a for a in M["avisos"]), M["avisos"])
f = AM.forma_curva([["A", "2027-01-15", 99, 28.0, 0.1], ["B", "2027-08-01", 99, 33.0, 0.5]], dt.date(2026, 12, 14))
check("T11 · sin bonos a 12 meses la tasa a 12 meses y la pendiente 12−3 no existen (no se reemplazan por 7,6 meses)", f["t12"] is None and f["pendiente"] is None and f["t3"] is not None and f["pendiente_6_3"] is not None and f["plazo_max"] < 0.7, f)
f = AM.forma_curva([["A", "2027-01-15", 99, 28.0, 0.1], ["B", "2028-01-15", 99, 33.0, 1.0]], dt.date(2026, 12, 14))
check("con cobertura, tasas a 3, 6 y 12 meses interpoladas a plazo constante", f["t12"] is not None and abs(f["pendiente"] - (f["t12"] - f["t3"])) < 1e-9, f)
B2 = {"results": [{"idVariable": 5, "detalle": [{"fecha": "2026-12-11", "valor": 1629.0}]}]}
c, antes, M = correr({**hist(), U_A3: a3(), U_BC: B2})
check("T12 · si el BCRA no publicó el spot de la rueda de los futuros, no se mezcla con otro día", M["spot"] == antes["spot"] and M["spotFecha"] == antes.get("spotFecha") and any("no se mezcla" in a for a in M["avisos"]), (M["spot"], M.get("spotFecha"), M["avisos"]))
c, antes, M = correr({**{k: b"<html>" for k in hist()}, U_A3: {"data": []}, U_BC: BCRA})
check("169 · si las fuentes fallan queda la foto anterior identificada y el código es 1 (degradado, con último válido)", c == 1 and M["fija"] == antes["fija"] and M["fechaFut"] == antes["fechaFut"] and M["estadoMercado"]["partes"]["tasa_fija"]["ultimo_valido"] == antes["fechaBonos"] and M["estadoMercado"]["partes"]["futuros"]["codigo"] == 1, (c, M["avisos"]))
sin = json.loads(json.dumps(antes)); [sin.pop(k, None) for k in ("fechaBonos", "fechaFut")]
d0 = tempfile.mkdtemp(); a0 = os.path.join(d0, "mercado.js"); AM.escribir(sin, a0); json.dump({}, open(os.path.join(d0, "mapa.json"), "w"))
c0 = AM.main(["--simular", d0, "--hoy", "2026-12-15", "--ahora", "2026-12-14T18:40", "--archivo", a0])
check("169 · sin ningún dato previo y con las fuentes caídas el código es 2 (fallo)", c0 == 2, c0)
c, antes, M = correr({**hist(), U_A3: {"data": []}, U_BC: BCRA})
check("169 · falla independiente: futuros caídos y tasa fija actualizada dan estado degradado solo en futuros", c == 1 and M["estadoMercado"]["partes"]["tasa_fija"]["codigo"] == 0 and M["estadoMercado"]["partes"]["futuros"]["codigo"] == 1 and M["fechaBonos"] == "2026-12-14", M["estadoMercado"])
c, antes, M = correr({**hist(factor=0.2), U_A3: a3(), U_BC: BCRA})
check("precios absurdos (TIR fuera de rango) se descartan y queda la foto anterior", M["fija"] == antes["fija"] and any("fuera de rango" in a for a in M["avisos"]), M["avisos"][:2])
mal = a3(); mal["data"][5]["settlement"] = 900
c, antes, M = correr({**hist(), U_A3: mal, U_BC: BCRA})
check("futuros incoherentes entre vencimientos se rechazan", M["fut"] == antes["fut"] and any("incoherentes" in a for a in M["avisos"]), M["avisos"])
v = json.load(open(AM.TABLA, encoding="utf-8"))
check("los ocho instrumentos de la tabla tienen pago final verificado con fuentes", all(i.get("verificado") and len(i.get("fuentes", [])) >= 2 for i in v["fija"]))
# Revisión 14 · 159: calendario de rueda, liquidación y pago
CAL = AM.Calendario()
c, antes, M = correr({**hist(rueda="2026-11-20"), U_A3: a3(), U_BC: BCRA}, ahora="2026-11-20T18:40")
check("159 · rueda del viernes 20/11 antes del feriado del lunes 23: liquida el martes 24, no el lunes", all(r[6] == "2026-11-24" for r in M["fija"]), [r[6:] for r in M["fija"][:2]])
tb = {"fija": [{"ticker": "X1", "vencimiento": "2027-03-25", "pago_final": 110, "verificado": True}, {"ticker": "X2", "vencimiento": "2028-03-15", "pago_final": 140, "verificado": True},
               {"ticker": "X3", "vencimiento": "2026-12-30", "pago_final": 102, "verificado": True}]}
ru, fi, av = AM.tasa_fija({"X1": (dt.date(2026, 12, 14), 100.0), "X2": (dt.date(2026, 12, 14), 100.0), "X3": (dt.date(2026, 12, 14), 100.0)}, tb, CAL)
x1 = next((r for r in fi if r[0] == "X1"), None); x3 = next((r for r in fi if r[0] == "X3"), None)
check("159 · un vencimiento en Jueves Santo 2027 se paga el hábil siguiente (lunes 29/03) y la TIR queda rotulada con calendario provisional", x1 and x1[7] == "2027-03-29" and x1[5] == "calendario provisional 2027", x1)
check("159 · sin calendario para 2028 el instrumento no se publica y se informa", not any(r[0] == "X2" for r in fi) and any("sin calendario para 2028" in a for a in av), av)
check("159 · con fechas de un año oficial la TIR queda certificada", x3 and x3[5] == "certificada", x3)
cal_f = AM.Calendario({"version": "f", "convenciones": CAL.d["convenciones"], "anios": {"2026": {"estado": "oficial", "no_habiles": ["2026-04-30"]}}})
check("159 · fin de mes no operativo: el futuro de abril vence el último día hábil (29/04)", AM.ultimo_habil(2026, 4, cal_f) == dt.date(2026, 4, 29) and AM.ultimo_habil(2026, 4, CAL) == dt.date(2026, 4, 30))
check("159 · el calendario declara su fuente y la convención T+1 con su norma", "1000/2024" in CAL.d["convenciones"]["liquidacion_renta_fija"]["fuente"] and CAL.estado(dt.date(2026, 12, 7)) == "oficial" and not CAL.habil(dt.date(2026, 12, 7)))
# Revisión 14 · 160: historias por fecha de rueda
BL = {"results": [{"idVariable": 5, "detalle": [{"fecha": "2026-12-14", "valor": 1633.5}]}]}
c, antes, M = correr({**hist(rueda="2026-12-11"), U_A3: a3(dias=("2026-12-14",)), U_BC: BL}, ahora="2026-12-11T18:40")
hc = [h for h in M["historia"] if h["fecha"] == "2026-12-11"]; hf = [h for h in M["historiaFut"] if h["fecha"] == "2026-12-14"]
check("160 · bonos del viernes y futuros del lunes conservan cada uno su fecha", M["fechaBonos"] == "2026-12-11" and M["fechaFut"] == "2026-12-14" and hc and hf and "fut1" not in hc[0] and hf[0]["fut1"] > 0 and hf[0]["spot"] == 1633.5, (hc, hf))
check("160 · la historia de la curva ya no guarda cotizaciones de futuros", not any("fut1" in h for h in M["historia"]))
r2 = {**hist(rueda="2026-12-14"), U_A3: {"data": []}, U_BC: BL}
d = tempfile.mkdtemp(); arch = os.path.join(d, "mercado.js"); AM.escribir(M, arch); mapa = {}
for i, (url, cuerpo) in enumerate(r2.items()):
    open(os.path.join(d, f"r{i}.json"), "wb").write(json.dumps(cuerpo).encode()); mapa[url] = f"r{i}.json"
json.dump(mapa, open(os.path.join(d, "mapa.json"), "w")); AM.main(["--simular", d, "--hoy", "2026-12-15", "--ahora", "2026-12-14T18:40", "--archivo", arch]); M2 = AM.leer_actual(arch)
check("160 · actualizar los bonos no sobreescribe la rueda de futuros", M2["fechaBonos"] == "2026-12-14" and M2["fechaFut"] == "2026-12-14" and M2["historiaFut"] == M["historiaFut"], (M2["fechaBonos"], M2["historiaFut"][-1:]))
# La beta conserva las invariantes del flujo anterior, pero usa un workflow independiente.
beta_wf = os.environ.get("ECOARG_WORKFLOW_BETA")
if beta_wf:
    wf = open(beta_wf, encoding="utf-8").read()
    add = [l for l in wf.splitlines() if "for item in data.js" in l or "git add -A -- data.js datos_meta.js catalogo.js nativas mercado.js" in l]
    check("149 · beta guarda los datos y estados de mercado", len(add) == 1 and " mercado.js " in add[0] and " cotizaciones.js " in add[0] and "beta_estado_datos.json" in add[0], add)
    check("149 · beta guarda crudos, releases y vintages", len(add) == 1 and all(k in add[0] for k in ("crudos","releases","vintages","registro_actualizaciones.jsonl","revisiones.jsonl")), add)
    check("149 · mercado antes de modelos, regresiones, candidato y guardado", wf.index("Actualizar mercados con protección") < wf.index("Regenerar modelos") < wf.index("Regresiones y verificación") < wf.index("Construir candidato") < wf.index("Guardar estado válido"))
else:
    wf = open(os.path.join(os.path.dirname(AM.ARCH), ".github", "workflows", "actualizar_datos.yml"), encoding="utf-8").read()
    add = [l for l in wf.splitlines() if "git add -A data.js" in l]
    check("149 · el despliegue guarda mercado.js e inventario_guia.md", len(add) == 1 and " mercado.js " in add[0] and "inventario_guia.md" in add[0], add)
    check("149 · los registros operativos guardan los vintages", any("git add estado_actualizacion.json" in l and "vintages/vintages.json" in l for l in wf.splitlines()))
    check("149 · la foto de mercado corre antes de los modelos y del sellado", wf.index("Mercado (tasa fija") < wf.index("Modelos ARIMA") < wf.index("empaquetar.py --sellar"))
print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
