"""Inventario de contenido del release (revisión 09, punto 100; revisión 11, punto 118).

Lee el catálogo, data.js, la auditoría del release, la evidencia congelada de la corrida, los resultados de los motores y de
las pruebas, y escribe inventario.json e inventario.md. Es solo contenido: no incluye la decisión técnica ni el identificador del
paquete, porque los dos dependen del manifiesto que sella a este inventario (sería circular). La decisión va en la atestación
separada (observar_corrida.py --atestar), vinculada al hash del manifiesto.

Con --verificar no escribe: recalcula el inventario y lo compara campo por campo con el guardado (conteos, estados, versiones,
release, huellas de insumos, pruebas; solo se ignora la fecha de generación), y comprueba que la atestación corresponda a este
manifiesto, a este paquete y a este release, y que su decisión coincida con la evaluación actual. No regenera nada para tapar
una diferencia: la informa y sale con código 1.
También escribe inventario_guia.md, el bloque «Inventario del release» de la guía (revisión 13, punto 134); con --guia GUIA.md
comprueba que una guía exportada en Markdown lo tenga sin cambios.
Uso: python inventario.py [--verificar | --guia GUIA.md]
"""
import datetime as dt, hashlib, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, "motor"))
IGNORADOS = ["generado"]  # únicos campos que pueden diferir entre el inventario guardado y el recalculado


def js(nombre, var):
    t = open(os.path.join(HERE, nombre), encoding="utf-8").read()
    return json.loads(t.split("=", 1)[1].rstrip().rstrip(";")) if var else t


def conteo_series():
    code = ("global.window={};const fs=require('fs');for(const f of ['data.js','catalogo.js','core.js','core2.js','core3.js','core4.js','core5.js','core6.js'])eval(fs.readFileSync(f,'utf8'));"
            "const D=window.ECO_DATA,E=window.ECO,SR=E.buildSeries(D,window.ECO_CAT);const con=k=>D[k].v&&D[k].v.some(v=>v!=null);"
            "const S=Object.keys(SR.S).filter(k=>SR.S[k].v&&SR.S[k].v.some(v=>v!=null));"
            "process.stdout.write(JSON.stringify({data_js:Object.keys(D).length,data_js_con_datos:Object.keys(D).filter(con).length,plataforma_con_datos:S.length,derivadas:S.filter(k=>!D[k]).length}))")
    return json.loads(subprocess.run(["node", "-e", code], cwd=HERE, capture_output=True, text=True, check=True).stdout)


