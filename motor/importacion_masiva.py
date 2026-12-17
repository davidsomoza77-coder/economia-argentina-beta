"""Importación masiva por catálogo. No modifica el release de la beta.
Fuente y contrato: https://datosgobar.github.io/series-tiempo-ar-api/dumps/
Identidad original preservada, frecuencia nativa y valores sin conversiones implícitas.
"""
import argparse, csv, datetime as dt, hashlib, io, json, math, pathlib, sqlite3, urllib.request, zipfile
from contextlib import contextmanager
BASE="https://apis.datos.gob.ar/series/api/dump/"
SCHEMA="""
PRAGMA foreign_keys=ON;
CREATE TABLE serie(id TEXT PRIMARY KEY, fuente TEXT, catalogo TEXT, dataset TEXT, distribucion TEXT,
 titulo TEXT, descripcion TEXT, unidad TEXT, frecuencia TEXT, metadata TEXT NOT NULL);
CREATE TABLE observacion(id TEXT NOT NULL REFERENCES serie(id), fecha TEXT NOT NULL, valor REAL, PRIMARY KEY(id,fecha)) WITHOUT ROWID;
CREATE TABLE incidencia(id TEXT NOT NULL, fecha TEXT, motivo TEXT NOT NULL);
CREATE TABLE alias_legacy(clave TEXT PRIMARY KEY, id TEXT NOT NULL REFERENCES serie(id), escala REAL NOT NULL);
"""
def descargar(url, path, max_bytes=1_500_000_000):
    h=hashlib.sha256(); n=0; tmp=path.with_suffix(path.suffix+".part")
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"ECONOMIA-Argentina-Beta/1.0"}),timeout=120) as f, tmp.open("wb") as out:
            while b:=f.read(1024*1024):
                n+=len(b)
                if n>max_bytes: raise ValueError("Descarga excede el límite configurado")
                h.update(b);out.write(b)
        if not n: raise ValueError("Descarga vacía")
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)
    return {"url":url,"bytes":n,"sha256":h.hexdigest()}
@contextmanager
def leer_csv(path, required):
    def reader(f):
        r=csv.DictReader(f)
        if not required.issubset(r.fieldnames or []): raise ValueError(f"Esquema incompatible: {r.fieldnames}")
        return r
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            found=[]
            for name in z.namelist():
                if not name.lower().endswith(".csv"):continue
                with z.open(name) as f:
                    fields=next(csv.reader([f.readline().decode("utf-8-sig")]),[])
                    if required.issubset(fields): found.append(name)
            if len(found)!=1: raise ValueError(f"CSV de valores ambiguo: {found}")
            with z.open(found[0]) as b, io.TextIOWrapper(b,encoding="utf-8-sig",newline="") as f: yield reader(f)
    else:
        with path.open(encoding="utf-8-sig",newline="") as f: yield reader(f)
