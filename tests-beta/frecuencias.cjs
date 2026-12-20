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

{
 const assert=require("node:assert/strict");
 const periodo=(valores,diaria=false)=>({
  meta:{frecuencia:diaria?"R/P1D":"R/P1M",unidad:"%"},
  observaciones:Array.from({length:diaria?31:3},(_,i)=>[
   diaria?`2024-01-${String(i+1).padStart(2,"0")}`:`2024-0${i+1}-01`,
   i<valores.length?valores[i]:0
  ])
 });
 for(const diaria of [false,true]){
  const capitalizar=valores=>convertir(periodo(valores,diaria),diaria?"R/P1M":"R/P3M","compuesta_pct").observaciones[0][1];
  assert.equal(capitalizar([1e158,1e158,-100]),-100);
  assert.throws(()=>capitalizar([1e158,1e158,0]),/no finita|no finito/);
  assert.throws(()=>capitalizar([1e158,-100,-101]),/inferior a -100%/);
  assert.ok(Math.abs(capitalizar([1e-16])/1e-16-1)<1e-12);
  assert.equal(capitalizar([null,-100,1e158]),null);
  const casiPerdida=-100+2**-46;
  const esperado=(100+casiPerdida)*1e156*1e156;
  assert.ok(Math.abs(capitalizar([1e158,1e158,casiPerdida])/esperado-1)<1e-12);
 }
 console.log("Capitalización: desborde intermedio, rango final, precisión y cobertura OK");
}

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

{
 const assert=require("node:assert/strict"),{muestra,estimarIV}=require("../motor_nativo.js");
 const serie=(id,vals,conversion)=>({meta:{id,frecuencia:"R/P1M",vintage:"fixture-"+id,...(conversion?{conversion}: {})},observaciones:vals.map((v,i)=>["2020-"+String(i+1).padStart(2,"0")+"-01",v])});
 const y=serie("y",Array.from({length:12},(_,i)=>3+i*2));
 const x=serie("x",[1,null,3,4,5,6,7,8,9,10,11,12]);
 const z=serie("z",[3,7,2,6,9,5,4,8,12,11,15,13]);
 const m=muestra([{serie:y,rol:"Y"},{serie:x,rol:"X",rezago:1}]);
 assert.equal(m.contrato,"ecoarg-muestra-temporal-v1");
 assert.equal(m.fechas.includes("2020-03-01"),false);
 assert.equal(m.columnas[1][m.fechas.indexOf("2020-04-01")],3);
 assert.equal(m.diagnostico.descartadas,2);
 assert.equal(m.diagnostico.huecos,1);
 assert.throws(()=>muestra([{serie:y},{serie:x,rezago:1}],{continua:true}),/huecos/);
 assert.throws(()=>muestra([{serie:y},{serie:x,rezago:-1}]),/Rezago/);
 assert.throws(()=>muestra([{serie:y},{serie:{...x,meta:{...x.meta,frecuencia:"R/P3M"}}}]),/Frecuencias|calendario/);
 const spec={y:{serie:y},endogenas:[{serie:x}],instrumentos:[{serie:z}]};
 let called=false;
 const E={ols:(v,X)=>({resid:v.map((x,i)=>x-(X[0].length===1?5: X[i][1]*.5))}),tsls:(yy,X,Z)=>{called=true;assert.equal(yy.length,11);assert.deepEqual(X[0],[1,1]);assert.deepEqual(Z[0],[1,3]);assert.deepEqual(X[1],[1,3]);assert.deepEqual(Z[1],[1,2]);return {b:[1,2],se:[.1,.2],p:[.1,.01]}}};
 const fit=estimarIV(E,spec);assert.ok(called);assert.equal(fit.resultado.primera_etapa.length,1);assert.equal(fit.metodo,"2SLS");assert.equal(fit.variables[2].rol,"Z1");assert.equal(fit.variables[2].vintage,"fixture-z");
 assert.throws(()=>estimarIV(E,{...spec,instrumentos:[]}),/identificada/);
 assert.throws(()=>estimarIV(E,{...spec,instrumentos:[{serie:x}]}),/repetidas/);
 const estimated={...z,meta:{...z.meta,conversion:{naturaleza:"estimado",desde:"R/P1Y",regla:"reparto_uniforme",observaciones_origen:1}}};
 const es={...spec,instrumentos:[{serie:estimated}]};
 assert.throws(()=>estimarIV(E,es),/aceptá expresamente/);
 const ef=estimarIV(E,es,{exploratorio:true});assert.equal(ef.resultado.se,undefined);assert.equal(ef.resultado.p,undefined);assert.equal(ef.riesgo_metodologico.variables[0].rol,"Z1");
 assert.deepEqual(estimarIV(E,es,{exploratorio:true,inferenciaConvencional:true}).resultado.p,[.1,.01]);
 console.log("Contrato universal: rezagos calendario, faltantes, roles IV, trazabilidad y consentimiento OK");
}

