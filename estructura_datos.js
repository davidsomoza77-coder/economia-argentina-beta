/* Structural data contract: never infer longitudinal identity from repeated cross sections. */
(function(root){"use strict";
const types=["serie_temporal","corte_transversal","cortes_repetidos","panel_identificado","agregado_region_tiempo"];
const allowed={
 serie_temporal:["MCO","2SLS","VAR","ARDL","FGLS","ARIMA","VECM"],
 corte_transversal:["MCO","LOGIT","PROBIT","CUANTIL"],
 cortes_repetidos:["MCO","LOGIT","PROBIT","DID_CORTES"],
 panel_identificado:["PANEL_FE","PANEL_RE","DID_PANEL","DID_ESCALONADO"],
 agregado_region_tiempo:["PANEL_FE","PANEL_RE","DID_PANEL","DID_ESCALONADO"]
};
function temporal(periodos,frecuencia){
 if(!Array.isArray(periodos)||new Set(periodos).size!==periodos.length)throw Error("Períodos duplicados o inválidos");
 return {contrato:"ecoarg-estructura-v1",tipo:"serie_temporal",unidad:"periodo",frecuencia,periodos:periodos.length,identidad_longitudinal:false};
}
function eph(trimestres,n,macros=0){
 if(!Array.isArray(trimestres)||!trimestres.length||new Set(trimestres).size!==trimestres.length||trimestres.some(k=>!/^\d{4}T[1-4]$/.test(k))||!Number.isInteger(n)||n<0||!Number.isInteger(macros)||macros<0)throw Error("Estructura EPH inválida");
 if(macros&&trimestres.length<macros+2)throw Error("Variación temporal insuficiente para las macros");
 const pooled=trimestres.length>1;
 return {contrato:"ecoarg-estructura-v1",tipo:pooled?"cortes_repetidos":"corte_transversal",unidad:pooled?"persona-trimestre":"persona",periodos:trimestres.length,filas:n,personas_unicas:null,identidad_longitudinal:false,contexto_macro:macros?{nivel:"trimestre",variables:macros,realizaciones_temporales:trimestres.length}:null,inferencia:pooled?"omitida":"exploratoria_no_diseno_complejo"};
}
function panel(rows,op={}){
 if(!Array.isArray(rows)||!rows.length||op.identidadVerificada!==true||typeof op.fuenteIdentidad!=="string"||!op.fuenteIdentidad.trim())throw Error("Panel: requiere identidad longitudinal documentada");
 const groups=new Map(),seen=new Set(),times=new Set();
 for(const r of rows){if(!r||typeof r.id!=="string"||!r.id.trim()||typeof r.periodo!=="string"||!r.periodo.trim())throw Error("Panel: claves inválidas");const key=JSON.stringify([r.id,r.periodo]);if(seen.has(key))throw Error("Panel: clave unidad-período duplicada");seen.add(key);times.add(r.periodo);if(!groups.has(r.id))groups.set(r.id,new Set());groups.get(r.id).add(r.periodo);}
 if(groups.size<2||times.size<2||![...groups.values()].some(g=>g.size>1))throw Error("Panel: no hay variación longitudinal suficiente");
 return {contrato:"ecoarg-estructura-v1",tipo:op.agregado===true?"agregado_region_tiempo":"panel_identificado",unidad:op.agregado===true?"region-periodo":"unidad-periodo",periodos:times.size,unidades:groups.size,filas:rows.length,identidad_longitudinal:true,fuente_identidad:op.fuenteIdentidad,balanceado:[...groups.values()].every(g=>g.size===times.size)};
}
function validar(e,metodo){
 if(!e||e.contrato!=="ecoarg-estructura-v1"||!types.includes(e.tipo))throw Error("Estructura estadística no declarada");
 if(!allowed[e.tipo].includes(String(metodo).toUpperCase()))throw Error("Estimador incompatible con "+e.tipo);
 if(["panel_identificado","agregado_region_tiempo"].includes(e.tipo)&&e.identidad_longitudinal!==true)throw Error("Identidad longitudinal no verificada");
 return true;
}
const api={temporal,eph,panel,validar};if(typeof module==="object"&&module.exports)module.exports=api;else root.ECO_ESTRUCTURA=api;
})(typeof window!=="undefined"?window:globalThis);