def contenido():
    cat = json.load(open(os.path.join(HERE, "catalogo_series.json"), encoding="utf-8"))["series"]
    rel = open(os.path.join(HERE, "releases", "ACTUAL"), encoding="utf-8").read().strip()
    aud = json.load(open(os.path.join(HERE, "releases", rel, "auditoria_historica.json"), encoding="utf-8"))
    cs = conteo_series()
    vig = {"vigente": 0}
    for c in cat.values():
        e = (c.get("vigencia") or {}).get("indicador", "vigente"); vig[e] = vig.get(e, 0) + 1
    fuentes = {}
    for c in cat.values():
        f = c["fuentes"][0]["fuente"]; fuentes[f] = fuentes.get(f, 0) + 1
    ev_c = json.load(open(os.path.join(HERE, "evidencia_corrida.json"), encoding="utf-8")) if os.path.exists(os.path.join(HERE, "evidencia_corrida.json")) else {}
    ult = ev_c.get("corrida") or {}
    lab, coi = js("laboratorio_series.js", True), js("cointegracion_resultados.js", True)
    pr = json.load(open(os.path.join(HERE, "pruebas_resultado.json"), encoding="utf-8")) if os.path.exists(os.path.join(HERE, "pruebas_resultado.json")) else None
    mdat = js("manifiesto_datos.js", True)
    return {"generado": dt.datetime.now().isoformat(timespec="seconds"), "release_datos": rel, "id_datos": mdat.get("id"), "corrida_evidencia": ult.get("corrida"),
            "series": {"actualizador": len(cat), "certificadas_ultimo_release": len(aud.get("certificadas") or []), "degradadas_ultimo_release": len(aud.get("degradadas") or []),
                       "universo_reconcilia": (aud.get("universo") or {}).get("reconcilia"), "por_fuente": fuentes, "vigencia_indicador": vig,
                       "data_js": cs["data_js"], "data_js_con_datos": cs["data_js_con_datos"], "plataforma_con_datos": cs["plataforma_con_datos"], "derivadas_con_datos": cs["derivadas"],
                       "nota": "actualizador = series del catálogo que se descargan y auditan; data_js = todas las series publicadas (incluye EPH, cargas manuales y derivadas guardadas); plataforma = lo que ve el navegador, con las derivadas que calcula"},
            "auditoria": {"periodos_comparados": aud.get("periodos_comparados"), "denominadores": aud.get("denominadores")},
            "fred": (ult.get("estado_por_fuente") or {}).get("fred"),
            "modelos": {"arima": {"motor": lab["version_motor"], "datos": lab.get("datos"), "statsmodels": lab["versiones"]["statsmodels"], "clasificacion": lab.get("clasificacion"),
                                  "especificaciones": {k: {"estado": v.get("estado_publicacion"), "huella_insumos": v.get("huella_insumos"), "huella_resultado": v.get("huella_resultado")} for k, v in lab["series"].items()}},
                        "cointegracion": {"version": coi["version"], "datos": coi.get("datos"), "clasificacion": coi["clasificacion"],
                                          "especificaciones": {k: {"estado": v.get("estado_publicacion"), "rango": (v.get("rango") or {}).get("elegido"), "robusto": (v.get("rango") or {}).get("robusto"),
                                                                   "orientacion": (v.get("orientacion") or {}).get("tipo"), "huella_insumos": v.get("huella_insumos"), "huella_resultado": v.get("huella_resultado")} for k, v in coi["modelos"].items()}}},
            "pruebas": None if pr is None else {k: pr.get(k) for k in ("fecha", "python", "statsmodels", "suites", "total_pasaron", "total_fallaron", "completo", "huellas")}}


def texto(inv):
    S = inv["series"]; rel = inv["release_datos"]; pr = inv["pruebas"]
    md = [f"Inventario de contenido generado el {inv['generado'][:16].replace('T', ' ')} para el release de datos {rel} (datos {inv['id_datos']}). La decisión técnica está en la atestación separada.",
          f"- Series del actualizador: {S['actualizador']} ({', '.join(f'{k} {v}' for k, v in sorted(S['por_fuente'].items(), key=lambda z: -z[1]))}); certificadas en el último release: {S['certificadas_ultimo_release']}; el universo esperado {'reconcilia' if S['universo_reconcilia'] else 'NO reconcilia'}.",
          f"- Series publicadas en data.js: {S['data_js']} ({S['data_js_con_datos']} con datos). Con las derivadas que calcula la página, el navegador muestra {S['plataforma_con_datos']} series con datos.",
          "- Indicadores por vigencia: " + ", ".join(f"{k} {v}" for k, v in S["vigencia_indicador"].items()) + ".",
          f"- FRED en la corrida del release: {inv['fred']['ok']} de {inv['fred']['consultas']} consultas con respuesta 200." if inv.get("fred") else "- FRED: sin consultas en la corrida del release.",
          f"- Modelos ARIMA y SARIMA: {len(inv['modelos']['arima']['especificaciones'])} precalculados con el motor {inv['modelos']['arima']['motor']} (statsmodels {inv['modelos']['arima']['statsmodels']}), estado {inv['modelos']['arima']['clasificacion']}; además, cualquier serie, fórmula o frecuencia con el motor local.",
          f"- Cointegración y VECM: {len(inv['modelos']['cointegracion']['especificaciones'])} ejemplos (" + ", ".join(f"{k}: rango {v['rango']}{'' if v['robusto'] else ', no robusto'}, {v['orientacion']}" for k, v in inv["modelos"]["cointegracion"]["especificaciones"].items()) + ")."]
    if pr:
        md.append(f"- Pruebas ({pr['fecha']}, Python {pr['python']}, statsmodels {pr.get('statsmodels')}): " + "; ".join(f"{s['suite']} {s['pasaron']}/{s['pasaron'] + s['fallaron']}" for s in pr["suites"]) + f". Total {pr['total_pasaron']} pasaron y {pr['total_fallaron']} fallaron.")
    return "\n".join(md) + "\n"


