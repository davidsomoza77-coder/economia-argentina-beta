/* El registro se prueba contra agregados publicados y huellas calculadas por Node
   independientemente de Web Crypto. No se accede al perfil del navegador. */
"use strict";
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {crear}=require("../acceso_masivo.js");
const N=globalThis.ECO_NATIVO=require("../motor_nativo.js");
const EPH=globalThis.EPH_SERIES=JSON.parse(require("node:fs").readFileSync(require.resolve("../eph_series.js"),"utf8")
  .replace(/^\s*window\.EPH_SERIES\s*=\s*/,"").replace(/;?\s*$/,""));
const sha=s=>createHash("sha256").update(s).digest("hex");
const formato="ecoarg.series.derivadas.v1",key="ecoarg-beta.series.derivadas.v1",db=new Map();
let lleno=false;
Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
  getItem:k=>db.get(k)??null,setItem:(k,v)=>{if(lleno)throw Error("QuotaExceededError");db.set(k,v);}
}});
const fuente=N.serieEPH(EPH,"y_f"),otra=N.serieEPH(EPH,"des","44");
const copia=z=>({...z,meta:{...z.meta,id:"derivada:"+sha(JSON.stringify(z)),registro:{
  version:1,id_origen:z.meta.id,huella_snapshot:sha(JSON.stringify(z))}}});
const archivo=(...series)=>JSON.stringify({formato,series});
const entradas=[copia(fuente),copia(otra)],legado=JSON.stringify([entradas[0]]);
db.set(formato,legado);
// Catálogo remoto vacío y autocontenido para aislar la búsqueda EPH.
const fetcher=async url=>new Response(url.endsWith("manifiesto.json")?JSON.stringify({
  version:2,id:"a".repeat(64),archivos:{"catalogo.json":{bytes:2,sha256:sha("[]")}}}):"[]");
(async()=>{
 const api=crear(undefined,fetcher);
 assert.equal(fuente.meta.n,41);
 assert.deepEqual((await api.estadoDerivadas()).series,[entradas[0]]);
 assert.equal(db.has(key),false);
 assert.deepEqual(await api.registrarDerivada(otra),entradas[1]);
 assert.deepEqual(usarNuevaInstancia(),entradas);
 assert.equal(db.get(formato),legado);
 assert.deepEqual(await api.registrarDerivada(otra),entradas[1]);
 assert.deepEqual(JSON.parse(db.get(key)),entradas);
 const retornada=await api.serieUniversal(entradas[1].meta.id);
 retornada.observaciones[0][1]=-1;
 assert.deepEqual((await api.estadoDerivadas()).series,entradas);
 console.log("EPH · registro v1, copia BETA aislada, huellas independientes, duplicados y lectura inmutable OK");
 const modificaciones=[
  s=>s.observaciones[0][1]+=1,s=>s.meta.titulo+=" adulterada",s=>s.meta.registro.id_origen+="x",
  s=>s.meta.registro.version++,s=>s.meta.registro.huella_snapshot="b".repeat(64),
  s=>s.meta.id="derivada:"+"a".repeat(64),s=>s.observaciones[1][0]=s.observaciones[0][0],
  s=>s.procedencia.pop(),s=>s.meta.n--,s=>s.meta.derivacion.indicador="act",
  s=>s.observaciones[0].push(99)
 ];
 for(const adulterar of modificaciones){
  const alterada=structuredClone(entradas[0]);adulterar(alterada);
  const raw=JSON.stringify([alterada,entradas[1],null,entradas[1]]);
  db.set(key,raw);
  const r=await api.estadoDerivadas();
  assert.equal(r.excluidas,3);
  assert.deepEqual(r.series,[entradas[1]]);
  assert.deepEqual(api.derivadas(),r.series);
  await assert.rejects(api.serieUniversal(entradas[0].meta.id),/omitieron/);
  await assert.rejects(api.registrarDerivada(fuente),/omitieron/);
  assert.equal(db.get(key),raw);
 }
 const busqueda=await api.buscarUniversal("",{origen:"derivada"});
 assert.deepEqual(busqueda.items.map(x=>x.id),[entradas[1].meta.id]);
 const crudo=db.get(key);
 lleno=true;
 assert.throws(()=>api.repararDerivadas(),/respaldar/);
 assert.equal(db.get(key),crudo);
 lleno=false;api.repararDerivadas();
 assert.equal(db.get(key+".respaldo"),crudo);
 assert.deepEqual(JSON.parse(db.get(key)),[entradas[1]]);
 console.log("EPH · "+modificaciones.length+" alteraciones detectadas, búsqueda parcial, respaldo y reparación OK");
 const antes=db.get(key);
 for(const prueba of ["{","[]",archivo(),archivo(...entradas,entradas[0]),archivo(entradas[0],{}),archivo(...Array(101).fill(entradas[0]))]){
  await assert.rejects(api.restaurarDerivadas(prueba));
  assert.equal(db.get(key),antes);
 }
 lleno=true;
 await assert.rejects(api.restaurarDerivadas(archivo(...entradas)),/espacio/);
 assert.equal(db.get(key),antes);
 lleno=false;
 assert.equal(await api.restaurarDerivadas(archivo(...entradas)),1);
 assert.equal(await api.restaurarDerivadas(archivo(...entradas)),0);
 assert.deepEqual(api.derivadas(),entradas.slice().reverse());
 api.eliminarDerivada(entradas[0].meta.id);
 assert.equal(db.get(key),antes);
 db.set(key,"{");
 assert.equal((await api.buscarUniversal("eph:y_f:total",{origen:"eph"})).items[0].id,"eph:y_f:total");
 assert.ok((await api.estadoDerivadas()).problema);
 db.set(key,"[]");
 assert.throws(()=>api.repararDerivadas(),/Verificá/);
 assert.equal(db.get(key),"[]");
 assert.deepEqual((await api.estadoDerivadas()).series,[]);
 assert.equal(db.get(formato),legado);
 Object.defineProperty(globalThis,"localStorage",{get(){throw Error("Acceso denegado");}});
 assert.equal((await api.buscarUniversal("eph:y_f:total",{origen:"eph"})).items[0].id,"eph:y_f:total");
 await assert.rejects(api.registrarDerivada(fuente),/Acceso denegado/);
 console.log("EPH · recuperación atómica, cuota, conflicto entre pestañas y búsqueda pública sin almacenamiento OK");
 function usarNuevaInstancia(){return crear().derivadas();}
})().catch(e=>{console.error(e);process.exitCode=1;});
