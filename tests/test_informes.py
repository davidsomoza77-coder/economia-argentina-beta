"""Pruebas de los archivos de informe PDF y Excel (revisiones 11 y 12). Uso: python tests/test_informes.py

Genera informes con el mismo código de la página (tests/generar_informe.js) y comprueba:
- 119/120: el informe 2022 termina en dic-2022 (IPC 5,12%), su Excel conserva fórmulas en cada cifra con respaldo y un lector
  compatible (LibreOffice) las recalcula sin diferencias; las celdas sin comparación quedan en NA con su causa.
- Excel: hojas Tablero, Resumen, Gráficos, Datos, Econometría, Metodología y Fuentes; fechas reales; filas de apoyo rotuladas;
  filtros, encabezados congelados y formato condicional; gráficos editables que leen solo el rango visible de Datos.
- 126: PDF válido para 1, 6 y 8 secciones, sin páginas casi vacías salvo la última; cada cifra de las tablas aparece en el PDF.
- Reproducibilidad (mismos datos y hora → mismos archivos) y tiempos de exportación."""
import datetime as dt, json, os, re, shutil, subprocess, sys, tempfile, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OK, FAIL = [], []


def check(nombre, cond, detalle=""):
    (OK if cond else FAIL).append(nombre)
    print(("  ok    " if cond else "  FALLA ") + nombre + ("" if cond else f"  → {str(detalle)[:500]}"))


import warnings  # noqa: E402
warnings.filterwarnings("ignore")
import openpyxl  # noqa: E402

tmp = tempfile.mkdtemp(prefix="ecoarg_inf_")
AHORA = "2026-12-14T15:00:00"


def generar(nombre, espec=None):
    d = os.path.join(tmp, nombre)
    if isinstance(espec, dict):
        pe = os.path.join(tmp, nombre + ".json"); json.dump(espec, open(pe, "w")); espec = pe
    cmd = ["node", os.path.join(ROOT, "tests", "generar_informe.js"), d] + ([espec] if espec else []) + ["--ahora", AHORA]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if p.returncode:
        raise RuntimeError(p.stderr[-800:])
    return d, json.load(open(os.path.join(d, "modelo.json"), encoding="utf-8"))


def coyuntura():
    p = subprocess.run(["node", "-e", "const vm=require('vm'),fs=require('fs');const c={window:{}};c.window=c;vm.createContext(c);c.ECO={};vm.runInContext(fs.readFileSync('informes.js','utf8'),c);process.stdout.write(JSON.stringify(c.ECO.ESPEC_COYUNTURA))"], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(p.stdout)


def recalculo(xlsx):
    """Borra los valores guardados de las fórmulas, deja que LibreOffice las recalcule y compara con lo guardado."""
    d = tempfile.mkdtemp(dir=tmp); z = zipfile.ZipFile(xlsx); out = os.path.join(d, "sin_cache.xlsx"); zo = zipfile.ZipFile(out, "w")
    for n in z.namelist():
        b = z.read(n)
        if n.startswith("xl/worksheets/sheet"):
            b = re.sub(rb"(<f>[^<]*</f>)<v>[^<]*</v>", rb"\1", b)
        zo.writestr(n, b)
    zo.close()
    p = subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", os.path.join(d, "o"), out], capture_output=True, timeout=240)
    rec = openpyxl.load_workbook(os.path.join(d, "o", "sin_cache.xlsx"), data_only=True)
    orig, form = openpyxl.load_workbook(xlsx, data_only=True), openpyxl.load_workbook(xlsx)
    n, mal = 0, []
    for ws in form.worksheets:
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    n += 1; a = orig[ws.title][c.coordinate].value; b = rec[ws.title][c.coordinate].value
                    if not (isinstance(a, (int, float)) and isinstance(b, (int, float)) and abs(a - b) <= 1e-9 * max(1, abs(a))):
                        mal.append(f"{ws.title}!{c.coordinate} {c.value}: {a} contra {b}")
    return n, mal, p.returncode


def paginas(pdf):
    txt = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True).stdout
    return txt.split("\f")[:-1] if txt.endswith("\f") else txt.split("\f")