FUENTES_GUIA = {"datosgob": "datos.gob.ar", "bcra": "BCRA", "bcracamb": "BCRA cambiario", "argdatos": "ArgentinaDatos", "fred": "FRED"}
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]


def texto_guia(inv):
    """Revisión 13, punto 134: el bloque «Inventario del release» de la guía, generado desde el inventario (no se escribe a mano).
    inventario.py --guia GUIA.md comprueba que la guía exportada tenga exactamente estas líneas."""
    S, pr, ar, co = inv["series"], inv["pruebas"], inv["modelos"]["arima"], inv["modelos"]["cointegracion"]
    n = lambda v: f"{v:,}".replace(",", ".")  # noqa: E731
    vig = S["vigencia_indicador"]; otros = {k: v for k, v in vig.items() if k != "vigente"}
    L = [f"- Release de datos {inv['release_datos']} (identificador de datos {inv['id_datos']}).",
         f"- Series de fuente que descarga y audita el actualizador: {n(S['actualizador'])} (" + ", ".join(f"{FUENTES_GUIA.get(k, k)} {n(v)}" for k, v in sorted(S["por_fuente"].items(), key=lambda z: (-z[1], z[0]))) + f"); certificadas en el release: {n(S['certificadas_ultimo_release'])}, degradadas: {n(S['degradadas_ultimo_release'])}; el universo esperado {'reconcilia' if S['universo_reconcilia'] else 'no reconcilia'}.",
         f"- Series publicadas en data.js: {n(S['data_js'])}, {n(S['data_js_con_datos'])} con datos. Con las {n(S['derivadas_con_datos'])} derivadas que calcula la página, el navegador muestra {n(S['plataforma_con_datos'])} series con datos.",
         f"- Indicadores: {n(vig.get('vigente', 0))} vigentes" + "".join(f" y {n(v)} con estado «{k}»" for k, v in otros.items()) + ".",
         (f"- FRED: {inv['fred']['ok']} de {inv['fred']['consultas']} consultas con respuesta 200 en la corrida del release." if inv.get("fred") else "- FRED: sin consultas en la corrida del release."),
         f"- Modelos ARIMA y SARIMA: {len(ar['especificaciones'])} precalculados con el motor {ar['motor']} (statsmodels {ar['statsmodels']}); además, cualquier serie, fórmula o frecuencia con el motor local.",
         f"- Cointegración y VECM: {len(co['especificaciones'])} ejemplos; con rango positivo: " + (", ".join(k for k, v in co["especificaciones"].items() if (v.get("rango") or 0) > 0) or "ninguno") + "."]
    if pr:
        f = pr["fecha"][:10]; a, m, d = f.split("-")
        L.append(f"- Pruebas del {int(d)} de {MESES[int(m) - 1]} de {a} (Python {pr['python']}, statsmodels {pr.get('statsmodels')}): " + "; ".join(f"{s['suite'].replace('navegación (Chromium y WebKit) · WebKit', 'navegación en WebKit').replace('navegación (Chromium y WebKit)', 'navegación en Chromium')} {n(s['pasaron'])} de {n(s['pasaron'] + s['fallaron'])}" for s in pr["suites"]) + f". En total {n(pr['total_pasaron'])} pruebas" + (", sin fallas." if not pr["total_fallaron"] else f" y {n(pr['total_fallaron'])} fallas."))
    return "\n".join(L) + "\n"


