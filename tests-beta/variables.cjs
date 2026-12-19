"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const folder=path.resolve(process.argv[2]),ref=JSON.parse(fs.readFileSync(process.argv[3]));
global.window=global;for(const k of ["core","core2","eph_series","manifiesto_datos","estado_publico","catalogo","data","datos_meta"])require(path.join(folder,k+".js"));
const V=global.ECO_VARIABLES=require("../variables.js"),N=global.ECO_NATIVO=require("../motor_nativo.js");
const C=require("../comparador_frecuencias.js");
global.ECO_CLASIFICAR=require("../clasificacion_variables.js");
const raw=new Map();
global.localStorage={getItem:k=>raw.get(k)??null,setItem:(k,v)=>raw.set(k,v)};
const api=require("../acceso_masivo.js").crear(undefined,async url=>new Response(fs.readFileSync(path.resolve(folder,url.split("?")[0]))));
const q=EPH_SERIES.q,T="R/P3M",near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-9,a+" / "+b);
const leer=async t=>{
 const file=path.join(folder,"eph-historica/eph_"+t+".json");
 if(fs.existsSync(file))return {base:JSON.parse(fs.readFileSync(file)),vintage:"historia"};
 require(path.join(folder,"microdatos/eph_"+t+".js"));
 return {base:EPH_Q[t],vintage:ECO_MANIF.id};
};
(async()=>{
 const y0=await V.asalariados(q,leer),x0=await api.serieUniversal("116.3_TCRMA_0_M_36"),d0=V.dummy(q[0],q.at(-1),"2020T2");
 for(const [s,key] of [[y0,"y"],[await V.asalariados(q,leer,{comun:true}),"comun"],[await V.asalariados(q,leer,{tasa:true}),"tasa"]])
  for(const [f,v] of s.observaciones)near(v,ref[key][f]);
 const entries=[];
 for(const [o,t,r,tr] of [[y0,"Test Y","","vi"],[x0,"Test X","media","vi"],[d0,"Test D","","niv"]]){
  const s=await api.registrarDerivada(V.preparar(o,t,T,r,tr));
  assert.equal((await api.buscarUniversal(t,{frecuencia:T})).items[0].id,s.meta.id);
  entries.push(V.aplicar(await api.serieUniversal(s.meta.id)));
 }
 const [y,x,d]=entries.map(v=>v.s),tr=["vi","vi","niv"];
 const result=C.comparar(entries.map(v=>({...v,regla:v.s.meta.conversion?.regla})),{frecuencia:T}).informe;
 const fit=N.estimar(ECO,[y,x,d],tr);
 assert.deepEqual(result.comunes,fit.fechas);assert.deepEqual(fit.fechas,Object.keys(ref.rows));
 fit.resultado.b.forEach((b,i)=>near(b,ref.b[i]));
 for(const [date,row] of Object.entries(ref.rows))row.forEach((v,j)=>near(result.series[j].valores[result.fechas.indexOf(date)],v));
 assert.throws(()=>N.estimar(ECO,[y,x,d],tr,{desde:"2021-01-01"}),/constante/);
 assert.throws(()=>N.estimar(ECO,[y,x,x],["vi","vi","vi"]),/duplicada/);
 assert.throws(()=>N.transformar(d,"log"),/niveles/);
 assert.throws(()=>N.convertir(d,"R/P1Y","media"),/dummy/);
 assert.throws(()=>V.dummy("2019T1","2020T3","2021T2"),/calendario/);
 assert.equal(V.indicador(undefined),null);assert.equal(V.indicador(null),null);
 const sinMes=structuredClone(x0);sinMes.observaciones=sinMes.observaciones.filter(([f])=>f!=="2020-05-01");
 const incompleta=new Map(N.transformar(N.convertir(sinMes,T,"media"),"vi"));
 for(const date of ["2020-04-01","2021-04-01"])assert.equal(incompleta.get(date),null);
 const sinFecha=structuredClone(y);sinFecha.observaciones=sinFecha.observaciones.filter(([d])=>d!=="2020-04-01");
 assert.equal(new Map(N.transformar(sinFecha,"vi")).get("2021-04-01"),null);
 const c=V.csv(ECO.parseCSV("fecha,valor\n2018-01-01,3\n2018-04-01,\n2018-07-01,4"),"prueba","v1",T,"u");
 assert.equal(c.observaciones[1][1],null);
 const s=await api.registrarDerivada(V.preparar(c,"Mi CSV"));
 assert.deepEqual(await api.serieUniversal(s.meta.id),s);
 const nuevo=structuredClone(c);nuevo.observaciones[0][1]=7;nuevo.meta.vintage="v2";
 const s2=await api.registrarDerivada(V.preparar(nuevo,"Mi CSV"));
 assert.notEqual(s.meta.id,s2.meta.id);assert.equal((await api.serieUniversal(s.meta.id)).observaciones[0][1],3);
 assert.throws(()=>V.csv(ECO.parseCSV("fecha,valor\n2018-01-01,3\n2018-01-01,4"),"prueba","v1",T,"u"),/duplicadas/);
 const fx=V.formula({idx:[24240,24241,24242],S:{k:{n:"fx",fx:true,f:"T",v:[null,null,5],formula:"a+b"}}},"k","edición",{formula:{tokens:()=>[]}});
 assert.deepEqual(fx.observaciones,[["2020-01-01",5]]);
 const corrupted=structuredClone(s);corrupted.meta.uso.tr="vp";
 await assert.rejects(api.restaurarDerivadas(JSON.stringify({formato:"ecoarg.series.derivadas.v1",series:[corrupted]})),/dañadas/);
 console.log("VARIABLES_OK",fit.fechas.length,fit.resultado.b,ref.codigos.length,"códigos comunes, tolerancia absoluta 1e-9");
})().catch(e=>{console.error(e);process.exitCode=1;});
