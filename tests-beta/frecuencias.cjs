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

{
 const assert=require("node:assert/strict"),{desagregar}=require("../motor_nativo.js");
 const s={meta:{id:"annual",frecuencia:"R/P1Y",vintage:"v1"},observaciones:[["2024-01-01",100],["2025-01-01",200]]};
 const aux={meta:{id:"aux",frecuencia:"R/P3M",vintage:"v2"},observaciones:Array.from({length:8},(_,i)=>[(2024+Math.floor(i/4))+"-"+String(1+3*(i%4)).padStart(2,"0")+"-01",10+i])};
 const spec={aggregation:"sum",method:"cholette",mode:"proportional"},z=desagregar(s,"R/P3M",aux,spec);
 assert.equal(z.meta.conversion.naturaleza,"estimado");assert.equal(z.meta.conversion.indicador.vintage,"v2");assert.equal(z.meta.id,"annual");
 assert.equal(z.observaciones.length,8);assert.equal(z.observaciones[7][0],"2025-10-01");
 for(let b=0;b<2;b++)assert.ok(Math.abs(z.observaciones.slice(b*4,b*4+4).reduce((a,x)=>a+x[1],0)-s.observaciones[b][1])<1e-8);
 assert.throws(()=>desagregar(s,"R/P3M",{...aux,observaciones:aux.observaciones.slice(1)},spec));
 assert.throws(()=>desagregar({...s,observaciones:[s.observaciones[0],["2026-01-01",200]]},"R/P3M",aux,spec));
 assert.throws(()=>desagregar(s,"R/P1M",aux,spec));
 assert.throws(()=>estimar({},[z,aux],[],{}),/aceptá expresamente/);
 const fit=estimar({ols:()=>({b:[1,2],r2:.5,p:[.1,.2]})},[z,aux],[],{exploratorio:true});assert.equal(fit.resultado.p,undefined);assert.equal(fit.variables[0].conversion.indicador.id,"aux");
 console.log("Denton nativo: calendario, restricciones, trazabilidad y consentimiento OK");
}

{
 const assert=require("node:assert/strict"),{desagregar}=require("../motor_nativo.js");
 const auxs=[0,1].map(j=>({meta:{id:"chow-"+j,frecuencia:"R/P3M",vintage:"ref"+j},observaciones:Array.from({length:36},(_,i)=>[(2000+Math.floor(i/4))+"-"+String(1+3*(i%4)).padStart(2,"0")+"-01",j?20+Math.cos(i/3)+i*i*.02:10+i*.4+Math.sin(i)])}));
 const s={meta:{id:"chow-y",frecuencia:"R/P1Y",vintage:"annual"},observaciones:Array.from({length:9},(_,i)=>[(2000+i)+"-01-01",100+5*i+4*Math.sin(i)])};
 const spec={method:"chow_lin",aggregation:"sum",rho:.6,allowNegative:true},z=desagregar(s,"R/P3M",auxs,spec);
 assert.equal(z.meta.conversion.ajuste.rho,.6);assert.equal(z.meta.conversion.ajuste.beta.length,3);assert.equal(z.meta.conversion.indicadores.length,2);assert.equal(z.meta.conversion.naturaleza,"estimado");assert.equal(z.meta.id,s.meta.id);
 for(let i=0;i<9;i++)assert.ok(Math.abs(z.observaciones.slice(i*4,i*4+4).reduce((a,x)=>a+x[1],0)-s.observaciones[i][1])<1e-8);
 assert.throws(()=>desagregar(s,"R/P3M",[auxs[0],auxs[0]],spec));assert.throws(()=>desagregar(s,"R/P3M",[{...auxs[0],observaciones:auxs[0].observaciones.slice(1)}],spec));
 assert.throws(()=>estimar({},[z,auxs[0]],[],{}),/aceptá expresamente/);
 const fit=estimar({ols:()=>({b:[1,2],r2:.5,p:[.1,.2]})},[z,auxs[0]],[],{exploratorio:true});assert.equal(fit.resultado.p,undefined);assert.equal(fit.variables[0].conversion.indicadores.length,2);
 console.log("Chow-Lin nativo: calendario multivariado, restricciones, trazabilidad y consentimiento OK");
}