def texto_mapa(nav=None):
    """Revisión 14, punto 164: el bloque «Mapa de navegación» de la guía, generado desde navegacion.json (registro único que la
    prueba de navegación compara con la página). Una línea por sección con sus vistas."""
    nav = nav or json.load(open(os.path.join(HERE, "navegacion.json"), encoding="utf-8"))
    L = []
    for g in nav["grupos"]:
        for s in g["secciones"]:
            L.append(f"- {g['nombre']} › {s['nombre']}: {s['descripcion']}." + (" Vistas: " + ", ".join(s["vistas"]) + "." if s.get("vistas") else ""))
    L.append("- Barra superior: " + ", ".join(nav["barra"]) + ".")
    return "\n".join(L) + "\n"


def _seccion(t, titulo):
    i = t.find(titulo)
    if i < 0:
        return None
    j = t.find("\n#", i + 10)
    return [l.strip() for l in t[i:j if j > 0 else None].splitlines() if l.strip().startswith("- ")]


def verificar_guia(ruta, inv=None):
    """Compara la sección «Inventario del release» de una guía exportada en Markdown con el bloque generado."""
    inv = inv or json.load(open(os.path.join(HERE, "inventario.json"), encoding="utf-8"))
    t = open(ruta, encoding="utf-8").read().replace("\\_", "_").replace("\\*", "*")
    i = t.find("### Inventario del release")
    if i < 0:
        return ["la guía no tiene la sección «Inventario del release»"]
    j = t.find("\n#", i + 10); sec = t[i:j if j > 0 else None]
    en_guia = [l.strip() for l in sec.splitlines() if l.strip().startswith("- ")]
    esperado = [l for l in texto_guia(inv).splitlines() if l]
    err = [f"falta o difiere en la guía: {l}" for l in esperado if l not in en_guia]
    err += [f"línea de la guía que no sale del inventario: {l}" for l in en_guia if l not in esperado]
    # revisión 14 (164): mapa de navegación vigente, generado del registro único
    mapa = _seccion(t, "### Mapa de navegación")
    if mapa is None:
        err.append("la guía no tiene la sección «Mapa de navegación»")
    else:
        esp = [l for l in texto_mapa().splitlines() if l]
        err += [f"mapa de navegación: falta o difiere en la guía: {l}" for l in esp if l not in mapa]
        err += [f"mapa de navegación: línea que no sale del registro: {l}" for l in mapa if l not in esp]
    return err


def diferencias(a, b, ruta=""):
    """Diferencias semánticas entre dos inventarios (ignora solo los campos declarados en IGNORADOS)."""
    out = []
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if not ruta and k in IGNORADOS:
                continue
            if k not in a or k not in b:
                out.append(f"{ruta}{k}: {'falta en el guardado' if k not in a else 'falta en el recalculado'}")
            else:
                out += diferencias(a[k], b[k], f"{ruta}{k}.")
    elif a != b:
        out.append(f"{ruta.rstrip('.')}: guardado {json.dumps(a, ensure_ascii=False)[:60]}, recalculado {json.dumps(b, ensure_ascii=False)[:60]}")
    return out


