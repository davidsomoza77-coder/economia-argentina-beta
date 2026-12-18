"use strict";
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const C=require("../comparador_frecuencias.js"),N=require("../motor_nativo.js");
const eq=(x,y)=>y===null?assert.equal(x,null):assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-9*Math.max(1,Math.abs(y)),x+" != "+y);
const M="R/P1M",T="R/P3M",S="R/P6M",A="R/P1Y";
const paso={[M]:1,[T]:3,[S]:6,[A]:12};
const date=i=>new Date(Date.UTC(2000,i,1)).toISOString().slice(0,10);
const mk=(id,f,n,fn=i=>1+i)=>({meta:{id,titulo:id,frecuencia:f,vintage:"fixture",unidad:"u"},observaciones:Array.from({length:n},(_,i)=>[date(i*paso[f]),fn(i)])});
const serie=(origen,regla)=>({origen,regla});
const cmp=(cols,frecuencia=M,tr="niv",op={})=>C.comparar(cols,{frecuencia,tr,...op});
const testMuestra=({informe:m,columnas:cols})=>{
 const items=cols.map(({s,tr})=>({serie:s,transformacion:tr})),opts={desde:m.desde,hasta:m.hasta};
 const risk=m.series.some(s=>s.requiere_advertencia);
 if(risk)assert.throws(()=>N.muestra(items,opts),/aceptá expresamente/);
 const sample=N.muestra(items,{...opts,exploratorio:risk});
 assert.deepEqual(sample.fechas,m.comunes);
 if(risk)assert.equal(sample.riesgo_metodologico.inferencia,"omitida");
 if(risk)for(const c of sample.riesgo_metodologico.variables){
  const serie=m.series.find(s=>s.id===c.id);
  if(serie.naturaleza==="estimado")assert.equal(c.periodos_origen_en_muestra,serie.periodos_origen_comunes);
 }
 if(m.base_comun)assert.ok(sample.variables.every(c=>c.base_comparacion===m.base_comun));
 sample.filas.forEach((row,i)=>row.forEach((x,j)=>eq(x,m.series[j].valores[m.fechas.indexOf(sample.fechas[i])])));
};
const parcial=N.desdeOriginal("parcial",{f:"M",start:"2000-01",v:[3,0,7,10,12,22,25],pp:"2000-07"},
 {f:"M",unidad:"u",parcial:{periodo:"2000-06"}},{imputados:{"2000-03":7},parcial:{periodo:"2000-05"}},"control");
assert.deepEqual(parcial.observaciones,[[date(0),3],[date(1),0],[date(2),null],[date(3),10]]);
assert.deepEqual(N.convertir(parcial,T,"suma").observaciones,[[date(0),null],[date(3),null]]);
const lag=N.muestra([{serie:N.convertir(mk("anual",A,4),M,"nivel_constante"),rezago:1}],
 {desde:date(12),hasta:date(24),exploratorio:true});
assert.equal(lag.riesgo_metodologico.variables[0].periodos_origen_en_muestra,2);
const lagUnico=N.muestra([{serie:N.convertir(mk("anual",A,4),M,"nivel_constante"),rezago:1}],
 {desde:date(13),hasta:date(24),exploratorio:true});
