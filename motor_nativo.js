/* Calendario nativo universal: no imputa, no replica ni agrega períodos. */
(function(root){"use strict";
const frec=x=>({"R/P1D":"D","R/P1M":"M","R/P3M":"T","R/P6M":"S","R/P1Y":"A"}[String(x).toUpperCase()]||null);
function fecha(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error("Fecha inválida");const d=new Date(s+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s)throw Error("Fecha inválida: "+s);return d;}
function prev(s,f,anual){
 const d=fecha(s),y=d.getUTCFullYear(),m=d.getUTCMonth(),day=d.getUTCDate();
 if(f==="D"){if(anual){d.setUTCFullYear(y-1);if(d.getUTCMonth()!==m||d.getUTCDate()!==day)return null;}else d.setUTCDate(day-1);return d.toISOString().slice(0,10);}
 if(!["M","T","S","A"].includes(f))throw Error("Frecuencia no compatible");
 const lag=anual?12:({M:1,T:3,S:6,A:12}[f]);
 d.setUTCDate(1);d.setUTCMonth(m-lag);return d.toISOString().slice(0,10);
}
function preparar(s){const f=frec(s.meta.frecuencia);if(!f)throw Error("Frecuencia desconocida: "+s.meta.frecuencia);const seen=new Set();let prior="";
 const obs=s.observaciones.map(([d,v])=>{const x=fecha(d),m=x.getUTCMonth();if(seen.has(d)||d<=prior)throw Error("Fechas duplicadas o desordenadas");if(f!=="D"&&(x.getUTCDate()!==1||(f==="T"&&m%3!==0)||(f==="S"&&m%6!==0)||(f==="A"&&m!==0)))throw Error("Fecha no alineada al calendario de "+f);if(v!==null&&!Number.isFinite(v))throw Error("Valor inválido");seen.add(d);prior=d;return [d,v]});
 return {f,obs};
}
function transformar(s,tr="niv"){const {f,obs}=preparar(s),by=new Map(obs),base=obs.find(([,v])=>v!==null)?.[1];
 if(!["niv","vp","vi","dif","log","b100"].includes(tr))throw Error("Transformación desconocida");
 return obs.map(([d,v])=>{let z=null;if(v!==null){if(tr==="niv")z=v;else if(tr==="log")z=v>0?Math.log(v):null;else if(tr==="b100")z=base>0?v/base*100:null;else {const a=by.get(prev(d,f,tr==="vi"));if(a!=null)z=tr==="dif"?v-a:a!==0?(v/a-1)*100:null;}}return [d,Number.isFinite(z)?z:null];});
}
function alinear(series,transformaciones=[]){if(!series.length)return {fechas:[],columnas:[]};const f=preparar(series[0]).f;if(series.some(s=>preparar(s).f!==f))throw Error("Frecuencias distintas: declarar una agregación antes de combinar");const maps=series.map((s,i)=>new Map(transformar(s,transformaciones[i]||"niv")));const fechas=[...maps[0].keys()].filter(d=>maps.every(m=>m.get(d)!=null));return {f,fechas,columnas:maps.map(m=>fechas.map(d=>m.get(d)))};}
function malla(s,tr="niv"){
 const {f,obs}=preparar(s);if(!obs.length)return [];
 const values=new Map(transformar(s,tr)),end=obs.at(-1)[0],d=fecha(obs[0][0]),out=[];
 for(let k=0;k<200000;k++){
  const key=d.toISOString().slice(0,10);if(key>end)return out;out.push([key,values.get(key)??null]);
  if(f==="D")d.setUTCDate(d.getUTCDate()+1);else d.setUTCMonth(d.getUTCMonth()+({M:1,T:3,S:6,A:12}[f]));
 }
 throw Error("Historia excede límite de períodos para graficar");
}
function periodo(d,f){const x=fecha(d),m=x.getUTCFullYear()*12+x.getUTCMonth();return f==="D"?Math.floor(+x/86400000):Math.floor(m/({M:1,T:3,S:6,A:12}[f]));}
function estimar(E,series,transformaciones=[],op={}){
 if(series.length<2||series.length>7)throw Error("Elegir una dependiente y entre 1 y 6 regresores");
 const {f,fechas,columnas}=alinear(series,transformaciones),keep=fechas.map((d,i)=>i).filter(i=>(!op.desde||fechas[i]>=op.desde)&&(!op.hasta||fechas[i]<=op.hasta));
 const y=keep.map(i=>columnas[0][i]),X=keep.map(i=>[1,...columnas.slice(1).map(c=>c[i])]),dates=keep.map(i=>fechas[i]);
 if(y.length<series.length+5)throw Error("Muy pocas observaciones completas");
 const se=op.se||"hac";if(!["clasico","hc1","hac"].includes(se))throw Error("Tipo de error estándar no admitido");
 const fit=E.ols(y,X,{se,time:dates.map(d=>periodo(d,f))});if(!fit)throw Error(E.olsErr||"No se pudo estimar");
 return {frecuencia:f,fechas:dates,variables:series.map((s,i)=>({id:s.meta.id,vintage:s.meta.vintage||null,armonizacion:s.meta.armonizacion||null,transformacion:transformaciones[i]||"niv"})),resultado:fit,interpretacion:"Asociación estadística; no identifica causalidad."};
}
const api={frec,preparar,transformar,alinear,malla,estimar};if(typeof module==="object"&&module.exports)module.exports=api;else root.ECO_NATIVO=api;
})(typeof window!=="undefined"?window:globalThis);