{
 const assert=require("node:assert/strict"),{estimarVAR,estimarARDL}=require("../motor_nativo.js");
 const mk=(id,fn)=>({meta:{id,frecuencia:"R/P1M"},observaciones:Array.from({length:36},(_,i)=>[(2020+Math.floor(i/12))+"-"+String(i%12+1).padStart(2,"0")+"-01",fn(i)])});
 const y=mk("Y",i=>10+i+Math.sin(i)),x=mk("X",i=>5+i*.2+Math.cos(i));
 const E={varFit:(Y,p)=>{assert.equal(Y.length,36);assert.equal(p,2);return {B:[[1,2,3,4,5],[2,3,4,5,6]],p,K:2,n:34,stable:true,rho:.8}},ols:(y,X,o)=>{assert.equal(y.length,34);assert.equal(X[0].length,6);assert.equal(o.time.length,34);return {b:[1,2,3,4,5,6],r2:.8,p:[.1]}}};
 const v=estimarVAR(E,[y,x],[],{p:2});assert.equal(v.fechas[0],"2020-03-01");assert.equal(v.resultado.n,34);
 const missing={...x,observaciones:x.observaciones.filter((_,i)=>i!==8)};
 assert.throws(()=>estimarVAR(E,[y,missing],[],{p:2}),/huecos/);
 const a=estimarARDL(E,[y,x],[],{p:2,q:2});assert.equal(a.variables[2].rol,"Y.L2");assert.equal(a.variables[5].rol,"X1.L2");
 const est={...x,meta:{...x.meta,conversion:{naturaleza:"estimado",desde:"R/P1Y",observaciones_origen:3}}};
 assert.throws(()=>estimarVAR(E,[y,est],[],{p:2}),/aceptá expresamente/);
 assert.equal(estimarVAR(E,[y,est],[],{p:2,exploratorio:true,inferenciaConvencional:true}).riesgo_metodologico.inferencia,"omitida");
 assert.equal(estimarARDL(E,[y,est],[],{p:2,q:2,exploratorio:true}).resultado.p,undefined);
 console.log("Adaptadores dinámicos: VAR continuo, ARDL rezagos reales y consentimiento OK");
}

{
 const assert=require("node:assert/strict"),{estimarFGLS,solicitudPython}=require("../motor_nativo.js");
 const mk=(id,fn)=>({meta:{id,frecuencia:"R/P1M",vintage:"v1"},observaciones:Array.from({length:48},(_,i)=>[(2020+Math.floor(i/12))+"-"+String(i%12+1).padStart(2,"0")+"-01",fn(i)])});
 const y=mk("Y",i=>10+i+Math.sin(i)),x=mk("X",i=>5+i*.2+Math.cos(i));
 const E={fgls:(y,X)=>{assert.equal(y.length,48);assert.equal(X[0].length,2);return {b:[1,2],se:[.1,.2],p:[.1,.01]}}};
 const fit=estimarFGLS(E,[y,x]);assert.equal(fit.metodo,"FGLS");
 const a=solicitudPython("ARIMA",[y],[],{p:2,d:1,q:0});assert.equal(a.filas.length,48);assert.equal(a.parametros.d,1);assert.equal(a.variables[0].vintage,"v1");
 const v=solicitudPython("VECM",[y,x],[],{rank:1});assert.equal(v.filas[0].length,2);assert.throws(()=>solicitudPython("VECM",[y,x],[],{rank:2}),/Orden/);
 const est={...x,meta:{...x.meta,conversion:{naturaleza:"estimado",desde:"R/P1Y",observaciones_origen:4}}};
 assert.throws(()=>estimarFGLS(E,[y,est]),/aceptá expresamente/);
 assert.equal(estimarFGLS(E,[y,est],[],{exploratorio:true}).resultado.p,undefined);
 assert.throws(()=>solicitudPython("VECM",[y,est]),/aceptá expresamente/);
 console.log("FGLS y solicitudes Python: contrato, trazabilidad y consentimiento OK");
}

