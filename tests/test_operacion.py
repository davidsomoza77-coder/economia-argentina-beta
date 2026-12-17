"""Pruebas de la aprobación técnica del release (observar_corrida.py, revisiones 10 y 11, punto 116). Uso: python tests/test_operacion.py

Por decisión del titular no hay un mínimo de días: se aprueba por evidencia técnica del release actual."""
import copy, datetime as dt, json, os, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import observar_corrida as O  # noqa: E402

OK, FAIL = [], []


def check(nombre, cond, detalle=""):
    (OK if cond else FAIL).append(nombre)
    print(("  ok    " if cond else "  FALLA ") + nombre + ("" if cond else f"  → {str(detalle)[:400]}"))


H = {"codigo": "c1", "configuracion": "f1", "catalogo": "k1", "motor": "m1", "interfaz": "i1"}
REL = "20261214T103128"


def corrida(dia="2026-12-14", clase="exitosa", rid=None, rel=REL):
    e = {"tipo": "corrida", "corrida": rid or dia.replace("-", "") + "T120000", "inicio_utc": f"{dia}T12:00:00", "verificacion_ok": True, "release_vigente": rel, "release_publicado": True,
         "auditoria_historica": {"bloqueantes": []}, "fuentes_fallidas": [], "codigo_salida": 0, "degradadas": []}
    if clase == "degradada":
        e["degradadas"] = ["fed"]
    if clase == "corrupta":
        e["verificacion_ok"] = False
    if clase == "critica":  # una serie cuya fuente es crítica (BCRA)
        import json as _j
        e["fuentes_fallidas"] = [next(k for k, v in _j.load(open(os.path.join(HERE, "catalogo_series.json"), encoding="utf-8"))["series"].items() if v["fuentes"][0]["fuente"] == "bcra")]
    return e


AUD = {"corrida": REL, "bloqueantes": [], "denominadores": {"sin_explicar": 0}, "universo": {"reconcilia": True, "certificadas": 197, "esperadas": 197}}
ID = "datos0000000000000000"
OP = O.oper_con_especificaciones()
AP = OP["aprobacion"]
SUITES = [{"suite": n, "pasaron": m, "fallaron": 0, "codigo": 0} for n, m in {**AP["suites"], **AP["suites_navegacion"]}.items()]
PR = {"total_pasaron": sum(x["pasaron"] for x in SUITES), "total_fallaron": 0, "completo": True, "huellas": dict(H), "suites": SUITES}
LAB = {"datos": ID, "clasificacion": "éxito", "especificaciones": {k: {"estado": "éxito"} for k in AP["especificaciones_arima"]}}
CO = {"datos": ID, "clasificacion": "éxito", "estados": {k: {"estado": "éxito", "motivos": None} for k in AP["especificaciones_vecm"]}}
PUB = {"arima": O._js(os.path.join(HERE, "laboratorio_series.js"), "series"), "vecm": O._js(os.path.join(HERE, "cointegracion_resultados.js"), "modelos")}
ev = lambda **k: O.evaluar_release(**{"ultima": corrida(), "auditoria": AUD, "release_actual": REL, "manifiesto_ok": True, "pruebas": PR, "huellas": H,  # noqa: E731
                                     "laboratorio": LAB, "cointegracion": CO, "id_datos": ID, "publicados": PUB, "oper": OP, **k})
cp = lambda o: json.loads(json.dumps(o))  # noqa: E731

r = ev()
check("un release nuevo que supera los controles se aprueba el mismo día, sin historial de corridas", r["estado"] == "aprobado" and all(v == "ok" for v in r["flujos"].values()), [x for x in r["controles"] if not x["ok"]])
H2 = {**H, "codigo": "c2"}
r = ev(huellas=H2)
check("si cambió el código, hay que repetir las pruebas: no se aprueba con pruebas de otra versión", not r["aprobado"] and r["flujos"]["pruebas"] == "falla" and any("cambió: codigo" in x["detalle"] for x in r["controles"]), r["controles"])
r = ev(huellas=H2, pruebas={**PR, "huellas": dict(H2)})
check("repetidas las pruebas con el código nuevo, se aprueba el mismo día (sin esperar días)", r["estado"] == "aprobado", r["flujos"])
r = ev(ultima=corrida(clase="corrupta"))
check("una corrida con datos corruptos no se aprueba (no hay historial que la compense)", not r["aprobado"] and r["flujos"]["datos"] == "falla", r["flujos"])
r = ev(ultima=corrida(clase="critica"))
check("la falla de una fuente crítica bloquea el flujo de datos", r["flujos"]["datos"] == "falla", r["flujos"])
r = ev(ultima=corrida(clase="degradada"))
check("116 · una degradación no crítica se aprueba rotulada (alcance, causa y último válido), no como éxito completo",
      r["aprobado"] and r["estado"] == "aprobado con degradaciones" and r["flujos"]["datos"] == "degradado" and any("fed" in d_["detalle"] for d_ in r["degradaciones"]), r)
