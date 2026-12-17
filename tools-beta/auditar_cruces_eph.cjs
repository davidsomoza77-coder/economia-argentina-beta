/* Every selectable series against real EPH benchmarks, mechanical compatibility only. */
"use strict";
const fs=require("node:fs"),fsp=require("node:fs/promises"),path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);fs.mkdirSync(out,{recursive:true});
global.window=global;if(!global.crypto)global.crypto=require("node:crypto").webcrypto;
for(const p of ["data.js","catalogo.js","datos_meta.js","eph_series.js","manifiesto_datos.js","estado_publico.js","core.js","core2.js"])require(path.join(root,p));
global.ECO_ESTRUCTURA=require(path.join(root,"estructura_datos.js"));const N=global.ECO_NATIVO=require(path.join(root,"motor_nativo.js")),E=global.ECO;
const api=require(path.join(root,"acceso_masivo.js")).crear("series-masivas",async u=>{const p=path.resolve(root,String(u).split("?")[0]);if(!p.startsWith(root+path.sep))throw Error("Ruta no permitida");try{return new Response(await fsp.readFile(p),{status:200});}catch(e){if(e.code==="ENOENT")return new Response("",{status:404});throw e;}});
const cat=JSON.parse(fs.readFileSync(path.join(root,"series-masivas/catalogo.json"),"utf8")),harm=JSON.parse(fs.readFileSync(path.join(root,"armonizacion.json"),"utf8")),mf=JSON.parse(fs.readFileSync(path.join(root,"series-masivas/manifiesto.json"),"utf8"));
const finite=Number.isFinite,err=e=>String(e?.message||e).slice(0,400);
const expected=new Map(cat.map(m=>[m.id,{id:m.id,origen:harm.canonicas[m.id]?"armonizada":"masiva",bloque:m.bloque,frecuencia:m.frecuencia}]));
const merged=new Set(Object.values(harm.canonicas).map(x=>x.meta.clave_original));
for(const [k,c] of Object.entries(ECO_CAT.series)){const s=ECO_DATA[k];if(!merged.has(k)&&s?.v?.some(finite)&&["M","T"].includes(c.f)&&s.f===c.f&&c.unidad)expected.set("original:"+k,{id:"original:"+k,origen:"original",frecuencia:c.f==="M"?"R/P1M":"R/P3M"});}
const eph=[];for(const k of Object.keys(N.EPH_INDICADORES))for(const rg of Object.keys(N.EPH_REGIONES))try{const s=N.serieEPH(EPH_SERIES,k,rg,ECO_MANIF.id);eph.push(s);expected.set(s.meta.id,{id:s.meta.id,origen:"eph",frecuencia:s.meta.frecuencia});}catch{}
const refs=eph.filter(s=>["eph:des:total","eph:y_oc:total"].includes(s.meta.id));
assert.equal(refs.length,2);
const count=(o,k)=>o[k]=(o[k]||0)+1;
const summary={version:1,fecha:new Date().toISOString(),datos:ECO_MANIF.id,masivo:mf.id,armonizacion:ECO_ESTADO.armonizacion.sha256,total:0,estados:{},por_frecuencia:{},por_origen:{},deflactacion:{},regla:"Prueba mecánica contra tasa de desempleo e ingreso medio nominal EPH; mensual a trimestral media estricta, EPH a semestre/año media estricta. Diarias: media civil completa o media observada con consentimiento e inferencia omitida. Fases no civiles excluidas de cruces. No representa recomendación de agregación económica ni estimación causal; no se desagregan series."};
const stream=fs.createWriteStream(path.join(out,"cruces_eph.jsonl"),{encoding:"utf8"});
const write=r=>new Promise((resolve,reject)=>stream.write(JSON.stringify(r)+"\n",e=>e?reject(e):resolve()));
function numeric(f){return f.resultado?.b?.every(finite)&&f.resultado?.se?.every(finite)&&finite(f.resultado.r2);}
function pair(s,ref){
 if(s.meta.id===ref.meta.id)return {estado:"misma_serie"};
 let a=s,b=ref;
 if(a.meta.frecuencia==="R/P1D"){const civil=N.convertir(a,"R/P3M","media");a=civil.meta.n>=7?civil:N.convertir(a,"R/P3M","media_observada");}
 if(a.meta.frecuencia==="R/P1M")a=N.convertir(a,"R/P3M","media");
 if(["R/P6M","R/P1Y"].includes(a.meta.frecuencia))b=N.convertir(b,a.meta.frecuencia,"media");
 const exploratory=!!a.meta.conversion?.cobertura_no_verificada;const m=N.muestra([{serie:b,rol:"Y"},{serie:a,rol:"X"}],{exploratorio:exploratory}),n=m.filas.length;
 const base={n,frecuencia:a.meta.frecuencia,desde:m.fechas[0]||null,hasta:m.fechas.at(-1)||null};
 if(n<7)return {...base,estado:"solapamiento_insuficiente"};
 if(m.columnas.some(v=>new Set(v).size<2))return {...base,estado:"constante_en_solapamiento"};
 const failures=[];
 for(const tr of ["niv","dif","vp"]){
  try{const f=N.estimar(E,[b,a],[tr,tr],{se:"hc1",exploratorio:exploratory}),g=N.estimar(E,[a,b],[tr,tr],{se:"hc1",exploratorio:exploratory});if(exploratory?![f,g].every(x=>x.resultado.b.every(finite)&&finite(x.resultado.r2)&&x.riesgo_metodologico?.inferencia==="omitida"):!numeric(f)||!numeric(g))throw Error("Resultado no finito");return {...base,estado:exploratory?"mco_exploratorio_cobertura_diaria":"mco_ambos_roles",transformacion:tr,n_ajuste:f.fechas.length,desde_ajuste:f.fechas[0],hasta_ajuste:f.fechas.at(-1)};}
  catch(e){failures.push({tr,error:err(e)});}
 }
 return {...base,estado:"fallo_numerico_o_especificacion",intentos:failures};
}
async function main(){
 const found=await api.buscarUniversal("",{limit:1});assert.equal(found.universo,expected.size);assert.equal(found.armonizadas,merged.size);
 const items=[...expected.values()].sort((a,b)=>String(a.bloque||"zz").localeCompare(String(b.bloque||"zz"))||a.id.localeCompare(b.id));
 for(const m of items){
  const r={id:m.id,origen:m.origen,frecuencia:m.frecuencia,cruces:{}};
  try{
   const s=await api.serieUniversal(m.id);r.frecuencia=s.meta.frecuencia;const calendar=N.preparar(s);
   if(s.meta.revision_frecuencia)r.estado="frecuencia_en_revision";else if(calendar.fase!==0)r.estado="fase_no_civil_sin_conversion";
   else{for(const b of refs){try{r.cruces[b.meta.id]=pair(s,b);}catch(e){r.cruces[b.meta.id]={estado:"error",error:err(e)};}}
    const a=Object.values(r.cruces);r.estado=a.some(v=>v.estado==="mco_ambos_roles")?"mco_ambos_roles":a.some(v=>v.estado==="mco_exploratorio_cobertura_diaria")?"mco_exploratorio_cobertura_diaria":a.some(v=>v.estado==="fallo_numerico_o_especificacion")?"fallo_numerico_o_especificacion":a.some(v=>v.estado==="error")?"error_cruce":a.some(v=>v.estado==="constante_en_solapamiento")?"constante_en_solapamiento":"solapamiento_insuficiente";}
  }catch(e){r.estado="error_carga_o_calendario";r.error=err(e);}
  summary.total++;count(summary.estados,r.estado);count(summary.por_frecuencia[r.frecuencia]??={},r.estado);count(summary.por_origen[r.origen]??={},r.estado);
  await write(r);if(summary.total%4000===0)console.log("CRUCE_EPH_PROGRESO",summary.total);
 }
 // Check each of the 42 monetary EPH series with the official IPC and the last base quarter.
 const ipcId=Object.values(harm.canonicas).find(z=>z.meta.clave_original==="ipc")?.meta.id||"original:ipc";
 const ipc=await api.serieUniversal(ipcId),base=EPH_SERIES.q.at(-1),def=[];
 for(const s of eph.filter(x=>x.meta.unidad==="ARS corrientes")){
  try{const z=N.deflactarEPH(s,ipc,base);N.preparar(z);const d=base.slice(0,4)+"-"+String(1+3*(Number(base.at(-1))-1)).padStart(2,"0")+"-01",v=z.observaciones.find(x=>x[0]===d)?.[1],orig=s.observaciones.find(x=>x[0]===d)?.[1];assert.ok(finite(v)&&Math.abs(v-orig)<=1e-9*Math.max(1,Math.abs(orig)));assert.equal(z.meta.n,z.observaciones.filter(x=>finite(x[1])).length);def.push({id:s.meta.id,estado:"ok",n:z.meta.n,faltantes:z.meta.deflactacion.periodos_sin_ipc});}
  catch(e){def.push({id:s.meta.id,estado:"error",error:err(e)});}
 }
 summary.deflactacion={ipc:ipc.meta.id,base,total:def.length,aprobadas:def.filter(x=>x.estado==="ok").length,n_min:Math.min(...def.filter(x=>x.estado==="ok").map(x=>x.n)),n_max:Math.max(...def.filter(x=>x.estado==="ok").map(x=>x.n))};
 assert.equal(summary.total,expected.size);await new Promise((resolve,reject)=>stream.end(e=>e?reject(e):resolve()));
 fs.writeFileSync(path.join(out,"deflactacion_eph.json"),JSON.stringify(def,null,2));fs.writeFileSync(path.join(out,"resumen_cruces.json"),JSON.stringify(summary,null,2));console.log("AUDITORIA_CRUCES_EPH",JSON.stringify(summary));
}
main().catch(e=>{console.error(e);stream.end();process.exitCode=1;});
