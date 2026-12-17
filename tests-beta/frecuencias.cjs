const {convertir,estimar,desdeOriginal}=require("../motor_nativo.js");
function fixture(convertir,estimar){
 const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}))};
 const s={meta:{id:"a",frecuencia:"R/P1Y",unidad:"pesos",vintage:"fixture"},observaciones:[["2024-01-01",1200],["2026-01-01",2400]]};
 const m=convertir(s,"R/P1M","reparto_uniforme");eq(m.observaciones.length,36);eq(m.meta.id,"a");eq(m.meta.conversion.naturaleza,"estimado");eq(m.observaciones.slice(0,12).reduce((a,x)=>a+x[1],0),1200);eq(m.observaciones.slice(12,24).every(x=>x[1]===null),true);
 const q=convertir(s,"R/P3M","nivel_constante");eq(q.observaciones.slice(0,4).map(x=>x[1]),[1200,1200,1200,1200]);
 const raw={meta:{id:"b",frecuencia:"R/P1M"},observaciones:[["2024-01-01",10],["2024-02-01",20],["2024-03-01",30],["2024-04-01",40],["2024-06-01",60]]};
 eq(convertir(raw,"R/P3M","suma").observaciones,[["2024-01-01",60],["2024-04-01",null]]);
 eq(convertir(raw,"R/P3M","media").observaciones[0][1],20);eq(convertir(raw,"R/P3M","cierre").observaciones[0][1],30);
 if(Math.abs(convertir(raw,"R/P3M","compuesta_pct").observaciones[0][1]-71.6)>1e-10)throw Error("capitalización");
 for(const f of [()=>convertir(m,"R/P3M","suma"),()=>convertir(s,"R/P1D","reparto_uniforme"),()=>convertir(raw,"R/P3M","reparto_uniforme"),()=>estimar({},[m,m],[],{})]){let blocked=false;try{f()}catch{blocked=true}eq(blocked,true)}
 const x={...m,meta:{...m.meta,id:"c"}};const stub={ols:()=>({b:[1,2],r2:.5,se:[1,1],p:[.01,.01],t:[2,2]})};
 const fit=estimar(stub,[m,x],[],{exploratorio:true});eq(fit.resultado.b,[1,2]);eq(fit.resultado.p,undefined);eq(fit.exploratorio,true);eq(fit.riesgo_metodologico.inferencia,"omitida");
 const conditional=estimar(stub,[m,x],[],{exploratorio:true,inferenciaConvencional:true});eq(conditional.resultado.p,[.01,.01]);eq(conditional.riesgo_metodologico.inferencia,"convencional_condicional_no_validada");eq(conditional.riesgo_metodologico.variables.length,2);eq(conditional.riesgo_metodologico.variables[0].observaciones_origen_disponibles,2);
 let blocked=false;try{estimar(stub,[m,x],[],{inferenciaConvencional:true})}catch{blocked=true}eq(blocked,true);
}
fixture(convertir,estimar);console.log("Conversion temporal: conservación, faltantes, capitalización, trazabilidad e inferencia OK");

const old=desdeOriginal("test",{f:"T",start:"2024-06",v:[1,null,3],pp:"2024-10"},{f:"T",nombre:"Original",unidad:"%"},{origen:[{desde:"2024-06",hasta:"2024-06",fuente:"INDEC"}]},"v1");
require("node:assert/strict").deepEqual(old.observaciones,[["2024-04-01",1],["2024-07-01",null]]);
require("node:assert/strict").equal(old.procedencia[0][1],"INDEC");
require("node:assert/strict").equal(old.meta.n,1);
console.log("Adaptador de series originales: calendario, nulos, parciales y procedencia OK");
