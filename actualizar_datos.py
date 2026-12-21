"""Actualización de las series de la plataforma, con publicación por versiones (releases).

Etapas de cada corrida:
  1. descarga       → por cada serie del catálogo, consulta la fuente con paginación, reintentos con espera creciente,
                      tiempo máximo y pausa entre pedidos; guarda cada respuesta original en crudos/<fuente>/<serie>/ con su
                      metadato (URL, consulta, estado HTTP, bytes, SHA-256) y verifica el contrato (esquema, cantidad declarada,
                      fechas, unidad y frecuencia cuando la fuente las informa);
  2. normalización  → conserva la frecuencia nativa (nativas/<serie>.js para las diarias) y agrega a la frecuencia de la plataforma
                      según el tipo de serie (stock: fin de período; flujo: suma; tasa, índice o precio: promedio) con control de
                      cobertura: un período abierto queda como parcial y uno cerrado con pocas observaciones queda como faltante;
  3. validación     → contra lo publicado: valores no numéricos, rangos, series más cortas, empalmes entre fuentes (exige
                      solapamiento) y revisiones (todas se registran; un cambio masivo se pone en cuarentena);
  4. publicación    → todo se escribe en staging/<corrida>/; si la corrida termina, se arma un release inmutable en releases/<id>/,
                      se mueve el puntero releases/ACTUAL de forma atómica y recién entonces se despliega a la carpeta pública;
  5. registro       → registro_actualizaciones.jsonl (una línea por serie), revisiones.jsonl (cada valor que cambió),
                      cuarentena/ (evidencia de lo rechazado) y alertas.json.

Uso:
  python actualizar_datos.py                       corrida normal (descarga real)
  python actualizar_datos.py --offline             reprocesa los últimos crudos guardados sin conectarse
  python actualizar_datos.py --simular CARPETA     las respuestas salen de CARPETA (pruebas)
  python actualizar_datos.py --solo a,b            limita la corrida a esas series
  python actualizar_datos.py --rollback            vuelve al release anterior
  python actualizar_datos.py --verificar           compara los archivos públicos con el release actual

Faltantes: por defecto quedan como faltantes (null). Solo se imputa si el catálogo lo pide para esa serie, con método y motivo,
y el valor imputado se guarda aparte (no reemplaza al faltante) para que los modelos no lo usen sin decidirlo.
Código de salida: 0 si todo se publicó o no cambió; 2 si alguna serie falló o se rechazó (para que el programador avise).
"""
import calendar, csv, datetime as dt, glob, hashlib, json, math, os, re, shutil, sys, time, urllib.error, urllib.request, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import datajs  # noqa: E402

PUB = os.environ.get("ECOARG_PUB", HERE)                      # carpeta pública (la que sirve la página)
BASE = os.environ.get("ECOARG_BASE", HERE)                    # carpeta de trabajo del actualizador
CRUDOS = os.environ.get("ECOARG_CRUDOS", os.path.join(BASE, "crudos"))
CATALOGO = os.environ.get("ECOARG_CATALOGO", os.path.join(HERE, "catalogo_series.json"))
ARCHIVOS_PUB = ["data.js", "datos_meta.js", "catalogo.js"]
ESPERA = 0 if os.environ.get("ECOARG_SIN_ESPERA") else 1.0

DATOSGOB = "https://apis.datos.gob.ar/series/api/series/?ids={id}&start_date={desde}&limit={lim}&start={off}&format=json&metadata=simple"
BCRA = "https://api.bcra.gob.ar/estadisticas/v4.0/monetarias/{id}?desde={desde}&hasta={hasta}&limit={lim}&offset={off}"
ARGDATOS = "https://api.argentinadatos.com/v1/{id}"
# Revisión 11, punto 111: cotizaciones diarias del BCRA por moneda (API de estadísticas cambiarias v1.0). id = "MONEDA#campo",
# con campo "pase" (dólares por unidad de la moneda) o "cotizacion" (pesos por unidad de la moneda).
BCRACAMB = "https://api.bcra.gob.ar/estadisticascambiarias/v1.0/Cotizaciones/{moneda}?fechadesde={desde}&fechahasta={hasta}&limit={lim}&offset={off}"
# Revisión 08, punto 88: planillas que el BCRA publica en su sitio (por ejemplo el ITCRM diario). id = "archivo.xlsx#hoja#columna"
BCRAXLSX = "https://www.bcra.gob.ar/archivos/Pdfs/PublicacionesEstadisticas/{archivo}"
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={id}"
# Revisión 07, punto 79: con la variable de entorno FRED_API_KEY (un secreto del repositorio, nunca en el código) se usa la API
# oficial de FRED; sin clave se usa el CSV público. La clave no se guarda en los crudos ni en los registros.
FRED_API = "https://api.stlouisfed.org/fred/series/observations?series_id={id}&api_key={key}&file_type=json&observation_start={desde}"
ocultar = lambda u: re.sub(r"(api_key=)[^&]+", r"\1***", u)
LIMITE = {"datosgob": 1000, "bcra": 3000, "bcracamb": 1000}
PAUSA = {"datosgob": 0.3, "bcra": 0.3, "argdatos": 0.3, "fred": 0.5, "bcraxlsx": 0.3, "bcracamb": 0.3}


def ruta(nombre, base=None):
    return os.path.join(base or BASE, nombre)


def mi(s):
    return int(s[:4]) * 12 + int(s[5:7]) - 1


def lab(t):
    return f"{t // 12}-{t % 12 + 1:02d}"


def sha(b):
    return hashlib.sha256(b).hexdigest()


PASO = {"M": 1, "T": 3, "A": 12}


def cierre(f):
    return PASO[f] - 1


def canon(x):
    """Precisión canónica de publicación: la misma que se escribe en data.js, para no registrar cambios falsos."""
    return None if x is None else float(f"{x:.10g}")


# ------------------------------------------------------------------ 1. descarga
class FalloFuente(Exception):
    def __init__(self, mensaje, *, consultas=()):
        super().__init__(mensaje)
        self.consultas = consultas


_SIM_ESTADO = {}


def descargar(url, simular=None, timeout=60, intentos=4):
    """Devuelve (estado, bytes, intentos usados). Reintenta 429, 5xx y errores de red con espera creciente (respeta Retry-After)."""
    for k in range(intentos):
        if simular:
            mapa = json.load(open(os.path.join(simular, "mapa.json"), encoding="utf-8"))
            v = mapa.get(url)
            if isinstance(v, list):  # respuestas sucesivas para la misma URL (por ejemplo 429 y después 200)
                i = _SIM_ESTADO.get(url, 0); _SIM_ESTADO[url] = i + 1; v = v[min(i, len(v) - 1)]
            if v is None:
                est, body, retry = 404, b"", None
            else:
                b = open(os.path.join(simular, v), "rb").read()
                est, body, retry = (int(b[5:8]), b"", None) if b.startswith(b"HTTP ") else (0, b"", None) if b.startswith(b"TIMEOUT") else (200, b, None)
        else:
            headers = {"User-Agent": "ECONOMIA-Argentina/actualizador", "Accept": "application/json, text/csv"}
            if urllib.parse.urlsplit(url).hostname == "www.indec.gob.ar":
                headers = {"User-Agent": "ECONOMIA-Argentina-Beta/1.0", "Accept": "*/*"}
            req = urllib.request.Request(url, headers=headers)
            retry = None
            try:
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    est, body = r.status, r.read()
            except urllib.error.HTTPError as e:
                est, body, retry = e.code, b"", e.headers.get("Retry-After")
            except Exception:  # noqa: BLE001 (sin conexión o tiempo agotado)
                est, body = 0, b""
        if est == 200:
            return est, body, k + 1
        if est in (429, 500, 502, 503, 504, 0) and k < intentos - 1:
            time.sleep(ESPERA * (float(retry) if retry and str(retry).isdigit() else 2 ** k))
            continue
        return est, body, k + 1
    return est, body, intentos