{
 const assert=require("node:assert/strict"),{macroEPH}=require("../motor_nativo.js");
 const s={meta:{id:"macro",titulo:"Macro prueba",frecuencia:"R/P1M",unidad:"pesos",vintage:"v1"},observaciones:Array.from({length:12},(_,i)=>["2025-"+String(i+1).padStart(2,"0")+"-01",i+1])};
 const q=["2025T1","2025T2","2025T3"];
 const a=macroEPH(s,q,"media");assert.deepEqual(a.valores,{"2025T1":2,"2025T2":5,"2025T3":8});assert.equal(a.vintage,"v1");
 assert.deepEqual(macroEPH(s,q,"suma").valores,{"2025T1":6,"2025T2":15,"2025T3":24});
 assert.throws(()=>macroEPH(s,q,"nativa"),/regla/);
 assert.throws(()=>macroEPH({...s,observaciones:s.observaciones.filter((_,i)=>i!==4)},q,"media"),/completo/);
 assert.throws(()=>macroEPH({...s,meta:{...s.meta,conversion:{naturaleza:"estimado"}}},q,"media"),/estimados/);
 assert.throws(()=>macroEPH(s,q.slice(0,2),"media"),/tres cortes/);
 console.log("Macro EPH universal: agregación, cobertura, vintage y rechazo de imputación OK");
}

{
 const assert=require("node:assert/strict"),{macroEPH}=require("../motor_nativo.js");
 global.window=global;require("../core.js");require("../core2.js");require("../micro_laboratorio.js");
 const q=["2025T1","2025T2","2025T3"],bases={};
 for(let t=0;t<3;t++){const b={ed:[],sx:[],rg:[],es:[],y:[],w:[],wi:[],ag:[],co:[],fo:[],h:[],ne:[]};for(let i=0;i<60;i++){const age=20+i%35;b.ed.push(age);b.sx.push(1+i%2);b.rg.push(1);b.es.push(1);b.y.push(100+3*age+20*t+Math.sin(i));b.w.push(1+i%3);b.wi.push(1+i%3);b.ag.push(1+i%5);b.co.push(3);b.fo.push(1);b.h.push(40);b.ne.push(4);}bases[q[t]]=b;}
 const serie={meta:{id:"m",titulo:"Macro prueba",frecuencia:"R/P3M",vintage:"v1"},observaciones:[["2025-01-01",1],["2025-04-01",2],["2025-07-01",3]]};
 const macroUniversal=macroEPH(serie,q,"nativa"),spec={metodo:"mco",y:"ingreso",x:["edad"],q,sexo:0,region:0,edadMin:18,edadMax:65,peso:"auto",se:"hc1",deflactor:"nominal",macroUniversal};
 const fit=ECO.microEstimar(spec,bases,{},{});assert.ok(!fit.error,fit.error);assert.equal(fit.n,180);assert.equal(fit.inferencia,false);assert.equal(fit.estructura.tipo,"cortes_repetidos");assert.equal(fit.estructura.contexto_macro.realizaciones_temporales,3);assert.deepEqual(fit.trimestres.map(t=>t.macro),[1,2,3]);assert.ok(Math.abs(fit.coeficientes[2].b-20)<1e-6);
 assert.match(ECO.microEstimar({...spec,efTrimestre:true},bases,{},{}).error,/colineal/);
 assert.match(ECO.microEstimar({...spec,macroUniversal:{...macroUniversal,valores:{"2025T1":1}}},bases,{},{}).error,/completo/);
 console.log("EPH micro-macro: ajuste ponderado, trazabilidad, colinealidad y sin inferencia espuria OK");
}

