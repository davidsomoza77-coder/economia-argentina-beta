"""Etapa 00: evidencia reproducible, sin modificar datos ni desplegar."""
import pathlib,json,re,hashlib,sys,urllib.request
root=pathlib.Path(sys.argv[1])
audit=pathlib.Path(sys.argv[2])
out=pathlib.Path(sys.argv[3]);out.mkdir(parents=True,exist_ok=True)
def js(p,var):
 s=p.read_text(encoding="utf-8");return json.loads(re.search(r"window\."+var+r"\s*=\s*(\{[\s\S]*\});?\s*$",s).group(1))
meta=js(root/"datos_meta.js","ECO_META")
new=js(audit/"datos_meta.js","ECO_META")
cat=js(root/"catalogo.js","ECO_CAT")["series"]
rows=[]
for k,x in meta["series"].items():
 y=new["series"].get(k,{})
 rows.append({"id":k,"nombre":cat.get(k,{}).get("nombre",k),"antes":x.get("ultimo_periodo"),"despues":y.get("ultimo_periodo"),"periodo_avanza":str(y.get("ultimo_periodo") or "")>str(x.get("ultimo_periodo") or ""),"parcial_antes":x.get("parcial"),"parcial_despues":y.get("parcial"),"incorporado_antes":x.get("incorporado"),"incorporado_despues":y.get("incorporado")})
assert len(rows)==510 and set(meta["series"])==set(new["series"])
native={k for k,v in cat.items() if v.get("nativa_diaria")}
actual={p.stem for p in (root/"nativas").glob("*.js")}
manifest=js(root/"manifiesto_datos.js","ECO_MANIF")
report={"manifest":manifest["id"],"series":len(rows),"avances_periodo":sum(x["periodo_avanza"] for x in rows),"parciales_distintos":sum(x["parcial_antes"]!=x["parcial_despues"] for x in rows),"nativas_declaradas":len(native),"archivos_nativos":len(actual),"nativas_sin_archivo":sorted(native-actual),"archivos_sin_declarar":sorted(actual-native),"auditoria_release":new.get("release")}
(out/"contraste-auditoria.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(out/"inventario.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
print("INVENTARIO "+json.dumps(report,ensure_ascii=False))
print("AVANCES "+json.dumps([x for x in rows if x["periodo_avanza"]],ensure_ascii=False))
# No confundir divergencia con fallo de integridad local: el sitio puede haber cambiado por otro despliegue.
url="https://davidsomoza77-coder.github.io/economia-argentina-beta/"
public={}
for p in ["manifiesto_datos.js","datos_meta.js","data.js","app5.js","riesgo_diario.js","nativas/embi.js"]:
 try:
  with urllib.request.urlopen(urllib.request.Request(url+p+"?baseline=20261217",headers={"Cache-Control":"no-cache","User-Agent":"ECONOMIA-Argentina-Beta/1.0"}),timeout=30) as res:
   b=res.read(); h=hashlib.sha256(b).hexdigest()
   public[p]={"http":res.status,"sha256":h,"coincide":h==hashlib.sha256((root/p).read_bytes()).hexdigest()}
   if p=="manifiesto_datos.js":public[p]["id"]=json.loads(re.search(rb"window\.ECO_MANIF\s*=\s*(\{[\s\S]*\});?\s*$",b).group(1))["id"]
 except Exception as e:public[p]={"error":str(e),"coincide":False}
(out/"url-publica.json").write_text(json.dumps(public,indent=2))
print("PUBLICO "+json.dumps(public))
if not all(x["coincide"] for x in public.values()):raise SystemExit("URL pública no coincide con el par fijado")
