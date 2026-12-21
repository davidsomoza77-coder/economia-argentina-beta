"""Preparar el universo económico por catálogos, sin duplicar series ni mezclar vintages.
El primer despliegue se limita a fuentes seleccionadas. No se incluyen catálogos de criminalidad ni pruebas.
"""
import argparse,concurrent.futures,json,pathlib,sqlite3,shutil
from motor.importacion_masiva import BASE,descargar,importar,SCHEMA
from motor.exportar_masivo import exportar
from motor.comparar_masivo import attach
from motor import expansion_masiva
CATS=("sspm","agroindustria","energia","bcra","turismo","transporte","siep")
def construir(work, dest, cats=CATS, *, expansion=None, consultar=True, anterior=None, sin_descarga_base=False):
    work.mkdir(parents=True,exist_ok=True)
    legacy=pathlib.Path("catalogo_series.json")
    def one(cat):
        d=work/cat;d.mkdir(exist_ok=True)
        meta=d/"metadata.csv";values=d/"values.zip";database=d/"series.sqlite"
        fuentes={}
        for k,name,p in [("metadata","series-tiempo-metadatos.csv",meta),("valores","series-tiempo-valores-csv.zip",values)]:
            url=BASE+cat+"/"+name
            if sin_descarga_base and p.is_file():
                import hashlib
                raw=p.read_bytes()
                fuentes[k]={"url":url,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}
            else:
                fuentes[k]=descargar(url,p)
        reporte=importar(meta,values,database,legacy if legacy.exists() else None)
        return cat,database,reporte,fuentes
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        bases=list(pool.map(one,cats))
    final=work/"unificado.sqlite";final.unlink(missing_ok=True)
    with sqlite3.connect(final) as db:
        db.executescript(SCHEMA)
        for cat,p,report,fuentes in bases:
            db.execute("ATTACH DATABASE ? AS src",(str(p),))
            if db.execute("SELECT count(*) FROM serie s JOIN src.serie t ON s.id=t.id").fetchone()[0]:raise ValueError("Identidad repetida entre catálogos: "+cat)
            db.execute("INSERT INTO serie SELECT * FROM src.serie")
            db.execute("INSERT INTO observacion SELECT * FROM src.observacion")
            db.execute("INSERT INTO incidencia SELECT * FROM src.incidencia")
            db.execute("INSERT OR IGNORE INTO alias_legacy SELECT * FROM src.alias_legacy")
            db.commit();db.execute("DETACH DATABASE src")
        # Reutilizar exactamente el contrato de disponibilidad del importador.
        db.execute("ATTACH DATABASE ? AS src",(str(bases[0][1]),))
        view=db.execute("SELECT sql FROM src.sqlite_master WHERE type='view' AND name='disponibilidad'").fetchone()[0]
        db.execute("DETACH DATABASE src");db.execute(view);db.execute("CREATE INDEX idx_incidencia ON incidencia(id)")
    fuentes = {cat: fu for cat, _, _, fu in bases}
    prev = anterior or dest
    expansion_report = None
    if expansion is not None:
        errors = expansion_masiva.consultar(expansion, legacy) if consultar else {}
        fuentes["expansion"], expansion_report = expansion_masiva.incorporar(final, expansion, prev, errors)
    with sqlite3.connect(final) as db:
        freq=dict(db.execute("SELECT frecuencia,count(*) FROM disponibilidad WHERE estado='importada' GROUP BY frecuencia"))
        dataset=list(db.execute("SELECT s.catalogo,s.dataset,count(*) FROM serie s JOIN disponibilidad d ON s.id=d.id WHERE d.estado='importada' GROUP BY s.catalogo,s.dataset ORDER BY count(*) DESC"))
        states=dict(db.execute("SELECT estado,count(*) FROM disponibilidad GROUP BY estado"))
        assert db.execute("PRAGMA quick_check").fetchone()[0]=="ok"
    temp=dest.with_name(dest.name+".staging");shutil.rmtree(temp,ignore_errors=True)
    manifest=exportar(final,temp,fuentes)
    if manifest["series"]!=states.get("importada",0):raise ValueError("Cobertura exportada incompleta")
    prior = expansion_masiva.leer(prev / "manifiesto.json")
    same = prior and manifest["fuentes"] == prior["fuentes"] and manifest["archivos"] == {
        name: info for name, info in prior["archivos"].items() if name != "revisiones.json"
    }
    if same:
        if "revisiones.json" in prior["archivos"]:
            shutil.copy2(prev / "revisiones.json", temp / "revisiones.json")
        shutil.copy2(prev / "manifiesto.json", temp / "manifiesto.json")
        manifest = prior
        revisiones = None
    else:
        revisiones = attach(prev, temp)
    if revisiones:manifest=revisiones[1]
    report={"revisiones":({k:v for k,v in revisiones[0].items() if k not in ("detalle","series_nuevas","series_ausentes")} if revisiones else None),"calidad":json.loads((temp/"calidad.json").read_text()),"estados":states,"frecuencias":freq,"datasets":dataset,"catalogos":{cat:r for cat,_,r,_ in bases},"id":manifest["id"],"series_exportadas":manifest["series"],"bytes":sum(a["bytes"] for a in manifest["archivos"].values())}
    if expansion_report is not None:
        report["expansion"] = {k: v for k, v in expansion_report.items() if k not in ("excepciones", "advertencias")}
    (work/"reporte.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    if dest.exists():shutil.rmtree(dest)
    temp.rename(dest)
    print(json.dumps({k:v for k,v in report.items() if k not in ("datasets","catalogos")},ensure_ascii=False))
    print("datasets principales",json.dumps(dataset[:25],ensure_ascii=False))
    return report
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("--work",type=pathlib.Path,default=pathlib.Path("bulk"));a.add_argument("--dest",type=pathlib.Path,default=pathlib.Path("series-masivas"));a.add_argument("--cats",nargs="+",choices=CATS,default=CATS)
    a.add_argument("--expansion", type=pathlib.Path, help="caché de los conectores oficiales adicionales")
    a.add_argument("--sin-consulta-expansion", action="store_true", help="procesar los originales ya descargados")
    a.add_argument("--sin-descarga-base", action="store_true", help="reutilizar los dumps base ya descargados")
    a.add_argument("--anterior", type=pathlib.Path, help="directorio previo verificado para conservar cortes")
    p=a.parse_args()
    construir(p.work, p.dest, p.cats, expansion=p.expansion,
              consultar=not p.sin_consulta_expansion, anterior=p.anterior,
              sin_descarga_base=p.sin_descarga_base)
