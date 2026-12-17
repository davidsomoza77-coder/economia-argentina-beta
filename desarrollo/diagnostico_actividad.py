"""Diagnóstico de fuentes y estructura; no modifica las series publicadas."""
import hashlib,json,re,urllib.request
from html.parser import HTMLParser
from urllib.parse import urljoin,urlsplit
from pathlib import Path
import xlrd
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"evidencia-actividad";OUT.mkdir(exist_ok=True)
class Links(HTMLParser):
    def __init__(self): super().__init__();self.urls=[]
    def handle_starttag(self,tag,attrs):
        if tag=="a":
            self.urls.extend(v for k,v in attrs if k=="href" and v)
def get(url):
    req=urllib.request.Request(url,headers={"User-Agent":"ECONOMIA-Argentina-Beta/1.0","Accept":"*/*"})
    with urllib.request.urlopen(req,timeout=40) as f: return f.read()
sources={
    "emae": ROOT/"crudos/indec/emae/20261217T044129_indec_emae_p0.xls",
    "ipi": ROOT/"crudos/indec/ipi/20261217T044129_indec_ipi_p0.xls"}
errors=[]
page="https://www.indec.gob.ar/Nivel4/Tema/3/3/42"
try:
    h=Links();h.feed(get(page).decode("utf-8",errors="replace"))
    urls=sorted(set(urljoin(page,u) for u in h.urls if re.search(r"isac.*\.xls(?:x)?(?:\?|$)",u,re.I)))
    urls=[u for u in urls if urlsplit(u).hostname=="www.indec.gob.ar"]
    print("ISAC enlaces oficiales",json.dumps(urls))
    candidates=[u for u in urls if re.search(r"sh_|serie|histor",u,re.I) and u.lower().endswith(".xls")]
    if not candidates: raise ValueError("sin enlace histórico XLS identificado")
    for u in candidates:
        try:
            raw=get(u); book=xlrd.open_workbook(file_contents=raw)
            dest=OUT/Path(urlsplit(u).path).name;dest.write_bytes(raw);sources["isac"]=dest;break
        except Exception as e: print("ISAC candidato descartado",u,str(e)[:300])
    if "isac" not in sources: raise ValueError("sin planilla válida")
except Exception as e: errors.append(str(e))
report={}
for key,path in sources.items():
    raw=path.read_bytes();book=xlrd.open_workbook(file_contents=raw)
    sheets=[]
    for s in book.sheets():
        def sample(i):
            return [[j,str(s.cell_value(i,j))[:180]] for j in range(min(s.ncols,25)) if s.cell_value(i,j)!=""]
        sample_rows=sorted(set(range(min(12,s.nrows)))|set(range(max(0,s.nrows-6),s.nrows)))
        sheets.append({"hoja":s.name,"filas":s.nrows,"columnas":s.ncols,"muestras":{str(i):sample(i) for i in sample_rows}})
        print(key,s.name,s.nrows,s.ncols)
        for i in range(min(9,s.nrows)): print(i,json.dumps(sample(i),ensure_ascii=False))
    report[key]={"archivo":path.name,"sha256":hashlib.sha256(raw).hexdigest(),"hojas":sheets}
cat=json.loads((ROOT/"catalogo_series.json").read_text())["series"]
report["inventario"]={k:{"nombre":v["nombre"],"fuentes":v["fuentes"],"unidad":v.get("unidad")} for k,v in cat.items() if re.match(r"^(emae|ipi|isac)(_|$)",k)}
report["errores"]=errors
(OUT/"diagnostico.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
if errors: print("PENDIENTES",errors)