assert.equal(lagUnico.riesgo_metodologico.variables[0].periodos_origen_en_muestra,1);
const cols=Object.keys(paso).map((f,i)=>mk("s"+i,f,144/paso[f],j=>10+j*j+.25*i));
let casos=0;
for(const f of Object.keys(paso)){
 const nuevas=cols.map(s=>serie(s,paso[s.meta.frecuencia]>paso[f]?"reparto_uniforme":"suma"));
 for(const tr of Object.keys(C.transformaciones)){
  const r=cmp(nuevas,f,tr,{desde:date(24),hasta:date(129)});
  assert.equal(r.informe.series.length,4);assert.equal(r.informe.desde,date(24));
  assert.equal(r.informe.comunes.length,r.informe.fechas.length);
  testMuestra(r);casos++;
 }
}
const x=mk("a",M,30,i=>100+i),y=mk("b",M,30,i=>10+i);
x.observaciones.splice(6,1);x.observaciones.splice(0,2);y.observaciones[7][1]=null;
const both=[serie(x),serie(y)],base=cmp(both,M,"b100",{desde:date(4)});
assert.equal(base.informe.base_comun,date(4));
eq(base.informe.series[0].valores[1],105/104*100);
eq(base.informe.series[1].valores[1],15/14*100);
assert.equal(x.meta.base_comparacion,undefined);testMuestra(base);
assert.equal(base.informe.series[0].valores[2],null);assert.equal(base.informe.series[1].valores[3],null);
const vp=cmp(both,M,"vp",{desde:date(4)}).informe;
eq(vp.series[0].valores[0],100/103);assert.equal(vp.series[0].valores[3],null);
assert.deepEqual(vp.series[0].referencias[0].periodos_referencia,[date(3)]);
assert.equal(vp.series[1].valores[4],null);
assert.equal(cmp(both,M,"vi").informe.series[0].valores[16],null);
const hueco=mk("gap",M,24);hueco.observaciones.splice(3,1);
const gap=cmp([serie(hueco,"media"),serie(cols[1])],T).informe;
assert.deepEqual(gap.series[0].referencias[1].periodos,[date(3),date(4),date(5)]);
assert.equal(gap.series[0].valores[1],null);
assert.equal(gap.comunes.length,7);
const anual=cols[3],aux=cols[2],ajustada=N.desagregar(anual,S,aux,{aggregation:"sum",mode:"additive",method:"cholette",allowNegative:true});
const fit=cmp([{origen:anual,ajustada},serie(aux)],S);
testMuestra(fit);assert.ok(fit.informe.advertencias.some(t=>t.includes("indicador auxiliar")));
assert.match(N.muestra(fit.columnas.map(c=>({serie:c.s})),{exploratorio:true}).riesgo_metodologico.advertencia,/también incluye un auxiliar/);
assert.throws(()=>cmp([serie(x),serie(x)]),/diferente/);
assert.throws(()=>cmp([serie(x),serie(anual)]),/Elegí/);
assert.throws(()=>cmp([serie(x),serie(anual,"suma")]),/compatible/);
assert.throws(()=>cmp([serie(x,"media"),serie(ajustada)],S),/original/);
assert.throws(()=>cmp([{origen:anual,ajustada},serie(x)],M),/ajuste/);
assert.throws(()=>cmp(both,M,"niv",{desde:date(15),hasta:date(5)}),/supera/);
assert.throws(()=>cmp(both,M,"niv",{desde:"2000-02-30"}),/inválida/);
assert.throws(()=>cmp(both,M,"niv",{hasta:"1980-01-01"}),/superponen/);
assert.throws(()=>cmp([serie(mk("v",M,20,()=>null)),serie(y)]),/completos/);
assert.throws(()=>cmp([serie(mk("zero",M,20,i=>i)),serie(y)],M,"b100"),/positivos/);
assert.throws(()=>cmp([serie(mk("a",M,20,i=>i%2?1:null)),serie(mk("b",M,20,i=>i%2?null:1))]),/simultáneos/);
const desplazada=mk("off",S,12);desplazada.observaciones.forEach((r,i)=>r[0]=date(4+6*i));
assert.throws(()=>cmp([serie(desplazada),serie(aux)],S),/Fases/);
assert.throws(()=>cmp([serie(desplazada,"nivel_constante"),serie(x)]),/no civil/);
const trampa=mk("=1+1",M,20,i=>i?-i:0);trampa.meta.titulo=' +comando,"dato"';
const csv=C.csv(cmp([serie(trampa),serie(y)]).informe);
assert.ok(csv.includes("'=1+1")&&csv.includes("' +comando")&&csv.includes('""dato""')&&csv.includes(',-1,')&&csv.includes(',0,'));
assert.equal(csv.split("\r\n").length,41);
console.log("COMPARADOR_OK",casos,"combinaciones frecuencia × escala con cuatro series y coincidencia de muestras. Huecos, fechas, restricciones, procedencia, CSV y riesgos OK.");
if(process.argv[2]){
 // Referencia independiente sobre EPH real e IPC del mismo candidato.
 const raiz=process.argv[2],w={};
 for(const key of ["data","datos_meta","catalogo","eph_series","manifiesto_datos"])
  vm.runInNewContext(fs.readFileSync(path.join(raiz,key+".js"),"utf8"),{window:w});
 const EPH=w.EPH_SERIES,ipc=w.ECO_DATA.ipc,md=w.ECO_META.series.ipc;
 const monthly=N.desdeOriginal("ipc",ipc,w.ECO_CAT.series.ipc,md,w.ECO_MANIF.id);
 const quarterly=N.serieEPH(EPH,"y_oc","total",w.ECO_MANIF.id);
 const pair=[serie(quarterly),serie(monthly,"media")];
 const r=cmp(pair,T,"b100"),m=r.informe;
 testMuestra(r);
 const pos=d=>Number(d.slice(0,4))*12+Number(d.slice(5,7))-1;
 const ref=[];
 EPH.q.forEach((q,i)=>{
  const mes=(+q[5]-1)*3, d=q.slice(0,4)+"-"+String(mes+1).padStart(2,"0")+"-01",k=pos(d)-pos(ipc.start);
  const v=ipc.v.slice(k,k+3),income=EPH.nat[i].y_oc;
  const parciales=[ipc.pp,md.parcial?.periodo,w.ECO_CAT.series.ipc.parcial?.periodo,...Object.keys(md.imputados||{})].filter(Boolean);
  if(k>=0&&v.length===3&&v.every(Number.isFinite)&&Number.isFinite(income)&&!parciales.some(p=>pos(p)>=pos(d)&&pos(p)<pos(d)+3))ref.push([d,income,(v[0]+v[1]+v[2])/3]);
 });
 assert.deepEqual(m.comunes,ref.map(([d])=>d));assert.ok(ref.length>30);
 for(const [d,a,b] of ref){
  const j=m.fechas.indexOf(d);eq(m.series[0].valores[j],100*a/ref[0][1]);eq(m.series[1].valores[j],100*b/ref[0][2]);
 }
 const test=cmp([serie(quarterly,"nivel_constante"),serie(monthly)],M);
 testMuestra(test);
 assert.equal(test.informe.series[0].periodos_origen_comunes,new Set(test.informe.comunes.map(d=>d.slice(0,4)+"T"+Math.ceil(+d.slice(5,7)/3))).size);
 console.log("COMPARADOR_REAL",JSON.stringify({datos:w.ECO_MANIF.id,base:m.base_comun,trimestres:ref.length,mensuales_estimados_en_comun:test.informe.comunes.length}));
}
