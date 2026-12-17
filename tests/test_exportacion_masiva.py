import csv,datetime as dt,pathlib,tempfile,sys,json,subprocess
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from motor.importacion_masiva import importar
from motor.exportar_masivo import exportar
with tempfile.TemporaryDirectory() as t:
    d=pathlib.Path(t);m=d/"m.csv";v=d/"v.csv";o=d/"db.sqlite";dest=d/"web"
    m.write_text("serie_id,serie_titulo,indice_tiempo_frecuencia,serie_unidades,catalogo_id\nabc,Inflación mensual,R/P1M,porcentaje,sspm\ndef,Producto,R/P3M,pesos,sspm\n",encoding="utf-8")
    v.write_text("serie_id,indice_tiempo,valor\nabc,2026-01-01,1.5\nabc,2026-02-01,\ndef,2026-01-01,7\n",encoding="utf-8")
    importar(m,v,o,hoy=dt.date(2026,12,17))
    assert exportar(o,dest)["series"]==2
    subprocess.run(["node",str(ROOT/"tests/test_acceso_masivo.cjs"),str(dest)],check=True)
