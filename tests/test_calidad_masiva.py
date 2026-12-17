import datetime as dt, pathlib, sys, sqlite3, json, tempfile
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from motor.calidad_masiva import profile,auditar,unidad_norm
assert unidad_norm("%")!=unidad_norm("$")
from motor.importacion_masiva import importar
from motor.exportar_masivo import exportar
today=dt.date(2026,12,17)
p=profile([("2026-01-01",1),("2026-03-01",None),("2026-04-01",3)],"R/P1M",today)
assert p["faltantes_pct"]==50 and p["vigencia"]=="historica" and p["nulos_explicitos"]==1,p
p=profile([("2026-12-11",1),("2026-12-14",2)],"R/P1D",today)
assert p["faltantes_pct"] is None and p["huecos_calendario_pct"]==50 and p["vigencia"]=="reciente",p
assert not profile([("2026-02-01",1)],"R/P3M",today)["calendario_valido"]
p=profile([(f"2025-{m:02d}-01",float(m)) for m in range(1,13)]+[("2026-01-01",500)],"R/P1M",today)
assert p["saltos_atipicos"]==1,p
with tempfile.TemporaryDirectory() as t:
 d=pathlib.Path(t);m=d/"m.csv";v=d/"v.csv";o=d/"db.sqlite";dest=d/"web"
 m.write_text("serie_id,serie_titulo,indice_tiempo_frecuencia,serie_unidades,catalogo_id\na,Producción,R/P1M,pesos,sspm\nb,Produccion,R/P1M,pesos,sspm\nc,Otra,R/P1M,toneladas,sspm\n",encoding="utf-8")
 v.write_text("serie_id,indice_tiempo,valor\n"+"".join(f"{k},2026-0{i}-01,{i}\n" for k in "abc" for i in range(1,4)),encoding="utf-8")
 importar(m,v,o,hoy=today);manifest=exportar(o,dest);cat=json.loads((dest/"catalogo.json").read_text());res=json.loads((dest/"calidad.json").read_text())
 assert len(cat)==3 and res["auditadas"]==3 and res["grupos_coincidencia_valores"]==1 and res["grupos_coincidencia_titulo"]==1,res
 assert cat[0]["calidad"]["coincidencia_valores"]["cantidad"]==2 and "coincidencia_valores" not in cat[2]["calidad"]
 assert "calidad.json" in manifest["archivos"]
 assert res["catalogos"]["sspm"]["total"]==3 and res["fuentes_primarias"]["sin_fuente_declarada"]==3
print("Perfil estadístico: calendario, faltantes, vigencia, saltos, coincidencias, conservación e integridad OK")