{
 const assert=require("node:assert/strict");
 const q=["2025T1","2025T2","2025T3","2025T4"],bases={},v=[1,3,2,4],z=[4,2,3,1];
 for(let t=0;t<4;t++){const b={ed:[],sx:[],rg:[],es:[],y:[],w:[],wi:[],ag:[],co:[],fo:[],h:[],ne:[]};for(let i=0;i<60;i++){const age=20+i%35;b.ed.push(age);b.sx.push(1+i%2);b.rg.push(1);b.es.push(1);b.y.push(100+3*age+20*v[t]+7*z[t]+Math.sin(i));b.w.push(1+i%3);b.wi.push(1+i%3);b.ag.push(1+i%5);b.co.push(3);b.fo.push(1);b.h.push(40);b.ne.push(4);}bases[q[t]]=b;}
 const mk=(id,vals)=>({contrato:"ecoarg-macro-eph-v1",id,titulo:id,regla:"nativa",valores:Object.fromEntries(q.map((k,i)=>[k,vals[i]]))});
 const a=mk("a",v),b=mk("b",z),spec={metodo:"mco",y:"ingreso",x:["edad"],q,sexo:0,region:0,edadMin:18,edadMax:65,peso:"auto",se:"hc1",deflactor:"nominal",macroUniversales:[a,b]};
 // Replace z with an independent temporal pattern (not affine in v).
 const c=mk("c",[2,1,4,3]);for(let t=0;t<4;t++)bases[q[t]].y=bases[q[t]].y.map(x=>x-7*z[t]+7*c.valores[q[t]]);
 const f=ECO.microEstimar({...spec,macroUniversales:[a,c]},bases,{},{});assert.ok(!f.error,f.error);assert.equal(f.n,240);assert.equal(f.inferencia,false);assert.ok(Math.abs(f.coeficientes[2].b-20)<1e-6);assert.ok(Math.abs(f.coeficientes[3].b-7)<1e-6);assert.deepEqual(f.trimestres[0].macros,[1,2]);
 assert.match(ECO.microEstimar(spec,bases,{},{}).error,/colineales/);
 assert.match(ECO.microEstimar({...spec,q:q.slice(0,3)},bases,{},{}).error,/trimestres/);
 assert.match(ECO.microEstimar({...spec,macroUniversales:[a,a]},bases,{},{}).error,/distintas/);
 console.log("EPH multimacro: coeficientes ponderados, colinealidad temporal y límites OK");
}

{
 const assert=require("node:assert/strict"),E=require("../estructura_datos.js");
 const a=E.temporal(["2025-01-01","2025-02-01"],"M");assert.equal(a.tipo,"serie_temporal");assert.ok(E.validar(a,"VAR"));assert.throws(()=>E.validar(a,"PANEL_FE"),/incompatible/);
 const b=E.eph(["2025T1","2025T2","2025T3"],120000,1);assert.equal(b.contexto_macro.realizaciones_temporales,3);assert.equal(b.personas_unicas,null);assert.equal(b.inferencia,"omitida");assert.throws(()=>E.validar(b,"PANEL_FE"),/incompatible/);assert.throws(()=>E.validar(b,"VAR"),/incompatible/);
 const rows=[{id:"a",periodo:"1"},{id:"a",periodo:"2"},{id:"b",periodo:"1"},{id:"b",periodo:"2"}];
 assert.throws(()=>E.panel(rows),/documentada/);const p=E.panel(rows,{identidadVerificada:true,fuenteIdentidad:"fixture"});assert.ok(p.balanceado);assert.ok(E.validar(p,"PANEL_FE"));assert.throws(()=>E.panel([...rows,rows[0]],{identidadVerificada:true,fuenteIdentidad:"fixture"}),/duplicada/);
 console.log("Estructuras: temporal, EPH, identidad longitudinal y compatibilidad OK");
}