r = ev(auditoria={**AUD, "denominadores": {"sin_explicar": 3}})
check("un período sin explicar en la auditoría bloquea", r["flujos"]["datos"] == "falla")
r = ev(auditoria={**AUD, "universo": {"reconcilia": False}})
check("un universo que no reconcilia bloquea", r["flujos"]["datos"] == "falla")
r = ev(manifiesto_ok=False)
check("un paquete que no coincide con su manifiesto bloquea solo su flujo", not r["aprobado"] and r["flujos"]["paquete"] == "falla" and r["flujos"]["datos"] == "ok", r["flujos"])
r = ev(pruebas={**PR, "total_fallaron": 1, "suites": [dict(SUITES[0], fallaron=1)] + SUITES[1:]})
check("una prueba que falla bloquea", r["flujos"]["pruebas"] == "falla")
r = ev(pruebas={**PR, "completo": False})
check("sin la navegación en el navegador no se aprueba el alcance completo", r["flujos"]["pruebas"] == "falla")
sin_nav = [x for x in SUITES if not x["suite"].startswith("navegación")]
r = ev(pruebas={**PR, "completo": False, "suites": sin_nav, "total_pasaron": sum(x["pasaron"] for x in sin_nav)}, alcance="datos y modelos")
check("116 · el alcance datos y modelos no exige navegación y queda rotulado", r["estado"] == "aprobado" and r["alcance"] == "datos y modelos", r["flujos"])
print("116 · evidencia obligatoria")
r = ev(laboratorio=None)
check("116 · sin el estado del laboratorio ARIMA no se aprueba (antes se omitía)", not r["aprobado"] and r["flujos"]["arima"] == "falla", r["flujos"])
r = ev(cointegracion=None)
check("116 · sin el estado de cointegración no se aprueba", not r["aprobado"] and r["flujos"]["vecm"] == "falla", r["flujos"])
q = [x for x in SUITES if x["suite"] != "contratos de resultados"]
r = ev(pruebas={**PR, "suites": q, "total_pasaron": sum(x["pasaron"] for x in q)})
check("116 · una batería obligatoria ausente no aprueba", r["flujos"]["pruebas"] == "falla" and any("contratos de resultados" in x["control"] and not x["ok"] for x in r["controles"]))
r = ev(pruebas={**PR, "suites": [dict(SUITES[1], codigo=2)] + [SUITES[0]] + SUITES[2:]})
check("116 · una batería con código de salida 2 no aprueba aunque informe cero fallas", r["flujos"]["pruebas"] == "falla")
q = [dict(SUITES[0], pasaron=SUITES[0]["pasaron"] - 40)] + SUITES[1:]
r = ev(pruebas={**PR, "suites": q, "total_pasaron": sum(x["pasaron"] for x in q)})
check("116 · una batería truncada (menos pruebas que el mínimo) no aprueba", r["flujos"]["pruebas"] == "falla")
r = ev(pruebas={**PR, "total_pasaron": PR["total_pasaron"] + 5})
check("116 · totales que no coinciden con las baterías no aprueban", r["flujos"]["pruebas"] == "falla")
r = ev(laboratorio={**LAB, "datos": "otrosdatos0000000000"})
check("116 · un estado de ARIMA calculado con otros datos (otro release) no aprueba", r["flujos"]["arima"] == "falla")
r = ev(auditoria={**AUD, "corrida": "20261201T000000"})
check("116 · una auditoría de otro release no aprueba", r["flujos"]["datos"] == "falla")
r = ev(ultima=corrida(rel="otro"))
check("116 · una corrida de otro release no lo aprueba", r["flujos"]["datos"] == "falla")
l2 = cp(LAB); k0 = next(iter(l2["especificaciones"])); l2["especificaciones"][k0]["estado"] = "fallo"
r = ev(laboratorio=l2)
check("116 · una clasificación que no coincide con el recuento (éxito con una especificación fallida) no aprueba", r["flujos"]["arima"] == "falla")
l3 = cp(LAB); l3["especificaciones"].pop(k0)
r = ev(laboratorio=l3)
check("116 · falta una especificación configurada: no aprueba", r["flujos"]["arima"] == "falla" and any(k0 in x["detalle"] for x in r["controles"] if not x["ok"]))
l4 = cp(LAB); l4["clasificacion"] = "degradado"; l4["especificaciones"][k0] = {"estado": "degradado", "motivos": ["el modelo no convergió"], "se_conserva": "2026-12-13 12:00"}
r = ev(laboratorio=l4)
check("116 · un ARIMA degradado se aprueba rotulado, con la causa y el último válido", r["estado"] == "aprobado con degradaciones" and r["flujos"]["arima"] == "degradado" and any("2026-12-13" in d_["detalle"] for d_ in r["degradaciones"]), r["degradaciones"])
p2 = cp(PUB); p2["arima"]["badlar"]["modelo"]["parametros"][0]["ee"] = 12.345
r = ev(publicados=p2)
check("116 · un resultado publicado que no cumple su contrato no aprueba su flujo", r["flujos"]["arima"] == "falla" and r["flujos"]["vecm"] == "ok")
r = ev(publicados={"arima": None, "vecm": PUB["vecm"]})
check("116 · sin los resultados publicados no se aprueba", r["flujos"]["arima"] == "falla")
E_ = [corrida("2026-12-0" + str(i), rid=f"d{i}") for i in range(1, 8)] + [corrida("2026-12-08", "corrupta", rid="mala")]
h = O.historial(E_)
check("el historial registra días e incidentes como información, sin condición temporal", h["dias_observados"] == 8 and h["dias_con_falla"] == 1 and len(h["incidentes"]) == 1 and "racha" not in str(h).lower(), h)
r = ev(ultima=E_[-1])
check("siete días exitosos previos no compensan una corrida actual con datos corruptos", not r["aprobado"])
check("la configuración no tiene un mínimo de días ni un contador", "dias_requeridos" not in O.OPER and "racha" not in json.dumps(O.OPER).lower())
check("los días se cuentan por fecha de Buenos Aires: 01:30 UTC es el día anterior", O.dia_local("2026-12-15T01:30:00") == dt.date(2026, 12, 14))