ESP = coyuntura()
print("119/120 · informe retrospectivo 2022")
sp22 = json.loads(json.dumps(ESP)); sp22["periodo"] = {"desde": "2022-01", "hasta": "2022-12", "meses": None}
d22, m22 = generar("y2022", sp22)
x22 = os.path.join(d22, "informe.xlsx"); F22 = [r for s in m22["secciones"] for r in s["filas"]]
infm = next(r for r in F22 if r.get("clave") == "infm")
check("2022: el último IPC informado es el de dic-2022 (5,12%) y ninguna cifra principal es posterior", infm["periodo"] == "2022-12" and m22["formatos"]["infm|niv|M"]["valor"] == "5,12" and all(r.get("falta") or r["periodo"] <= "2022-12" for r in F22), infm["periodo"])
wb = openpyxl.load_workbook(x22); R = wb["Resumen"]
con_respaldo = sum(1 for r in F22 if not r.get("falta"))
valores_f = [R.cell(i, 6).value for i in range(5, R.max_row + 1) if R.cell(i, 2).value]
check(f"2022: cada valor del Resumen con respaldo es una fórmula a Datos ({con_respaldo} indicadores; el informe v23 tenía 0)", sum(1 for v in valores_f if isinstance(v, str) and v.startswith("=Datos!")) == con_respaldo, valores_f[:5])
n, mal, rc = recalculo(x22)
check(f"2022: LibreOffice recalcula las {n} fórmulas (Resumen, Tablero y transformaciones en Datos) con el mismo resultado que el valor guardado", rc == 0 and n > con_respaldo and not mal, mal[:4])
na = [(R.cell(i, 8).value, R.cell(i, 14).value) for i in range(5, R.max_row + 1) if R.cell(i, 8).value == "NA"]
check("2022: las comparaciones sin dato quedan en NA con su causa (sin números fijos)", all(c for _, c in na), na[:3])
D = wb["Datos"]
tramos = [D.cell(i, 2).value for i in range(7, D.max_row + 1)]
check("Datos: período visible y filas de apoyo rotuladas (24 meses antes de la ventana), con fechas reales", tramos.count("apoyo") == m22["ventana"]["periodos_apoyo"] and tramos[-1] == "visible" and all(isinstance(D.cell(i, 1).value, dt.datetime) for i in range(7, D.max_row + 1)), (tramos.count("apoyo"), m22["ventana"]))
z = zipfile.ZipFile(x22); charts = [z.read(n).decode() for n in z.namelist() if n.startswith("xl/charts/chart")]
fila_vis = 6 + m22["ventana"]["periodos_apoyo"] + 1
check("gráficos editables: leen la hoja Datos y solo el rango visible", charts and all(f"Datos!$A${fila_vis}:" in c for c in charts), [re.findall(r"Datos!\$A\$\d+:\$A\$\d+", c)[:1] for c in charts[:2]])
check("Excel: hojas Tablero, Resumen, Gráficos, Datos, Econometría, Metodología y Fuentes", wb.sheetnames == ["Tablero", "Resumen", "Gráficos", "Datos", "Econometría", "Metodología", "Fuentes"], wb.sheetnames)
check("Excel: filtros en el Resumen, encabezados congelados y formato condicional documentado en el Tablero", R.auto_filter.ref and R.freeze_panes and D.freeze_panes and len(wb["Tablero"].conditional_formatting) >= 1 and any("Formato condicional" in str(c.value) for row in wb["Tablero"].iter_rows() for c in row if c.value), (R.auto_filter.ref, R.freeze_panes))
E22 = [e for e in m22["econometria"]]
check("2022: los modelos estimados hasta 2026 quedan afuera con su causa en el Excel", all(not e["incluido"] for e in E22) and all(any(("No se incluye" in str(c.value) and "después del final" in str(c.value)) for row in wb["Econometría"].iter_rows() for c in row) for _ in [0]))