def importar(meta, vals, out, legacy=None, hoy=None):
    hoy=hoy or dt.date.today(); tmp=out.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    db=sqlite3.connect(tmp)
    try:
        db.executescript(SCHEMA)
        with leer_csv(meta,{"serie_id","serie_titulo","indice_tiempo_frecuencia"}) as rows:
            for r in rows:
                id=r["serie_id"].strip()
                if not id:raise ValueError("Identificador vacío en metadatos")
                db.execute("INSERT INTO serie VALUES(?,?,?,?,?,?,?,?,?,?)",(id,r.get("dataset_fuente"),r.get("catalogo_id"),r.get("dataset_id"),r.get("distribucion_id"),r.get("serie_titulo"),r.get("serie_descripcion"),r.get("serie_unidades"),r.get("indice_tiempo_frecuencia"),json.dumps(r,ensure_ascii=False)))
        ids={r[0] for r in db.execute("SELECT id FROM serie")}; batch=[]; bad=[]; n=0; duplicates=0
        def flush():
            nonlocal duplicates
            before=db.total_changes
            db.executemany("INSERT OR IGNORE INTO observacion VALUES(?,?,?)",batch)
            if db.total_changes-before!=len(batch):
                # Contrastar también duplicados dentro del lote; no sobrescribir silenciosamente.
                for id,f,v in batch:
                    prev=db.execute("SELECT valor FROM observacion WHERE id=? AND fecha=?",(id,f)).fetchone()
                    if prev and prev[0]!=v:bad.append((id,f,"duplicado contradictorio"))
                duplicates+=len(batch)-(db.total_changes-before)
            db.executemany("INSERT INTO incidencia VALUES(?,?,?)",bad);batch.clear();bad.clear()
        with leer_csv(vals,{"serie_id","indice_tiempo","valor"}) as rows:
            for r in rows:
                n+=1; id=r["serie_id"].strip(); f=r["indice_tiempo"].strip(); v=r["valor"].strip()
                if id not in ids:bad.append((id,f,"sin metadatos"))
                else:
                    try:
                        fecha=dt.date.fromisoformat(f)
                        value=None if v.lower() in ("","nan","null","na") else float(v)
                        if value is not None and not math.isfinite(value):raise ValueError("no finito")
                        if fecha>hoy:bad.append((id,f,"fecha futura"))
                        else:batch.append((id,f,value))
                    except ValueError:bad.append((id,f,"fecha o valor inválido"))
                if len(batch)+len(bad)>=20000:flush()
        flush()
        if legacy:
            for k,c in json.loads(legacy.read_text(encoding="utf-8"))["series"].items():
                src=next((s for s in c["fuentes"] if s["fuente"]=="datosgob" and s["id"] in ids),None)
                if src:db.execute("INSERT INTO alias_legacy VALUES(?,?,?)",(k,src["id"],src.get("escala",1)))
        db.executescript("""CREATE VIEW disponibilidad AS
        SELECT s.id,s.frecuencia,s.unidad,count(o.valor) AS n,min(CASE WHEN o.valor IS NOT NULL THEN o.fecha END) AS inicio,max(CASE WHEN o.valor IS NOT NULL THEN o.fecha END) AS fin,
        CASE WHEN EXISTS(SELECT 1 FROM incidencia i WHERE i.id=s.id) THEN 'revision'
             WHEN count(o.valor)=0 THEN 'sin_datos'
             WHEN trim(coalesce(s.unidad,''))='' OR trim(coalesce(s.frecuencia,''))='' THEN 'metadatos_incompletos'
             ELSE 'importada' END AS estado
        FROM serie s LEFT JOIN observacion o ON o.id=s.id GROUP BY s.id;
        """)
        db.execute("CREATE INDEX idx_incidencia ON incidencia(id)")
        report={"series_catalogadas":len(ids),"filas_leidas":n,"observaciones_almacenadas":db.execute("SELECT count(*) FROM observacion").fetchone()[0],
                "duplicados":duplicates,"incidencias":dict(db.execute("SELECT motivo,count(*) FROM incidencia GROUP BY motivo")),
                "estados":dict(db.execute("SELECT estado,count(*) FROM disponibilidad GROUP BY estado")),
                "catalogos":dict(db.execute("SELECT catalogo,count(*) FROM serie GROUP BY catalogo")),
                "alias_legacy":db.execute("SELECT count(*) FROM alias_legacy").fetchone()[0]}
        db.commit()
        if db.execute("PRAGMA quick_check").fetchone()[0]!="ok":raise ValueError("Base inconsistente")
        db.close();tmp.replace(out);return report
    except BaseException:
        db.close();tmp.unlink(missing_ok=True);raise
def main():
    a=argparse.ArgumentParser();a.add_argument("--out",type=pathlib.Path,default=pathlib.Path("bulk"));a.add_argument("--catalog",default="");a.add_argument("--metadata",type=pathlib.Path);a.add_argument("--values",type=pathlib.Path);args=a.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    meta=args.metadata or args.out/"metadatos.csv"; vals=args.values or args.out/"valores.zip"
    if args.catalog and not all(c.isalnum() or c in "_-" for c in args.catalog):raise ValueError("Catálogo inválido")
    root=BASE+(args.catalog+"/" if args.catalog else ""); fuentes={}
    if not args.metadata:fuentes["metadata"]=descargar(root+"series-tiempo-metadatos.csv",meta)
    if not args.values:fuentes["valores"]=descargar(root+"series-tiempo-valores-csv.zip",vals)
    report=importar(meta,vals,args.out/"series.sqlite",pathlib.Path("catalogo_series.json") if pathlib.Path("catalogo_series.json").exists() else None)
    report["fuentes"]=fuentes
    (args.out/"reporte.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(report,ensure_ascii=False))
if __name__=="__main__":main()
