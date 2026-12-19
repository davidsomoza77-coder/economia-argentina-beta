"""Reconstrucción documental de las diferencias FOB del corte 139. No actualiza valores."""
import argparse
import csv
import hashlib
import json
from decimal import Decimal
from pathlib import Path

import xlrd

from continuidad import check_response, encode

CERO = Decimal("0.000001")  # un dólar, con valores expresados en millones
MES = "2025-09-01"
OCT = "2025-10-01"
ANIO = "2025-01-01"
TRIM = "2025-07-01"
AGOSTO = "2026-08-01"
MESES = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"]


def num(x):
    v=Decimal(str(x))
    if not v.is_finite():
        raise ValueError("Celda inválida")
    return v


def igual(x,y):
    return abs(num(x)-num(y))<=CERO


def exigir(ok, clave):
    if not ok:
        raise ValueError("Verificar la referencia "+clave)


def construir(root, respuestas, carpeta, material):
    mapeo=json.loads(Path(__file__).with_name("mapa_ica.json").read_bytes())
    catalog={m["id"]:m for m in json.loads((root/"series-masivas/catalogo.json").read_bytes()) if m["dataset"]=="75"}
    proof=json.loads((root/"beta_cobertura.json").read_bytes())
    expected={k for k in catalog if proof["series"][k]["control"]=="revision"}
    lookup={}
    for folder in material:
        for name,meta in json.loads((folder/"fuentes.json").read_bytes()).items():
            if name in ("75.1.csv","75.2.csv","75.3.csv") or name.endswith(".xls"):
                p=folder/name
                exigir(hashlib.sha256(p.read_bytes()).hexdigest()==meta["sha256"],name)
                lookup[name]=p,meta
    def hoja(name,sheet):
        return xlrd.open_workbook(str(lookup[name][0]),on_demand=True).sheet_by_name(sheet)
    names={"sep25":"20_10_25","sep26":"19_10_26","jun26":"20_07_26","oct25":"19_11_25","oct26":"19_11_26"}
    sheets={k:hoja("cuadros_"+day+".xls","c10" if k=="oct26" else "c12") for k,day in names.items()}
    for key,h in sheets.items():
        exigir("Exportaciones por grandes rubros y principales subrubros" in h.cell_value(0,0) and
               h.cell_value(2,3)=={"sep":"Septiembre","oct":"Octubre","jun":"Junio"}[key[:3]] and
               str(h.cell_value(3,3)).startswith("20"+key[-2:]) and "Millones de USD" in h.row_values(4),key)
    anexos={k:hoja("anexo_cuadros_"+fecha+".xls","Cuadro 3") for k,fecha in
            (("original","18_09_26"),("revision","19_10_26"),("actual","18_12_26"))}
    def serie(h,col,y):
        j=col+int(y==2025)
        exigir("Exportaciones mensuales por grandes rubros" in h.cell_value(0,0) and
               str(y) in h.cell_value(3,j) and h.cell_value(7,col)=="Millones de USD",str(j))
        r={}
        for i in range(9,h.nrows):
            mes=h.cell_value(i,0)
            if mes in MESES and h.cell_value(i,j)!="":
                fecha=f"{y}-{MESES.index(mes)+1:02d}-01"
                exigir(fecha not in r,fecha)
                r[fecha]=num(h.cell_value(i,j))
        return r
    local={k:{d:num(v) for d,v in json.loads((root/"series-masivas/bloques"/(m["bloque"]+".json")).read_bytes())[k]
              if d>="2025-01-01" and v is not None} for k,m in catalog.items()}
    remote={}
    for lot in json.loads(respuestas.read_bytes())["lotes"]:
        if catalog.keys().isdisjoint(lot["ids"]):
            continue
        body=check_response(lot)
        for i,k in enumerate(lot["ids"],1):
            if k in catalog:
                exigir(proof["lotes"][proof["series"][k]["lote"]]["sha256"]==lot["sha256"],k)
                remote[k]={r[0]:num(r[i]) for r in body["data"] if r[0]>=ANIO and r[i] is not None}
    dist={}
    for code in ("75.1","75.2","75.3"):
        with lookup[code+".csv"][0].open(encoding="utf-8-sig") as f:
            rows=list(csv.DictReader(f))
        for k,m in catalog.items():
            if k.startswith(code+"_"):
                dist[k]={r["indice_tiempo"]:num(r[m["titulo"]]) for r in rows if r["indice_tiempo"]>=ANIO and r[m["titulo"]]}
    records={}
    aggs={}
    for title,match in mapeo.items():
        month,quarter,annual=[match["ids"][c] for c in ("75.3","75.2","75.1")]
        exigir(catalog[month]["titulo"]==title and len({catalog[k]["descripcion"] for k in match["ids"].values()})==1,title)
        exigir(all(catalog[k]["unidad"]=="Millones de dólares" for k in match["ids"].values()),title)
        labels=list(match["rubros"].values())
        rows=list(map(int,match["rubros"]))
        def value(name,col):
            h=sheets[name]
            for i,label in zip(rows,labels):
                exigir(label in h.row_values(i-1)[:3],name+label)
            return sum(num(h.cell_value(i-1,col)) for i in rows)
        def record(k,date,method,first,second,**kwargs):
            exigir(k in expected and igual(first,local[k][date]) and igual(second,remote[k][date]),k)
            exigir(proof["series"][k]["diferencias"]==1 and proof["series"][k]["ejemplo"][0]==date,k)
            records[k]={"periodo":date,"metodo":method,"filas":rows,"rubro":" + ".join(labels),
                        "archivo":float(first),"api":float(second),"csv":float(dist[k][date]),**kwargs}
        if "columna" in match:
            j=match["columna"]
            s=serie(anexos["actual"],j,2026)
            exigir(len(s)==11 and labels[0]==anexos["actual"].cell_value(2,j),title)
            t={f"2026-{start:02d}-01":sum(s[f"2026-{i:02d}-01"] for i in range(start,start+3)) for start in (1,4,7)}
            for k,datos in [(month,s),(quarter,t)]:
                aggs[k]={"rubro":labels[0],"columna":j+1,"frecuencia":catalog[k]["frecuencia"],
                         "valores":{d:float(v) for d,v in datos.items()}}
            if month in expected:
                before,after=[serie(anexos[ed],j,2026)[AGOSTO] for ed in ("original","revision")]
                exigir(igual(after,s[AGOSTO]),month)
                record(month,AGOSTO,"agosto",before,after,columna=j+1)
            continue
        before,after=value("sep25",3),value("sep26",4)
        record(month,MES,"septiembre",before,after)
        h1=value("jun26",7)
        q3=value("sep26",7)-h1
        exigir(igual(q3,sum(remote[month][f"2025-{d:02d}-01"] for d in (7,8,9))),quarter)
        exigir(igual(local[quarter][TRIM],sum(local[month][f"2025-{d:02d}-01"] for d in (7,8,9))),quarter)
        record(quarter,TRIM,"trimestre",local[quarter][TRIM],q3,junio=float(h1),septiembre=float(value("sep26",7)))
        if annual not in expected:
            continue
        old,new=value("oct25",3),value("oct26",4)
        exigir(igual(old,remote[month][OCT]) and igual(new,dist[month][OCT]),annual)
        for channel in (local,remote,dist):
            values=[channel[month][f"2025-{i:02d}-01"] for i in range(1,13)]
            exigir(igual(sum(values),channel[annual][ANIO]),annual)
        exigir(igual(remote[annual][ANIO]-local[annual][ANIO],after-before),annual)
        exigir(igual(dist[annual][ANIO]-remote[annual][ANIO],new-old),annual)
        record(annual,ANIO,"anual",local[annual][ANIO],remote[annual][ANIO],
               septiembre=[float(before),float(after)],octubre=[float(old),float(new)])
    exigir(expected==records.keys() and len(records)==104 and len(aggs)==10,"universo FOB")
    selected={f"cuadros_{day}.xls" for day in names.values()}|{f"anexo_cuadros_{day}.xls" for day in ("18_09_26","19_10_26","18_12_26")}
    out={"version":1,"masivo":proof["masivo"],"edicion":"2026-12-18","series":records,"agregados":aggs,
         "fuentes":{name:lookup[name][1] for name in sorted(selected)}}
    carpeta.write_text(encode(out))
    print("REFERENCIAS_ICA",len(records),len(aggs))


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    for k in ("motor","respuestas","destino"):
        parser.add_argument(k,type=Path)
    parser.add_argument("carpetas",nargs="+",type=Path)
    a=parser.parse_args()
    construir(a.motor,a.respuestas,a.destino,a.carpetas)
