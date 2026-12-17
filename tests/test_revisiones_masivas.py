import pathlib,sys,tempfile,json,datetime as dt
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from motor.importacion_masiva import importar
from motor.exportar_masivo import exportar
from motor.comparar_masivo import compare,attach
with tempfile.TemporaryDirectory() as t:
    p=pathlib.Path(t);m=p/"m.csv";v=p/"v.csv";d=p/"db.sqlite";old=p/"old";new=p/"new"
    header="serie_id,serie_titulo,indice_tiempo_frecuencia,serie_unidades,catalogo_id\n"
    vh="serie_id,indice_tiempo,valor\n"
    m.write_text(header+"a,A,R/P1M,pesos,sspm\nb,B,R/P1M,pesos,sspm\n")
    v.write_text(vh+"a,2025-01-01,10\na,2025-02-01,20\na,2025-04-01,40\na,2025-05-01,50\nb,2025-01-01,1\n")
    importar(m,v,d,hoy=dt.date(2026,12,17));exportar(d,old)
    m.write_text(header+"a,A,R/P1M,millones de pesos,sspm\nc,C,R/P1M,pesos,sspm\n")
    v.write_text(vh+"a,2025-01-01,11\na,2025-03-01,30\na,2025-04-01,40\na,2025-05-01,50\na,2025-06-01,60\nc,2025-01-01,2\n")
    importar(m,v,d,hoy=dt.date(2026,12,17));exportar(d,new)
    r=compare(old,new);assert r["series_nuevas"]==["c"] and r["series_ausentes"]==["b"],r
    assert r["conteos"]=={"valores_revisados":1,"observaciones_retiradas":1,"rellenos_historicos":1,"nuevos_periodos":1,"cambios_metadatos":1},r
    r,ma=attach(old,new);assert "revisiones.json" in ma["archivos"] and r["detalle"][0]["id"]=="a"
print("Revisiones de vintage: nuevos períodos, revisiones históricas, faltantes, metadatos y altas/bajas OK")
