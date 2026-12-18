// Genera un corte de revisión a partir del artefacto de certificación.
// No se invoca en el despliegue y nunca escribe en el catálogo de datos.
"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict");
const {identidad,firma,fecha,url,construir}=require("./historia_api.cjs");
const {legacyRows,nativeRows}=require("./armonizar.cjs"),{validar,medir}=require("./contrastar_historia.cjs");
const grupos=require("./historia/seleccion.json");
function generar(evidencia,motor,destino){
 const leer=f=>JSON.parse(fs.readFileSync(f));
 const api=leer(path.join(evidencia,"historia-api.json")),audit=leer(path.join(evidencia,"armonizacion.json"));
 assert.equal(api.original,audit.original);assert.equal(api.masivo,audit.masivo);
 const ctx={window:{}};
 for(const f of ["manifiesto_datos.js","data.js","datos_meta.js"])vm.runInNewContext(fs.readFileSync(path.join(motor,f),"utf8"),ctx);
 assert.equal(ctx.window.ECO_MANIF.id,api.original);
 const conf=leer(path.join(motor,"catalogo_series.json")).series;
 const salida={original:api.original,masivo:api.masivo,grupos:{},pares:{}},series={};
 const lista=new Set(Object.values(grupos).flat());
 for(const par of audit.detalle){
  const k=par.clave,x=api.resultados[k];if(!x)continue;
  const j=x.respuesta,c=conf[k],meta=ctx.window.ECO_META.series[k],{rows}=validar(j,par);
  const bloque=require("node:crypto").createHash("sha256").update(par.id).digest("hex").slice(0,2);
  const mass=leer(path.join(motor,"series-masivas","bloques",bloque+".json"))[par.id];
  const bulk=nativeRows(mass,c.f,par.escala);
  const old=legacyRows(ctx.window.ECO_DATA[k]).filter(([d])=>d.slice(0,7)!==par.evidencia.periodo_parcial);
  const m=medir(par,old,bulk,j);
  assert.equal(x.url,url(par.id));assert.equal(x.id,par.id);
  for(const [key,value] of Object.entries(m))assert.deepEqual(x[key],value);
  const v=salida.pares[k]={id:x.id,fecha:x.fecha,sha256:x.sha256,identidad:identidad(par,c),ventanas:firma([old,bulk]),
   desde:m.desde,hasta:m.hasta,previas:m.previas,compartidas_a:m.compartidas_a,distintas_a:m.distintas_a,original:m.original,
   distintas_o:m.distintas_o,masiva:m.masiva,distintas_m:m.distintas_m,cubre_original:m.cubre_original,misma_unidad:m.misma_unidad};
  if(!lista.has(k))continue;
  const {dataset,distribution,field}=j.meta[1];
  assert.equal(dataset.source,par.fuente);assert.equal(distribution.title,par.evidencia.distribucion_masiva);
  assert.equal(field.description,par.evidencia.descripcion_masiva);assert.equal(field.units,par.unidad_masiva);
  assert.ok(rows.every(([d],i)=>d===fecha(m.desde,i,c.f)));
  assert.equal(j.meta[0].start_date,m.desde);
  assert.equal(m.hasta,old.at(-1)[0]);
  assert.equal(par.escala,1);assert.equal(m.distintas_o,0);assert.equal(m.cubre_original,true);
  v.serie=firma(rows);v.prefijo=m.previas_sha256;
  series[k]=rows.map(x=>x[1]);
  assert.ok(construir(par,c,meta,old,v,series[k]).evidencia,k);
 }
 assert.equal(Object.keys(series).length,lista.size);
 assert.equal(Object.keys(salida.pares).length,Object.keys(api.resultados).length);
 fs.mkdirSync(destino,{recursive:true});
 const guardar=(k,o)=>fs.writeFileSync(path.join(destino,k+".json"),JSON.stringify(o)+"\n");
 for(const [g,claves] of Object.entries(grupos)){
  const datos=Object.fromEntries(claves.map(k=>[k,series[k]]));
  guardar(g,datos);salida.grupos[g]=firma(datos);
 }
 guardar("relectura",salida);
 console.log("Corte para revisión",Object.keys(salida.pares).length,"pares",lista.size,"historias de canal directo");
}
if(require.main===module)generar(...process.argv.slice(2));
