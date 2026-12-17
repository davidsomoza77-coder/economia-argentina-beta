import csv,datetime as dt,pathlib,sqlite3,tempfile,time,sys
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from motor.importacion_masiva import importar
with tempfile.TemporaryDirectory() as tmp:
    d=pathlib.Path(tmp);m=d/"m.csv";v=d/"v.csv";o=d/"db.sqlite";t=time.monotonic()
    with m.open("w",newline="") as f:
        w=csv.writer(f);w.writerow(["serie_id","serie_titulo","indice_tiempo_frecuencia","serie_unidades","catalogo_id"])
        for i in range(20000):w.writerow([f"s{i}",f"Serie {i}","R/P1M","pesos","prueba"])
    with v.open("w",newline="") as f:
        w=csv.writer(f);w.writerow(["serie_id","indice_tiempo","valor"])
        for i in range(20000):
            for mes in range(1,13):w.writerow([f"s{i}",f"2025-{mes:02d}-01",i+mes])
        w.writerow(["s0","2025-01-01",999]);w.writerow(["s1","2025-01-01",2]);w.writerow(["s2","2099-01-01",3]);w.writerow(["desconocida","2025-01-01",4])
    r=importar(m,v,o,hoy=dt.date(2026,12,17))
    assert r["series_catalogadas"]==20000 and r["observaciones_almacenadas"]==240000
    assert r["estados"]=={"importada":19998,"revision":2} and r["duplicados"]==2,r
    assert r["incidencias"]=={"duplicado contradictorio":1,"fecha futura":1,"sin metadatos":1},r
    with sqlite3.connect(o) as db:
        assert db.execute("SELECT valor FROM observacion WHERE id='s19999' AND fecha='2025-12-01'").fetchone()[0]==20011
    print("20.000 series, 240.000 observaciones sintéticas; conflictos detectados; segundos",round(time.monotonic()-t,2))