{
 const assert=require("node:assert/strict"),{muestra}=require("../motor_nativo.js");
 const s={meta:{id:"s",frecuencia:"R/P1M"},observaciones:[["2025-01-01",1],["2025-02-01",2]]};
 assert.equal(muestra([{serie:s}]).estructura.tipo,"serie_temporal");
 assert.throws(()=>muestra([{serie:{...s,meta:{...s.meta,estructura:"cortes_repetidos"}}}]),/microdatos/);
}

{
 const assert=require("node:assert/strict"),N=require("../motor_nativo.js");
 const data={q:["2025T1","2025T2","2025T3"],nat:[{y_f:100,reg:{1:{y_f:90}}},{y_f:200,reg:{1:{y_f:180}}},{y_f:300,reg:{1:{y_f:270}}}]};
 const s=N.serieEPH(data,"y_f","total","v1");
 assert.equal(s.meta.n,3);assert.equal(s.meta.estructura,"serie_temporal");
 assert.deepEqual(s.observaciones,[["2025-01-01",100],["2025-04-01",200],["2025-07-01",300]]);
 assert.equal(N.serieEPH(data,"y_f","1").observaciones[0][1],90);
 const ipc={meta:{id:"ipc",frecuencia:"R/P1M",vintage:"ipc-v1"},observaciones:[["2025-01-01",90],["2025-02-01",100],["2025-03-01",110],["2025-04-01",180],["2025-05-01",200],["2025-06-01",220],["2025-07-01",300],["2025-09-01",320]]};
 const z=N.deflactarEPH(s,ipc,"2025T2");
 assert.deepEqual(z.observaciones,[["2025-01-01",200],["2025-04-01",200],["2025-07-01",null]]);
 assert.equal(z.meta.n,2);assert.equal(z.meta.deflactacion.vintage,"ipc-v1");
 assert.deepEqual(z.meta.deflactacion.periodos_sin_ipc,["2025-07-01"]);
 assert.throws(()=>N.deflactarEPH(s,ipc,"2025T3"),/incompleto/);
 const m=N.muestra([{serie:z},{serie:N.convertir(ipc,"R/P3M","media"),rol:"X"}]);
 assert.equal(m.estructura.tipo,"serie_temporal");assert.equal(m.filas.length,2);assert.equal(m.variables[0].deflactacion.base,"2025T2");
 console.log("EPH agregada: calendario, regiones, deflactación, faltantes y muestra trimestral OK");
}

{
 const assert=require("node:assert/strict"),N=require("../motor_nativo.js");
 const mk=(shift=0,n=40)=>({ed:Array(n).fill(35),sx:Array(n).fill(2),rg:Array(n).fill(1),es:Array(n).fill(1),co:Array(n).fill(3),fo:Array(n).fill(1),y:Array.from({length:n},(_,i)=>i+1+shift),wi:Array(n).fill(2)});
 const bases={"2025T1":mk(),"2025T2":mk(100),"2025T3":null,"2025T4":mk(0,10)},op={estadistico:"mediana",poblacion:"formales",sexo:2,region:"1"};
 const s=N.serieEPHPersonalizada(bases,op,"fixture");assert.deepEqual(s.observaciones,[["2025-01-01",20],["2025-04-01",120],["2025-07-01",null],["2025-10-01",null]]);
 assert.equal(s.meta.derivacion.ponderador,"PONDIIO");assert.equal(s.meta.derivacion.diagnosticos[0].n_kish,40);
 assert.equal(N.serieEPHPersonalizada(bases,{...op,estadistico:"media"}).observaciones[0][1],20.5);
 assert.equal(N.serieEPHPersonalizada(bases,{...op,estadistico:"percentil",percentil:90}).observaciones[0][1],36);
 assert.throws(()=>N.serieEPHPersonalizada(bases,{...op,sexo:1}),/muestra suficiente/);
 assert.throws(()=>N.serieEPHPersonalizada(bases,{...op,percentil:100}),/inválidos/);
 console.log("EPH personalizada: media, mediana, P90, ponderación, filtros y faltantes OK");
}

