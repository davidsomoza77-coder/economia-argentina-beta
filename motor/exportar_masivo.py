"""Publicación estática fragmentada para GitHub Pages; sin tocar data.js.
Cada serie se carga por demanda, en su frecuencia y escala nativas.
"""
import argparse, hashlib, json, pathlib, sqlite3, tempfile
from collections import defaultdict
try:
    from motor.calidad_masiva import auditar
except ModuleNotFoundError:
    from calidad_masiva import auditar
def escribir(p,obj):
    raw=json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode()
    p.write_bytes(raw)
    return {"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}
def exportar(dbpath,dest,fuentes=None):
    dest.mkdir(parents=True,exist_ok=True);(dest/"bloques").mkdir(exist_ok=True)
    with sqlite3.connect(dbpath) as db:
        rows=db.execute("""SELECT s.id,s.titulo,s.descripcion,s.fuente,s.catalogo,s.dataset,s.unidad,s.frecuencia,d.inicio,d.fin,d.n,s.metadata
        FROM serie s JOIN disponibilidad d ON s.id=d.id WHERE d.estado='importada' ORDER BY s.id""")
        catalog=[]; groups=defaultdict(list)
        for id,titulo,desc,fuente,cat,dataset,unidad,frec,ini,fin,n,rawmeta in rows:
            metadata=json.loads(rawmeta)
            b=hashlib.sha256(id.encode()).hexdigest()[:2];groups[b].append(id)
            catalog.append(dict(id=id,titulo=titulo,descripcion=desc,fuente=fuente,catalogo=cat,dataset=dataset,unidad=unidad,frecuencia=frec,inicio=ini,fin=fin,n=n,bloque=b,responsable=metadata.get("dataset_responsable"),dataset_titulo=metadata.get("dataset_titulo"),distribucion_titulo=metadata.get("distribucion_titulo"),inicio_declarado=metadata.get("serie_indice_inicio"),fin_declarado=metadata.get("serie_indice_final")))
            if metadata.get("procedencia"):
                catalog[-1]["procedencia"] = metadata["procedencia"]
        calidad,resumen=auditar(db,catalog)
        for m in catalog:m["calidad"]=calidad[m["id"]]
        manifest={"version":2,"series":len(catalog),"archivos":{},"fuentes":fuentes or {},"estado":"validacion estructural; no certificacion economica"}
        for b,ids in sorted(groups.items()):
            values={}
            for id in ids:
                values[id]=list(db.execute("SELECT fecha,valor FROM observacion WHERE id=? ORDER BY fecha",(id,)))
            name="bloques/"+b+".json";manifest["archivos"][name]=escribir(dest/name,values)
        manifest["archivos"]["calidad.json"]=escribir(dest/"calidad.json",resumen)
        manifest["archivos"]["catalogo.json"]=escribir(dest/"catalogo.json",catalog)
        aliases={k:{"id":id,"escala":e} for k,id,e in db.execute("SELECT a.clave,a.id,a.escala FROM alias_legacy a JOIN disponibilidad d ON a.id=d.id WHERE d.estado='importada'")}
        manifest["archivos"]["alias.json"]=escribir(dest/"alias.json",aliases)
        manifest["id"]=hashlib.sha256(json.dumps({"archivos":manifest["archivos"],"fuentes":manifest["fuentes"]},sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest()
        escribir(dest/"manifiesto.json",manifest)
        return manifest
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("base",type=pathlib.Path);p.add_argument("dest",type=pathlib.Path);p.add_argument("--reporte",type=pathlib.Path);a=p.parse_args()
    m=exportar(a.base,a.dest,json.loads(a.reporte.read_text()).get("fuentes",{}) if a.reporte else None)
    print("Series con datos exportadas:",m["series"],"archivos:",len(m["archivos"]),"bytes:",sum(x["bytes"] for x in m["archivos"].values()))