def guardar_crudo(clave, src, url, estado, body, ahora, pagina, intentos, ms=None, compartido=None):
    d = os.path.join(CRUDOS, src["fuente"], clave)
    os.makedirs(d, exist_ok=True)
    ext = ("csv" if src["id"] == "ipc" else "xls") if src["fuente"] == "indec" else "xlsx" if src["fuente"] == "bcraxlsx" else "csv" if src["fuente"] == "fred" and not (body or b"").lstrip().startswith(b"{") else "json"
    url = ocultar(url)
    base = os.path.join(d, f"{ahora.strftime('%Y%m%dT%H%M%S')}_{src['fuente']}_{str(src['id']).replace('/', '-').replace(':', '-')}_p{pagina}")
    archivo = None
    if estado == 200 and body:
        if compartido is None:
            archivo = os.path.basename(base + "." + ext)
            open(os.path.join(d, archivo), "wb").write(body)
        else:
            archivo = os.path.relpath(compartido, d)
    meta = {"serie": clave, "fuente": src["fuente"], "id": src["id"], "url": url, "consulta": ahora.isoformat(timespec="seconds"), "pagina": pagina,
            "estado_http": estado, "intentos": intentos, "ms": ms, "bytes": len(body), "sha256": sha(body) if body else None, "archivo": archivo}
    json.dump(meta, open(base + ".meta.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return meta


def url_de(src, desde, off=0):
    k = src["fuente"]
    if k == "indec":
        if src.get("formato_cuentas"):
            import cuentas_nacionales
            if src["formato_cuentas"] == "empalme_indec_1980_2005":
                return cuentas_nacionales.archivo_historico(CRUDOS)[1]["url"]
            return cuentas_nacionales.PAGINA_VIGENTE
        if src["id"] in ("pibn", "pibr"):
            return "https://www.indec.gob.ar/ftp/cuadros/economia/" + src["archivo"]
        archivos = {"ipc": "serie_ipc_divisiones.csv", "emae": "sh_emae_mensual_base2004.xls",
                    "ipi": "sh_ipi_manufacturero_" + os.environ.get("ECOARG_HOY", dt.date.today().isoformat())[:4] + ".xls"}
        return "https://www.indec.gob.ar/ftp/cuadros/economia/" + archivos[src["id"]]
    if k == "datosgob":
        return DATOSGOB.format(id=src["id"], desde=desde + "-01", lim=LIMITE["datosgob"], off=off)
    if k == "bcra":
        return BCRA.format(id=src["id"], desde=desde + "-01", hasta=os.environ.get("ECOARG_HOY", dt.date.today().isoformat()), lim=LIMITE["bcra"], off=off)
    if k == "argdatos":
        return ARGDATOS.format(id=src["id"])
    if k == "bcracamb":
        return BCRACAMB.format(moneda=src["id"].split("#")[0], desde=desde + "-01", hasta=os.environ.get("ECOARG_HOY", dt.date.today().isoformat()), lim=LIMITE["bcracamb"], off=off)
    if k == "bcraxlsx":
        return BCRAXLSX.format(archivo=src["id"].split("#")[0])
    if k == "fred":
        key = os.environ.get("FRED_API_KEY")
        return FRED_API.format(id=src["id"], key=key, desde=desde + "-01") if key else FRED.format(id=src["id"])
    raise ValueError("fuente desconocida " + k)


def descartes_unicos():
    vistos, out = set(), []
    for d in DESCARTES_BCRACAMB:
        k = (d["moneda"], d["fecha"])
        if k not in vistos:
            vistos.add(k); out.append(dict(d, regla="cotizaciones contradictorias en la fuente: el día se descarta"))
    return out


DESCARTES_BCRACAMB = []  # días que la API cambiaria del BCRA informa con cotizaciones distintas para la misma moneda (ver nota del catálogo)


def leer_pagina(src, body):
    """Interpreta una respuesta y verifica su esquema. Devuelve (pares [(fecha, valor)], total declarado o None, metadatos)."""
    k = src["fuente"]
    try:
        if k == "indec":
            if src.get("formato_cuentas"):
                import cuentas_nacionales
                pares, frecuencia = cuentas_nacionales.leer(src, body)
                return pares, None, {"frecuencia": frecuencia}
            import io
            import pandas as pd
            id_ = src["id"]
            if id_ in ("pibn", "pibr"):
                hoja = "cuadro 8" if id_ == "pibn" else "cuadro 1"
                df = pd.read_excel(io.BytesIO(body), sheet_name=hoja, header=None, engine="xlrd")
                titulo = str(df.iloc[1,0]).casefold()
                if "millones de pesos" not in titulo or ("corrientes" if id_=="pibn" else "2004") not in titulo:
                    raise FalloFuente("INDEC PIB: unidad o base no reconocida")
                filas = df.index[df.iloc[:,0].astype(str).str.strip()=="B1b"]
                if len(filas)!=1 or "producto interno bruto" not in str(df.iloc[filas[0],1]).casefold():
                    raise FalloFuente("INDEC PIB: fila B1b no reconocida")
                y=None; pares=[]; anuales={}
                for col in range(2,df.shape[1]):
                    yy=re.match(r"^\s*(20\d{2})(?!\d)",str(df.iloc[3,col]))
                    if yy: y=int(yy.group(1))
                    q=re.match(r"^([1-4])\s*[^\d]*trimestre",str(df.iloc[4,col]).strip(),re.I)
                    v=df.iloc[filas[0],col]
                    if q and y and pd.notna(v):
                        pares.append((f"{y:04d}-{3*int(q.group(1))-2:02d}-01",float(v)))
                    if y and str(df.iloc[4,col]).strip().casefold()=="total" and pd.notna(v):
                        anuales[y]=float(v)
                if len(pares)<40 or len(dict(pares))!=len(pares) or any(not math.isfinite(v) or v<=0 for _,v in pares):
                    raise FalloFuente("INDEC PIB: cobertura o valores inválidos")
                for y,total in anuales.items():
                    vals=[v for d,v in pares if d.startswith(str(y))]
                    if len(vals)==4 and not math.isclose(sum(vals)/4,total,rel_tol=1e-6,abs_tol=1e-3):
                        raise FalloFuente("INDEC PIB: total anual no coincide con promedio trimestral")
                if any(mi(b[:7])-mi(a[:7])!=3 for (a,_),(b,_) in zip(pares,pares[1:])):
                    raise FalloFuente("INDEC PIB: trimestres no consecutivos")
                return pares, None, {"frecuencia":"quarter"}
            if id_ == "ipc":
                for enc in ("utf-8-sig", "cp1252"):
                    try:
                        df = pd.read_csv(io.BytesIO(body), sep=None, engine="python", encoding=enc, dtype=str)
                        break
                    except UnicodeDecodeError:
                        continue
                codigo = src.get("codigo", "0")
                region = src.get("region", "Nacional")
                columna = src.get("columna", "Indice_IPC")
                if columna not in ("Indice_IPC", "v_m_IPC"):
                    raise FalloFuente("INDEC IPC: unidad no admitida")
                filas = df[(df["Codigo"].str.strip()==codigo) & (df["Region"].str.strip().str.casefold()==region.casefold())]
                if filas.empty or filas["Periodo"].duplicated().any():
                    raise FalloFuente("INDEC IPC: selección vacía o períodos duplicados")
                pares = []
                for periodo, valor in zip(filas["Periodo"], filas[columna]):
                    if not re.fullmatch(r"\d{4}(0[1-9]|1[0-2])", str(periodo)):
                        raise FalloFuente("INDEC IPC: período inválido")
                    if pd.isna(valor) and columna == "v_m_IPC" and periodo == "201612":
                        continue
                    pares.append((f"{periodo[:4]}-{periodo[4:6]}-01", float(str(valor).replace(",", "."))))
            else:
                meses = {m:i+1 for i,m in enumerate("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split())}
                hoja, yc, mc, vc = ("Tabla",0,1,4) if id_=="emae" else ("Cuadro 1",1,2,7)
                df = pd.read_excel(io.BytesIO(body), sheet_name=hoja, header=None, engine="xlrd")
                if not df.iloc[:8,vc].astype(str).str.contains("desestacionalizada",case=False).any():
                    raise FalloFuente("INDEC: columna desestacionalizada no reconocida")
                y = None; pares = []
                for _, row in df.iterrows():
                    # INDEC incluye marcas de provisionalidad junto al año y al mes.
                    anio = re.match(r"^\s*(20\d{2})(?!\d)", str(row.iloc[yc]))
                    if anio:
                        y = int(anio.group(1))
                    mes = re.match(r"^\s*([a-záéíóú]+)", str(row.iloc[mc]).lower())
                    m = meses.get(mes.group(1)) if mes else None
                    if y and 2000<=y<=2100 and m:
                        v = row.iloc[vc]
                        if pd.notna(v): pares.append((f"{y:04d}-{m:02d}-01",float(v)))
            if len(pares)<36 or any(not math.isfinite(v) or (v<=0 if not (id_=="ipc" and src.get("columna")=="v_m_IPC") else v<=-100) for _,v in pares):
                raise FalloFuente("INDEC: historia insuficiente o valores inválidos")
            if id_ == "ipc" and src.get("transformacion") == "variacion_mensual":
                niveles = sorted(pares)
                tasas = []
                for (anterior, a), (fecha, b) in zip(niveles, niveles[1:]):
                    if mi(fecha[:7]) - mi(anterior[:7]) != 1:
                        raise FalloFuente("INDEC IPC: falta mes para calcular variación")
                    tasas.append((fecha, 100 * (b / a - 1)))
                pares = tasas
            return pares, None, {"frecuencia":"month"}
        if k == "datosgob":
            j = json.loads(body)
            if "data" not in j or not isinstance(j["data"], list):
                raise FalloFuente("cambio de esquema: la respuesta no trae 'data'")
            meta = {}
            if isinstance(j.get("meta"), list) and j["meta"]:
                meta["frecuencia"] = (j["meta"][0] or {}).get("frequency")
                meta["fin_declarado"] = (j["meta"][0] or {}).get("end_date")
                if len(j["meta"]) > 1:
                    meta["unidad"] = ((j["meta"][1] or {}).get("field") or {}).get("units")
            return [(r[0], r[1]) for r in j["data"]], j.get("count"), meta
        if k == "bcra":
            j = json.loads(body)
            res = j.get("results")
            if not isinstance(res, list):
                raise FalloFuente("cambio de esquema: la respuesta no trae 'results'")
            det = res[0].get("detalle") if res and isinstance(res[0], dict) and "detalle" in res[0] else res
            if any(not isinstance(r, dict) or "fecha" not in r or "valor" not in r for r in det):
                raise FalloFuente("cambio de esquema: observaciones sin 'fecha' o 'valor'")
            tot = (((j.get("metadata") or {}).get("resultset") or {}).get("count"))
            return [(r["fecha"], r["valor"]) for r in det], tot, {}
        if k == "bcracamb":
            j = json.loads(body); mon, campo = src["id"].split("#")
            res = j.get("results")
            if not isinstance(res, list) or any(not isinstance(r, dict) or "fecha" not in r or not isinstance(r.get("detalle"), list) for r in res):
                raise FalloFuente("cambio de esquema: la respuesta no trae 'results' con 'fecha' y 'detalle'")
            clave_v = {"pase": "tipoPase", "cotizacion": "tipoCotizacion"}[campo]
            pares, repetidas = [], 0
            for r in res:
                d_ = [x for x in r["detalle"] if x.get("codigoMoneda") == mon]
                repetidas += max(0, len(d_) - 1)  # el total que declara la API cuenta filas, no días
                vals = {None if x.get(clave_v) in (None, 0) else float(x.get(clave_v)) for x in d_}
                if len(vals) > 1:  # regla documentada: cotizaciones contradictorias el mismo día → el día se descarta y queda registrado
                    DESCARTES_BCRACAMB.append({"moneda": mon, "fecha": r["fecha"], "valores": sorted(v for v in vals if v is not None)})
                    pares.append((r["fecha"], None))
                elif d_:
                    pares.append((r["fecha"], vals.pop()))
            tot = (((j.get("metadata") or {}).get("resultset") or {}).get("count"))
            return pares, tot, {"filas_repetidas": repetidas}
        if k == "argdatos":
            j = json.loads(body)
            campo = src.get("campo", "valor")
            if not isinstance(j, list) or any(not isinstance(r, dict) or "fecha" not in r or campo not in r for r in j):
                raise FalloFuente(f"cambio de esquema: se esperaba una lista con 'fecha' y '{campo}'")
            return [(r["fecha"], r[campo]) for r in j], None, {}
        if k == "bcraxlsx":
            import io
            import pandas as pd
            archivo, hoja, col = src["id"].split("#")
            if not body.startswith(b"PK"):
                raise FalloFuente("cambio de formato: la planilla no es un archivo xlsx")
            t = pd.read_excel(io.BytesIO(body), sheet_name=hoja, header=None)
            enc = next((i for i in range(min(10, len(t))) if str(t.iloc[i, 0]).strip().lower().startswith("período")), None)
            cols = [str(x).strip() for x in t.iloc[enc]] if enc is not None else []
            if enc is None or col not in cols:
                raise FalloFuente(f"cambio de esquema: la hoja «{hoja}» no tiene la columna «{col}»")
            j = cols.index(col); pares = []
            for _, r in t.iloc[enc + 1:].iterrows():
                f = r.iloc[0]
                if isinstance(f, (dt.datetime, dt.date)) or hasattr(f, "to_pydatetime"):
                    v = r.iloc[j]
                    pares.append((str(f)[:10], None if v != v or v is None else float(v)))
            return pares, None, {}
        if k == "fred" and body.lstrip().startswith(b"{"):
            j = json.loads(body)
            if not isinstance(j.get("observations"), list):
                raise FalloFuente("cambio de esquema: la respuesta de la API de FRED no trae 'observations'")
            return [(r["date"], None if r["value"] in (".", "") else float(r["value"])) for r in j["observations"]], j.get("count"), {}
        if k == "fred":
            filas = csv.reader(body.decode("utf-8-sig").strip().splitlines(), strict=True)
            cabecera = next(filas, [])
            if len(cabecera) != 2 or cabecera[0].strip().lower() not in ("date", "observation_date") or cabecera[1].strip() != src["id"]:
                raise FalloFuente(f"cambio de esquema: se esperaba una fecha y la columna {src['id']} en el CSV de FRED")
            pares = []
            for f, v in filas:
                pares.append((f, None if v.strip() in (".", "") else float(v)))
            return pares, None, {}
    except FalloFuente:
        raise
    except Exception as e:  # noqa: BLE001
        raise FalloFuente(f"respuesta ilegible: {e}")
    raise ValueError(k)


def periodos_iniciales(desde, primera, frecuencia):
    """Cantidad de períodos entre la fecha pedida (start_date) y la primera observación recibida, sin contarla."""
    try:
        a, b = desde[:7].split("-"), primera[:7].split("-")
        meses = (int(b[0]) - int(a[0])) * 12 + int(b[1]) - int(a[1])
    except Exception:
        return 0
    paso = {"quarter": 3, "R/P3M": 3, "semester": 6, "R/P6M": 6, "year": 12, "R/P1Y": 12}.get(frecuencia, 1)
    return max(0, -(-meses // paso))


_CACHE_IPC_CORRIDA = {}
_CACHE_CUENTAS_CORRIDA = {}


def bajar_cuadro_cuentas(src, url, simular):
    import cuentas_nacionales as cn

    es_archivo = src["formato_cuentas"] == "empalme_indec_1980_2005"
    base_url = url
    if base_url not in _CACHE_CUENTAS_CORRIDA:
        if es_archivo and not simular:
            crudo, ficha = cn.archivo_historico(CRUDOS)
            body = crudo.read_bytes()
            if len(body) != ficha["bytes"] or sha(body) != ficha["sha256"]:
                raise FalloFuente("La copia del archivo histórico no coincide con su huella oficial verificada")
            resultado = (url, 200, body, 0, crudo)
        else:
            respuesta = None
            if not es_archivo:
                estado, pagina, intentos = descargar(url, simular)
                if estado != 200:
                    respuesta = (url, estado, b"", intentos)
                else:
                    try:
                        url = cn.url_vigente(pagina)
                    except ValueError as e:
                        raise FalloFuente(str(e), consultas=[{"url": url, "estado_http": estado, "sha256": sha(pagina)}]) from e
            if respuesta is None:
                respuesta = (url, *descargar(url, simular))
            url, estado, body, intentos = respuesta
            crudo = None
            if estado == 200 and body:
                huella = sha(body)
                crudo = cn.libro_consultado(CRUDOS, huella)
                crudo.parent.mkdir(parents=True, exist_ok=True)
                if not crudo.is_file():
                    escribir_atomico(str(crudo), body)
                elif sha(crudo.read_bytes()) != huella:
                    raise FalloFuente("El crudo compartido del cuadro del INDEC fue modificado")
            resultado = (url, estado, body, intentos, crudo)
        _CACHE_CUENTAS_CORRIDA[base_url] = resultado
    return _CACHE_CUENTAS_CORRIDA[base_url]


def bajar(clave, src, desde, simular, ahora):
    """Descarga todas las páginas de una fuente. Devuelve (pares sin duplicados, metadatos, consultas)."""
    pares, metas, consultas, off, pag, repetidas = [], {}, [], 0, 0, 0
    while True:
        url = url_de(src, desde, off)
        t0 = time.time()
        crudo_compartido = None
        compartido = src["fuente"] == "indec" and src["id"] == "ipc" and not simular
        if src.get("formato_cuentas"):
            url, est, body, nint, crudo_compartido = bajar_cuadro_cuentas(src, url, simular)
        elif compartido and url in _CACHE_IPC_CORRIDA:
            est, body, nint = _CACHE_IPC_CORRIDA[url]
        else:
            est, body, nint = descargar(url, simular)
            if compartido and est == 200 and body:
                _CACHE_IPC_CORRIDA[url] = (est, body, nint)
        ms = round((time.time() - t0) * 1000)
        m = guardar_crudo(clave, src, url, est, body, ahora, pag, nint, ms, crudo_compartido)
        consultas.append({k: m[k] for k in ("fuente", "url", "consulta", "sha256", "intentos", "ms", "estado_http")})
        if est != 200 or not body:
            detalle = (f"la fuente respondió {est or 'sin conexión o tiempo agotado'}"
                       if est != 200 else "la fuente respondió HTTP 200 sin contenido")
            raise FalloFuente(f"{detalle} después de {nint} intentos", consultas=consultas)
        try:
            p, tot, meta = leer_pagina(src, body)
        except FalloFuente as e:
            e.consultas = consultas
            raise
        repetidas += meta.pop("filas_repetidas", 0)
        metas.update({k: v for k, v in meta.items() if v})
        pares += p
        lim = LIMITE.get(src["fuente"])
        if lim and len(p) >= lim:  # puede haber más páginas
            off += len(p); pag += 1; time.sleep(ESPERA * PAUSA.get(src["fuente"], 0)); continue
        if tot is not None and len(pares) + repetidas < tot:
            n_ini = periodos_iniciales(desde, pares[0][0], metas.get("frecuencia")) if pares else 0
            if not (src["fuente"] == "datosgob" and pares and metas.get("fin_declarado") and pares[-1][0] == metas["fin_declarado"] and tot - len(pares) <= n_ini):
                raise FalloFuente(f"respuesta truncada: la fuente declara {tot} observaciones y llegaron {len(pares)}", consultas=consultas)
            # La API de datos.gob.ar cuenta los períodos sin dato que quedan entre start_date y la primera observación pero no los devuelve
            # (por ejemplo, la EPH sin publicar en 2015-T4 y 2016-T1). El último período declarado llegó, así que no hay truncamiento.
            metas["omitidos_iniciales"] = tot - len(pares)
        break
    vistos, sin_dup = {}, []
    for f, v in pares:
        if f in vistos and vistos[f] != v:
            raise FalloFuente(f"la fuente devolvió dos valores distintos para {f}", consultas=consultas)
        if f not in vistos:
            vistos[f] = v; sin_dup.append((f, v))
    return sorted(sin_dup), metas, consultas


def bajar_offline(clave, src):
    d = os.path.join(CRUDOS, src["fuente"], clave)
    metas = sorted(glob.glob(os.path.join(d, "*.meta.json")))
    if not metas:
        raise FalloFuente("no hay crudos guardados")
    ult = json.load(open(metas[-1], encoding="utf-8"))
    corrida = os.path.basename(metas[-1]).split("_")[0]
    pares, consultas = [], []
    for mfile in metas:
        if not os.path.basename(mfile).startswith(corrida):
            continue
        m = json.load(open(mfile, encoding="utf-8"))
        if m.get("estado_http") != 200 or not m.get("archivo"):
            raise FalloFuente("la última corrida guardada de esta serie falló")
        if src.get("formato_cuentas"):
            import cuentas_nacionales
            b = cuentas_nacionales.ruta_crudo(d, m["archivo"], CRUDOS).read_bytes()
        else:
            b = open(os.path.join(d, m["archivo"]), "rb").read()
        if sha(b) != m["sha256"]:
            raise FalloFuente(f"el crudo {m['archivo']} no coincide con su huella: fue modificado")
        p, _, _ = leer_pagina(src, b); pares += p
        consultas.append({k: m[k] for k in ("fuente", "url", "consulta", "sha256")})
    return sorted(dict(pares).items()), {}, consultas, ult["consulta"]


# ------------------------------------------------------------------ 2. normalización
def dias_habiles(y, m, hasta=None):
    ult = calendar.monthrange(y, m)[1] if hasta is None else hasta
    return sum(1 for d in range(1, ult + 1) if dt.date(y, m, d).weekday() < 5)


def agregar(pares, cat, src, corte):
    """pares diarios o de la frecuencia nativa → {período: valor}, {período: info de parcial}, {período: motivo de faltante}.
    corte: fecha (date) de la consulta. Un período es parcial si no terminó a la fecha de corte; si terminó pero tiene menos
    observaciones que la cobertura mínima de días hábiles, queda como faltante."""
    f = cat.get("f", "M")
    agg = src.get("agregacion") or cat.get("agregacion") or {"stock": "fin", "flujo": "suma"}.get(cat.get("tipo"), "prom")
    agg = {"end_of_period": "fin", "avg": "prom", "sum": "suma"}.get(agg, agg)
    escala = src.get("escala", 1)
    nativa = src.get("frecuencia_nativa", cat.get("frecuencia_nativa", "M"))
    grupos = {}
    for fecha, v in pares:
        if v is None:
            continue
        t = mi(fecha[:7])
        t = t - t % PASO[f] + cierre(f)
        grupos.setdefault(t, []).append((fecha, float(v) * escala))
    out, parc, falt = {}, {}, {}
    minc = cat.get("cobertura_minima", 0.75)
    for t, xs in grupos.items():
        xs.sort()
        y, m = t // 12, t % 12 + 1
        fin_periodo = dt.date(y, m, calendar.monthrange(y, m)[1])
        meses = [t] if f == "M" else [t - 2, t - 1, t]
        if nativa == "D":
            esp = sum(dias_habiles(mm // 12, mm % 12 + 1) for mm in meses)
        else:
            esp = 1 if f == nativa or (f == "M" and nativa == "M") else (3 if (f == "T" and nativa == "M") else 1)
        valor = xs[-1][1] if agg == "fin" else sum(v for _, v in xs) if agg == "suma" else sum(v for _, v in xs) / len(xs)
        if not (nativa == "D" or (f == "T" and nativa == "M")):  # la fuente publica el período ya cerrado
            out[t] = valor
            continue
        if corte < fin_periodo:  # período abierto
            if nativa == "D":
                hechos = sum(dias_habiles(mm // 12, mm % 12 + 1, min(corte.day, calendar.monthrange(mm // 12, mm % 12 + 1)[1]) if mm == mi(corte.isoformat()[:7]) else None) for mm in meses if mm <= mi(corte.isoformat()[:7]))
            else:
                hechos = len(xs)
            parc[t] = {"valor": valor, "n": len(xs), "esperadas_al_corte": hechos, "corte": corte.isoformat()}
            continue
        cob = len(xs) / esp if esp else 1
        if cob < minc:
            falt[t] = f"cobertura {len(xs)} de {esp} observaciones esperadas"
            continue
        out[t] = valor
    return out, parc, falt


def a_serie(per, freq, falt=None):
    """{período: valor} → serie continua con null en los faltantes (no se imputa nada por defecto). Los períodos cerrados que
    quedaron como faltantes por cobertura también entran, como null, para que la serie llegue hasta el último período cerrado."""
    paso = PASO[freq]
    ts = sorted(set(per) | set(falt or {}))
    if not ts:
        return None
    v = [per.get(t) for t in range(ts[0], ts[-1] + 1, paso)]
    return {"start": lab(ts[0] - cierre(freq)), "v": v}


def imputar(serie, cat):
    """Solo si el catálogo lo pide: imputación con método y motivo, guardada aparte (ik, iv), sin tocar el faltante original."""
    pol = cat.get("politica_na", "na")
    if pol == "na":
        return [], []
    if pol != "geometrica_aislada":
        raise ValueError(f"política de faltantes desconocida: {pol}")
    paso = PASO[cat.get("f", "M")]
    v, ik, iv = serie["v"], [], []
    for i in range(1, len(v) - 1):
        if v[i] is None and v[i - 1] is not None and v[i + 1] is not None and v[i - 1] > 0 and v[i + 1] > 0:
            ik.append(lab(mi(serie["start"]) + paso - 1 + paso * i)); iv.append(math.sqrt(v[i - 1] * v[i + 1]))
    return ik, iv


# ------------------------------------------------------------------ 3. validación y empalme
def combinar(cat, partes):
    """La primera fuente es la principal; las demás solo agregan períodos posteriores. Exige solapamiento suficiente con diferencias
    dentro de la tolerancia y sin sesgo sistemático, salvo que el catálogo documente un empalme aprobado. Devuelve (períodos, origen)."""
    base = dict(partes[0][1])
    origen = {t: partes[0][0] for t in base}
    emp = cat.get("empalme", {})
    nmin, tol = emp.get("solapamiento_min", 3), emp.get("tolerancia", 0.01)
    for fuente, extra in partes[1:]:
        if not extra or not base:
            continue
        ult = max(base)
        comunes = sorted(t for t in extra if t in base)[-12:]
        if len(comunes) < nmin and not emp.get("aprobado"):
            raise ValueError(f"empalme con {fuente} rechazado: {len(comunes)} períodos en común (se exigen {nmin}) y no hay un empalme aprobado en el catálogo")
        if comunes:
            rel = [(extra[t] - base[t]) / max(1.0, abs(base[t])) for t in comunes]
            if max(abs(r) for r in rel) > tol or abs(sum(rel) / len(rel)) > tol / 2:
                raise ValueError(f"empalme con {fuente} rechazado: diferencias en los períodos comunes de hasta {max(abs(r) for r in rel):.2%} (tolerancia {tol:.2%})")
        for t, v in extra.items():
            if t > ult:
                base[t] = v; origen[t] = fuente
    return base, origen


def segmentos_origen(origen):
    segs = []
    for t in sorted(origen):
        if segs and segs[-1]["fuente"] == origen[t] and mi(segs[-1]["hasta"]) == t - 1:
            segs[-1]["hasta"] = lab(t)
        elif segs and segs[-1]["fuente"] == origen[t]:
            segs[-1]["hasta"] = lab(t)
        else:
            segs.append({"fuente": origen[t], "desde": lab(t), "hasta": lab(t)})
    return segs


def leer_publicado(clave, data):
    s = open(data, encoding="utf-8").read()
    m = re.search(r"\n\s*" + re.escape(clave) + r": (\{[^{}]*\})", s, re.S)
    if not m:
        return None, None
    body = m.group(1)
    st = re.search(r'start: "([^"]+)"', body).group(1)
    v = json.loads(re.search(r"\bv: (\[[^\]]*\])", body).group(1))
    return {"start": st, "v": v}, body


def validar(cat, pub, nueva):
    """Devuelve (ok, motivo, cambios, alertas). Todos los cambios de valores ya publicados se registran; las alertas son los que
    superan la tolerancia. Un cambio masivo se rechaza."""
    paso = PASO[cat.get("f", "M")]
    if any(x is not None and not (isinstance(x, (int, float)) and math.isfinite(x)) for x in nueva["v"]):
        return False, "valores no numéricos", [], []
    lo, hi = cat.get("rango", [-math.inf, math.inf])
    fuera = [x for x in nueva["v"] if x is not None and not (lo <= x <= hi)]
    if fuera:
        return False, f"{len(fuera)} valores fuera del rango plausible [{lo}, {hi}]", [], []
    if pub is None:
        return True, "serie nueva", [], []
    t0p, t0n = mi(pub["start"]), mi(nueva["start"])
    if t0n > t0p:
        return False, f"la fuente empieza en {nueva['start']}, después de lo publicado ({pub['start']}): no se pierde historia", [], []
    finp, finn = t0p + paso * (len(pub["v"]) - 1), t0n + paso * (len(nueva["v"]) - 1)
    if finn < finp:
        return False, f"la fuente termina en {lab(finn)}, antes que lo publicado ({lab(finp)}): no se acorta la serie", [], []
    cambios, alertas, comunes = [], [], 0
    tol = cat.get("tolerancia", 0.005)
    for t in range(t0p, finp + 1, paso):
        a, b = canon(pub["v"][(t - t0p) // paso]), canon(nueva["v"][(t - t0n) // paso])
        comunes += 1
        if a != b:
            c = {"periodo": lab(t), "antes": a, "ahora": b}
            cambios.append(c)
            if a is None or b is None or abs(b - a) > tol * max(1.0, abs(a)):
                alertas.append(c)
    if comunes and len(alertas) > max(3, 0.2 * comunes):
        return False, f"{len(alertas)} de {comunes} valores pasados cambiaron más que la tolerancia: posible cambio de método, de base o de agregación", cambios, alertas
    return True, "ok", cambios, alertas


def recortar_futuro(cat, nueva, ahora):
    """Solo publica períodos cerrados: nada del mes en curso ni posterior (por ejemplo, aumentos del salario mínimo ya
    decretados para meses futuros). El mes en curso de una serie diaria va aparte como dato parcial. Así la malla de la
    plataforma termina en el último mes cerrado. Devuelve la serie y los períodos omitidos."""
    paso = PASO[cat.get("f", "M")]
    t0 = mi(nueva["start"]); tope = ahora.year * 12 + ahora.month - 2
    v = list(nueva["v"]); omit = []
    while v and t0 + paso * (len(v) - 1) + paso - 1 > tope:
        omit.append(lab(t0 + paso * (len(v) - 1))); v.pop()
    return {"start": nueva["start"], "v": v}, omit[::-1] or None


def conservar_tramo_manual(cat, pub, nueva):
    """Algunas series dejaron de actualizarse en la API (por ejemplo, el REM en datos.gob.ar termina en diciembre de 2025) y
    los meses siguientes se cargan a mano desde la publicación oficial. Si el catálogo declara "manual_desde", la corrida
    actualiza el tramo que cubre la API y conserva el tramo manual publicado, sin tomarlo como un acortamiento de la serie."""
    md = cat.get("manual_desde")
    if not md or pub is None:
        return nueva, None
    paso = PASO[cat.get("f", "M")]
    t0n, t0p = mi(nueva["start"]), mi(pub["start"])
    finn, finp = t0n + paso * (len(nueva["v"]) - 1), t0p + paso * (len(pub["v"]) - 1)
    if finn >= finp or finn + paso < mi(md):
        return nueva, None
    v = list(nueva["v"]) + [pub["v"][(t - t0p) // paso] for t in range(finn + paso, finp + 1, paso)]
    return {"start": nueva["start"], "v": v}, {"desde": lab(finn + paso), "hasta": lab(finp)}


def proteger_historia(cat, pub, nueva):
    """Revisión 06, punto 66. Un valor ya publicado que la fuente deja vacío no se borra en silencio: si el catálogo declara un
    retiro oficial para ese período (con motivo y evidencia) se publica el faltante; si no, se conserva el último valor válido.
    Devuelve la serie a publicar y las decisiones tomadas, una por período."""
    if pub is None:
        return nueva, []
    paso = PASO[cat.get("f", "M")]
    t0p, t0n = mi(pub["start"]), mi(nueva["start"])
    retiros = cat.get("retiros", {})
    v = list(nueva["v"]); dec = []
    for j, a in enumerate(pub["v"]):
        t = t0p + paso * j; k = (t - t0n) // paso
        if a is None or k < 0 or k >= len(v) or v[k] is not None:
            continue
        per = lab(t)
        r = retiros.get(per)
        if r:
            dec.append({"periodo": per, "antes": canon(a), "ahora": None, "decision": "retiro oficial", "motivo": r.get("motivo", ""), "evidencia": r.get("evidencia", "")})
        else:
            v[k] = a
            dec.append({"periodo": per, "antes": canon(a), "ahora": None, "decision": "retenido", "motivo": "la fuente dejó el período sin valor sin justificación declarada; se conserva el publicado"})
    return {"start": nueva["start"], "v": v}, dec


# ------------------------------------------------------------------ 4. publicación por releases
class Lock:
    def __init__(self, path, vencimiento=7200):
        self.path, self.venc = path, vencimiento

    def __enter__(self):
        try:
            fd = os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except FileExistsError:
            if time.time() - os.path.getmtime(self.path) > self.venc:  # candado abandonado por una corrida que murió
                os.remove(self.path); fd = os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            else:
                raise RuntimeError("hay otra corrida en curso (candado " + self.path + ")")
        os.write(fd, f"{os.getpid()} {dt.datetime.now().isoformat()}".encode()); os.close(fd)
        return self

    def __exit__(self, *a):
        if os.path.exists(self.path):
            os.remove(self.path)


def escribir_atomico(path, texto_o_bytes):
    tmp = path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(texto_o_bytes if isinstance(texto_o_bytes, bytes) else texto_o_bytes.encode("utf-8"))
        f.flush(); os.fsync(f.fileno())
    os.replace(tmp, path)


def falla_simulada(etapa):
    if os.environ.get("ECOARG_FALLA_EN") == etapa:
        raise RuntimeError(f"falla simulada en {etapa}")


def release_actual():
    p = ruta(os.path.join("releases", "ACTUAL"))
    return open(p).read().strip() if os.path.exists(p) else None


def desplegar(rid=None):
    """Copia los archivos del release indicado (o del actual) a la carpeta pública. Es idempotente: si se interrumpe, volver a
    correrlo deja la carpeta pública igual al release."""
    rid = rid or release_actual()
    if not rid:
        return None
    d = ruta(os.path.join("releases", rid))
    rel = json.load(open(os.path.join(d, "release.json"), encoding="utf-8"))
    for nombre in rel["archivos"]:
        b = open(os.path.join(d, nombre), "rb").read()
        if sha(b) != rel["archivos"][nombre]:
            raise RuntimeError(f"el archivo {nombre} del release {rid} no coincide con su huella")
        falla_simulada("despliegue")
        escribir_atomico(os.path.join(PUB, nombre), b)
    if os.path.exists(os.path.join(PUB, "data.js")):  # la identidad de los datos queda al día con lo desplegado (la usan los motores y la página)
        sys.path.insert(0, HERE); import reconstruir
        reconstruir.escribir_manifiesto_datos(PUB)
    return rid


def verificar():
    rid = release_actual()
    if not rid:
        return None, []
    rel = json.load(open(ruta(os.path.join("releases", rid, "release.json")), encoding="utf-8"))
    dif = [n for n, h in rel["archivos"].items() if not os.path.exists(os.path.join(PUB, n)) or sha(open(os.path.join(PUB, n), "rb").read()) != h]
    return rid, dif


def rollback():
    rid = release_actual()
    if not rid:
        raise RuntimeError("no hay releases")
    prev = json.load(open(ruta(os.path.join("releases", rid, "release.json")), encoding="utf-8")).get("previa")
    if not prev:
        raise RuntimeError("el release actual no tiene uno anterior")
    escribir_atomico(ruta(os.path.join("releases", "ACTUAL")), prev)
    desplegar(prev)
    return prev


def catalogo_js(cat, estado, rid):
    pub = {}
    for k, c in cat["series"].items():
        e = estado["series"].get(k, {})
        f0 = c["fuentes"][0]
        pub[k] = {"id": f"{f0['fuente']}:{f0['id']}", "fuente": f0["fuente"], "id_original": f0["id"], "nombre": c.get("nombre"), "unidad": c.get("unidad"),
                  "escala": f0.get("escala", 1), "f": c.get("f", "M"), "fn": c.get("frecuencia_nativa", "M"), "nativa_diaria": any(x.get("frecuencia_nativa") == "D" for x in c["fuentes"]), "tipo": c.get("tipo"), "categoria": c.get("categoria"),
                  "etiquetas": c.get("etiquetas", []), "licencia": c.get("licencia"), "agregacion": c.get("agregacion") or {"stock": "fin", "flujo": "suma"}.get(c.get("tipo"), "prom"),
                  "politica_na": c.get("politica_na", "na"), "descripcion": c.get("descripcion"), "fuentes": [f"{s['fuente']}:{s['id']}" for s in c["fuentes"]],
                  "ultimo_periodo": e.get("ultimo_periodo"), "incorporado": e.get("incorporado"), "ultima_consulta": (e.get("consultas") or [{}])[-1].get("consulta"),
                  "origen": e.get("origen"), "parcial": e.get("parcial"), "error": e.get("ultimo_error"),
                  "vigencia": c.get("vigencia"), "rezago_esperado": c.get("rezago_esperado_meses"), "manual_desde": c.get("manual_desde"), "notas_auditoria": c.get("notas_auditoria")}
        if c.get("cuentas_nacionales"):
            detalle = dict(c["cuentas_nacionales"])
            consulta = next((q for q in reversed(e.get("consultas") or []) if q.get("sha256")), {})
            if consulta:
                detalle.update(archivo=consulta["url"], sha256=consulta["sha256"])
            pub[k]["cuentas_nacionales"] = detalle
    for k, txt in cat.get("manuales", {}).items():
        pub[k] = {"id": "manual:" + k, "fuente": "manual", "manual": True, "descripcion": txt}
    return ("// Generado por actualizar_datos.py: catálogo de series publicado (metadatos, procedencia y estado).\nwindow.ECO_CAT = "
            + json.dumps({"release": rid, "series": pub}, ensure_ascii=False) + ";\n")


def correr(simular=None, offline=False, solo=None):
    _CACHE_IPC_CORRIDA.clear()
    _CACHE_CUENTAS_CORRIDA.clear()
    cat = json.load(open(CATALOGO, encoding="utf-8"))
    ahora = dt.datetime.now().replace(microsecond=0)
    if os.environ.get("ECOARG_AHORA"):
        ahora = dt.datetime.fromisoformat(os.environ["ECOARG_AHORA"])
    rid = ahora.strftime("%Y%m%dT%H%M%S")
    os.makedirs(ruta("releases"), exist_ok=True)
    with Lock(ruta(".actualizar.lock")):
        stg = ruta(os.path.join("staging", rid))
        if os.path.exists(stg):
            shutil.rmtree(stg)
        os.makedirs(stg)
        prev = release_actual()
        # en modo normal se parte del release vigente; en modo offline (reconstrucción) se parte de la carpeta pública recién regenerada
        fuente_base = ruta(os.path.join("releases", prev)) if prev and not offline else PUB
        shutil.copy(os.path.join(fuente_base, "data.js"), os.path.join(stg, "data.js"))
        est_path = os.path.join(fuente_base, "datos_meta.json")
        estado = json.load(open(est_path, encoding="utf-8")) if os.path.exists(est_path) else {"series": {}}
        data = os.path.join(stg, "data.js")
        res = {"publicadas": [], "sin_cambios": [], "rechazadas": [], "fallidas": [], "release": None}
        log, revs, alertas = [], [], []
        for clave, c in cat["series"].items():
            if solo and clave not in solo:
                continue
            pub, body_pub = leer_publicado(clave, data)
            desde = c.get("inicio_historico_verificado") or c.get("desde", pub["start"] if pub else "2016-01")
            linea = {"corrida": rid, "serie": clave}
            partes, consultas, corte, metas = [], [], ahora.date(), {}
            try:
                for j, src in enumerate(c["fuentes"]):
                    src = {**src, "frecuencia_nativa": src.get("frecuencia_nativa", c.get("frecuencia_nativa", "auto"))}
                    try:
                        if offline:
                            pares, meta, cons, cons_fecha = bajar_offline(clave, src); corte = min(corte, dt.date.fromisoformat(cons_fecha[:10]))
                        else:
                            pares, meta, cons = bajar(clave, src, desde, simular, ahora)
                        consultas += cons
                        MAPF = {"day": "D", "month": "M", "quarter": "T", "year": "A"}
                        if src["frecuencia_nativa"] == "auto":  # la toma de la metadata de la fuente; sin metadata, la de publicación
                            src["frecuencia_nativa"] = MAPF.get(meta.get("frecuencia"), c.get("f", "M"))
                            if "DMTA".index(src["frecuencia_nativa"]) > "DMTA".index(c.get("f", "M")):
                                raise FalloFuente(f"la fuente informa frecuencia '{meta.get('frecuencia')}', más baja que la de publicación ({c.get('f', 'M')})")
                        elif meta.get("frecuencia") and MAPF.get(meta["frecuencia"]) != src["frecuencia_nativa"]:
                            raise FalloFuente(f"la fuente informa frecuencia '{meta['frecuencia']}' y el catálogo dice {src['frecuencia_nativa']}")
                        if meta.get("unidad") and c.get("unidad_fuente") and meta["unidad"] != c["unidad_fuente"]:
                            raise FalloFuente(f"cambio de unidad: la fuente informa '{meta['unidad']}' y el catálogo '{c['unidad_fuente']}'")
                        per, parc, falt = agregar(pares, c, src, corte)
                        partes.append((f"{src['fuente']}:{src['id']}", per, parc, falt, pares if src["frecuencia_nativa"] == "D" else None))
                    except FalloFuente as e:
                        consultas.extend(e.consultas)
                        if j == 0:
                            raise
                        consultas.append({"fuente": src["fuente"], "error": str(e)})
                per, origen = combinar(c, [(n, p) for n, p, _, _, _ in partes])
                parcial = {}
                for _, _, parc, _, _ in partes:  # el parcial más reciente de cualquier fuente posterior al último período cerrado
                    for t, info in parc.items():
                        if t > max(per) and (not parcial or t >= parcial["t"]):
                            parcial = {"t": t, **info}
                faltantes = {lab(t): m for _, _, _, falt, _ in partes for t, m in falt.items() if t not in per}
                nueva = a_serie(per, c.get("f", "M"), {t: 1 for _, _, _, falt, _ in partes for t in falt if t not in per and t > max(per)} if per else None)
                if nueva is None:
                    raise ValueError("la fuente no trajo ningún período cerrado")
                ini = c.get("inicio_historico_verificado") or (pub["start"] if pub else c.get("desde"))
                if ini and mi(nueva["start"]) < mi(ini):
                    k0 = (mi(ini) - mi(nueva["start"])) // PASO[c.get("f", "M")]
                    nueva = {"start": ini, "v": nueva["v"][k0:]}
                nueva, futuros = recortar_futuro(c, nueva, ahora)
                nueva, tramo_manual = conservar_tramo_manual(c, pub, nueva)
                ok, motivo, cambios, al = validar(c, pub, nueva)
            except (FalloFuente, Exception) as e:  # noqa: BLE001
                es_fuente = isinstance(e, FalloFuente)
                (res["fallidas"] if es_fuente else res["rechazadas"]).append(clave)
                log.append({**linea, "resultado": ("falla de la fuente" if es_fuente else "rechazada") + "; queda la última versión válida", "detalle": str(e), "motivo": str(e), "consultas": consultas})
                estado["series"].setdefault(clave, {})["ultimo_error"] = {"fecha": rid, "detalle": str(e)}
                alertas.append({"serie": clave, "detalle": str(e)})
                if not es_fuente:
                    os.makedirs(ruta("cuarentena"), exist_ok=True)
                    json.dump({"serie": clave, "corrida": rid, "motivo": str(e), "consultas": consultas}, open(ruta(os.path.join("cuarentena", f"{rid}_{clave}.json")), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
                continue
            if not ok:
                res["rechazadas"].append(clave)
                os.makedirs(ruta("cuarentena"), exist_ok=True)
                json.dump({"serie": clave, "corrida": rid, "motivo": motivo, "cambios": cambios, "consultas": consultas}, open(ruta(os.path.join("cuarentena", f"{rid}_{clave}.json")), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
                log.append({**linea, "resultado": "rechazada; queda la última versión válida", "motivo": motivo, "cambios": len(cambios), "evidencia": f"cuarentena/{rid}_{clave}.json"})
                estado["series"].setdefault(clave, {})["ultimo_error"] = {"fecha": rid, "detalle": motivo}
                alertas.append({"serie": clave, "detalle": motivo})
                continue
            nueva, decisiones = proteger_historia(c, pub, nueva)
            for x in decisiones:
                revs.append({"release": rid, "serie": clave, **x})
                if x["decision"] == "retenido":
                    alertas.append({"serie": clave, "detalle": f"{x['periodo']}: la fuente lo dejó sin valor; se conserva el publicado ({x['antes']}) hasta que haya un retiro oficial declarado"})
            cambios = [x for x in cambios if not any(z["periodo"] == x["periodo"] and z["decision"] == "retenido" for z in decisiones)]
            ik, iv = imputar(nueva, c)
            paso = PASO[c.get("f", "M")]
            fin_nuevo = lab(mi(nueva["start"]) + (paso - 1) + paso * (len(nueva["v"]) - 1))
            fin_pub = lab(mi(pub["start"]) + (paso - 1) + paso * (len(pub["v"]) - 1)) if pub else None
            extra = {"pp": lab(parcial["t"]) if parcial else None, "pv": parcial.get("valor") if parcial else None, "pc": parcial.get("corte") if parcial else None,
                     "ik": ik or None, "iv": iv or None}
            body = publicar_entrada(clave, c, nueva, body_pub, extra)
            cambio = body != body_pub
            if cambio:
                datajs.upsert(f"{clave}: {body}", data)
            (res["publicadas"] if cambio else res["sin_cambios"]).append(clave)
            for x in cambios:
                revs.append({"release": rid, "serie": clave, **x, "fuente": origen.get(mi(x["periodo"]) + (paso - 1)), "consultas": [q.get("url") for q in consultas]})
            e = estado["series"].setdefault(clave, {})
            inicio_ampliado = pub and nueva["start"] < pub["start"]
            if fin_pub != fin_nuevo or inicio_ampliado:
                e["incorporado"] = {"periodo": fin_nuevo, "fecha": rid}
                if inicio_ampliado:
                    e["incorporado"]["inicio_nuevo"] = nueva["start"]
            e.update({"ultimo_periodo": fin_nuevo, "consultas": consultas, "origen": segmentos_origen(origen), "parcial": {"periodo": lab(parcial["t"]), "n": parcial["n"], "corte": parcial["corte"]} if parcial else None,
                      "faltantes": faltantes or None, "imputados": dict(zip(ik, iv)) or None, "huella_valores": sha(json.dumps(nueva).encode())[:16]})
            e.pop("ultimo_error", None)
            for nombre, _, _, _, nat in partes:
                if nat:
                    os.makedirs(os.path.join(stg, "nativas"), exist_ok=True)
                    escribir_atomico(os.path.join(stg, "nativas", clave + ".js"), "window.ECO_NAT=window.ECO_NAT||{};window.ECO_NAT[" + json.dumps(clave) + "]=" + json.dumps({"fuente": nombre, "f": "D", "obs": nat}) + ";\n")
                    break
            log.append({**linea, "resultado": "publicada" if cambio else "sin cambios", "hasta": fin_nuevo, "antes_hasta": fin_pub, "cambios": len(cambios), "alertas": al, "historia": decisiones or None, "tramo_manual": tramo_manual, "futuros_omitidos": futuros,
                        "parcial": extra["pp"], "faltantes": faltantes or None, "imputados": ik or None, "consultas": consultas})
        # metadatos y catálogo del release
        estado["generado"] = ahora.isoformat(timespec="seconds"); estado["release"] = rid
        json.dump(estado, open(os.path.join(stg, "datos_meta.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        open(os.path.join(stg, "datos_meta.js"), "w", encoding="utf-8").write("// Generado por actualizar_datos.py: estado de cada serie en este release.\nwindow.ECO_META = " + json.dumps(estado, ensure_ascii=False) + ";\n")
        open(os.path.join(stg, "catalogo.js"), "w", encoding="utf-8").write(catalogo_js(cat, estado, rid))
        falla_simulada("publicacion")
        # validación del conjunto: data.js tiene que poder leerse entera
        txt = open(data, encoding="utf-8").read()
        for clave in cat["series"]:
            if re.search(r"\n\s*" + re.escape(clave) + r": \{", txt) and leer_publicado(clave, data)[0] is None:
                raise RuntimeError(f"data.js quedó ilegible en {clave}")
        # Revisión 07, punto 76: auditoría histórica independiente antes de publicar. Recalcula toda la historia de cada serie
        # procesada desde los crudos de esta corrida (con pandas, sin este código) y la compara período por período con lo que
        # se va a publicar. Una diferencia o un período sin explicar bloquea el release entero y su evidencia va a cuarentena.
        procesadas = res["publicadas"] + res["sin_cambios"]
        plan = [k for k in cat["series"] if not solo or k in solo]  # Revisión 09, punto 90: universo esperado de esta corrida
        if plan and os.environ.get("ECOARG_SIN_AUDITORIA") != "1":
            import auditar_historia
            previas = [json.loads(l) for l in open(ruta("revisiones.jsonl"), encoding="utf-8")] if os.path.exists(ruta("revisiones.jsonl")) else []
            inf = auditar_historia.auditar(CRUDOS, data, "ultima" if offline else rid, procesadas, revs=previas + revs, ahora=ahora, catalogo=CATALOGO, fallidas=res.get("fallidas"), plan=plan, rechazadas=res.get("rechazadas"))
            json.dump(inf, open(os.path.join(stg, "auditoria_historica.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=float)
            if inf["bloqueantes"]:
                os.makedirs(ruta("cuarentena"), exist_ok=True)
                shutil.copy(os.path.join(stg, "auditoria_historica.json"), ruta(os.path.join("cuarentena", f"{rid}_auditoria_historica.json")))
                shutil.rmtree(stg, ignore_errors=True)
                with open(ruta("registro_actualizaciones.jsonl"), "a", encoding="utf-8") as f:
                    for l in log:
                        f.write(json.dumps({**l, "resultado": "release bloqueado por la auditoría histórica" if l["serie"] in inf["bloqueantes"] else l["resultado"] + " (release no publicado)"}, ensure_ascii=False) + "\n")
                escribir_atomico(ruta("alertas.json"), json.dumps({"corrida": rid, "alertas": alertas + [{"serie": k, "detalle": "la auditoría histórica independiente encontró diferencias o períodos sin explicar; el release no se publicó (ver cuarentena)"} for k in inf["bloqueantes"]]}, ensure_ascii=False, indent=1))
                res["bloqueado"] = inf["bloqueantes"]
                return res
        # release inmutable y puntero
        arch = {n: sha(open(os.path.join(stg, n), "rb").read()) for n in ARCHIVOS_PUB}
        for n in sorted(os.listdir(os.path.join(stg, "nativas"))) if os.path.isdir(os.path.join(stg, "nativas")) else []:
            arch["nativas/" + n] = sha(open(os.path.join(stg, "nativas", n), "rb").read())
        if prev and os.path.isdir(ruta(os.path.join("releases", prev, "nativas"))):  # las nativas que no se tocaron siguen en el release
            for n in os.listdir(ruta(os.path.join("releases", prev, "nativas"))):
                if "nativas/" + n not in arch:
                    os.makedirs(os.path.join(stg, "nativas"), exist_ok=True); shutil.copy(ruta(os.path.join("releases", prev, "nativas", n)), os.path.join(stg, "nativas", n))
                    arch["nativas/" + n] = sha(open(os.path.join(stg, "nativas", n), "rb").read())
        codigo = {n: sha(open(os.path.join(HERE, n), "rb").read()) for n in ("actualizar_datos.py", "datajs.py", "cuentas_nacionales.py") if os.path.exists(os.path.join(HERE, n))}
        codigo["catalogo_series.json"] = sha(open(CATALOGO, "rb").read())
        json.dump({"release": rid, "fecha": ahora.isoformat(timespec="seconds"), "previa": prev, "archivos": arch, "codigo": codigo, "resultado": {k: v for k, v in res.items() if k != "release"}},
                  open(os.path.join(stg, "release.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        destino = ruta(os.path.join("releases", rid))
        if os.path.exists(destino):
            shutil.rmtree(destino)
        os.replace(stg, destino)
        falla_simulada("puntero")
        escribir_atomico(ruta(os.path.join("releases", "ACTUAL")), rid)
        os.makedirs(os.path.join(PUB, "nativas"), exist_ok=True)
        desplegar(rid)
        try:  # revisión 13, punto 139: vintages acumulativos (un fallo acá no deshace el release publicado)
            import vintages
            vintages.construir(ruta("."))
        except Exception as e:  # noqa: BLE001
            log.append({"tipo": "vintages", "release": rid, "error": str(e)[:200]})
        # registro
        with open(ruta("registro_actualizaciones.jsonl"), "a", encoding="utf-8") as f:
            for l in log:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")
        with open(ruta("revisiones.jsonl"), "a", encoding="utf-8") as f:
            for r in revs:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        escribir_atomico(ruta("alertas.json"), json.dumps({"corrida": rid, "alertas": alertas, "descartes_documentados": descartes_unicos()}, ensure_ascii=False, indent=1))
        podar(30)
        res["release"] = rid
        return res


def publicar_entrada(clave, c, nueva, body_pub, extra):
    vtxt = "[" + ",".join("null" if x is None else f"{x:.10g}" for x in nueva["v"]) + "]"
    if body_pub:
        body = re.sub(r'start: "[^"]+"', f'start: "{nueva["start"]}"', body_pub)
        body = re.sub(r"\bv: \[[^\]]*\]", "v: " + vtxt, body)
        body = re.sub(r",\s*(pp|pv|pc|ik|iv): (\"[^\"]*\"|\[[^\]]*\]|[-0-9.eE+]+|null)", "", body)
        # si el catálogo cambió de fuente principal, el identificador y la fuente publicados se actualizan con él
        f0 = c["fuentes"][0]
        body = re.sub(r'\bid: "[^"]*"', f'id: "{f0["id"]}"', body, count=1)
        if c.get("fuente_texto"):
            body = re.sub(r'\bfuente: "[^"]*"', f'fuente: "{c["fuente_texto"]}"', body, count=1)
    else:
        f0 = c["fuentes"][0]
        body = (f'{{ id: "{f0["id"]}", nombre: "{c.get("nombre", clave)}", fuente: "{c.get("fuente_texto", f0["fuente"])}", u: "{c.get("unidad", "")}", '
                f'start: "{nueva["start"]}", f: "{c.get("f", "M")}", v: {vtxt} }}')
    add = []
    if extra.get("pp"):
        add.append(f'pp: "{extra["pp"]}", pv: {extra["pv"]:.10g}, pc: "{extra["pc"]}"')
    if extra.get("ik"):
        add.append("ik: " + json.dumps(extra["ik"]) + ", iv: [" + ",".join(f"{x:.10g}" for x in extra["iv"]) + "]")
    if add:
        body = body.rstrip()[:-1].rstrip() + ", " + ", ".join(add) + " }"
    return body


def podar(n):
    """Conserva los últimos n releases (más el actual) como respaldo para volver atrás."""
    d = ruta("releases")
    act = release_actual()
    rs = sorted(x for x in os.listdir(d) if os.path.isdir(os.path.join(d, x)))
    for x in rs[:-n]:
        if x != act:
            shutil.rmtree(os.path.join(d, x))


if __name__ == "__main__":
    a = sys.argv[1:]
    if "--rollback" in a:
        print("release actual:", rollback()); sys.exit(0)
    if "--verificar" in a:
        rid, dif = verificar(); print("release", rid, "· archivos distintos:", dif or "ninguno"); sys.exit(1 if dif else 0)
    sim = a[a.index("--simular") + 1] if "--simular" in a else None
    solo = set(a[a.index("--solo") + 1].split(",")) if "--solo" in a else None
    r = correr(simular=sim, offline="--offline" in a, solo=solo)
    print(f"release {r['release']}: publicadas {len(r['publicadas'])}, sin cambios {len(r['sin_cambios'])}, rechazadas {len(r['rechazadas'])}, fallidas {len(r['fallidas'])}")
    if r.get("bloqueado"):
        print(f"  RELEASE BLOQUEADO por la auditoría histórica: {', '.join(r['bloqueado'])} (evidencia en cuarentena/)")
        sys.exit(2)
    for k in ("rechazadas", "fallidas"):
        if r[k]:
            print(f"  {k}: {', '.join(r[k])}")
    sys.exit(2 if r["rechazadas"] or r["fallidas"] else 0)