{
 const assert=require("node:assert/strict"),N=require("../motor_nativo.js");
 const raw={f:"T",start:"2024-03",v:[1,2,3,4],pp:"2024-12"},cat={f:"T",unidad:"índice",nombre:"Trimestral"};
 const s=N.desdeOriginal("prueba",raw,cat,null,"v1");
 assert.deepEqual(s.observaciones,[["2024-01-01",1],["2024-04-01",2],["2024-07-01",3]]);
 assert.equal(s.meta.n,3);
 console.log("Original trimestral: excluye período parcial declarado al cierre del trimestre OK");
}

{
 const assert=require("node:assert/strict"),P=require("../panel_universal.js");
 const rows=Array.from({length:24},(_,i)=>({id:String(Math.floor(i/6)),periodo:String(i%6),x:[(i%6)**2+Math.floor(i/6)*(i%6)],y:3*((i%6)**2+Math.floor(i/6)*(i%6))+2*Math.floor(i/6)+(i%6)}));
 const op={identidadVerificada:true,fuenteIdentidad:"fixture",tiempo:true};
 const fit=P.estimar(ECO,rows,op);assert.ok(Math.abs(fit.b[0]-3)<1e-9);assert.equal(fit.se,null);
 assert.throws(()=>P.estimar(ECO,rows,{...op,identidadVerificada:false}),/identidad/);
 assert.throws(()=>P.estimar(ECO,[...rows,rows[0]],op),/duplicada/);
 assert.throws(()=>P.estimar(ECO,rows.slice(1),op),/balanceado/);
 assert.throws(()=>P.estimar(ECO,rows.map(r=>({...r,x:[Number(r.periodo)]})),op),/absorbido/);
 console.log("Panel FE: identidad, duplicados, balance, absorción y pocos clusters OK");
}

{
 const assert=require("node:assert/strict"),N=require("../motor_nativo.js");
 const series=(id,f,observaciones)=>({meta:{id,frecuencia:f,unidad:"índice"},observaciones});
 const a=series("may","R/P6M",[["2020-05-01",1],["2020-11-01",2],["2021-05-01",3],["2022-05-01",5]]);
 const b=series("jan","R/P6M",[["2020-01-01",10],["2020-07-01",20],["2021-01-01",30],["2022-01-01",50]]);
 assert.equal(N.preparar(a).fase,4);assert.deepEqual(N.transformar(a,"dif").map(x=>x[1]),[null,1,1,null]);assert.equal(N.malla(a).find(x=>x[0]==="2021-11-01")[1],null);
 assert.throws(()=>N.muestra([{serie:a},{serie:b}]),/Fases/);assert.throws(()=>N.alinear([a,b]),/Fases/);assert.throws(()=>N.convertir(a,"R/P1Y","media"),/no civil/);
 assert.throws(()=>N.preparar(series("bad","R/P6M",[["2020-05-01",1],["2020-12-01",2]])),/Fase/);
 assert.deepEqual(N.muestra([{serie:a,rol:"Y"},{serie:a,rol:"X",rezago:1}]).fechas,["2020-11-01","2021-05-01"]);
 const annual=series("annual","R/P1Y",[["2020-11-01",2],["2021-11-01",3]]);assert.equal(N.preparar(annual).fase,10);assert.throws(()=>N.convertir(annual,"R/P3M","nivel_constante"),/no civil/);
 const obs=Array.from({length:91},(_,i)=>[new Date(Date.UTC(2024,0,1+i)).toISOString().slice(0,10),i+1]),daily=series("d","R/P1D",obs);
 const civil=N.convertir(daily,"R/P1M","media");assert.deepEqual(civil.observaciones,[["2024-01-01",16],["2024-02-01",46],["2024-03-01",76]]);assert.equal(civil.meta.conversion.cobertura_no_verificada,false);assert.equal(civil.cobertura_diaria[1].dias_civiles,29);assert.equal(N.convertir(daily,"R/P3M","suma").observaciones[0][1],4186);
 const sparse=series("s","R/P1D",obs.filter(([d])=>![0,6].includes(new Date(d+"T00:00:00Z").getUTCDay())));assert.ok(N.convertir(sparse,"R/P1M","media").observaciones.every(r=>r[1]===null));
 const z=N.convertir(sparse,"R/P1M","media_observada");assert.equal(z.meta.conversion.cobertura_no_verificada,true);assert.equal(z.observaciones[2][1],null);assert.ok(z.observaciones[1][1]>0);assert.throws(()=>N.muestra([{serie:z}]),/aceptá expresamente/);assert.equal(N.muestra([{serie:z}],{exploratorio:true}).riesgo_metodologico.inferencia,"omitida");
 const q=N.convertir(sparse,"R/P1M","cierre_observado");assert.equal(q.observaciones[1][1],60);assert.equal(q.cobertura_diaria[1].ultima_observacion,"2024-02-29");assert.throws(()=>N.convertir(sparse,"R/P1M","reparto_uniforme"),/Diaria/);
 console.log("Calendarios de fase fija y agregación diaria: fechas, cobertura, bisiesto, bordes, no imputación y consentimiento OK");
}

