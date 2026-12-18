"use strict";
const assert=require("node:assert/strict"), {createHash}=require("node:crypto");
const fs=require("node:fs"),path=require("node:path");
const {crear}=require("../acceso_masivo.js");
const sha=x=>createHash("sha256").update(x).digest("hex");
const g=globalThis;

async function synthetic(){
  const all=Array.from({length:20000},(_,i)=>({id:"s"+i,titulo:"Índice "+(i%241),frecuencia:i%2?"R/P1Y":"R/P1M",n:42,fuente:"Prueba"}));
  const raw=JSON.stringify(all), manifest={version:2,id:"a".repeat(64),archivos:{"catalogo.json":{bytes:Buffer.byteLength(raw),sha256:sha(raw)}}};
  let downloads=0;
  const fetcher=async url=>{
    if(url.endsWith("manifiesto.json")) return Response.json(manifest);
    assert.ok(url.includes("catalogo.json?v="));downloads++;
    return new Response(downloads===1?"[]":raw);
  };
  const a=crear(undefined,fetcher);
  await assert.rejects(a.buscarUniversal(""),/Tamaño inválido/);
  const [a1,a2,a3]=await Promise.all([a.buscarUniversal("indice"),a.buscarUniversal("s14"),a.buscarUniversal("índice",{offset:15,limit:15})]);
  assert.equal(downloads,2);
  assert.equal(a1.total,20000);
  assert.equal(a2.items[0].id,"s14");
  const b=await a.buscarUniversal("indice",{limit:30});
  assert.deepEqual(b.items.slice(15),a3.items);
  b.items[0].titulo="alterado";
  assert.notEqual((await a.buscarUniversal("indice")).items[0].titulo,"alterado");
  assert.equal((await a.buscarUniversal("índice",{origen:"masiva",frecuencia:"R/P1M"})).total,10000);
  g.ECO_ESTADO={catalogo_ampliado:{id:"e".repeat(64)}};
  await assert.rejects(crear(undefined,fetcher).buscarUniversal(""),/Cambió el catálogo/);
  delete g.ECO_ESTADO;
  console.log("Índice sintético de 20.000 entradas · reintento, coherencia de versión, concurrencia, acentos y paginación OK");
}

async function real(root){
  g.window=g;
  g.ECO_NATIVO=require("../motor_nativo.js");
  for(const file of ["estado_publico","manifiesto_datos","catalogo","datos_meta","data","eph_series"])require(path.resolve(root,file+".js"));
  const reads={};
  const a=crear(undefined,async url=>{
    const name=url.split("?")[0];
    assert.ok(name==="armonizacion.json"||["catalogo.json","manifiesto.json"].includes(path.basename(name)),name);
    reads[name]=(reads[name]||0)+1;
    return new Response(fs.readFileSync(path.join(root,name)));
  });
  const t0=performance.now();
  const initial=await a.buscarUniversal("tc");
  const cold=performance.now()-t0;
  assert.ok(initial.items[0].clave_original==="tc");
  const breakdown=initial.origenes;
  assert.equal(initial.total>0,true);
  assert.equal(initial.universo,Object.values(breakdown).reduce((a,b)=>a+b,0));
  assert.equal(breakdown.masiva+breakdown.armonizada,ECO_ESTADO.catalogo_ampliado.series);
  assert.equal(breakdown.armonizada,ECO_ESTADO.armonizacion.pilotos);
  assert.equal(breakdown.derivada,0);
  const times=[];
  for(const [origen,n] of Object.entries(breakdown)){
    const t=performance.now(),r=await a.buscarUniversal("",{origen});
    times.push(performance.now()-t);
    assert.equal(r.total,n);assert.ok(r.items.every(m=>m.origen===origen));
    if(n)assert.equal((await a.buscarUniversal(r.items[0].id,{origen})).items[0].id,r.items[0].id);
  }
  assert.ok(Object.values(reads).every(n=>n===1));
  console.log("BUSCADOR_REAL",JSON.stringify({total:initial.universo,origenes:breakdown,lecturas:reads,
    primera_busqueda_node_ms:Math.round(cold),filtros_node_ms:times.map(Math.round)}));
}

(async()=>{await synthetic();if(process.argv[2])await real(process.argv[2]);})().catch(e=>{console.error(e);process.exitCode=1});