print("108 · estado integral de la actualización")
import json, shutil, tempfile  # noqa: E401,E402
import estado_actualizacion as EA  # noqa: E402
tmp = tempfile.mkdtemp(prefix="ecoarg_estado_"); os.makedirs(os.path.join(tmp, "motor")); os.makedirs(os.path.join(tmp, "releases"))
open(os.path.join(tmp, "releases", "ACTUAL"), "w").write(REL)
open(os.path.join(tmp, "bitacora_corridas.jsonl"), "w").write(json.dumps(corrida()) + "\n")
json.dump({"clasificacion": "fallo", "especificaciones": {"badlar": {"estado": "fallo", "motivos": ["el modelo no convergió"]}}}, open(os.path.join(tmp, "motor", "estado_laboratorio.json"), "w"))
EA.HERE = tmp; EA.verificacion_posterior = lambda: []  # la verificación posterior del artefacto se prueba en test_paquete.py (revisión 11, punto 117)
ult = lambda: json.loads(open(os.path.join(tmp, "bitacora_corridas.jsonl")).read().strip().splitlines()[-1])  # noqa: E731
c = EA.main(["datos=0", "mercado=0", "arima=2", "vecm=0", "paquete=0", "despliegue=0"]); e = ult()
check("datos correctos y modelo fallido: el estado integral es fallo, con la causa del modelo, y la bitácora coincide", c == 2 and e["estado"] == "fallo" and e["componentes"]["datos"]["estado"] == "éxito" and "no convergió" in e["componentes"]["arima"]["causa"] and e == json.load(open(os.path.join(tmp, "estado_actualizacion.json"))), e)
c = EA.main(["datos=0", "mercado=0", "arima=1", "vecm=0", "paquete=0", "despliegue=0"])
check("un modelo degradado no se presenta como éxito integral", c == 1 and ult()["estado"] == "degradado")
c = EA.main(["datos=0", "mercado=0", "arima=0", "vecm=0", "paquete=2", "despliegue=0"]); e = ult()
check("modelos correctos y fallo de empaquetado: fallo con la causa del paquete", c == 2 and "manifiesto" in e["componentes"]["paquete"]["causa"], e["componentes"]["paquete"])
c = EA.main(["datos=0", "mercado=0", "arima=0", "vecm=0", "paquete=0", "despliegue=0"])
check("recuperación: con todos los componentes bien, éxito y código 0", c == 0 and ult()["estado"] == "éxito")
c = EA.main(["datos=0", "mercado=0", "arima=", "vecm=0", "paquete=0", "despliegue=0"])
check("un componente sin resultado (paso que no corrió) figura como no registrado y falla", c == 2 and "no se registró" in ult()["componentes"]["arima"]["causa"])
print("169 y 170 · estado de mercados y puerta de publicación")
c = EA.main(["datos=omitido", "mercado=0", "arima=0", "vecm=0", "paquete=0", "despliegue=0"]); e = ult()
check("169 · corrida de mercado: el componente macro figura como «no corresponde a esta corrida» y no cuenta como falla", c == 0 and e["componentes"]["datos"]["estado"] == "no corresponde a esta corrida", e["componentes"]["datos"])
c = EA.main(["datos=0", "mercado=1", "arima=0", "vecm=0", "paquete=0", "despliegue=0"]); e = ult()
check("169 · un mercado que conserva la rueda anterior deja la corrida degradada (no éxito), sin invalidar el paquete macro", c == 1 and e["estado"] == "degradado" and e["componentes"]["mercado"]["estado"] == "degradado" and e["componentes"]["paquete"]["estado"] == "éxito", e["componentes"]["mercado"])
c = EA.main(["datos=0", "arima=0", "vecm=0", "paquete=0", "despliegue=0"])
check("169 · si el mercado no registró su resultado, la corrida no puede ser éxito", c == 2 and "no se registró" in ult()["componentes"]["mercado"]["causa"])
check("170 · puerta: con el sello fallido (paquete=2) el candidato se rechaza", EA.puerta({"paquete": 2})[0] == 1 and "sello" in EA.puerta({"paquete": 2})[1])
check("170 · puerta: sin resultado del paquete el candidato se rechaza", EA.puerta({})[0] == 1)
EA.verificacion_posterior = lambda: ["no coincide data.js"]
check("170 · puerta: un error de huella después de sellar rechaza el candidato", EA.puerta({"paquete": 0}) == (1, "el contenido no coincide con el manifiesto sellado: no coincide data.js"))
EA.verificacion_posterior = lambda: []
check("170 · puerta: sello y verificación correctos aprueban", EA.puerta({"paquete": 0})[0] == 0)
EA.registrar_despliegue({"puerta": 1, "verificacion": 2, "push": 2}); dep = json.loads(open(os.path.join(tmp, "registro_despliegues.jsonl")).read().strip().splitlines()[-1])
check("170 · un candidato rechazado queda registrado como despliegue fallido con su causa", dep["codigo"] == 2 and "puerta de publicación" in dep["causa"], dep)
# descartar el candidato en un repositorio de prueba: vuelve el archivo aprobado y se conserva la bitácora
import subprocess as sp  # noqa: E402
g = tempfile.mkdtemp(prefix="ecoarg_git_"); run = lambda *a: sp.run(["git"] + list(a), cwd=g, capture_output=True, text=True)  # noqa: E731
run("init", "-q"); run("config", "user.email", "t@t"); run("config", "user.name", "t")
open(os.path.join(g, "data.js"), "w").write("aprobado"); open(os.path.join(g, "bitacora_corridas.jsonl"), "w").write("a\n"); shutil.copy(os.path.join(HERE, "operacion.json"), g)
run("add", "-A"); run("commit", "-qm", "aprobado")
open(os.path.join(g, "data.js"), "w").write("candidato roto"); os.makedirs(os.path.join(g, "releases"), exist_ok=True); open(os.path.join(g, "releases", "nuevo"), "w").write("x")
open(os.path.join(g, "bitacora_corridas.jsonl"), "a").write("falla registrada\n")
EA.HERE = g; EA.descartar_candidato(); EA.HERE = tmp
check("170 · descartar el candidato devuelve el release aprobado, borra lo nuevo y conserva la bitácora de la falla",
      open(os.path.join(g, "data.js")).read() == "aprobado" and not os.path.exists(os.path.join(g, "releases", "nuevo")) and "falla registrada" in open(os.path.join(g, "bitacora_corridas.jsonl")).read(), run("status", "--short").stdout)
