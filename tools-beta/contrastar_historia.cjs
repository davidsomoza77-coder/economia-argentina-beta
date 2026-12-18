// Relectura directa del canal de origen en certificación. No modifica ningún almacén.
"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {createHash}=require("node:crypto");
const {legacyRows,nativeRows,contrast}=require("./armonizar.cjs");
const sha=b=>createHash("sha256").update(b).digest("hex");
const pausa=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const leer=f=>JSON.parse(fs.readFileSync(f));
function validar(j,par){
 const [tiempo,indicador]=j.meta||[];
 const freq=par.frecuencia_original;
 if(!tiempo||!indicador||j.meta.length!==2||!Array.isArray(j.data)||!j.data.length)throw Error("esquema");
 if(![par.frecuencia_masiva,freq==="M"?"month":"quarter"].includes(tiempo.frequency))throw Error("frecuencia");
 if(indicador.field?.id!==par.id)throw Error("identidad");
 if(j.count!==j.data.length||j.data.length>=1000||tiempo.end_date!==j.data.at(-1)[0])throw Error("cobertura");
 const rows=nativeRows(j.data,freq,par.escala);
 return {rows,unidad:indicador.field.units??null};
}
function medir(par,old,bulk,respuesta){
 const {rows,unidad}=validar(respuesta,par);
 const validas=rows.filter(x=>x[1]!==null),mapa=new Map(validas);
 const previas=rows.filter(([d])=>d<old[0][0]);
 const a=contrast(old,rows),b=contrast(bulk,rows),h=contrast(bulk.filter(([d])=>d<old[0][0]),previas);
 const n=previas.filter(t=>t[1]!==null).length;
 const discrepantes=old.filter(([d,v])=>v!=null&&mapa.has(d)&&Math.abs(v-mapa.get(d))>1e-6*Math.max(1,Math.abs(v),Math.abs(mapa.get(d))));
 if(discrepantes.length!==a.diferencias)throw Error("contraste");
 return {unidad,misma_unidad:unidad===par.unidad_masiva,desde:validas[0]?.[0],hasta:validas.at(-1)?.[0],
  previas:n,compartidas_a:h.comunes,distintas_a:h.diferencias,original:a.comunes,distintas_o:a.diferencias,
  masiva:b.comunes,distintas_m:b.diferencias,previas_sha256:sha(JSON.stringify(previas)),
  cubre_original:a.comunes===a.n_original,canal:par.id};
}
async function consultar(id){
 if(!/^[A-Za-z0-9._-]+$/.test(id))throw Error("identificador inválido");
 const url="https://apis.datos.gob.ar/series/api/series/?ids="+id+"&limit=1000&start=0&format=json&metadata=simple";
 for(let i=0;i<3;i++){
  try{
   const res=await fetch(url,{signal:AbortSignal.timeout(18000),redirect:"error"});
   if(!res.ok)throw Error("HTTP "+res.status);
   const raw=Buffer.from(await res.arrayBuffer());
   return {url,sha256:sha(raw),j:JSON.parse(raw),fecha:new Date().toISOString()};
  }catch(e){if(i===2)throw e;await pausa(1500*(i+1))}
 }
}
async function contrastar(sitio,destino){
 const report=leer(path.join(sitio,"armonizacion.json")),ctx={window:{}};
 vm.runInNewContext(fs.readFileSync(path.join(sitio,"data.js"),"utf8"),ctx,{timeout:3000});
 const serie=ctx.window.ECO_DATA;
 const todo=report.detalle.filter(x=>["coincidencia_numerica","diferencias"].includes(x.estado)||x.dictamen?.bloque===3);
 const dir=path.join(sitio,"series-masivas"),resultados={};
 async function lote(){
  while(todo.length){
   const par=todo.shift(),k=par.clave;
   const bulk=nativeRows(leer(path.join(dir,"bloques",sha(par.id).slice(0,2)+".json"))[par.id],par.frecuencia_original,par.escala);
   const old=legacyRows(serie[k]).filter(([d])=>d.slice(0,7)!==par.evidencia.periodo_parcial);
   const r={id:par.id,clave:k};
   try{
    const {url,sha256,j,fecha}=await consultar(par.id);
    Object.assign(r,{url,sha256,fecha});
    try{Object.assign(r,medir(par,old,bulk,j))}
    catch(e){r.muestra={n:j.data?.length,total:j.count,meta:j.meta?.[0],campo:j.meta?.[1]?.field};throw e}
    resultados[k]={...r,respuesta:j};
   }catch(e){r.error=e.message;resultados[k]=r}
   console.log("HISTORIA_API",JSON.stringify(r));
   await pausa(600);
  }
 }
 await Promise.all([lote(),lote(),lote()]);
 fs.writeFileSync(destino,JSON.stringify({original:report.original,masivo:report.masivo,resultados}));
 const filas=Object.values(resultados),fallos=filas.filter(r=>r.error);
 console.log("HISTORIA_BALANCE",JSON.stringify({pares:filas.length,respuestas:filas.length-fallos.length,fallos:fallos.map(r=>r.clave)}));
 if(fallos.length||!filas.length)throw Error("Relectura incompleta del canal original");
}
module.exports={validar,medir,contrastar};
if(require.main===module)contrastar(process.argv[2],process.argv[3]).catch(e=>{console.error(e);process.exitCode=1});