def verificar():
    err = []
    p = os.path.join(HERE, "inventario.json")
    if not os.path.exists(p):
        return ["no hay inventario.json"]
    guardado = json.load(open(p, encoding="utf-8")); nuevo = contenido()
    err += ["inventario: " + d for d in diferencias(guardado, nuevo)]
    md = open(os.path.join(HERE, "inventario.md"), encoding="utf-8").read() if os.path.exists(os.path.join(HERE, "inventario.md")) else ""
    if md != texto(guardado):
        err.append("inventario.md no es la vista de inventario.json")
    pg = os.path.join(HERE, "inventario_guia.md")
    if not os.path.exists(pg) or open(pg, encoding="utf-8").read() != texto_guia(guardado):
        err.append("inventario_guia.md no es el bloque de la guía generado desde inventario.json")
    pm = os.path.join(HERE, "mapa_navegacion.md")
    if not os.path.exists(pm) or open(pm, encoding="utf-8").read() != texto_mapa():
        err.append("mapa_navegacion.md no es el bloque de la guía generado desde navegacion.json")
    S = nuevo["series"]
    aud = json.load(open(os.path.join(HERE, "releases", nuevo["release_datos"], "auditoria_historica.json"), encoding="utf-8"))
    if S["certificadas_ultimo_release"] + S["degradadas_ultimo_release"] != S["actualizador"] - len((aud.get("universo") or {}).get("retiradas") or []):
        err.append("certificadas más degradadas no suman el universo del catálogo")
    pm = os.path.join(HERE, "manifiesto.json")
    man = json.load(open(pm, encoding="utf-8")) if os.path.exists(pm) else {}
    paq = man.get("paquete") or {}
    if paq.get("release_datos") != nuevo["release_datos"]:
        err.append(f"el paquete declara el release {paq.get('release_datos')} y el vigente es {nuevo['release_datos']}")
    if (paq.get("archivos") or {}).get("inventario.json", {}).get("sha256") != hashlib.sha256(open(p, "rb").read()).hexdigest():
        err.append("el inventario no es el que selló el manifiesto")
    pa = os.path.join(HERE, "atestacion.json")
    if not os.path.exists(pa):
        err.append("no hay atestación de la decisión técnica")
        return err
    at = json.load(open(pa, encoding="utf-8"))
    sha_m = hashlib.sha256(open(pm, "rb").read()).hexdigest() if os.path.exists(pm) else None
    if at.get("sha256_manifiesto") != sha_m:
        err.append("la atestación corresponde a otro manifiesto")
    if at.get("paquete_id") != paq.get("id"):
        err.append(f"la atestación es del paquete {at.get('paquete_id')} y el sellado es {paq.get('id')}")
    if at.get("release_datos") != nuevo["release_datos"] or at.get("id_datos") != nuevo["id_datos"]:
        err.append(f"la atestación es del release {at.get('release_datos')} (datos {at.get('id_datos')}) y el vigente es {nuevo['release_datos']} (datos {nuevo['id_datos']})")
    if at.get("sha256_inventario") != hashlib.sha256(open(p, "rb").read()).hexdigest():
        err.append("la atestación se hizo sobre otro inventario")
    import observar_corrida as O
    ev, _ = O.estado_tecnico(at.get("alcance", "completo"))
    if ev["estado"] != at.get("estado") or ev["flujos"] != at.get("flujos"):
        err.append(f"la decisión atestada ({at.get('estado')}) no coincide con la evaluación actual ({ev['estado']})")
    if not ev["aprobado"]:
        err.append("el release no está aprobado técnicamente: " + ", ".join(f"{k} {v}" for k, v in ev["flujos"].items() if v == "falla"))
    return err


def main():
    if "--guia" in sys.argv:
        err = verificar_guia(sys.argv[sys.argv.index("--guia") + 1])
        print("Guía: " + ("el inventario de la guía coincide con el release." if not err else "\n- " + "\n- ".join(err)))
        return 1 if err else 0
    if "--verificar" in sys.argv:
        err = verificar()
        print("Inventario y atestación: " + ("coinciden con el paquete sellado." if not err else "\n- " + "\n- ".join(err)))
        return 1 if err else 0
    inv = contenido()
    json.dump(inv, open(os.path.join(HERE, "inventario.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    t = texto(inv)
    open(os.path.join(HERE, "inventario.md"), "w", encoding="utf-8").write(t)
    open(os.path.join(HERE, "inventario_guia.md"), "w", encoding="utf-8").write(texto_guia(inv))
    open(os.path.join(HERE, "mapa_navegacion.md"), "w", encoding="utf-8").write(texto_mapa())
    print(t, end="")
    return 0


if __name__ == "__main__":
    sys.exit(main())