wf = open(os.path.join(HERE, ".github", "workflows", "actualizar_datos.yml"), encoding="utf-8").read()
check("170 · el flujo guarda y publica solo si la puerta aprobó, y descarta el candidato si no", "if: steps.puerta.outputs.puerta == '0'" in wf and "--descartar-candidato" in wf and wf.index("Puerta de publicación") < wf.index("Guardar el candidato aprobado"))
check("169 · el mercado corre después del cierre en su propio horario y registra su código (sin «; true»); v30: el peor de mercado y cotizaciones", '"40 21 * * 1-5"' in wf and ('echo "mercado=$?"' in wf or 'echo "mercado=$(( m > c ? m : c ))"' in wf) and "python actualizar_cotizaciones.py; c=$?" in wf and "actualizar_mercado.py; true" not in wf and "mercado=${{ steps.mercado.outputs.mercado" in wf)
pw = open(os.path.join(HERE, ".github", "workflows", "publicar_sitio.yml"), encoding="utf-8").read()
check("170 · la publicación verifica el artefacto antes de publicar y compara lo servido después", "empaquetar.py --verificar ." in pw and "verificar_servido.py" in pw)
shutil.rmtree(tmp, ignore_errors=True); shutil.rmtree(g, ignore_errors=True)
# Revisión 13, punto 134: el inventario de la guía se genera desde el release y una guía con cifras viejas se detecta
import inventario as INV, tempfile as _tf  # noqa: E402
inv = json.load(open(os.path.join(HERE, "inventario.json"), encoding="utf-8"))
bloque = INV.texto_guia(inv)
check("guía: el bloque generado usa los conteos del inventario (series de fuente, data.js y navegador)",
      f"actualizador: {inv['series']['actualizador']}" in bloque and f"muestra {inv['series']['plataforma_con_datos']} series" in bloque and inv["release_datos"] in bloque, bloque[:300])
