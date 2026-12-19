/* Las copias conservan sus niveles y la receta. La transformación siempre se hace
   sobre el calendario original completo con el motor de Econometría. */
(function(root){
"use strict";
const N=typeof module==="object"&&module.exports?require("./motor_nativo.js"):root.ECO_NATIVO;
const T="R/P3M",M="R/P1M";
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const fecha=t=>{
 assert(/^\d{4}T[1-4]$/.test(t),"Usá un trimestre como 2020T2.");
 return t.slice(0,4)+"-"+String(1+3*(Number(t.at(-1))-1)).padStart(2,"0")+"-01";
};
const trimestre=d=>d.slice(0,4)+"T"+(Math.floor((+d.slice(5,7)-1)/3)+1);
function serie(meta,observaciones,procedencia){
 const validas=observaciones.filter(r=>Number.isFinite(r[1]));
 assert(validas.length,"No hay observaciones válidas.");
 const z={meta:{...meta,estructura:"serie_temporal",n:validas.length,inicio:validas[0][0],fin:validas.at(-1)[0]},observaciones,procedencia};
 N.preparar(z);return z;
}
function contar(q){
 for(const c of ["ed","ag","co","es","w"])assert(Array.isArray(q[c])&&q[c].length===q.ed.length,"Base EPH incompleta.");
 const grupos=new Map();
 for(let i=0;i<q.ed.length;i++){
  const ag=q.ag[i];
  assert(Number.isInteger(ag)&&ag>0,"Código de aglomerado sin identificar.");
  if(!grupos.has(ag))grupos.set(ag,{ocupados:0,total:0,n:0,excluidos:0});
  const g=grupos.get(ag);
  if(!Number.isFinite(q.ed[i])||q.ed[i]<14||q.es[i]!==1)continue;
  const w=q.w[i];
  if(!Number.isFinite(w)||w<=0){g.excluidos++;continue;}
  g.ocupados+=w;
  if(q.co[i]===3){g.n++;g.total+=w;}
 }
 return grupos;
}
async function asalariados(keys,cargar,{comun=false,tasa=false}={}){
 const cortes=[],universo=new Set();
 for(const t of keys){
  const d=fecha(t),{base,vintage,sha256}=await cargar(t);
  const grupos=contar(base);
  for(const k of grupos.keys())universo.add(k);
  cortes.push({t,d,grupos,vintage,sha256});
 }
 const codigos=[...universo].sort((a,b)=>a-b),fijos=codigos.filter(k=>cortes.every(c=>c.grupos.has(k)));
 assert(!comun||fijos.length,"Sin cobertura común para estos cortes.");
 const observaciones=[],procedencia=[],diagnosticos=[],alertas={};
 for(const {t,d,grupos,vintage,sha256} of cortes){
  const ausentes=codigos.filter(k=>!grupos.has(k)),incluidos=comun?fijos:codigos.filter(k=>grupos.has(k));
  let casos=0,total=0,ocupados=0,excluidos=0;
  for(const k of incluidos){
   const g=grupos.get(k);
   casos+=g.n;total+=g.total;ocupados+=g.ocupados;excluidos+=g.excluidos;
  }
  observaciones.push([d,ocupados>0?(tasa?100*total/ocupados:total):null]);
  procedencia.push([d,"EPH:INDEC:"+t+":"+(sha256||vintage)]);
  diagnosticos.push({trimestre:t,casos,total,ocupados,excluidos,ausentes,vintage,sha256});
  const avisos=[];
  for(const k of ausentes)avisos.push("Falta "+({8:"Gran Resistencia",31:"Ushuaia–Río Grande"}[k]||"el código "+k)+" en "+t+(comun?" (se excluye en todos los cortes)":""));
  if(t.startsWith("2019"))avisos.push("Revisar ampliación geográfica de 2019");
  if(t.startsWith("2020")&&t!=="2020T1")avisos.push("Cambio de relevamiento durante 2020");
  if(avisos.length)alertas[d]=avisos;
 }
 const definicion="Edad ≥ 14, ESTADO = 1, CAT_OCUP = 3. Suma de PONDERA positivo, sin filtro de ingresos."+(tasa?" Dividida por los ocupados ponderados de la misma edad y cobertura, por 100.":"");
 return serie({id:"laboral:"+(tasa?"tasa":"total")+":"+(comun?"comun":"disponible"),titulo:tasa?"Tasa de asalarización":"Personas asalariadas",unidad:tasa?"%":"personas",frecuencia:T,
  fuente:"INDEC · EPH individual",vintage:[...new Set(cortes.map(c=>c.vintage))].join(":"),
  derivacion:{tipo:"asalariados",especificacion:{comun,tasa},definicion,codigos:comun?fijos:codigos,diagnosticos,alertas,
   advertencia:(comun?"Códigos de aglomerado presentes en todos los cortes.":"Aglomerados disponibles en cada corte.")+" La cobertura y el relevamiento pueden variar incluso con códigos comunes. No representa a todo el país."}},observaciones,procedencia);
}
const indicador=x=>x===true?1:x===false?0:null;
function dummy(inicio,fin,evento){
 const a=fecha(inicio),b=fecha(fin),d=fecha(evento);
 assert(a<=d&&d<=b,"El trimestre marcado debe estar dentro del calendario.");
 const fechas=N.malla({meta:{frecuencia:T},observaciones:a===b?[[a,0]]:[[a,0],[b,0]]}).map(r=>r[0]);
 assert(fechas.length<=10000,"Acotá el calendario a 10.000 períodos.");
 const id="dummy:"+evento;
 return serie({id,titulo:"Dummy "+evento,unidad:"0/1",frecuencia:T,fuente:"Calendario trimestral elegido",vintage:[inicio,fin,evento].join("/"),
  derivacion:{tipo:"dummy",especificacion:{inicio,fin,evento},definicion:"1 en "+evento+" y 0 en los demás trimestres del calendario. Referencia = 0."}},
  fechas.map(f=>[f,indicador(f===d)]),fechas.map(f=>[f,id]));
}
function csv(datos,archivo,edicion,frecuencia,unidad){
 const {head,cols,dec,sep}=datos;
 assert(head.length===2&&datos.n&&!datos.dupCols.length&&!datos.badRows.length&&!datos.openQuote,"El CSV requiere dos columnas distintas, fecha y valor, sin filas mal formadas.");
 const [d,v]=head;
 assert(cols[v].num&&!datos.invalid[v],"Usá valores numéricos o celdas vacías para los faltantes.");
 const obs=cols[d].v.map((s,i)=>[String(s),cols[v].v[i]]);
 return serie({id:"csv:"+edicion,titulo:v,unidad,frecuencia,fuente:"CSV local · "+archivo,vintage:edicion,
   derivacion:{tipo:"csv",definicion:v+" por "+d,especificacion:{fecha:d,valor:v,dec,sep,archivo}}},
  obs,obs.map(([f])=>[f,"CSV:"+edicion+":"+v]));
}
function formula(sr,k,edicion,E){
 const s=sr.S[k],obs=[],deps=[];
 assert(s?.fx&&s.formula,"Seleccioná una fórmula del Explorador.");
 const visitados=new Set();
 function visitar(expr){
  for(const token of E.formula.tokens(expr)){
   const id=token.v,z=sr.S[id];
   if(token.t!=="id"||visitados.has(id)||!z?.v)continue;
   visitados.add(id);deps.push({id,formula:z.formula||null,fuente:z.src||z.raw||id,unidad:z.u||null});
   if(z.formula)visitar(z.formula);
  }
 }
 visitar(s.formula);
 sr.idx.forEach((n,i)=>{
  if(s.f==="T"&&n%3!==2)return;
  const d=Math.floor(n/12)+"-"+String(n%12+1-(s.f==="T"?2:0)).padStart(2,"0")+"-01";
  obs.push([d,s.v[i]??null]);
 });
 return serie({id:"formula:"+k,titulo:s.n,unidad:s.u||"sin unidad",frecuencia:s.f==="T"?T:M,fuente:"Fórmula del Explorador",vintage:edicion,
  derivacion:{tipo:"formula",definicion:s.formula,especificacion:{clave:k,expresion:s.formula,insumos:deps,regla:s.reglaFx||s.agg||null}}},
  obs,obs.map(([f])=>[f,"Fórmula:"+k+":"+edicion]));
}
function preparar(z,titulo,destino=z.meta.frecuencia,regla="",tr="niv"){
 const m=z.meta;
 assert(typeof titulo==="string"&&titulo.trim()&&titulo.length<=120,"Ingresá un nombre de hasta 120 caracteres.");
 assert(!m.conversion&&!m.registro,"Elegí una serie de origen para guardar la definición.");
 assert(!(m.derivacion?.tipo==="dummy"&&(tr!=="niv"||destino!==T)),"La dummy puntual se usa en niveles trimestrales.");
 const datos=N.convertir(z,destino,regla);
 assert(N.transformar(datos,tr).some(v=>v[1]!==null),"La transformación no deja valores válidos.");
 const canales=new Map(z.procedencia||[]);
 const fuente=m.fuente||m.catalogo||m.clave_original||m.id;
 return {...z,meta:{...m,estructura:"serie_temporal",titulo:titulo.trim(),fuente,uso:{version:2,titulo_origen:m.titulo||m.id,destino,regla,tr}},
  procedencia:z.observaciones.map(([f])=>[f,canales.get(f)||fuente])};
}
function aplicar(z){
 const u=z.meta.uso;
 return {origen:z,s:u?N.convertir(z,u.destino,u.regla):z,tr:u?.tr||"niv"};
}
function validar(z){
 const m=z.meta,u=m.uso;
 assert(u?.version===2&&typeof u.titulo_origen==="string"&&m.titulo.trim()&&m.titulo.length<=120&&m.estructura==="serie_temporal"&&
   Array.isArray(z.observaciones)&&z.observaciones.length<=10000&&z.observaciones.length&&Array.isArray(z.procedencia)&&z.procedencia.length===z.observaciones.length,"Ficha incompatible.");
 assert(z.observaciones.every((r,i)=>Array.isArray(r)&&r.length===2&&typeof r[0]==="string"&&z.procedencia[i]?.[0]===r[0]&&typeof z.procedencia[i][1]==="string"),"Falta la fuente por período.");
 const validas=z.observaciones.filter(r=>r[1]!==null);
 assert(validas.length&&m.n===validas.length&&m.inicio===validas[0][0]&&m.fin===validas.at(-1)[0],"Cobertura incoherente.");
 if(m.derivacion?.tipo==="dummy"){
  const {inicio,fin,evento}=m.derivacion.especificacion;
  assert(JSON.stringify(z.observaciones)===JSON.stringify(dummy(inicio,fin,evento).observaciones),"Regla de dummy incompatible.");
 }
 const {s,tr}=aplicar(z);
 assert(N.transformar(s,tr).some(r=>r[1]!==null),"Sin datos utilizables.");
}
function alertas(origen,ref){
 const a=origen.meta.derivacion?.alertas||{};
 return [...ref.periodos.flatMap(d=>a[d]||[]),...ref.periodos_referencia.flatMap(d=>(a[d]||[]).map(s=>"Base "+trimestre(d)+" · "+s))];
}
const api={fecha,trimestre,asalariados,indicador,dummy,csv,formula,preparar,aplicar,validar,alertas};
if(typeof module==="object"&&module.exports)module.exports=api;else root.ECO_VARIABLES=api;
})(globalThis);
