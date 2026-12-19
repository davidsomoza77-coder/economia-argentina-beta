/* El comparador usa el mismo calendario, transformaciones y conversiones que el modelo. */
(function(root){
"use strict";
const N=typeof module==="object"&&module.exports?require("./motor_nativo.js"):root.ECO_NATIVO;
const V=typeof module==="object"&&module.exports?require("./variables.js"):root.ECO_VARIABLES;
const frecuencias=Object.freeze({"R/P1M":"Mensual","R/P3M":"Trimestral","R/P6M":"Semestral","R/P1Y":"Anual"});
const transformaciones=Object.freeze({niv:"Niveles",b100:"Base 100 común",vp:"Variación por período (%)",vi:"Variación interanual (%)",dif:"Diferencia",log:"Logaritmo natural"});
const nombre=f=>frecuencias[f]||(f==="R/P1D"?"Diaria":f);
function fecha(d){
 if(!d)return;
 const t=new Date(d+"T00:00:00Z");
 if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==d)throw Error("Fecha de comparación inválida.");
}
function prepararEntrada({origen,regla,ajustada},destino){
 const meta=origen.meta;
 if(meta.conversion)throw Error("Partí de la serie original para evitar encadenar conversiones.");
 if(ajustada){
  const m=ajustada.meta,c=m.conversion;
  if(!c?.indicadores?.length||meta.id!==m.id||meta.vintage!==m.vintage||c.desde!==meta.frecuencia||
     m.frecuencia!==destino||c.hasta!==destino||c.naturaleza!=="estimado"||regla)
   throw Error("El ajuste no corresponde al origen o la frecuencia actual.");
  return ajustada;
 }
 if(destino!==meta.frecuencia&&!regla)throw Error("Elegí cómo convertir de "+nombre(meta.frecuencia).toLowerCase()+" a "+nombre(destino).toLowerCase()+".");
 return N.convertir(origen,destino,regla);
}
function comparar(entradas,{frecuencia,tr="niv",desde,hasta}={}){
 if(!Object.hasOwn(frecuencias,frecuencia)||!Object.hasOwn(transformaciones,tr))throw Error("Frecuencia o transformación inválida.");
 if(!Array.isArray(entradas)||entradas.length<2||entradas.length>7)throw Error("Elegí de dos a siete series.");
 fecha(desde);fecha(hasta);
 if(desde&&hasta&&desde>hasta)throw Error("La fecha inicial supera la final.");
 const ids=new Set(),f=N.frec(frecuencia);
 let fase=null;
 const cols=entradas.map((e,i)=>{
  const origen=e.origen,id=origen.meta.id?.replace(/^historia:/,"original:").replace(/^api:/,"");
  if(!id||ids.has(id))throw Error("Cada serie debe tener un identificador diferente.");
  ids.add(id);
  try{
   const s=prepararEntrada(e,frecuencia);
   const cal=N.preparar(s);
   if(!cal.obs.some(([,v])=>v!==null))throw Error("No quedan períodos completos con esa regla.");
   if(fase!==null&&fase!==cal.fase)throw Error("Fases de calendario incompatibles.");
   fase=cal.fase;
   const escala=e.tr||tr;
   if(!Object.hasOwn(transformaciones,escala))throw Error("Transformación no válida.");
   return {s,origen,tr:escala};
  }catch(error){throw Error("Serie "+(i+1)+" · "+error.message)}
 });
 const inicio=cols.map(c=>c.s.observaciones[0][0]).sort().at(-1);
 const fin=cols.map(c=>c.s.observaciones.at(-1)[0]).sort()[0];
 // Mantener el calendario interior completo, incluso si falta un período en todas las fuentes.
 const fechas=N.malla(cols[0].s).map(r=>r[0]).filter(d=>d>=inicio&&d<=fin&&(!desde||d>=desde)&&(!hasta||d<=hasta));
 if(!fechas.length)throw Error("Las historias no se superponen en el intervalo elegido.");
 let base=null;
 const indicesBase=cols.filter(c=>c.tr==="b100");
 if(indicesBase.length){
  const niveles=indicesBase.map(c=>new Map(c.s.observaciones));
  base=fechas.find(d=>niveles.every(m=>m.get(d)!=null));
  if(!base)throw Error("No hay un período común con datos para calcular la base.");
  if(!niveles.every(m=>m.get(base)>0))throw Error("La base común exige niveles positivos. Ajustá Desde o elegí otra escala.");
  for(const c of indicesBase)c.s={...c.s,meta:{...c.s.meta,base_comparacion:base}};
 }
 const datos=cols.map(({s,origen,tr})=>{
  const m=s.meta,a=origen.meta,conv=m.conversion,by=new Map(N.transformar(s,tr));
  const mapa=new Map(s.periodos_origen||[]),fuentes=new Map(origen.procedencia||[]),daily=new Map((s.cobertura_diaria||[]).map(x=>[x.periodo,x]));
  const indices=d=>conv?(mapa.get(d)||[]):[d];
  const referencias=fechas.map(d=>{
   const prev=tr==="b100"?base:["vp","vi","dif"].includes(tr)?N.anterior(d,f,tr==="vi"):null;
   const ref={periodos:indices(d),referencia:prev,periodos_referencia:prev?indices(prev):[],...(daily.has(d)?{cobertura:daily.get(d)}:{})};
   const avisos=V?.alertas(origen,ref);
   return avisos?.length?{...ref,avisos}:ref;
  });
  const unit=tr==="b100"?"Índice base 100":["vp","vi"].includes(tr)?"%":tr==="log"?"Logaritmo natural":a.unidad||"Sin unidad declarada";
  const usados=new Set(referencias.flatMap(r=>[...r.periodos,...r.periodos_referencia]));
  const procedencia=origen.observaciones.filter(([d])=>usados.has(d)).map(([d,v])=>[d,v,fuentes.get(d)||a.fuente||a.catalogo||null]);
  const valores=fechas.map(d=>by.get(d)??null);
  return {id:a.id,transformacion:tr,registro:a.registro||null,uso:a.uso||null,titulo:a.titulo||a.id,unidad:unit,unidad_origen:a.unidad||null,frecuencia_origen:a.frecuencia,
   fuente:a.fuente||a.catalogo||null,...(a.cotejo?{cotejo:a.cotejo}:{}),vintage:a.vintage||null,armonizacion:a.armonizacion||null,derivacion:a.derivacion||null,
   deflactacion:a.deflactacion||null,revision_frecuencia:a.revision_frecuencia||null,correccion_frecuencia:a.correccion_frecuencia||null,
   naturaleza:conv?.naturaleza||"nativa",regla:conv?.regla||"nativa",conversion:conv||null,
   requiere_advertencia:N.requiereAdvertencia(s),validos:valores.filter(Number.isFinite).length,
   valores,referencias,procedencia};
 });
 const comunes=fechas.filter((d,i)=>datos.every(c=>c.valores[i]!==null));
 if(!comunes.length)throw Error("Sin valores simultáneos. Revisá fechas, faltantes y transformación.");
 const conjunto=new Set(comunes);
 for(const c of datos){
  c.periodos_origen_comunes=new Set(c.referencias.flatMap((r,i)=>conjunto.has(fechas[i])?r.periodos:[])).size;
 }
 const advertencias=[];
 for(const c of datos){
  if(c.derivacion?.tipo==="dummy"){
   const v=c.valores.filter((_,i)=>conjunto.has(fechas[i]));
   c.conteo={unos:v.filter(x=>x===1).length,ceros:v.filter(x=>x===0).length,faltantes:v.filter(x=>x===null).length};
   advertencias.push(c.derivacion.definicion+" Muestra común · "+c.conteo.unos+" con valor 1, "+c.conteo.ceros+" con valor 0 y "+c.conteo.faltantes+" faltantes.");
  }
  if(c.cotejo?.nota)advertencias.push(c.cotejo.nota);
  if(c.derivacion?.advertencia)advertencias.push(c.derivacion.advertencia);
  const notas=c.referencias.flatMap(r=>r.avisos||[]);
  const a=[...new Set(notas.map(t=>t.replace(/^Base [0-9]{4}T[1-4] · /,"")))];
  if(a.length)advertencias.push(a.join(". ")+". "+(notas.some(t=>t.startsWith("Base "))?"La tabla señala cuándo esos cortes son la base del cálculo.":""));
 }
 if(datos.some(c=>c.naturaleza==="estimado"))advertencias.push("Las líneas discontinuas representan estimaciones. Desagregar no crea observaciones independientes y puede inducir autocorrelación o relaciones mecánicas.");
 if(datos.some(c=>c.conversion?.cobertura_no_verificada))advertencias.push("La cobertura de días hábiles y el cierre exacto no están verificados.");
 if(datos.some(c=>c.revision_frecuencia))advertencias.push("Hay frecuencias en revisión. Verificá la definición económica antes de interpretar los resultados.");
 if(datos.some(c=>c.conversion?.indicadores?.some(a=>ids.has(a.id))))advertencias.push("Un indicador auxiliar también está en la comparación. Parte del movimiento conjunto puede deberse al propio método.");
 if(new Set(datos.filter(c=>c.derivacion?.tipo!=="dummy").map(c=>c.unidad)).size>1)advertencias.push("Hay unidades distintas en el mismo eje. Para comparar trayectorias probá Base 100 común o variaciones.");
 if(fase)advertencias.push("Las series conservan su calendario de referencia. Las fechas indican el mes informado por la fuente.");
 const informe={contrato:"ecoarg-comparacion-v1",frecuencia,transformacion:cols.every(c=>c.tr===cols[0].tr)?cols[0].tr:"individual",base_comun:base,fase,
  desde:fechas[0],hasta:fechas.at(-1),fechas,comunes,series:datos,advertencias,
  politica:"Convertir desde el origen, transformar y luego recortar. Sin relleno de faltantes. Los modelos usan casos completos."};
 return {informe,columnas:cols};
}
function csv(informe,soloComunes=false){
 // Celdas numéricas sin modificar. Neutralizar fórmulas en etiquetas de fuentes externas.
 const celda=x=>{
  if(typeof x==="number")return String(x);
  let t=String(x??"");
  if(/^[\s\u0000-\u001f]*[=+@-]/.test(t)||/^[\t\r\n]/.test(t))t="'"+t;
  return '"'+t.replaceAll('"','""')+'"';
 };
 const fuentes=informe.series.map(s=>new Map(s.procedencia.map(([d,,f])=>[d,f])));
 const rows=[["fecha","serie_id","titulo","valor","unidad","frecuencia","transformacion","base_comun","frecuencia_origen","unidad_origen","naturaleza","regla","fuente","vintage","periodos_origen","periodo_referencia","origen_referencia","indicadores","advertencia_metodologica","fuentes_base","avisos","id_origen","definicion"]];
 const comunes=new Set(informe.comunes);
 informe.fechas.forEach((d,i)=>{
  if(soloComunes&&!comunes.has(d))return;
  for(const [j,s] of informe.series.entries()){
   const ref=s.referencias[i],origenes=[...new Set(ref.periodos.map(d=>fuentes[j].get(d)).filter(Boolean))];
   rows.push([d,s.id,s.titulo,s.valores[i],s.unidad,informe.frecuencia,s.transformacion,s.transformacion==="b100"?informe.base_comun:null,s.frecuencia_origen,
    s.unidad_origen,s.naturaleza,s.regla,origenes.join("|")||s.fuente||null,s.vintage,ref.periodos.join("|"),ref.referencia,ref.periodos_referencia.join("|"),
    s.conversion?.indicadores?.map(a=>a.id).join("|"),s.requiere_advertencia?"sí":"no",ref.periodos_referencia.map(d=>fuentes[j].get(d)).filter(Boolean).join("|"),
    [s.cotejo?.nota,...(ref.avisos||[])].filter(Boolean).join(" | "),s.registro?.id_origen||s.id,s.derivacion?.definicion||s.uso?.titulo_origen||s.titulo]);
  }
 });
 return rows.map(row=>row.map(celda).join(",")).join("\r\n");
}
const api={comparar,csv,frecuencias,transformaciones,nombre};
if(typeof module==="object"&&module.exports)module.exports=api;else root.ECO_COMPARADOR=api;
})(typeof window!=="undefined"?window:globalThis);
