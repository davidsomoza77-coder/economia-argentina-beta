/* node tools-beta/inventario_variables.cjs sitio salida [--matriz] */
"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const site=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]),full=process.argv.includes("--matriz");
fs.mkdirSync(out,{recursive:true});
global.window=global;
for(const file of ["data","catalogo","datos_meta","manifiesto_datos","estado_publico","eph_series","core","core2"])require(path.join(site,file+".js"));
const N=global.ECO_NATIVO=require(path.join(site,"motor_nativo.js"));
const {crear}=require(path.join(site,"acceso_masivo.js")),C=require("../clasificacion_variables.js");
const api=crear(undefined,async url=>new Response(fs.readFileSync(path.resolve(site,url.split("?")[0]))));
const file=n=>path.join(out,n),count=(obj,k)=>obj[k]=(obj[k]||0)+1;
const status={datos:ECO_MANIF.id,masivo:ECO_ESTADO.catalogo_ampliado.id,total:0,calidad:{},prioridad:{},naturaleza:{},motivos:{},grupos:0,candidatas:0,matriz:{}};
const grupos=new Map(),lista=fs.createWriteStream(file("inventario.jsonl"));
const probes=full&&fs.createWriteStream(file("compatibilidad.jsonl"));
const transforms=["niv","vp","vi","dif","log","b100"];
function evaluar(s,tr){
 const x={transformacion:tr,modulos_restantes:"sin evaluar"};
 let vals;
 try{vals=N.transformar(s,tr).map(r=>r[1]).filter(Number.isFinite);}
 catch(e){return {...x,transformar:"fallo",motivo:e.message,mco_x:"sin evaluar"};}
 x.n=vals.length;
 if(!vals.length)return {...x,transformar:"incompatible",motivo:"ningún valor en el dominio con base calendario válida",mco_x:"incompatible"};
 x.transformar="ok";
 if(x.n<7||new Set(vals).size===1)return {...x,mco_x:"incompatible",motivo:x.n<7?"menos de siete filas válidas":"columna constante"};
 const y={meta:{id:"control",frecuencia:s.meta.frecuencia},observaciones:s.observaciones.map(([d],i)=>[d,Math.sin(i*1.731)+.37*Math.cos(i/3)])};
 try{
  const r=N.estimar(ECO,[y,s],["niv",tr],{se:"hc1",exploratorio:N.requiereAdvertencia(s)});
  if(r.fechas.length!==x.n||!r.resultado.b.every(Number.isFinite))throw Error("Coeficientes o cantidad de filas inválidos");
  x.mco_x="ok";
 }catch(e){x.mco_x=/constante|colineal|rango|variación/i.test(e.message)?"incompatible":"fallo";x.motivo=e.message;}
 return x;
}
(async()=>{
 const all=(await api.buscarUniversal("",{inventario:true,todos:true})).items;
 const catalog=new Map(JSON.parse(fs.readFileSync(path.join(site,"series-masivas/catalogo.json"))).map(m=>[m.id,m]));
 const informe=await api.armonizacion();
 assert.equal(new Set(all.map(m=>m.id)).size,informe.vigencia.resumen.total);
 all.sort((a,b)=>(catalog.get(a.id)?.bloque||"zz").localeCompare(catalog.get(b.id)?.bloque||"zz")||a.id.localeCompare(b.id));
 for(const m of all){
  const b=catalog.get(m.id),c=ECO_CAT.series[m.clave_original];
  const x=C.ficha(m,b,c,informe.canonicas[m.id]?.meta.vintage||(b?status.masivo:status.datos));
  assert.ok(x.edicion&&x.inicio&&x.fin&&x.n&&x.definicion&&x.frecuencia);
  status.total++;count(status.calidad,x.calidad);count(status.prioridad,x.prioridad);count(status.naturaleza,x.naturaleza||"pendiente");
  for(const r of x.revision)count(status.motivos,r);
  if(x.grupo_candidato){
   status.candidatas++;const g=x.grupo_candidato;
   if(!grupos.has(g))grupos.set(g,[]);
   grupos.get(g).push({id:m.id,definicion:b.descripcion||b.titulo,conjunto:b.dataset_titulo,fuente:b.fuente,unidad:b.unidad,frecuencia:b.frecuencia});
  }
  lista.write(JSON.stringify(x)+"\n");
  if(full){
   let resultados;
   try{const s=await api.serieUniversal(m.id);resultados=transforms.map(tr=>evaluar(s,tr));}
   catch(e){resultados=transforms.map(tr=>({transformacion:tr,transformar:"fallo",mco_x:"sin evaluar",motivo:e.message}));}
   for(const r of resultados)for(const mod of ["transformar","mco_x"])count(status.matriz[mod]??={},r[mod]);
   probes.write(JSON.stringify({id:m.id,resultados})+"\n");
  }
  if(status.total%2000===0)console.log(status.total);
 }
 lista.end();if(full)probes.end();
 status.grupos=grupos.size;
 for(const members of grupos.values())assert.ok(members.length>=2);
 if(status.masivo==="1137acab070b7813eb126b65170407a130d3c58b920820b105db9fae8b9c66e3")assert.deepEqual([status.candidatas,status.grupos],[994,399]);
 fs.writeFileSync(file("candidatas.json"),JSON.stringify(Object.fromEntries(grupos)));
 fs.writeFileSync(file("resumen_inventario.json"),JSON.stringify(status,null,2));
 console.log(JSON.stringify(status));
})().catch(e=>{console.error(e);process.exitCode=1;});
