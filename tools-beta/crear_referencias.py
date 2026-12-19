"""Convierte dos capturas oficiales en referencias de control, sin tocar las bases de la BETA."""
import csv
import json
import hashlib
import io
import re
import math
import sys
from pathlib import Path


def crear(origen, salida):
    indices = {}
    catalogo=origen[-1]
    for carpeta in origen[:-1]:
        for r in json.loads((carpeta/"consultas.json").read_text()):
            if r.get("sha256"):
                archivo = carpeta/r["archivo"]
                if archivo.name in indices or archivo.parent != carpeta:
                    raise ValueError("Nombre de captura ambiguo")
                cuerpo = archivo.read_bytes()
                if hashlib.sha256(cuerpo).hexdigest() != r["sha256"]:
                    raise ValueError("Captura alterada")
                indices[archivo.name] = (cuerpo, {k:r[k] for k in ["url","fecha","sha256"]})

    def tabla(nombre, indec=False):
        datos, fuente = indices[nombre]
        stream = io.StringIO(datos.decode("latin1" if indec else "utf-8-sig"))
        reader = csv.DictReader(stream, delimiter=";" if indec else ",", strict=True)
        if len(set(reader.fieldnames)) != len(reader.fieldnames):
            raise ValueError(nombre)
        rows = list(reader)
        if not rows or any(None in r or None in r.values() for r in rows):
            raise ValueError("Columnas inválidas en "+nombre)
        return rows, fuente

    def valores(rows, k):
        out = [float(f[k]) if f[k].strip() else None for f in rows]
        if any(v is not None and not math.isfinite(v) for v in out):
            raise ValueError(k)
        return out

    salidas = {"ipc":{}, "aif1":{}, "aif2":{}}
    for nombre in sorted(indices):
        if not re.fullmatch(r"\d{3}[.]\d.json",nombre):
            continue
        key = nombre[:-5]
        api = json.loads(indices[nombre][0])
        meta = api["meta"][1]
        field, dist = meta["field"], meta["distribution"]
        rows, fuente = tabla(key+".csv")
        if not field['id'].startswith(key+"_") or dist["downloadURL"] != fuente["url"]:
            raise ValueError(key)
        fechas = [r["indice_tiempo"] for r in rows]
        if fechas != sorted(set(fechas)):
            raise ValueError("Calendario inválido")
        rec = dict(fechas=fechas, titulo=dist["title"], descripcion=dist["description"],
                   distribucion=dist["identifier"], fuente=fuente, metadatos=indices[nombre][1])
        if not key.startswith("43"):
            rec.update(id=field["id"], campo=field["title"], valores=valores(rows,field["title"]), api=api["data"])
            salidas["ipc"][key] = rec
    registro=json.loads((catalogo/"registro.json").read_text())
    descargas={i["archivo"]:i for i in registro["archivos"]}
    for conjunto in json.loads((catalogo/"catalogo.json").read_text()):
        for d in conjunto["distribution"]:
            nombre=d["identifier"]+".csv"
            raw=(catalogo/nombre).read_bytes()
            f=descargas[nombre]
            if hashlib.sha256(raw).hexdigest()!=f["sha256"] or d["downloadURL"]!=f["url"]:
                raise ValueError(nombre)
            indices[nombre]=(raw,f)
            rows,fuente=tabla(nombre)
            fechas=[r["indice_tiempo"] for r in rows]
            claves={x["title"]:x["id"] for x in d["field"] if x["type"]=="number"}
            if fechas!=sorted(set(fechas)) or not set(claves)<=set(rows[0]):
                raise ValueError("Fechas o conceptos ambiguos")
            prefijos={v.split("_")[0] for v in claves.values()}
            if len(prefijos)!=1 or {x["units"] for x in d["field"] if x["type"]=="number"}!={"Variación Porcentual"}:
                raise ValueError("Revisar unidades y aperturas antes de cambiar el control")
            k=prefijos.pop()
            destino=salidas["aif1" if int(k[:3])<436 else "aif2"]
            if k in destino:
                raise ValueError(k)
            destino[k]=dict(fechas=fechas,titulo=d["title"],descripcion=d["description"],
                distribucion=d["identifier"],fuente=f,metadatos={"url":registro["url"],"sha256":registro["sha256_catalogo"]},
                ids=claves,valores={k:valores(rows,k) for k in claves})
    for corte in ["divisiones","aperturas"]:
        rows, fuente = tabla("serie_ipc_"+corte+".csv",True)
        data = [(r["Periodo"][:4]+"-"+r["Periodo"][4:]+"-01",float(r["Indice_IPC"].replace(",","."))) for r in rows if r["Codigo"]=="0" and r["Region"]=="GBA"]
        if not data or [d for d,v in data]!=sorted(set(d for d,v in data)) or dict(data)["2016-12-01"]!=100:
            raise ValueError("GBA sin base o con calendario duplicado")
        salidas["ipc"][corte] = dict(fuente=fuente,meses=data)
    for k,datos in salidas.items():
        print(k,len(datos))
        if len(datos)!=(10 if k=="ipc" else 16):
            raise ValueError("Faltan distribuciones de "+k)
        (salida/("cotejo_"+k+".json")).write_text(json.dumps(datos,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n",encoding="utf-8")


if __name__ == "__main__":
    crear([Path(t) for t in sys.argv[1:]],Path(__file__).parent)
