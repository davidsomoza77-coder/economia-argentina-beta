/* Exhaustive audit of the actual public candidate. No economic claim from synthetic probe regressors. */
"use strict";
const fs=require("node:fs"),fsp=require("node:fs/promises"),path=require("node:path"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const root=path.resolve(process.argv[2]||"."),out=path.resolve(process.argv[3]||"auditoria-utilizabilidad");
fs.mkdirSync(out,{recursive:true});
global.window=global;
if(!global.crypto)global.crypto=require("node:crypto").webcrypto;
for(const f of ["data.js","catalogo.js","datos_meta.js","eph_series.js","manifiesto_datos.js","estado_publico.js","core.js","core2.js"])require(path.join(root,f));
global.ECO_ESTRUCTURA=require(path.join(root,"estructura_datos.js"));
const N=global.ECO_NATIVO=require(path.join(root,"motor_nativo.js")),E=global.ECO;
const {crear}=require(path.join(root,"acceso_masivo.js"));
const finite=Number.isFinite,TR=["niv","vp","vi","dif","log","b100"],F=["R/P1D","R/P1M","R/P3M","R/P6M","R/P1Y"],steps={"R/P1M":1,"R/P3M":3,"R/P6M":6,"R/P1Y":12};
const methods=["mco_y","mco_x","iv_y","fgls_y","var_1","ardl_11","arima_solicitud","vecm_solicitud"];
const err=e=>String(e?.message||e).slice(0,400),sha=b=>createHash("sha256").update(b).digest("hex");
const reads=new Map();
async function fetcher(u){const rel=String(u).split("?")[0],p=path.resolve(root,rel);if(!p.startsWith(root+path.sep))throw Error("Ruta fuera del candidato");reads.set(rel,(reads.get(rel)||0)+1);try{return new Response(await fsp.readFile(p),{status:200});}catch(e){if(e.code==="ENOENT")return new Response("",{status:404});throw e;}}
const api=crear("series-masivas",fetcher);
const catalog=JSON.parse(fs.readFileSync(path.join(root,"series-masivas/catalogo.json"),"utf8")),byId=new Map(catalog.map(x=>[x.id,x]));
const manifest=JSON.parse(fs.readFileSync(path.join(root,"series-masivas/manifiesto.json"),"utf8"));
const harm=JSON.parse(fs.readFileSync(path.join(root,"armonizacion.json"),"utf8"));
const quarters=global.EPH_SERIES.q,quarterDate=q=>q.slice(0,4)+"-"+String(1+3*(Number(q.at(-1))-1)).padStart(2,"0")+"-01";
const recent=quarters.slice(-9);
const resultFile=fs.createWriteStream(path.join(out,"series.jsonl"),{encoding:"utf8"}),exceptionsFile=fs.createWriteStream(path.join(out,"excepciones.jsonl"),{encoding:"utf8"}),underlyingFile=fs.createWriteStream(path.join(out,"origenes_armonizados.jsonl"),{encoding:"utf8"});
const pendingPython=[];
function profile(vals,time,dates){
 let n=vals.length,min=Infinity,max=-Infinity,adj=0,run=0,best=0,bestStart=0,bestEnd=0;
 for(let i=0;i<n;i++){const v=vals[i];min=Math.min(min,v);max=Math.max(max,v);const consecutive=i>0&&time[i]===time[i-1]+1;if(consecutive)adj++;run=consecutive?run+1:1;if(run>best){best=run;bestStart=i-run+1;bestEnd=i;}}
 const scale=Math.max(Math.abs(min),Math.abs(max)),constant=n>0&&min===max,near=n>0&&!constant&&scale>0&&max/scale-min/scale<=1e-12;
 return {n,distintos:new Set(vals).size,constante:constant,casi_constante:near,pares_consecutivos:adj,racha_max:best,desde:n?dates[0]:null,hasta:n?dates.at(-1):null,tramo:best?[dates[bestStart],dates[bestEnd]]:null,min:n?min:null,max:n?max:null};
}
function numericResult(x){if(!x?.resultado||!Array.isArray(x.resultado.b)||!x.resultado.b.every(finite))throw Error("Coeficientes no finitos");const r=x.resultado;if(r.se!==undefined&&(!Array.isArray(r.se)||!r.se.every(finite)))throw Error("Errores estándar no finitos");if(r.r2!==undefined&&!finite(r.r2))throw Error("R² no finito");return x;}
function fixture(s,kind){
 // Deterministic synthetic variables on EXACT source calendar, for numerical tests only.
 let seed=kind==="z"?195829:kind==="x"?487211:kind==="y"?738391:572307;const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296-.5};
 const observations=s.observaciones.map(([d])=>[d,rand()+.13*Math.sin(rand()*20)]);
 return {meta:{id:"audit-fixture:"+kind,frecuencia:s.meta.frecuencia,unidad:"fixture",estructura:"serie_temporal"},observaciones:observations};
}
function candidates(row,key){const a=Object.entries(row.transformaciones).filter(([_,v])=>!v.error&&!v.constante&&!v.casi_constante&&v.n>=2);const allowed=(v)=>key==="ardl_11"?v.pares_consecutivos>=9:key==="var_1"?v.racha_max>=9:key==="arima_solicitud"||key==="vecm_solicitud"?row.frecuencia!=="R/P1D"&&v.racha_max>=30:v.n>=7;return a.filter(([_,v])=>allowed(v));}
function attempt(row,s,key){
 const eligible=candidates(row,key);
 if(!eligible.length)return {estado:"sin_requisitos_minimos",motivo:key==="arima_solicitud"||key==="vecm_solicitud"?(row.frecuencia==="R/P1D"?"frecuencia diaria no soportada por Python":"sin 30 períodos continuos no constantes"):key==="var_1"?"sin tramo continuo mínimo de 9 períodos":key==="ardl_11"?"sin 9 pares consecutivos": "sin 7 observaciones no constantes"};
 const failures=[];
 for(const [tr,p] of eligible){
  try{
   const a=fixture(s,"x"),b=fixture(s,"z"),yy=fixture(s,"y"),op={se:"hc1",exploratorio:!!s.meta.revision_frecuencia};
   let fit,req;
   if(key==="mco_y")fit=numericResult(N.estimar(E,[s,a],[tr,"niv"],op));
   if(key==="mco_x")fit=numericResult(N.estimar(E,[yy,s],["niv",tr],op));
   if(key==="fgls_y")fit=numericResult(N.estimarFGLS(E,[s,a],[tr,"niv"],op));
   if(key==="iv_y"){const by=new Map(b.observaciones);a.observaciones=a.observaciones.map(([d,x])=>[d,x+.8*by.get(d)]);fit=numericResult(N.estimarIV(E,{y:{serie:s,transformacion:tr},endogenas:[{serie:a}],instrumentos:[{serie:b}]},op));}
   if(key==="ardl_11")fit=numericResult(N.estimarARDL(E,[s,a],[tr,"niv"],{...op,p:1,q:1}));
   if(key==="var_1"){
    fit=N.estimarVAR(E,[s,a],[tr,"niv"],{...op,p:1,desde:p.tramo[0],hasta:p.tramo[1]});
    if(!fit.resultado.B.every(x=>x.every(finite))||!finite(fit.resultado.rho)||!finite(fit.resultado.cond))throw Error("Resultado VAR no finito");
   }
   if(key==="arima_solicitud"||key==="vecm_solicitud"){
    const [desde,hasta]=p.tramo,model=key.startsWith("arima")?"ARIMA":"VECM";
    req=N.solicitudPython(model,model==="ARIMA"?[s]:[s,a],model==="ARIMA"?[tr]:[tr,"niv"],{p:1,d:0,q:0,k_ar_diff:1,rank:1,desde,hasta});
    if(req.filas.length>10000)throw Error("Muestra supera 10000 períodos del ejecutor Python");
    if(req.filas.length<30||req.filas.length!==req.fechas.length||!req.filas.every(x=>x.every(finite)))throw Error("Solicitud Python incompleta");
    // Deterministic stratified real-series sample for separate Python runtime probes, not all-series fits.
    const bucket=[row.origen,row.frecuencia,model,req.filas.length<60?"30_59":req.filas.length<120?"60_119":"120_mas"].join("|");
    if(!pendingPython.some(x=>x.bucket===bucket))pendingPython.push({bucket,id:row.id,transformacion:tr,solicitud:req});
   }
   return {estado:req?"solicitud_valida":"ejecutado",exploratorio:!!s.meta.revision_frecuencia,transformacion:tr,n:req?req.filas.length:fit.fechas.length,desde:(req||fit).fechas[0],hasta:(req||fit).fechas.at(-1),...(key==="var_1"?{estable:fit.resultado.stable,radio:fit.resultado.rho}:{}),...(failures.length?{intentos_previos:failures}:{})};
  }catch(e){failures.push({tr,error:err(e)});}
 }
 return {estado:failures.length&&failures.every(v=>/constante|colineal|rango/i.test(v.error))?"restriccion_variacion_o_rango":"fallo_numerico_o_especificacion",intentos:failures};
}
function conversions(s,row){
 const from=steps[row.frecuencia];if(s.meta.revision_frecuencia)return {estado:"frecuencia_en_revision",destinos:{}};if(row.fase!==0)return {estado:"fase_no_civil",destinos:{}};
 const dest={};for(const [freq,to] of Object.entries(steps)){
  if(to===from)continue;if(from&&Math.max(to,from)%Math.min(to,from)!==0)continue;
  const rules=!from?["suma","media","cierre","compuesta_pct","media_observada","cierre_observado"]:to>from?["suma","media","cierre","compuesta_pct"]:["reparto_uniforme","nivel_constante"],results={};
  for(const rule of rules){
   try{
    const z=N.convertir(s,freq,rule);N.preparar(z);
    const risky=!!(to<from||z.meta.conversion.cobertura_no_verificada),m=N.muestra([{serie:z,rol:"Y"}],{exploratorio:risky}),n=m.filas.length;
    assert.equal(n,z.meta.n);assert.equal(z.meta.conversion.naturaleza,to<from?"estimado":"agregado");
    if(risky){assert.throws(()=>N.muestra([{serie:z,rol:"Y"}]),/advertencia/);assert.equal(m.riesgo_metodologico?.inferencia,"omitida");}
    if(to<from){
     const back=new Map(),ratio=from/to;for(let i=0;i<z.observaciones.length;i+=ratio){const group=z.observaciones.slice(i,i+ratio),v=group[0][1];const sum=group.reduce((a,r)=>a+(r[1]??0),0);back.set(group[0][0],v===null?null:rule==="reparto_uniforme"?sum:v);}
     for(const [d,v] of s.observaciones){const w=back.get(d);if(v===null? w!==null:!finite(w)||Math.abs(v-w)>1e-10*Math.max(1,Math.abs(v)))throw Error("Desagregación no reconcilia origen");}
    }
    results[rule]={estado:n?"ok":"sin_observaciones_completas",n,cobertura_no_verificada:!!z.meta.conversion.cobertura_no_verificada};
   }catch(e){results[rule]={estado:"rechazado",error:err(e)};}
  }dest[freq]=results;
 }
 return {estado:"evaluado",destinos:dest};
}
function macro(s,row){
 if(s.meta.revision_frecuencia)return {estado:"frecuencia_en_revision",reglas:{}};if(!["R/P1M","R/P3M"].includes(row.frecuencia))return {estado:"frecuencia_no_admitida",reglas:{}};
 const rules=row.frecuencia==="R/P1M"?["media","suma","cierre","compuesta_pct"]:["nativa"],out={};
 for(const rule of rules)try{
  const q=rule==="nativa"?s:N.convertir(s,"R/P3M",rule),by=new Map(q.observaciones),covered=quarters.filter(k=>finite(by.get(quarterDate(k)))),coveredRecent=recent.filter(k=>covered.includes(k));
  const full=covered.length===quarters.length,recentFull=coveredRecent.length===recent.length,distinct=new Set(covered.map(k=>by.get(quarterDate(k)))).size,recentDistinct=new Set(coveredRecent.map(k=>by.get(quarterDate(k)))).size;
  if(covered.length>=3&&distinct>=2){const z=N.macroEPH(s,covered,rule);assert.equal(Object.keys(z.valores).length,covered.length);if(recentFull&&recentDistinct>=2)N.macroEPH(s,recent,rule);out[rule]={estado:"ok",n:covered.length,n_recientes:coveredRecent.length,completa_41:full,completa_9:recentFull&&recentDistinct>=2};}
  else out[rule]={estado:"sin_variacion_o_solapamiento",n:covered.length,n_recientes:coveredRecent.length,completa_41:false,completa_9:false};
 }catch(e){out[rule]={estado:"rechazado",error:err(e)};}
 return {estado:"evaluado",reglas:out};
}
function audit(s,item,deep=true){
 const row={id:item.id,origen:item.origen,frecuencia:item.frecuencia,titulo:item.titulo,unidad:item.unidad||null,catalogo:byId.get(item.id)?.catalogo||null,alertas:[],transformaciones:{},metodos:{}};
 if(s.meta.correccion_frecuencia){row.correccion_frecuencia=s.meta.correccion_frecuencia;}if(s.meta.revision_frecuencia){row.alertas.push("frecuencia_declarada_discrepante");row.revision_frecuencia=s.meta.revision_frecuencia;}if(s.meta.id!==item.id)row.alertas.push("identidad_resultado_distinta");
 if(!s.meta.unidad||!String(s.meta.unidad).trim())row.alertas.push("unidad_no_declarada");
 if(s.meta.frecuencia!==item.frecuencia)row.alertas.push("frecuencia_resultado_distinta");
 if(!Array.isArray(s.observaciones))throw Error("Observaciones ausentes");
 row.carga="ok";row.n_filas=s.observaciones.length;const obs=s.observaciones.filter(r=>finite(r[1]));row.n_datos=obs.length;
 if(s.meta.n!==obs.length)row.alertas.push("n_metadato_distinto");
 if(item.n!==obs.length)row.alertas.push("n_buscador_distinto");
 if(s.meta.inicio!==obs[0]?.[0]||s.meta.fin!==obs.at(-1)?.[0])row.alertas.push("cobertura_metadato_distinta");
 row.inicio=obs[0]?.[0]??null;row.fin=obs.at(-1)?.[0]??null;
 try{row.fase=N.preparar(s).fase;row.calendario="ok";}
 catch(e){row.calendario="rechazado";row.error_calendario=err(e);row.estado="calendario_invalido";row.patron_fechas=[...new Set(s.observaciones.map(r=>String(r[0]).slice(5)))].slice(0,24);return row;}
 try{const m=N.malla(s);row.malla={estado:"ok",n:m.length,faltantes:m.filter(x=>x[1]===null).length};}catch(e){row.malla={estado:"error",error:err(e)};}
 for(const tr of TR)try{
  const z=N.transformar(s,tr),v=z.filter(x=>finite(x[1])),m=N.muestra([{serie:s,rol:"Y",transformacion:tr}],{exploratorio:!!s.meta.revision_frecuencia});assert.deepEqual(m.fechas,v.map(x=>x[0]));assert.deepEqual(m.columnas[0],v.map(x=>x[1]));
  row.transformaciones[tr]=profile(m.columnas[0],m.time,m.fechas);
 }catch(e){row.transformaciones[tr]={error:err(e)};}
 if(deep){for(const key of methods)row.metodos[key]=attempt(row,s,key);row.conversiones=conversions(s,row);row.macro_eph=macro(s,row);}
 const level=row.transformaciones.niv;
 row.estado=level?.error?"error_transformacion":!level||!level.n?"sin_datos":level.constante?"constante":level.casi_constante?"casi_constante":level.n<7?"muestra_corta":deep&&row.metodos.mco_y.estado==="ejecutado"&&row.metodos.mco_x.estado==="ejecutado"?"mco_ambos_roles":deep?"revisar_estimacion":"procesable";
 return row;
}
function write(stream,obj){return new Promise((resolve,reject)=>stream.write(JSON.stringify(obj)+"\n",e=>e?reject(e):resolve()));}
const count=(o,k)=>o[k]=(o[k]||0)+1;
const summary={version:2,fecha:new Date().toISOString(),codigo:process.env.GITHUB_SHA||null,datos:global.ECO_MANIF.id,masivo:manifest.id,armonizacion:global.ECO_ESTADO.armonizacion.sha256,criterios:{serie:"representaciones seleccionables sin derivadas locales",transformaciones:TR,metodos:"Pruebas numéricas con regresores sintéticos y series reales, primera transformación elegible que funciona. No prueba pertinencia ni identificación.",python:"Solicitudes por cada serie elegible; ejecución Python estratificada separada.",conversiones:"Reglas matemáticas, no selección económica automática.",eph:"Solapamiento trimestral observado, no inferencia micro."},total:0,por_origen:{},por_frecuencia:{},carga:{},calendario:{},estado:{},alertas:{},transformaciones:{},metodos:{},conversiones:{},macro_eph:{alguna:0,completa_41:0,completa_9:0},origenes_armonizados:{},ejemplos:{},por_origen_frecuencia:{},pruebas_modelos:{},problemas_calendario:{},fases_no_civiles:{},malla:{},mco_niveles_ambos:0,mco_alguna_transformacion_ambos:0,algun_metodo_js:0,exploratorias_frecuencia_discrepante:0,frecuencias_reconciliadas:0,conversión_con_rechazos:0};
function aggregate(r){
 summary.total++;if(r.correccion_frecuencia?.estado==="verificada")summary.frecuencias_reconciliadas++;if(r.revision_frecuencia)summary.exploratorias_frecuencia_discrepante++;const cross=summary.por_origen_frecuencia[r.origen+"|"+r.frecuencia]??={total:0,carga_ok:0,calendario_ok:0,mco_ambos:0,metodos:{},macro_eph_41:0,macro_eph_9:0};cross.total++;if(r.carga==="ok")cross.carga_ok++;if(r.calendario==="ok")cross.calendario_ok++;count(summary.malla,r.malla?.estado||"no_evaluada");if(r.error_calendario)count(summary.problemas_calendario,r.error_calendario);if(r.fase)count(summary.fases_no_civiles,r.frecuencia+":"+r.fase);count(summary.por_origen,r.origen);count(summary.por_frecuencia,r.frecuencia);count(summary.carga,r.carga);count(summary.calendario,r.calendario||"no_evaluado");count(summary.estado,r.estado||"no_procesable");for(const a of r.alertas||[])count(summary.alertas,a);
 for(const [tr,p] of Object.entries(r.transformaciones||{})){const a=summary.transformaciones[tr]??={evaluadas:0,error:0,n_positivo:0,n_7:0,no_constante_n7:0,racha_30:0};a.evaluadas++;if(p.error)a.error++;else{if(p.n)a.n_positivo++;if(p.n>=7)a.n_7++;if(p.n>=7&&!p.constante&&!p.casi_constante)a.no_constante_n7++;if(p.racha_max>=30)a.racha_30++;}}
 for(const k of methods){const a=summary.metodos[k]??={},b=cross.metodos[k]??={};const estado=r.metodos?.[k]?.estado||"no_evaluado";count(a,estado);count(b,estado);if(["ejecutado","solicitud_valida"].includes(estado)){const d=summary.pruebas_modelos[k]??={};count(d,r.metodos[k].transformacion);}}
 const both=r.metodos?.mco_y?.estado==="ejecutado"&&r.metodos?.mco_x?.estado==="ejecutado";if(both){summary.mco_alguna_transformacion_ambos++;cross.mco_ambos++;if(r.metodos.mco_y.transformacion==="niv"&&r.metodos.mco_x.transformacion==="niv")summary.mco_niveles_ambos++;}if(Object.values(r.metodos||{}).some(v=>v.estado==="ejecutado"))summary.algun_metodo_js++;
 for(const [f,rules] of Object.entries(r.conversiones?.destinos||{}))for(const [rule,v] of Object.entries(rules)){const a=summary.conversiones[f+":"+rule]??={};count(a,v.estado);}
 const macro=Object.values(r.macro_eph?.reglas||{});if(macro.some(x=>x.estado==="ok"))summary.macro_eph.alguna++;if(macro.some(x=>x.completa_41&&x.estado==="ok")){summary.macro_eph.completa_41++;cross.macro_eph_41++;}if(macro.some(x=>x.completa_9&&x.estado==="ok")){summary.macro_eph.completa_9++;cross.macro_eph_9++;}if(Object.values(r.conversiones?.destinos||{}).some(rules=>Object.values(rules).some(v=>v.estado==="rechazado")))summary.conversión_con_rechazos++;
 for(const k of [r.estado||"no_procesable",r.error_calendario?"error_calendario":null].filter(Boolean)){const a=summary.ejemplos[k]??=[];if(a.length<5)a.push({id:r.id,titulo:r.titulo,error:r.error_calendario||r.error||null});}
}
async function main(){
 assert.equal(catalog.length,manifest.series);assert.equal(byId.size,catalog.length);
 // Reconcile actual search pages against an independently enumerated expected ID set.
 const expected=new Set(catalog.map(x=>x.id)),canonicalKeys=new Set(Object.values(harm.canonicas).map(z=>z.meta.clave_original));
 for(const [k,c] of Object.entries(global.ECO_CAT.series)){const v=global.ECO_DATA[k];if(!canonicalKeys.has(k)&&v?.v?.some(finite)&&["M","T"].includes(c.f)&&v.f===c.f&&c.unidad)expected.add("original:"+k);}
 for(const k of Object.keys(N.EPH_INDICADORES))for(const rg of Object.keys(N.EPH_REGIONES)){try{expected.add(N.serieEPH(global.EPH_SERIES,k,rg,global.ECO_MANIF.id).meta.id);}catch{}}
 const items=[],seen=new Set();
 for(let offset=0;offset<expected.size;offset+=200){const x=await api.buscarUniversal("",{offset,limit:200});assert.equal(x.total,expected.size);assert.equal(x.universo,expected.size);assert.equal(x.armonizadas,canonicalKeys.size);for(const item of x.items){assert.ok(expected.has(item.id)&&!seen.has(item.id),"ID no esperado o repetido: "+item.id);seen.add(item.id);items.push(item);}}
 assert.equal(seen.size,expected.size);summary.universo_esperado=expected.size;summary.armonizadas=canonicalKeys.size;
 items.sort((a,b)=>String(byId.get(a.id)?.bloque||"zz").localeCompare(String(byId.get(b.id)?.bloque||"zz"))||a.id.localeCompare(b.id));
 console.log("AUDITORIA_UNIVERSO",JSON.stringify({total:items.length,masivas:catalog.length,armonizadas:canonicalKeys.size}));
 for(let i=0;i<items.length;i++){
  const item=items[i];let r;
  try{const s=await api.serieUniversal(item.id);r=audit(s,item);}catch(e){r={...item,carga:"error",error:err(e),estado:"error_carga_o_auditoria",alertas:[]};}
  aggregate(r);await write(resultFile,r);
  if(r.calendario!=="ok"||r.malla?.estado!=="ok"||r.estado!=="mco_ambos_roles"||r.alertas.length||Object.values(r.metodos||{}).some(v=>v.estado==="fallo_numerico_o_especificacion"))await write(exceptionsFile,r);
  if((i+1)%2000===0)console.log("AUDITORIA_PROGRESO",i+1,JSON.stringify({carga:summary.carga,calendario:summary.calendario,estado:summary.estado}));
 }
 // Separately inspect both representations hidden behind every certified merge.
 for(const [id,z] of Object.entries(harm.canonicas)){
  const k=z.meta.clave_original,c=global.ECO_CAT.series[k],orig="original:"+k;
  for(const role of ["masiva_original","legacy_original"]){
   let r;try{const s=role==="masiva_original"?await api.serie(id):N.desdeOriginal(k,global.ECO_DATA[k],c,global.ECO_META?.series?.[k],global.ECO_MANIF.id);r=audit(s,{id:role==="masiva_original"?id:orig,origen:role,frecuencia:s.meta.frecuencia,titulo:s.meta.titulo,unidad:s.meta.unidad,n:s.meta.n},false);}catch(e){r={id:role==="masiva_original"?id:orig,origen:role,carga:"error",error:err(e)};}
   count(summary.origenes_armonizados,role+":"+(r.calendario||r.carga));await write(underlyingFile,r);
  }
 }
 summary.bloques_leidos=[...reads.keys()].filter(x=>x.startsWith("series-masivas/bloques/")).length;
 summary.bloques_declarados=Object.keys(manifest.archivos).filter(x=>x.startsWith("bloques/")).length;
 summary.muestra_python=pendingPython.length;
 assert.equal(summary.total,expected.size);assert.equal(summary.bloques_leidos,summary.bloques_declarados);
 for(const stream of [resultFile,exceptionsFile,underlyingFile])await new Promise((resolve,reject)=>stream.end(e=>e?reject(e):resolve()));
 fs.writeFileSync(path.join(out,"muestra_python.json"),JSON.stringify(pendingPython));
 for(const name of ["series.jsonl","excepciones.jsonl","origenes_armonizados.jsonl","muestra_python.json"]){const b=fs.readFileSync(path.join(out,name));(summary.archivos??={})[name]={bytes:b.length,sha256:sha(b)};}
 fs.writeFileSync(path.join(out,"resumen.json"),JSON.stringify(summary,null,2)+"\n");
 console.log("AUDITORIA_UTILIZABILIDAD",JSON.stringify(summary));
}
main().catch(e=>{console.error(e);process.exitCode=1;for(const st of [resultFile,exceptionsFile,underlyingFile])st.end();});