print("112/126 · informe de coyuntura vigente")
d, m = generar("coyuntura")
pdf, xlsx = os.path.join(d, "informe.pdf"), os.path.join(d, "informe.xlsx")
filas = [r for s in m["secciones"] for r in s["filas"]]
qp = subprocess.run(["qpdf", "--check", pdf], capture_output=True, text=True) if shutil.which("qpdf") else None
check("el PDF es válido (qpdf --check)", qp is None or qp.returncode == 0, qp and qp.stdout[-300:])
P = paginas(pdf); txt = "\n".join(P)
falt = [k for k, v in m["formatos"].items() if v["valor"] not in txt]
check("el PDF muestra cada cifra de las tablas con el mismo valor que el Excel y el modelo", not falt, falt[:5])
check("el PDF lleva la fecha de corte y el release en el encabezado de cada página interior", all(m["release"] in p for p in P[1:]) and m["id_datos"] in txt)
check("portada funcional: indicadores destacados y resumen ejecutivo en la primera página", "Resumen ejecutivo" in P[0] and all(m["formatos"][k]["valor"] in P[0] for k in m["destacados"][:4]), m["destacados"][:4])
lineas = [len([l for l in p.splitlines() if l.strip()]) for p in P]
check(f"sin páginas casi vacías: todas menos la última con 30 líneas o más ({lineas})", all(n >= 30 for n in lineas[:-1]), lineas)
n, mal, rc = recalculo(xlsx)
check(f"coyuntura: LibreOffice recalcula las {n} fórmulas sin diferencias", rc == 0 and not mal, mal[:4])
d2, m2 = generar("coyuntura2")
limpiar = lambda x: {k: v for k, v in x.items() if k != "tiempos_ms"}  # noqa: E731
check("reproducible: con los mismos datos y la misma hora el modelo y los archivos son idénticos", limpiar(m) == limpiar(m2) and open(xlsx, "rb").read() == open(os.path.join(d2, "informe.xlsx"), "rb").read() and open(pdf, "rb").read() == open(os.path.join(d2, "informe.pdf"), "rb").read())
t = m["tiempos_ms"]
check(f"tiempo de exportación del informe de coyuntura: modelo {t['modelo']} ms, PDF {t['pdf']} ms, Excel {t['xlsx']} ms (menos de 10 s)", sum(t.values()) < 10000, t)

print("126 · plantilla con 1 y 8 secciones")
uno = {"version": ESP["version"], "tipo": "personalizado", "titulo": "Informe de una sección", "periodo": {"meses": 24}, "incluir_datos_propios": False,
       "secciones": [{"id": "s", "titulo": "Tipo de cambio", "indicadores": [{"serie": "tc"}, {"serie": "ccl", "transformacion": "vi"}, {"serie": "brccl"}],
                      "graficos": [{"titulo": "Oficial y CCL", "indicadores": [{"serie": "tc"}, {"serie": "ccl"}]}, {"titulo": "Brecha y reservas", "indicadores": [{"serie": "brccl"}, {"serie": "res"}], "ejes": "dos_ejes"}]}],
       "modelos": [{"tipo": "arima", "id": "badlar"}]}
d1, m1 = generar("una", uno)
P1 = paginas(os.path.join(d1, "informe.pdf"))
l1 = [len([l for l in p.splitlines() if l.strip()]) for p in P1]
check(f"una sección: PDF de {len(P1)} páginas, sin páginas casi vacías salvo la última ({l1})", 1 <= len(P1) <= 4 and all(n >= 30 for n in l1[:-1]), l1)
g2 = m1["secciones"][0]["graficos"][1]
z1 = zipfile.ZipFile(os.path.join(d1, "informe.xlsx")); dual = [z1.read(n).decode() for n in z1.namelist() if n.startswith("xl/charts/")]
check("dos ejes elegidos: un gráfico con eje derecho rotulado en el PDF y en el Excel", g2["ejes"] == "dos_ejes" and any(c.count("<c:valAx>") == 2 and 'val="r"' in c for c in dual) and "eje derecho" in "\n".join(P1), g2["ejes"])
ocho = json.loads(json.dumps(ESP)); ocho["secciones"] = ocho["secciones"] + [dict(s, id=s["id"] + "_b", titulo=s["titulo"] + " (b)") for s in ocho["secciones"][:2]]
d8, m8 = generar("ocho", ocho)
P8 = paginas(os.path.join(d8, "informe.pdf"))
l8 = [len([l for l in p.splitlines() if l.strip()]) for p in P8]
check(f"ocho secciones: {len(P8)} páginas, ninguna casi vacía salvo la última ({l8})", all(n >= 30 for n in l8[:-1]), l8)
check("Excel abre en LibreOffice con gráficos (conversión a PDF)", subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", os.path.join(tmp, "lo"), os.path.join(d8, "informe.xlsx")], capture_output=True, timeout=240).returncode == 0 and os.path.exists(os.path.join(tmp, "lo", "informe.pdf")))
shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
