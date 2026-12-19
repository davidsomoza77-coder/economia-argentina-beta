/* Verificación por edición. Solo se añaden decisiones y evidencia al informe de la BETA. */
"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const hash=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
const leer=k=>JSON.parse(fs.readFileSync(path.join(__dirname,"cotejo_"+k+".json"),"utf8"));
const igual=(a,b)=>a===b||(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1e-9,1e-12*Math.max(Math.abs(a),Math.abs(b))));
const anual=d=>d.slice(0,4);
const zip=r=>r.fechas.map((d,i)=>[d,r.valores[i]]);
const periodo=d=>d.slice(0,4)+"T"+(1+Math.floor((Number(d.slice(5,7))-1)/3));
function trimestral(meses,d){
 const valores=[0,1,2].map(j=>meses.get(d.slice(0,5)+String(+d.slice(5,7)+j).padStart(2,"0")+"-01"));
 return valores.every(Number.isFinite)?valores.reduce((a,b)=>a+b,0)/3:null;
}
function ipc(ref,cat,datos,vigencia){
 const a=ref["101.2"],b=ref["104.2"],mensual=ref["104.1"];
 const capitulos=cat.get(a.id),principal=cat.get(b.id);
 const mensualSSPM=new Map(zip(mensual)),div=new Map(ref.divisiones.meses),aper=new Map(ref.aperturas.meses);
 const ids=[a.id,b.id],refA=new Map(zip(a)),apiA=new Map(a.api),apiB=new Map(b.api);
 const ar=capitulos?datos(capitulos):[],br=principal?datos(principal):[];
 const respaldo=new Map(br),auxiliar=new Map(ar);
 const filas=zip(b).map(([d,v])=>{
  const mensual=trimestral(mensualSSPM,d),indec=trimestral(div,d),segundo=trimestral(aper,d);
  const ok=Number.isFinite(v)&&igual(v,apiB.get(d))&&igual(v,mensual)&&
   (d<"2017-01-01"||(Number.isFinite(indec)&&Number.isFinite(segundo)&&
    Math.abs(indec-v)<=0.00051&&Math.abs(segundo-v)<=0.00051));
  return {d,periodo:periodo(d),valor:v,mensual,indec,aperturas:segundo,api:apiB.get(d)??null,
   archivo:respaldo.get(d)??null,otro:auxiliar.get(d)??null,csv_capitulos:refA.get(d)??null,
   api_capitulos:apiA.get(d)??null,ok};
 });
 const diferencias=filas.filter(z=>z.otro!=null&&(!igual(z.otro,z.csv_capitulos)||!igual(z.otro,z.api_capitulos))).map(z=>z.d);
 const validas=filas.every((z,i)=>z.ok&&z.d===new Date(Date.UTC(2016,3+i*3,1)).toISOString().slice(0,10));
 const representa=(m,r)=>m&&m.dataset==="101"&&m.unidad==="Índice"&&m.frecuencia==="R/P3M"&&
  m.descripcion==="IPC-GBA. Nivel General. Base dic 2016. Trimestral"&&m.titulo===r.campo&&
  m.distribucion_titulo===r.titulo&&m.fuente==="Instituto Nacional de Estadística y Censos (INDEC)";
 const mismo=(rows,ref)=>rows.length>0&&rows.length<=ref.length&&rows.every(([d,v],i)=>d===ref[i].d&&igual(v,ref[i].valor));
 const verificada=!!(validas&&representa(principal,b)&&mismo(br,filas));
 const comunes=Math.min(ar.length,br.length);
 const equivalente=!!(verificada&&representa(capitulos,a)&&mismo(ar,filas)&&comunes>=41&&
   ar.slice(0,comunes).every(([d,v],i)=>d===br[i][0]&&igual(v,br[i][1])));
 const via=vigencia?.series?.[b.id]?.api;
 const completa=!!(verificada&&via?.control==="ampliable"&&!via.sin_revalidar&&via.extra?.length&&
  via.comunes===br.length&&mismo(br.concat(via.extra),filas)&&via.hasta===via.extra.at(-1)[0]);
 const id=verificada?(completa?"api:":"")+b.id:null;
 const fin=id?(completa?via.hasta:br.at(-1)[0]):null;
 return {ids,verificada,equivalente,comunes,completa,id,fin,filas,diferencias,
  metodo:"Media de tres niveles mensuales completos. Base diciembre de 2016 = 100. Factor de enlace 1.",
  referencia:"Desde 2017 se exigen ambas tablas del INDEC con una tolerancia de 0,00051 puntos por precisión de publicación. Para 2016 se utiliza la distribución mensual 101.7 de Economía.",
  fuentes:{divisiones:ref.divisiones.fuente,aperturas:ref.aperturas.fuente,mensual:mensual.fuente,
   principales:b.fuente,capitulos:a.fuente,api_principales:b.metadatos,api_capitulos:a.metadatos}};
}
function verificar({catalog,verified,report},ref={ipc:leer("ipc"),aif:{...leer("aif1"),...leer("aif2")}}){
 const bloques=new Map(),cat=new Map(catalog.map(x=>[x.id,x]));
 const datos=m=>{
  if(!bloques.has(m.bloque))bloques.set(m.bloque,verified("bloques/"+m.bloque+".json"));
  const v=bloques.get(m.bloque)[m.id];
  if(!Array.isArray(v))throw Error("Serie ausente en el bloque "+m.id);
  return v;
 };
 const indice=ipc(ref.ipc,cat,datos,report.vigencia);
 const distribuciones={},fiscales={},grupos={},nombres={};
 for(const [k,r] of Object.entries(ref.aif)){
  const desde=anual(r.fechas[0]),hasta=anual(r.fechas.at(-1));
  const lapso=desde+"–"+hasta;
  const rango=/\((\d{4})\s*[-–]\s*(\d{4})\)/.exec(r.titulo);
  const oficial=r.descripcion.match(/\((\d{4})\s*[-–]\s*(\d{4})\)/);
  const unidad=r.descripcion.match(/\ben\s+((?:(?:miles|millones) de )?(?:australes|pesos))/i)?.[1].toLowerCase()||null;
  const zona=r.titulo.split(/devengado[.]/i).at(-1).split("(")[0].trim();
  distribuciones[k]={lapso,desde,hasta,unidad,zona,titulo:r.titulo,descripcion:r.descripcion,
   codigo:r.distribucion,fuente:r.fuente,metadatos:r.metadatos,observado:r.fechas.length,
   conflicto:!!rango&&(rango[1]!==desde||rango[2]!==hasta),titulo_anios:rango?rango[1]+"–"+rango[2]:null,
   respalda:!!oficial&&oficial[1]===desde&&oficial[2]===hasta};
 }
 for(const m of catalog){
  const k=m.id.split("_")[0],r=ref.aif[k],g=m.calidad?.coincidencia_valores?.grupo;
  if(r){
   const dist=distribuciones[k],rows=datos(m),vs=r.valores[m.titulo];
   const misma=r.ids[m.titulo]===m.id&&m.dataset===r.distribucion.split(".")[0]&&m.distribucion_titulo===r.titulo&&
    m.frecuencia==="R/P1Y"&&m.fuente==="Secretaría de Hacienda, Ministerio de Economía";
   const fechas=!!(misma&&vs&&rows.length===r.fechas.length&&rows.every(([d],i)=>d===r.fechas[i]));
   const valores=!!(fechas&&rows.every(([,v],i)=>igual(v,vs[i])));
   fiscales[m.id]={k,fechas,valores,n:rows.filter(x=>x[1]!=null).length,
     titulo:m.titulo,descripcion:m.descripcion,unidad:m.unidad,conflicto:misma&&dist.conflicto,
     unidades:!!(misma&&dist.unidad&&m.unidad==="Variación Porcentual")};
  }
  if(g){
   (grupos[g]??=[]).push(m.id);
   nombres[m.id]=[m.descripcion||m.titulo,m.distribucion_titulo||m.dataset_titulo||"",m.frecuencia,m.unidad,m.fuente];
  }
 }
 const revision=[];
 for(const [grupo,ids] of Object.entries(grupos)){
  const ms=ids.map(id=>cat.get(id)),first=ms[0],values=datos(first),sig=hash(values);
  const exactos=ids.length>1&&ms.every(m=>m.frecuencia===first.frecuencia&&m.unidad===first.unidad&&hash(datos(m))===sig);
  const fiscal=ids.every(id=>fiscales[id]);
  const ipc=ids.length===2&&indice.ids.every(id=>ids.includes(id))&&indice.equivalente&&exactos;
  const definiciones=new Set(ms.map(m=>m.descripcion)).size;
  const ambitos=new Set(ms.map(m=>m.distribucion_titulo)).size;
  let motivo="Validar alcance y edición de las distribuciones",estado="revisar";
  if(!exactos)motivo="Las fechas, valores o unidades dejaron de coincidir";
  else if(ipc){estado="equivalente";motivo="Mismo nivel general del IPC-GBA en el tramo de archivo contrastado";}
  else if(fiscal){
   estado="separado";
   motivo=new Set(ids.map(id=>fiscales[id].k)).size>1?"Distinto universo fiscal. No sumar ni empalmar por igualdad de valores.":"Partidas distintas de una misma cuenta fiscal";
  }else if(definiciones>1)motivo="Difieren las descripciones de las variables";
  else if(ambitos>1)motivo="Misma descripción en distribuciones distintas";
  revision.push({grupo,ids,exactos,estado,motivo,desde:values[0]?.[0],hasta:values.at(-1)?.[0],n:first.n});
 }
 const aif=Object.values(fiscales);
 return {version:1,masivo:report.masivo,fecha:ref.ipc.divisiones.fuente.fecha.slice(0,10),huella:hash(ref),
   ipc:indice,distribuciones,fiscales,nombres,grupos:revision,
   resumen:{grupos:revision.length,integrantes:Object.keys(nombres).length,
    equivalentes:revision.filter(x=>x.estado==="equivalente").length,separados:revision.filter(x=>x.estado==="separado").length,
    revisar:revision.filter(x=>x.estado==="revisar").length,aif:aif.length,cotejadas:aif.filter(x=>x.valores).length,
    observaciones:aif.filter(x=>x.valores).reduce((n,x)=>n+x.n,0),titulos:aif.filter(x=>x.conflicto).length,unidades:aif.filter(x=>x.unidades).length}};
}
module.exports={verificar,ipc,trimestral};
