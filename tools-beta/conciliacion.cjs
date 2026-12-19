"use strict";
const ica=require("./ica_20261218.json");
const ok=(x,s)=>{if(!x)throw Error("Conciliación inválida. "+s)};
const coincide=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6;
const resultados=["archivo","api","otro","ambos","sin_fecha","sin_valor"];
function comprobarCSV(entry,fuente,via,proof,m){
 ok(/^https:\/\/infra\.datos\.gob\.ar\/catalog\/sspm\/dataset\/\d+\/distribution\/\d+\.\d+\/download\/[\w.-]+\.csv$/.test(fuente.url)&&
    /^[a-f0-9]{64}$/.test(fuente.sha256)&&Number.isFinite(Date.parse(fuente.consulta)),m.id);
 if(entry.resultado==="historia"){
  ok(via?.control==="sin_respuesta"&&entry.comunes===m.n&&entry.ultimo>=m.fin,m.id);
 }else{
  const keys=Object.keys(entry.conteos);
  ok(via?.control==="revision"&&entry.respuesta===proof.sha256&&entry.ejemplo[0]===via.ejemplo[0]&&
     keys.every(k=>resultados.includes(k)&&Number.isSafeInteger(entry.conteos[k])&&entry.conteos[k]>0)&&
     keys.reduce((n,k)=>n+entry.conteos[k],0)===via.diferencias&&entry.resultado===(keys.length===1?keys[0]:"mixto"),m.id);
 }
 const {respuesta,...rest}=entry;
 return {...rest,...fuente};
}

function ajustar({m,rows,fields,via,proof,control,masivo,stats}){
 const entry=control?.series[m.id];
 if(entry){
  fields.csv=comprobarCSV(entry,control.fuentes[entry.distribucion],via,proof,m);
  stats.csv++;
  stats.resultados[entry.resultado]=(stats.resultados[entry.resultado]||0)+1;
  if(entry.resultado==="historia")stats.observaciones_csv+=entry.comunes;
  else stats.periodos+=via.diferencias;
 }
 // Verificar un contraste histórico sólo si sigue valiendo para este par de observaciones.
 const ref=ica.series[m.id];
 if(ref&&masivo===ica.masivo&&via?.control==="revision"&&via.diferencias===1&&ref.periodo===via.ejemplo[0]&&
    coincide(ref.archivo,via.ejemplo[1])&&coincide(ref.api,via.ejemplo[2])&&fields.csv&&coincide(ref.csv,fields.csv.ejemplo[1])){
   fields.ica={...ref,edicion:ica.edicion};
   stats.fob++;
 }
 const p=ica.agregados[m.id];
 if(!p||m.dataset!=="75"||m.frecuencia!==p.frecuencia||m.unidad!=="Millones de dólares"||
    m.fuente!=="Instituto Nacional de Estadística y Censos (INDEC)")return false;
 const referencia=Object.entries(p.valores);
 const diferencias=[];
 let comparados=0;
 const b=new Map(rows),adicional=new Map(via?.extra||[]);
 for(const [fecha,oficial] of referencia){
   const adicionalUsado=adicional.has(fecha),valor=adicionalUsado?adicional.get(fecha):b.get(fecha);
   if(!Number.isFinite(valor))continue;
   comparados++;
   if(!coincide(valor,oficial))diferencias.push({fecha,valor,oficial,origen:adicionalUsado?"ampliacion":"archivo"});
 }
 if(!comparados)return false;
 fields.contraste_indec={edicion:ica.edicion,rubro:p.rubro,columna:p.columna,comparados,diferencias,
   hasta:referencia.at(-1)[0],fuente:ica.fuentes["anexo_cuadros_18_12_26.xls"].url};
 stats.agregados++;
 if(diferencias.length)stats.alertas++;
 return diferencias.length>0;
}
module.exports={ajustar,comprobarCSV,fuentes:ica.fuentes};
