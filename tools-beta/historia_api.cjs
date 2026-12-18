// Versión opcional de la serie original. Ningún valor proviene del archivo masivo.
"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const firma=v=>crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex");
const url=id=>"https://apis.datos.gob.ar/series/api/series/?ids="+id+"&limit=1000&start=0&format=json&metadata=simple";
const dir=path.join(__dirname,"historia"),seleccion=require("./historia/seleccion.json");
const ids=new Map();
for(const [grupo,claves] of Object.entries(seleccion)){
 if(!/^[a-z]+$/.test(grupo))throw Error("Grupo desconocido");
 for(const k of claves){
  if(ids.has(k))throw Error("Historia duplicada "+k);
  ids.set(k,grupo);
 }
}
function identidad(p,c){
 return firma([p.clave,p.id,p.nombre,p.unidad_original,p.frecuencia_original,p.escala,p.unidad_masiva,p.frecuencia_masiva,p.fuente,
  p.evidencia.titulo_masivo,p.evidencia.descripcion_masiva,p.evidencia.distribucion_masiva,c.tipo,c.fuentes,c.rango,c.unidad_fuente,c.fuente_texto]);
}
function fecha(desde,i,f){
 const x=new Date(desde);x.setUTCMonth(x.getUTCMonth()+i*(f==="T"?3:1));return x.toISOString().slice(0,10);
}
const igual=(v,w)=>v===null||w===null?v===w:Number.isFinite(v)&&Number.isFinite(w)&&Math.abs(v-w)/Math.max(1,Math.abs(v),Math.abs(w))<=1e-6;
function construir(p,c,meta,old,registro,valores){
 const v=registro;
 if(!v||!ids.has(p.clave))return {motivo:"sin autorización"};
 if(v.id!==p.id||v.identidad!==identidad(p,c)||!p.evidencia.calendario_valido||p.escala!==1||
    c.fuentes.length!==1||c.fuentes[0].id!==v.id||c.fuentes[0].fuente!=="datosgob"||
    c.unidad_fuente!==p.unidad_masiva||c.f!==p.frecuencia_original||
    (c.f==="M"?"R/P1M":"R/P3M")!==p.frecuencia_masiva)return {motivo:"identidad, unidad o frecuencia"};
 if(!Array.isArray(valores)||!valores.length||!Array.isArray(c.rango))throw Error("Archivo de historia incompleto "+p.clave);
 const filas=valores.map((x,i)=>[fecha(v.desde,i,c.f),x]);
 if(firma(filas)!==v.serie||filas.at(-1)[0]!==v.hasta||!/^([a-f0-9]{64})$/.test(v.sha256))throw Error("Huella de API inválida "+p.clave);
 if(valores.some(x=>x!==null&&(!Number.isFinite(x)||x<c.rango[0]||x>c.rango[1])))return {motivo:"valores fuera del rango"};
 const cierre=d=>c.f==="T"?d.slice(0,5)+String(Number(d.slice(5,7))+2).padStart(2,"0"):d.slice(0,7);
 const canales=meta?.origen;
 if(!old.length||(meta?.imputados&&Object.keys(meta.imputados).length)||canales?.length!==1||
  canales[0].fuente!=="datosgob:"+p.id||canales[0].desde!==cierre(old[0][0])||canales[0].hasta<cierre(old.at(-1)[0]))
  return {motivo:"procedencia incompleta o cambiada"};
 if(p.evidencia.periodo_parcial&&p.evidencia.periodo_parcial<=v.hasta.slice(0,7))return {motivo:"período parcial en el tramo auditado"};
 if(old.some(([d,v],i)=>d!==fecha(old[0][0],i,c.f)||(v!==null&&!Number.isFinite(v))))return {motivo:"calendario original discontinuo"};
 const inicio=filas.findIndex(([d])=>d===old[0][0]);
 if(inicio<=0||old.at(-1)[0]<v.hasta)return {motivo:"cobertura insuficiente"};
 let comunes=0,max_rel=0;
 for(let i=inicio;i<filas.length;i++){
  const [d,x]=filas[i],par=old[i-inicio];
  if(!par||par[0]!==d||!igual(x,par[1]))return {motivo:"revisión de datos o calendario en "+d};
  if(x!==null){comunes++;max_rel=Math.max(max_rel,Math.abs(x-par[1])/Math.max(1,Math.abs(x),Math.abs(par[1])))}
 }
 const prefijo=filas.slice(0,inicio),n=prefijo.filter(x=>x[1]!==null).length;
 if(n!==v.previas||comunes!==v.original||comunes<(c.f==="T"?40:96)||!n||prefijo.at(-1)[1]==null||old[0][1]==null||
    v.distintas_o!==0||v.cubre_original!==true||v.misma_unidad!==true||firma(prefijo)!==v.prefijo)
  return {motivo:"cambió la ventana de certificación"};
 const evidencia={id:v.id,url:url(v.id),fecha:v.fecha,sha256:v.sha256,serie_sha256:v.serie,previas_sha256:v.prefijo,
  desde:v.desde,hasta:prefijo.at(-1)[0],inicio_comun:old[0][0],fin_comun:v.hasta,comunes,max_rel,
  anteriores:n,nulos:prefijo.length-n,fuente:p.fuente};
 return {evidencia,prefijo};
}
let respaldo;
function archivos(){
 if(respaldo)return respaldo;
 const manifiesto=require("./historia/relectura.json"),series={};
 for(const [g,claves] of Object.entries(seleccion)){
  const json=JSON.parse(fs.readFileSync(path.join(dir,g+".json")));
  if(firma(json)!==manifiesto.grupos[g]||Object.keys(json).length!==claves.length)throw Error("Inventario histórico inválido "+g);
  for(const k of claves){
   if(!json[k]||!manifiesto.pares[k])throw Error("Serie histórica ausente "+k);
   series[k]=json[k];
  }
 }
 return respaldo={manifiesto,series};
}
function analizar(p,c,meta,old,bulk){
 const {manifiesto,series}=archivos(),v=manifiesto.pares[p.clave];
 if(!v)return null;
 if(v.id!==p.id||identidad(p,c)!==v.identidad){
  if(ids.has(p.clave))p.dictamen.historia_suspendida="cambió la identidad del indicador";
  return null;
 }
 // La comparación de tres versiones se invalida si cambia cualquiera de las dos locales.
 if(firma([old,bulk])===v.ventanas){
  const {id,fecha,sha256,desde,hasta,previas,distintas_a,compartidas_a,original,distintas_o,masiva,distintas_m,cubre_original}=v;
  p.dictamen.relectura={id,url:url(id),fecha,sha256,desde,hasta,previas,distintas_a,compartidas_a,original,distintas_o,masiva,distintas_m,cubre_original};
 }
 if(!ids.has(p.clave)||p.estado==="piloto_habilitado")return null;
 const z=construir(p,c,meta,old,v,series[p.clave]);
 if(z.motivo){p.dictamen.historia_suspendida=z.motivo;return null}
 p.dictamen.historia_api=z.evidencia;
 return z.prefijo;
}
module.exports={construir,analizar,archivos,identidad,fecha,firma,url};