d = _tf.mkdtemp(); g = os.path.join(d, "guia.md")
open(g, "w", encoding="utf-8").write("## X\n\n### Mapa de navegación\n\n" + INV.texto_mapa() + "\n### Inventario del release\n\nTexto.\n\n" + bloque.replace("_", "\\_") + "\n### Versión siguiente\n")
check("guía: una guía con el bloque generado (con escapes de Markdown) verifica", INV.verificar_guia(g, inv) == [], INV.verificar_guia(g, inv))
# revisión 14 (164): el mapa de navegación de la guía sale del registro único; una sección renombrada o una vista de más se detecta
g2 = os.path.join(d, "guia2.md")
open(g2, "w", encoding="utf-8").write("## X\n\n### Mapa de navegación\n\n" + INV.texto_mapa().replace("Coyuntura:", "Observatorio:") + "- Sección vieja.\n\n### Inventario del release\n\n" + bloque + "\n")
e2 = INV.verificar_guia(g2, inv)
check("164 · un mapa de navegación desactualizado en la guía se detecta", any("Observatorio" in x for x in e2) and any("Sección vieja" in x for x in e2), e2)
check("164 · el mapa empieza por los seis módulos y describe Informes, Proyectos y Ayuda", INV.texto_mapa().count("› ") == 9 and "Coyuntura" in INV.texto_mapa().splitlines()[0] and "Asistente" in INV.texto_mapa(), INV.texto_mapa()[:200])
open(g, "w", encoding="utf-8").write("### Inventario del release\n\n" + bloque.replace(f"actualizador: {inv['series']['actualizador']}", "actualizador: 201") + "- Línea agregada a mano.\n")
e = INV.verificar_guia(g, inv)
check("guía: cifras viejas (201 series) y líneas agregadas a mano se detectan", any("201" in x for x in e) and any("a mano" in x for x in e), e)
print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
