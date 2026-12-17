/* Adaptador explícito de calendario. El almacén conserva la historia completa. */
(function(root){
"use strict";
function preparar(payload,idx){
 const {meta:m,observaciones:o}=payload;
 const fr=String(m.frecuencia||"").toLowerCase().trim();
 const f=/^(r\/p1m|month|monthly|mensual|m)$/.test(fr)?"M":/^(r\/p3m|quarter|quarterly|trimestral|t)$/.test(fr)?"T":null;
 if(!f)throw Error("Frecuencia "+m.frecuencia+" no compatible con la malla mensual/trimestral. Podés descargar el histórico nativo.");
 if(!Array.isArray(idx)||!idx.length)throw Error("Calendario vacío");
 const map=new Map();
 for(const [date,value] of o){
  const a=/^(\d{4})-(\d{2})-01$/.exec(date);
  if(!a)throw Error("Fechas no alineadas al inicio del período; no se agregan automáticamente.");
  let t=+a[1]*12 + +a[2]-1;
  if(f==="T"){if((+a[2]-1)%3!==0)throw Error("Trimestre fuera del calendario convencional");t+=2;}
  if(map.has(t))throw Error("Período duplicado");
  if(value!=null&&!Number.isFinite(value))throw Error("Valor no finito");
  map.set(t,value);
 }
 const v=idx.map(t=>map.get(t)??null),n=v.filter(x=>x!=null).length;
 if(!n)throw Error("No hay datos dentro de la ventana del motor actual.");
 const total=o.filter(x=>x[1]!=null).length;
 const key="mas_"+Array.from(new TextEncoder().encode(m.id)).map(b=>b.toString(16).padStart(2,"0")).join("");
 return {key,meta:m,excluidas:total-n,serie:{n:m.titulo||m.id,u:m.unidad,v,f,raw:key,masiva:true,categoria:"Catálogo masivo",tipo:"sin clasificar",agg:"sinregla",src:{id:m.id,fuente:"datos.gob.ar / "+(m.fuente||m.catalogo||""),f,vintage:m.vintage||null},nota:"Serie oficial de catálogo ampliado; controles estructurales. Frecuencia y unidad nativas. Agregación trimestral no clasificada. Ventana del motor: "+n+" de "+total+" observaciones. ID fuente: "+m.id}};
}
if(typeof module==="object"&&module.exports)module.exports={preparar};else root.ECO_MASIVO_PUENTE={preparar};
})(typeof window!=="undefined"?window:globalThis);
