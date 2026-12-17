/* On-demand numerical usability of the selected real series, using synthetic control regressors only. */
(function(root){"use strict";
const N=root.ECO_NATIVO,E=root.ECO,finite=Number.isFinite,TR=["niv","vp","vi","dif","log","b100"];
function profile(s){
 const calendar=N.preparar(s),out={id:s.meta.id,vintage:s.meta.vintage||null,frecuencia:s.meta.frecuencia,fase:calendar.fase,transformaciones:{},metodos:{},advertencias:[]};
 for(const tr of TR){try{const m=N.muestra([{serie:s,rol:"Y",transformacion:tr}],{exploratorio:true}),v=m.columnas[0];let run=0,best=0,from=0,to=0,pairs=0,min=Infinity,max=-Infinity;
 for(let i=0;i<v.length;i++){min=Math.min(min,v[i]);max=Math.max(max,v[i]);const adj=i>0&&m.time[i]===m.time[i-1]+1;run=adj?run+1:1;pairs+=+adj;if(run>best){best=run;from=i-run+1;to=i;}}
 const scale=Math.max(Math.abs(min),Math.abs(max));out.transformaciones[tr]={n:v.length,distintos:new Set(v).size,constante:v.length>0&&min===max,casi_constante:v.length>0&&min!==max&&scale>0&&max/scale-min/scale<=1e-12,pares:pairs,racha:best,desde:best?m.fechas[from]:null,hasta:best?m.fechas[to]:null};}catch(e){out.transformaciones[tr]={n:0,distintos:0,racha:0,error:String(e.message||e)};}}
 if(calendar.fase)out.advertencias.push("Fase no civil: no convertir ni combinar con otras fases sin definición económica.");
 if(s.meta.revision_frecuencia)out.advertencias.push(s.meta.revision_frecuencia.nota);if(s.meta.correccion_frecuencia){out.correccion_frecuencia=s.meta.correccion_frecuencia;out.advertencias.push("Frecuencia de origen corregida: "+s.meta.correccion_frecuencia.nota);}if(!s.meta.unidad)out.advertencias.push("Unidad no declarada.");
 if(s.meta.conversion?.naturaleza==="estimado"||s.meta.conversion?.cobertura_no_verificada)out.advertencias.push("Representación de cobertura no verificada o estimada; exige consentimiento e inferencia omitida por defecto.");
 function fixture(kind){let seed=kind===1?487211:kind===2?195829:738391;const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296-.5;};return {meta:{id:"fixture-"+kind,frecuencia:s.meta.frecuencia,unidad:"control",estructura:"serie_temporal"},observaciones:s.observaciones.map(([d])=>[d,rand()+.13*Math.sin(rand()*20)])};}
 function valid(f){const r=f?.resultado;if(!r?.b?.every(finite)||r.r2!==undefined&&!finite(r.r2)||r.se!==undefined&&!r.se.every(finite))throw Error("Resultado no finito");}
 for(const key of ["MCO_Y","MCO_X","2SLS_Y","FGLS_Y","VAR_1","ARDL_11","ARIMA","VECM"]){
 const python=key==="ARIMA"||key==="VECM",eligible=Object.entries(out.transformaciones).filter(([_,v])=>!v.error&&!v.constante&&!v.casi_constante&&v.distintos>1&&(python?calendar.f!=="D"&&v.racha>=30:key==="VAR_1"?v.racha>=9:key==="ARDL_11"?v.pares>=9:v.n>=7));
 const intentos=[];let status={estado:"sin requisitos mínimos",motivo:python?"30 períodos continuos y frecuencia no diaria":key==="VAR_1"?"9 períodos continuos":key==="ARDL_11"?"9 pares consecutivos":"7 observaciones no constantes"};
 for(const [tr,p] of eligible){try{const x=fixture(1),z=fixture(2),y=fixture(3),op={se:"hc1",exploratorio:true};let fit;
 if(key==="MCO_Y")fit=N.estimar(E,[s,x],[tr,"niv"],op);
 if(key==="MCO_X")fit=N.estimar(E,[y,s],["niv",tr],op);
 if(key==="FGLS_Y")fit=N.estimarFGLS(E,[s,x],[tr,"niv"],op);
 if(key==="2SLS_Y"){const map=new Map(z.observaciones);x.observaciones=x.observaciones.map(([d,v])=>[d,v+.8*map.get(d)]);fit=N.estimarIV(E,{y:{serie:s,transformacion:tr},endogenas:[{serie:x}],instrumentos:[{serie:z}]},op);}
 if(key==="ARDL_11")fit=N.estimarARDL(E,[s,x],[tr,"niv"],{...op,p:1,q:1});
 if(key==="VAR_1"){fit=N.estimarVAR(E,[s,x],[tr,"niv"],{...op,p:1,desde:p.desde,hasta:p.hasta});if(!fit.resultado.B.every(r=>r.every(finite))||!finite(fit.resultado.rho))throw Error("VAR no finito");}
 else if(python){fit=N.solicitudPython(key,key==="ARIMA"?[s]:[s,x],key==="ARIMA"?[tr]:[tr,"niv"],{...op,p:1,q:0,d:0,k_ar_diff:1,rank:1,desde:p.desde,hasta:p.hasta});if(fit.filas.length>10000)throw Error("Más de 10000 períodos");}
 else valid(fit);
 status={estado:python?"solicitud válida":"prueba aprobada",tr,exploratorio:!!fit.riesgo_metodologico,n:fit.fechas.length,desde:fit.fechas[0],hasta:fit.fechas.at(-1)};break;
 }catch(e){intentos.push({tr,error:String(e.message||e)});status={estado:intentos.every(v=>/constante|colineal|rango/i.test(v.error))?"restricción de variación o rango":"rechazado",motivo:intentos.map(v=>v.tr+": "+v.error).join(" · "),tr,intentos};}}
 out.metodos[key]=status;
 }
 return out;
}
root.ECO_UTILIZABILIDAD={profile};
})(window);