{
 const assert=require("node:assert/strict"),N=require("../motor_nativo.js"),E=global.ECO;
 const y={meta:{id:"first_only",frecuencia:"R/P1Y"},observaciones:Array.from({length:14},(_,i)=>[(1993+i)+"-01-01",i===0?3.6:0])};
 const x={meta:{id:"x",frecuencia:"R/P1Y"},observaciones:y.observaciones.map(([d],i)=>[d,Math.sin(i*1.7)+.1*i])};
 assert.throws(()=>N.estimarARDL(E,[y,x],[],{p:1,q:1}),/constante después/);
 const a={...y,observaciones:y.observaciones.map(([d],i)=>[d,i===13?3.6:0])};
 assert.throws(()=>N.estimarVAR(E,[a,x],[],{p:1}),/constante en la ventana/);
 const review={...x,meta:{...x.meta,frecuencia_declarada:"R/P1Y",revision_frecuencia:{nota:"fixture"}}};
 assert.throws(()=>N.muestra([{serie:review}]),/advertencia/);
 const m=N.muestra([{serie:review}],{exploratorio:true});assert.equal(m.riesgo_metodologico.inferencia,"omitida");assert.equal(m.variables[0].revision_frecuencia.nota,"fixture");assert.throws(()=>N.convertir(review,"R/P3M","nivel_constante"),/revisión/);
 console.log("Restricciones de rango y variación: VAR y ARDL; frecuencia discrepante controlada OK");
}

{
 const assert=require("node:assert/strict"),N=require("../motor_nativo.js");
 global.ECO_NATIVO=N;require("../utilizabilidad.js");
 const make=(id,n,fun)=>({meta:{id,frecuencia:"R/P1M",unidad:"fixture"},observaciones:Array.from({length:n},(_,i)=>[(2000+Math.floor(i/12))+"-"+String(i%12+1).padStart(2,"0")+"-01",fun(i)])});
 const a=make("a",36,i=>Math.sin(i)+i/10),b=make("b",36,i=>Math.cos(i*1.5)),c=make("c",36,()=>0);
 assert.throws(()=>N.solicitudPython("ARIMA",[a],[],{p:12,q:12}),/orden solicitado/);
 assert.throws(()=>N.solicitudPython("VECM",[a,b],[],{k_ar_diff:12}),/orden solicitado/);
 assert.throws(()=>N.solicitudPython("ARIMA",[c]),/constante/);
 assert.throws(()=>N.solicitudPython("VECM",[a,c]),/constante/);
 const profile=ECO_UTILIZABILIDAD.profile(c);assert.equal(profile.transformaciones.niv.constante,true);assert.equal(Object.keys(profile.metodos).length,8);assert.equal(profile.metodos.MCO_Y.estado,"sin requisitos mínimos");
 console.log("Ficha de series constantes y límites de solicitud Python OK");
}

