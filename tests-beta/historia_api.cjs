"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),path=require("node:path"),crypto=require("node:crypto");
const {archivos,construir}=require("../tools-beta/historia_api.cjs");
const {crear,revisarEmpalmes}=require("../acceso_masivo.js"),N=require("../motor_nativo.js"),C=require("../comparador_frecuencias.js");
const sha=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
async function validar(root,motor){
 global.window=global;global.ECO_NATIVO=N;
 for(const f of ["data","datos_meta","catalogo","manifiesto_datos","estado_publico"])require(path.resolve(root,f+".js"));
 const c=JSON.parse(fs.readFileSync(path.join(motor,"catalogo_series.json"))).series;
 const api=crear(undefined,async url=>new Response(fs.readFileSync(path.join(root,url.split("?")[0]))));
 const r=await api.armonizacion(),seleccion=revisarEmpalmes(r,{patron:"directa"}).items;
 const lista=await api.buscarUniversal("",{origen:"historia",limit:200}),normal=await api.buscarUniversal("");
 assert.equal(lista.universo,normal.universo);assert.equal(lista.total,seleccion.length);
 assert.equal(lista.total,r.balance_api.verificadas);assert.equal(lista.total,Object.keys(r.historia_api).length);
 assert.equal(Object.values(lista.origenes).reduce((a,b)=>a+b,0),normal.universo);
 const {manifiesto,series}=archivos(),disponibles=new Map();
 let n=0,nulos=0,solapados=0;
 for(const p of seleccion){
  const k=p.clave,h=p.dictamen.historia_api,v=manifiesto.pares[k],valores=series[k];
  const s=await api.serieUniversal("historia:"+k),original=await api.serieUniversal("original:"+k);
  disponibles.set(k,s);
  const idx=s.observaciones.length-original.observaciones.length;
  assert.equal(p.dictamen.decision,"separar");assert.ok(!r.canonicas[p.id]);
  assert.ok(lista.items.some(x=>x.id===s.meta.id&&x.n===s.meta.n&&x.inicio===s.meta.inicio));
  assert.ok(idx>0);assert.equal(h.anteriores+h.nulos,idx);
  assert.deepEqual(s.observaciones.slice(idx),original.observaciones);
  assert.deepEqual(s.procedencia.slice(idx),original.procedencia);
  assert.equal(s.meta.vintage.length,64);assert.notEqual(s.meta.vintage,original.meta.vintage);
  assert.equal(s.meta.n,original.meta.n+h.anteriores);
  assert.equal(sha(s.observaciones.slice(0,idx)),h.previas_sha256);
  const [y,m]=v.desde.split("-").map(Number),paso=c[k].f==="T"?3:1,filas=[];
  for(let i=0;i<valores.length;i++){
   const d=new Date(Date.UTC(y,m-1+i*paso,1)).toISOString().slice(0,10),x=valores[i];
   filas.push([d,x]);const [fecha,a]=s.observaciones[i];
   assert.equal(fecha,d);assert.deepEqual(s.procedencia[i],[d,"datosgob:"+p.id]);
   if(i<idx){assert.equal(a,x);if(a===null)nulos++;else n++}
   else if(x===null)assert.equal(a,null);
   else{assert.ok(Number.isFinite(a));assert.ok(Math.abs(x-a)<=1e-6*Math.max(1,Math.abs(x),Math.abs(a)));solapados++}
  }
  assert.equal(sha(filas),h.serie_sha256);
  const m0=global.ECO_META.series[k],old=original.observaciones;
  const probe=(par=p,cfg=c[k],meta=m0,rows=old,datos=valores)=>construir(par,cfg,meta,rows,v,datos);
  assert.ok(probe().prefijo);
  assert.ok(probe({...p,escala:100}).motivo);assert.ok(probe(p,{...c[k],unidad_fuente:"otra"}).motivo);
  assert.ok(probe(p,c[k],{...m0,origen:[]}).motivo);
  const revisado=structuredClone(old);revisado[0][1]*=1.01;
  if(old[0][1]===0)revisado[0][1]=1;
  assert.ok(probe(p,c[k],m0,revisado).motivo);
  assert.ok(probe(p,c[k],m0,old.slice(1)).motivo);
  // Simular un cierre posterior en una copia. La historia nunca aporta una cola.
  const date=new Date(old.at(-1)[0]);date.setUTCMonth(date.getUTCMonth()+paso);
  const mes=date.toISOString().slice(0,10),nuevo=old.concat([[mes,old.at(-1)[1]]]);
  date.setUTCMonth(date.getUTCMonth()+paso-1);
  const actualizado={...m0,origen:[{...m0.origen[0],hasta:date.toISOString().slice(0,7)}]};
  assert.deepEqual(probe(p,c[k],actualizado,nuevo).prefijo,r.historia_api[k].prefijo);
  assert.ok(probe(p,c[k],m0,nuevo).motivo);
  assert.ok(probe(p,c[k],actualizado,nuevo.concat([nuevo.at(-1)])).motivo);
  assert.ok(probe(p,c[k],{...m0,imputados:{"2000-04":true}}).motivo);
  const tamper=[...valores];tamper[0]+=1;
  assert.throws(()=>probe(p,c[k],m0,old,tamper),/Huella/);
  const parcial={...p,evidencia:{...p.evidencia,periodo_parcial:v.hasta.slice(0,7)}};
  assert.ok(probe(parcial).motivo);
 }
 assert.equal(n,r.balance_api.anteriores);assert.equal(nulos,r.balance_api.faltantes);assert.equal(solapados,r.balance_api.comunes);
 for(const k of ["depu","issp_agua","recaud_pais","hmin","tpm","pibr","pibn","inexistente"])await assert.rejects(()=>api.serieUniversal("historia:"+k),/certificación/);
 if(disponibles.has("expo")&&disponibles.has("impo")){
  const cols=["expo","impo"].map(k=>({origen:disponibles.get(k),regla:"suma"}));
  const {informe}=C.comparar(cols,{frecuencia:"R/P1Y",tr:"niv"});
  const muestra=N.muestra(cols.map(x=>({serie:x.origen,transformacion:"niv"})));
  assert.equal(muestra.fechas[0],cols[0].origen.meta.inicio);
  assert.deepEqual(muestra.filas[0],cols.map(z=>z.origen.observaciones[0][1]));
  for(const [i,col] of cols.entries()){
   assert.ok(informe.series[i].armonizacion.historia_api);
   const suma=col.origen.observaciones.slice(0,12).reduce((a,b)=>a+b[1],0);
   assert.ok(Math.abs(informe.series[i].valores[0]-suma)<1e-7);
  }
 }
 if(r.original===manifiesto.original&&r.masivo===manifiesto.masivo){
  assert.equal(r.balance_api.contrastes,166);
  assert.equal(lista.total,114);assert.equal(n,15996);assert.equal(nulos,48);assert.equal(solapados,13431);
  assert.equal(r.balance_api.suspendidas.length,0);
 }
 console.log("HISTORIA_API_COMPROBADA",JSON.stringify({series:lista.total,n,nulos,solapados,universo:normal.universo}));
}
validar(process.argv[2],process.argv[3]).catch(e=>{console.error(e);process.exitCode=1});
