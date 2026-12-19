"use strict";
const path=require("node:path"),assert=require("node:assert/strict"),fs=require("node:fs");
const {verificar,ipc,trimestral}=require("../tools-beta/equivalencias.cjs");
const {crear}=require("../acceso_masivo.js"),C=require("../comparador_frecuencias.js");
const ref=require("../tools-beta/cotejo_ipc.json"),N=require("../motor_nativo.js");
const sitio=path.resolve(process.argv[2]);
global.window=global;global.ECO_NATIVO=N;
for(const f of ["estado_publico","manifiesto_datos","catalogo","data","datos_meta","eph_series"])require(path.join(sitio,f+".js"));
const get=async url=>new Response(fs.readFileSync(path.join(sitio,url.split("?")[0])));
const verified=file=>JSON.parse(fs.readFileSync(path.join(sitio,"series-masivas",file)));
async function test(){
 const api=crear(undefined,get),report=await api.armonizacion(),e=report.equivalencias,r=e.resumen;
 const catalog=verified("catalogo.json"),cat=new Map(catalog.map(m=>[m.id,m]));
 assert.deepEqual(e,verificar({verified,report,catalog}));
 assert.equal(e.masivo,report.masivo);
 const z=e.ipc,[a,b]=z.ids;
 for(const x of e.grupos){
  assert.ok(x.ids.length>1&&x.ids.every(id=>e.nombres[id]));
  if(x.estado==="equivalente")assert.ok(x.exactos&&x.ids.includes(a)&&x.ids.includes(b));
  if(x.estado==="separado")assert.ok(x.ids.every(id=>e.fiscales[id]));
 }
 assert.equal(r.equivalentes+r.separados+r.revisar,r.grupos);
 assert.equal(z.filas.filter(x=>x.indec!==null).length,39);
 assert.equal(trimestral(new Map([["2026-10-01",1],["2026-11-01",2]]),"2026-10-01"),null);
 const read=m=>verified("bloques/"+m.bloque+".json")[m.id];
 if(e.masivo==="1137acab070b7813eb126b65170407a130d3c58b920820b105db9fae8b9c66e3"){
  assert.deepEqual(r,{grupos:399,integrantes:994,equivalentes:1,separados:50,revisar:348,aif:1095,cotejadas:1095,observaciones:8770,titulos:122,unidades:1095});
  assert.equal(z.diferencias.length,5);
  assert.equal(z.comunes,41);assert.ok(z.verificada&&z.equivalente);
  const corte=structuredClone(ref);corte.divisiones.meses.pop();
  corte.divisiones.meses=corte.divisiones.meses.filter(x=>x[0]!=="2025-07-01");
  assert.equal(ipc(corte,cat,read,report.vigencia).id,null);
  const rotos=m=>{const v=read(m);if(m.id===b)v[4][1]+=1;return v};
  assert.equal(ipc(ref,cat,rotos,report.vigencia).id,null);
  const meta=new Map(cat);meta.set(a,{...meta.get(a),unidad:"otra unidad"});
  assert.equal(ipc(ref,meta,read,report.vigencia).equivalente,false);
  for(const next of [{sin_revalidar:true},{extra:[["2026-07-01",9]]},{extra:[["2026-10-01",12292.9075]]}]){
   const via={control:"ampliable",comunes:41,extra:[["2026-07-01",12292.9075]],hasta:"2026-07-01",...next};
   assert.equal(ipc(ref,cat,read,{series:{[b]:{api:via}}}).id,b);
  }
  const dos=await Promise.all(["439.1_AHORRORRO_DEVE_0_6_15","439.1_REC_CORR_TORR_DEVE_0_23_32"].map(id=>api.serieUniversal(id)));
  const cmp=C.comparar(dos.map(origen=>({origen})),{frecuencia:"R/P1Y"});
  assert.ok(C.csv(cmp.informe).includes("Unidad en revisión"));
  assert.match(cmp.informe.advertencias.join(" "),/1961–1976/);
  assert.equal(cmp.informe.comunes.length,16);
  const sample=N.muestra(dos.map(serie=>({serie,transformacion:"niv"})));
  assert.ok(sample.variables.every(c=>c.cotejo.conflicto));
  for(const id of [a,b]){
   assert.ok((await api.buscarUniversal(id)).items.some(i=>i.id===id&&i.cotejo.compartida));
   assert.deepEqual((await api.serieUniversal(id)).observaciones,read(cat.get(id)));
  }
 }
 if(z.id){
  const serie=await api.serieUniversal(z.id);
  assert.ok(serie.meta.cotejo.preferida);
  assert.equal(serie.meta.fin,z.fin);
  assert.ok(serie.observaciones.every(([d,v],i)=>z.filas[i].d===d&&Math.abs(z.filas[i].valor-v)<1e-9));
 }
 console.log("COTEJO_OK",JSON.stringify(r),z.id,z.fin);
}
test().catch(e=>{console.error(e);process.exitCode=1});