{
 // M, T, S y A. El oráculo recorre fechas civiles sin usar el conversor.
 const assert=require("node:assert/strict"), N=require("../motor_nativo.js");
 const steps={"R/P1M":1,"R/P3M":3,"R/P6M":6,"R/P1Y":12};
 const date=i=>new Date(Date.UTC(2008,i,1)).toISOString().slice(0,10);
 const make=(f,n,fn)=>({meta:{id:f,vintage:"sintético",frecuencia:f},observaciones:Array.from({length:n},(_,i)=>[date(i*steps[f]),fn(i)])});
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8*Math.max(1,Math.abs(b)),a+" != "+b);
 let pares=0,simples=0,avanzadas=0;
 for(const [a,h] of Object.entries(steps))for(const [b,k] of Object.entries(steps)){
  if(h===k)continue;
  pares++;
  const origen=make(a,108/h,i=>5+i%11+Math.sin(i)), copia=structuredClone(origen);
  const rules=h<k?["suma","media","cierre","compuesta_pct"]:["reparto_uniforme","nivel_constante","tasa_equivalente_pct"];
  assert.deepEqual(N.reglas(a,b).map(r=>r[0]),rules);
  for(const regla of rules){
   const z=N.convertir(origen,b,regla);
   assert.equal(z.meta.n,108/k);
   assert.equal(z.meta.conversion.desde,a);assert.equal(z.meta.conversion.hasta,b);
   assert.equal(z.meta.conversion.naturaleza,h<k?"agregado":"estimado");
   z.observaciones.forEach(([d,v],i)=>{
    const j=Math.floor(i*k/h),n=Math.max(1,k/h);
    const g=origen.observaciones.slice(j,j+n),val=g.map(r=>r[1]);
    assert.equal(d,date(i*k));
    assert.deepEqual(z.periodos_origen[i],[d,g.map(r=>r[0])]);
    const sum=val.reduce((p,q)=>p+q,0);
    const expected={suma:sum,media:sum/n,cierre:val.at(-1),compuesta_pct:100*(val.reduce((p,q)=>p*(1+q/100),1)-1),
      reparto_uniforme:val[0]*k/h,nivel_constante:val[0],tasa_equivalente_pct:100*((1+val[0]/100)**(k/h)-1)};
    near(v,expected[regla]);
   });
   const missing=structuredClone(origen);missing.observaciones.splice(1,1);
   const m=N.convertir(missing,b,regla);
   assert.equal(m.observaciones.filter(r=>r[1]===null).length,Math.max(1,h/k));
   if(h>k)assert.throws(()=>N.muestra([{serie:z}]),/aceptá expresamente/);
   simples++;
  }
  if(h>k){
   const aux=make(b,108/k,i=>23+Math.cos(1.5*i)+0.2*i);
   for(const method of ["denton","cholette","chow_lin"]){
    const z=N.desagregar(origen,b,aux,{method,aggregation:"sum",mode:"additive",rho:0.3,allowNegative:true});
    assert.equal(z.meta.conversion.indicador.id,b);
    assert.equal(z.meta.conversion.naturaleza,"estimado");
    assert.equal(z.observaciones.length,108/k);
    origen.observaciones.forEach(([d,v],i)=>{
     const g=z.observaciones.slice(i*h/k,(i+1)*h/k);
     assert.equal(g[0][0],d);near(g.reduce((p,q)=>p+q[1],0),v);
     g.forEach(([key],j)=>assert.equal(key,date(i*h+j*k)));
    });
    assert.throws(()=>N.muestra([{serie:z}]),/aceptá expresamente/);
    const gap=structuredClone(aux);gap.observaciones.splice(2,1);
    assert.throws(()=>N.desagregar(origen,b,gap,{method,aggregation:"sum",allowNegative:true}));
    avanzadas++;
   }
   const x=make(a,6,i=>[-100,-60,-0.5,0,2,1000][i]);
   const rates=N.convertir(x,b,"tasa_equivalente_pct");
   x.observaciones.forEach(([,v],i)=>near(100*((1+rates.observaciones[i*h/k][1]/100)**(h/k)-1),v));
   assert.throws(()=>N.convertir(make(a,2,()=>-101),b,"tasa_equivalente_pct"),/-100/);
  }
  assert.deepEqual(origen,copia);
 }
 assert.deepEqual([pares,simples,avanzadas],[12,42,18]);
 console.log("FRECUENCIAS_M_T_S_A",JSON.stringify({pares,simples,avanzadas}));
}
