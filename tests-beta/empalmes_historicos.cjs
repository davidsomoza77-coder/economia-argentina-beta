// Controles independientes sobre todo el inventario y pruebas de suspensión.
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {reglas,validarTramo,desfase}=require("../tools-beta/empalmes_historicos.cjs");
const {revisarEmpalmes}=require("../acceso_masivo.js");
const {eligible}=require("../tools-beta/armonizar.cjs");
const leer=f=>JSON.parse(fs.readFileSync(f));
const origen=new Map([["2020-01-01",1],["2020-02-01",2],["2020-03-01",3],["2020-04-01",4]]);
const difs=[["2022-01-01",3,1],["2022-02-01",4,2],["2022-03-01",5,3],["2022-04-01",6,4]];
assert.equal(desfase(difs,origen,1).periodos,-24);
assert.equal(desfase([difs[0],difs[2],difs[3]],origen,1),null);
assert.equal(desfase(difs.slice(1,3),origen,1),null);
assert.equal(desfase(difs,origen,3),null);

function verificar(sitio,motor){
 const r=leer(path.join(sitio,"armonizacion.json")),conf=leer(path.join(motor,"catalogo_series.json")).series;
 const vista=opts=>revisarEmpalmes(r,opts).items;
 const pares=vista({grupo:"ambos"}),unidos=vista({grupo:"unidos"}),separados=vista({});
 assert.equal(pares.length,unidos.length+separados.length);
 assert.equal(unidos.length,Object.keys(r.canonicas).length);
 assert.equal(separados.length,r.candidatos_revision.length);
 assert.equal(pares.length,r.dictamenes.unidos+r.dictamenes.separados);
 assert.equal(new Set(pares.map(p=>p.clave)).size,pares.length);
 for(const grupo of Object.keys(r.dictamenes.familias)){
  const f=r.dictamenes.familias[grupo];
  assert.equal(vista({familia:grupo,grupo:"ambos"}).length,f.unidos+f.separados);
 }
 let diferencias=0,controles=0,aportes=0;
 const raw={window:{}};
 for(const file of ["data.js","datos_meta.js"])require("node:vm").runInNewContext(fs.readFileSync(path.join(sitio,file),"utf8"),raw);
 for(const p of pares){
  const d=p.dictamen,e=p.estadisticas,k=p.clave,c=conf[k],aceptado=p.estado==="piloto_habilitado";
  assert.ok(d.familia&&d.criterio&&d.motivo&&d.accion);
  assert.equal(d.decision,aceptado?"unir":"separar");
  if(e.diferencias){
   assert.ok(!aceptado&&d.patron&&d.tramos.length);
   assert.equal(d.tramos.reduce((n,t)=>n+t.n,0),e.diferencias);
   assert.equal(d.tramos[0].desde,e.primera_diferencia);
   assert.equal(d.tramos.at(-1).hasta,e.ultima_diferencia);
   assert.equal(d.maximo.fecha,e.fecha_max_rel);
   const {original:a,masivo:b}=d.maximo;
   assert.equal(Math.abs(a-b)/Math.max(1,Math.abs(a),Math.abs(b)),e.max_rel);
   diferencias+=e.diferencias;
  }
  if(d.bloque===3)assert.ok(d.referencias.length);
  if(!reglas[k]||!aceptado)continue;
  const q=reglas[k],z=r.canonicas[p.id],rawSerie=raw.window.ECO_DATA[k],meta=raw.window.ECO_META.series[k];
  assert.equal(z.meta.titulo,q.canonico);assert.equal(z.meta.inicio,q.inicio);
  assert.equal(p.extension.anteriores,q.n);assert.equal(p.extension.permitida,false);
  assert.equal(p.extension.posteriores,0);assert.equal(e.diferencias,0);
  assert.equal(d.huella_previa,q.huella);assert.deepEqual(d.fallos,[]);
  assert.ok(d.pruebas.length>=4&&d.pruebas.every(x=>x.pasa&&Math.abs(x.publicado-x.calculado)<=x.margen));
  const id=p.id,bloque=require("node:crypto").createHash("sha256").update(id).digest("hex").slice(0,2);
  const bulk=leer(path.join(sitio,"series-masivas","bloques",bloque+".json"))[id];
  const old=z.observaciones.slice(q.n);
  assert.deepEqual(old.map(x=>x[1]),Array.from(rawSerie.v).slice(0,old.length));
  const evidencia=p.evidencia;
  const m={id,titulo:evidencia.titulo_masivo,descripcion:evidencia.descripcion_masiva,distribucion_titulo:evidencia.distribucion_masiva,
   fuente:p.fuente,frecuencia:p.frecuencia_masiva,unidad:p.unidad_masiva,calidad:{calendario_valido:true}};
  const permite=(x=m,stats=e)=>eligible(q,c,x,{escala:p.escala},stats);
  assert.ok(permite());assert.ok(!permite({...m,fuente:"otra"}));assert.ok(!permite({...m,descripcion:"otro concepto"}));
  assert.ok(!permite(m,{...e,max_rel:1.00001e-6}));assert.ok(!permite(m,{...e,comunes:q.min-1}));
  function prueba(datos=bulk,original=old,cfg=c,origen=meta,parcial=null){
   return validarTramo(k,cfg,origen,original,datos,parcial).fallos.length;
  }
  const alterada=structuredClone(bulk);alterada[0][1]+=1e-9;
  assert.equal(prueba(),0);assert.ok(prueba(alterada));assert.ok(prueba(bulk.slice(1)));
  assert.ok(prueba(bulk,old.slice(1)));assert.ok(prueba(bulk,old,{...c,tipo:"otro"}));
  assert.ok(prueba(bulk,old,c,{origen:[]}));assert.ok(prueba(bulk,old,c,meta,"2016-01"));
  const sinReferencia=structuredClone(old);
  sinReferencia.find(t=>t[0]===(k==="ipp"?"2025-12-01":"2024-12-01"))[1]*=1.01;
  assert.ok(prueba(bulk,sinReferencia));
  controles+=d.pruebas.length;aportes+=q.n;
 }
 assert.equal(diferencias,r.dictamenes.discrepancias);
 assert.equal(vista({patron:"desfase"}).length,r.dictamenes.patrones.desfase||0);
 console.log("CONTROL_HISTORIA",JSON.stringify({pares:pares.length,unidos:unidos.length,separados:separados.length,diferencias,controles,aportes}));
}
if(process.argv[2])verificar(process.argv[2],process.argv[3]);
