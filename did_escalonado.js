/* Group-time differences with a fixed cohort-specific baseline g-1.
   Balanced, identified units; no already-treated controls. Point estimates only. */
(function(root){"use strict";
const S=root.ECO_ESTRUCTURA||(typeof module==="object"&&module.exports?require("./estructura_datos.js"):null);
const finite=Number.isFinite,mean=v=>v.reduce((s,x)=>s+x,0)/v.length;
function estimar(rows,op={}){
 if(!Array.isArray(rows)||rows.length<12||rows.length>50000)throw Error("DiD escalonado: tamaño de panel inválido");
 const estructura=S.panel(rows,op);S.validar(estructura,"DID_ESCALONADO");
 if(!estructura.balanceado)throw Error("DiD escalonado: requiere panel balanceado, sin imputación");
 if(op.disenoConfirmado!==true)throw Error("Confirmá tratamiento absorbente, comparabilidad y calendario de adopción");
 const periods=op.periodos;if(!Array.isArray(periods)||periods.length!==estructura.periodos||periods.length<3||periods.length>120||periods.some(p=>typeof p!=="string"||!p.trim())||new Set(periods).size!==periods.length)throw Error("Calendario ordenado explícito requerido");
 if(!["nunca","no_tratado_aun"].includes(op.control))throw Error("Elegí grupo de comparación");
 const idx=new Map(periods.map((p,i)=>[p,i])),units=new Map();
 for(const r of rows){
  if(!idx.has(r.periodo)||!finite(r.y)||!(r.adopcion===null||idx.has(r.adopcion)))throw Error("Período, resultado o adopción inválida");
  const g=r.adopcion===null?Infinity:idx.get(r.adopcion);
  if(g===0)throw Error("Cohorte tratada desde el primer período: sin base previa");
  if(!units.has(r.id))units.set(r.id,{g,y:new Map()});
  const u=units.get(r.id);if(u.g!==g)throw Error("Adopción inconsistente dentro de unidad");u.y.set(idx.get(r.periodo),r.y);
 }
 const U=[...units.values()];if(U.some(u=>u.y.size!==periods.length))throw Error("Calendario incompleto");
 const cohorts=[...new Set(U.filter(u=>finite(u.g)).map(u=>u.g))].sort((a,b)=>a-b);
 if(!cohorts.length)throw Error("No hay cohortes tratadas");
 if(op.control==="nunca"&&U.filter(u=>!finite(u.g)).length<2)throw Error("No hay suficientes controles nunca tratados");
 const celdas=[],min=2;
 for(const g of cohorts){
  const G=U.filter(u=>u.g===g),b=g-1;
  if(G.length<min)throw Error("Cohorte con menos de dos unidades: "+periods[g]);
  for(let t=0;t<periods.length;t++){
   const C=U.filter(u=>u.g!==g&&(op.control==="nunca"?!finite(u.g):u.g>Math.max(t,b)));
   const evento=t-g,base={cohorte:periods[g],periodo:periods[t],base:periods[b],evento,n_tratado:G.length,n_control:C.length};
   if(C.length<min){celdas.push({...base,att:null,estado:"sin_soporte"});continue;}
   const dg=mean(G.map(u=>u.y.get(t)-u.y.get(b))),dc=mean(C.map(u=>u.y.get(t)-u.y.get(b))),att=dg-dc;
   if(!finite(att))throw Error("Contraste no finito");
   celdas.push({...base,att,cambio_tratado:dg,cambio_control:dc,estado:t===b?"referencia":t<g?"placebo_previo":"post"});
  }
 }
 const eventos=[...new Set(celdas.map(c=>c.evento))].sort((a,b)=>a-b).map(evento=>{
  const all=celdas.filter(c=>c.evento===evento),ok=all.filter(c=>c.att!==null),peso=ok.reduce((s,c)=>s+c.n_tratado,0);
  return {evento,att:peso?ok.reduce((s,c)=>s+c.att*c.n_tratado,0)/peso:null,cohortes:ok.map(c=>c.cohorte),cohortes_posibles:all.length,unidades_tratadas:peso};
 });
 if(!celdas.some(c=>c.estado==="post"))throw Error("No hay soporte para efectos posteriores");
 return {metodo:"DID_ESCALONADO",estructura,periodos:[...periods],control:op.control,cohortes:cohorts.map(g=>({cohorte:periods[g],n:U.filter(u=>u.g===g).length})),celdas,eventos,se:null,inferencia:"omitida",advertencias:["Estimador simple de contrastes grupo-tiempo con base fija g−1, no implementación completa de Callaway-Sant'Anna.","No se usan unidades ya tratadas como controles. Los períodos sin soporte se mantienen nulos.","Agregación dinámica ponderada por cantidad de unidades de cada cohorte con soporte; la composición cambia según el horizonte.","Los contrastes previos son placebos descriptivos, no pruebas de tendencias paralelas.","Interpretación causal exige tendencias paralelas específicas de cohorte, ausencia de anticipación e interferencia, tratamiento absorbente y comparabilidad. Inferencia y bandas simultáneas pendientes."]};
}
const api={estimar};if(typeof module==="object"&&module.exports)module.exports=api;else root.ECO_DID_ESCALONADO=api;
})(typeof window!=="undefined"?window:globalThis);
