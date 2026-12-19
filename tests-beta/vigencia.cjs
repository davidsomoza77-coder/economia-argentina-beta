"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {estado,ord}=require("../tools-beta/auditar_vigencia.cjs");
const N=require("../motor_nativo.js"),C=require("../comparador_frecuencias.js");
const {crear}=require("../acceso_masivo.js");
const ref={actual:"2026-12-18",fin:"2026-08-01",f:"R/P1M",limite:4};
for(const [change,expected] of [
 [{}, "reciente"],[{fin:"2026-07-01"},"historica"],[{fin:"2026-12-01"},"revision"],
 [{valida:false},"revision"],[{baja:true},"discontinuada"],[{via:{hasta:"2026-08-01",control:"coincide"}},"confirmada"],
 [{via:{hasta:"2026-09-01",control:"ampliable"}},"demorada"],[{via:{control:"revision"}},"revision"],
 [{via:{control:"sin_respuesta"}},"reciente"],[{oficial:{periodo_oficial:"2026-09"}},"demorada"],
 [{oficial:{periodo_oficial:"2026-08",vigente:true}},"confirmada"],[{oficial:{periodo_oficial:"2026-08",vigente:false}},"revision"]
])assert.equal(estado({...ref,...change}),expected);
assert.equal(ord("2025-12-01","R/P3M"),ord("2025-10-01","R/P3M"));
assert.throws(()=>ord("2025-02-29","R/P1M"));
async function run(folder){
 global.window=global;global.ECO_NATIVO=N;
 for(const name of ["data","estado_publico","manifiesto_datos","catalogo","datos_meta","eph_series"])require(path.resolve(folder,name+".js"));
 const get=async url=>new Response(fs.readFileSync(path.resolve(folder,url.split("?")[0])));
 const api=crear(undefined,get),r=await api.armonizacion(),v=r.vigencia,s=v.resumen;
 const all=await api.buscarUniversal("",{inventario:true,todos:true});
 assert.equal(s.total,all.items.length);
 assert.equal(s.total,all.universo);
 assert.equal(s.total,r.universo_original+r.universo_masivo-Object.keys(r.canonicas).length+Object.keys(N.EPH_INDICADORES).length*Object.keys(N.EPH_REGIONES).length);
 assert.equal(new Set(all.items.map(m=>m.id)).size,s.total);
 assert.deepEqual(ECO_ESTADO.vigencia,s);
 const counts={},sources={},items=new Map();
 for(const m of all.items){
  items.set(m.id,m);
  assert.ok(m.fin&&m.inicio&&m.n>0&&m.vigencia,m.id);
  const c=m.vigencia;
  counts[c.estado]=(counts[c.estado]||0)+1;
  sources[m.origen]=(sources[m.origen]||0)+1;
  if(c.oficial)assert.ok(c.oficial.fuente.startsWith("https://www.indec.gob.ar/"));
  if(c.estado==="confirmada")assert.ok(c.oficial?.vigente||c.api?.control==="coincide");
  if(c.api?.nuevos)assert.ok(m.origen==="masiva"&&c.api.hasta>m.fin);
 }
 if(s.controles_indec)assert.ok(all.items.slice(0,s.controles_indec).every(x=>x.vigencia.oficial));
 assert.deepEqual(counts,s.estados);
 assert.deepEqual(sources,s.origenes);
 let larger=0, recent=0;
 for(const p of r.detalle.filter(p=>["diferencias","coincidencia_numerica"].includes(p.estado))){
  const a=items.get("original:"+p.clave),b=items.get(p.id);
  assert.equal(a.vigencia.par.fin,b.fin);assert.equal(b.vigencia.par.fin,a.fin);
  if(a.fin>b.fin){larger++;if(p.vigencia_masiva==="reciente")recent++}
 }
 assert.equal(larger,s.original_mas_larga);assert.equal(recent,s.recientes_con_alternativa);
 for(const [opt,count] of Object.entries({...counts,nuevos:s.ampliables,alternativa:larger+s.masiva_mas_larga,revisadas:s.diferencias,fallo:s.pendientes,indec:s.controles_indec})){
  const selection=await api.buscarUniversal("",{cierre:opt,inventario:true});
  assert.equal(selection.total,count,opt);
 }
 const t=s.conciliacion;
 if(t){
  for(const [cierre,count] of Object.entries({csv:t.csv,fob:t.fob,alertas_indec:t.alertas,suspendidas:t.suspendidas,
         ...Object.fromEntries(Object.entries(t.resultados).map(([k,n])=>["csv_"+k,n]))})){
   const match=await api.buscarUniversal("",{cierre,inventario:true,todos:true});
   assert.equal(match.total,count,cierre);
   if(cierre==="suspendidas")for(const item of match.items){
    assert.equal(item.vigencia.estado,"revision");
    assert.ok(item.vigencia.contraste_indec.diferencias.length);
    assert.equal(item.vigencia.api.nuevos,0);
    await assert.rejects(api.serieUniversal("api:"+item.id),/ampliación/);
   }
  }
  assert.equal(s.nuevos+t.retenidas,s.api.nuevos);
 }
 const chosen=await api.buscarUniversal("ipc");
 assert.equal(chosen.items[0].clave_original,"ipc");
 const sample=chosen.items[0];sample.vigencia.estado="alterada";
 assert.notEqual(api.cobertura(sample.id).estado,"alterada");
 const ids=await api.buscarUniversal("",{origen:"api",inventario:true,todos:true});
 assert.equal(ids.total,s.ampliables);assert.equal(ids.universo,s.total);
 const byBlock=new Map(),order=new Map();
 for(const m of require(path.resolve(folder,"series-masivas/catalogo.json")))byBlock.set(m.id,m.bloque);
 for(const m of ids.items){let k=m.id.slice(4),b=byBlock.get(k);if(!order.has(b))order.set(b,[]);order.get(b).push(m);}
 let extra=0;
 for(const group of order.values())for(const m of group){
  const raw=await api.serie(m.id.slice(4)),z=await api.serieUniversal(m.id);
  const n=raw.observaciones.length;
  assert.deepEqual(z.observaciones.slice(0,n),raw.observaciones);
  assert.ok(z.procedencia.slice(n).every(([d,src])=>src===m.id));
  assert.equal(z.meta.n,m.n);assert.equal(z.meta.fin,m.fin);
  assert.equal(z.meta.vintage.length,64);assert.equal(z.meta.armonizacion.sha256,m.vigencia.api.sha256);
  assert.equal(z.meta.armonizacion.observaciones,z.observaciones.length-n);
  extra+=z.observaciones.length-n;
  if(group===order.values().next().value&&m===group[0]){
   assert.throws(()=>C.comparar([{origen:raw},{origen:z}],{frecuencia:m.frecuencia}),/identificador/);
   const key=raw.meta.id,ext=v.series[key].api.extra,old=ext[0][1];ext[0][1]=old+100;
   await assert.rejects(api.serieUniversal(m.id),/actualización cambió/);ext[0][1]=old;
  }
 }
 assert.equal(extra,s.nuevos);
 await assert.rejects(api.serieUniversal("api:inexistente"),/ampliación/);
 console.log("VIGENCIA_VERIFICADA",JSON.stringify(s));
}
run(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1});
