// Pruebas aisladas y controles independientes sobre el sitio construido.
"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {nativeRows,mergePilot,contrast,periodoParcialNativo,tailPolicy,run}=require("../tools-beta/armonizar.cjs");
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const months=(first,n)=>Array.from({length:n},(_,i)=>new Date(Date.UTC(2020,first+i,1)).toISOString().slice(0,10));

function unit(){
 const date="2024-02-01";
 for(const val of [false,true,"","1","3.5",[],{},undefined,NaN,Infinity,-Infinity]){
  assert.throws(()=>nativeRows([[date,val]],"M",1),/valor masivo/);
 }
 assert.throws(()=>nativeRows([[date,Number.MAX_VALUE]],"M",100),/valor masivo/);
 assert.throws(()=>nativeRows([[date,1,2]],"M",1),/fila masiva/);
 assert.throws(()=>nativeRows([[[date],1]],"M",1),/calendario/);
 assert.throws(()=>nativeRows([[date,1],[date,2]],"M",1),/calendario/);
 assert.throws(()=>nativeRows([[date,1]],"T",1),/calendario/);
 assert.throws(()=>nativeRows([[date,1]],"A",1),/frecuencia/);
 assert.deepEqual(nativeRows([[date,0],["2024-03-01",null]],"M",100),[[date,0],["2024-03-01",null]]);
 assert.equal(periodoParcialNativo("2024-02-29","T"),"2024-01");
 for(const bad of ["2023-02-29","2024-02-30","2024-13","2024-06-00","2024-01-32",""])assert.throws(()=>periodoParcialNativo(bad,"T"),/inválido/);
 const [a,b,c,d,e,f,g,h]=months(0,8);
 const old=[[b,null],[c,0],[d,2],[e,null]],bulk=[[a,1],[b,1],[c,0],[d,2],[e,3],[f,4],[g,5],[h,6]];
 const s=contrast(old,bulk),policy={id:"serie",allowTail:true},conf={f:"M"};
 assert.equal(s.inicio_comun,c);assert.equal(s.fin_comun,d);assert.equal(s.diferencias,0);
 const mismatch=contrast(old,[[c,5],[d,1]]);
 assert.equal(mismatch.diferencias,2);assert.equal(mismatch.primera_diferencia,c);
 assert.equal(mismatch.ultima_diferencia,d);assert.equal(mismatch.fecha_max_rel,c);
 const lag=tailPolicy(policy,conf,contrast(old,[[c,0],[f,4]]),g);
 assert.deepEqual(lag.motivos,["extremo_sin_contraste"]);
 const q=tailPolicy(policy,{f:"T"},s,"2020-06-30");
 assert.equal(q.abierto,d);assert.equal(tailPolicy(policy,{f:"T"},s,"2020-07-01").abierto,g);
 const monthly=tailPolicy(policy,conf,s,"2020-07-14");
 assert.equal(monthly.permitida,true);assert.equal(monthly.abierto,g);
 const z=mergePilot(old,bulk,null,monthly.permitida,monthly.abierto);
 assert.deepEqual(z.observations,[[a,1],...old,[f,4]]);
 assert.deepEqual(z.audit,{anteriores:1,posteriores:1,retenidas_politica:0,retenidas_calendario:2,parciales_excluidas:0});
 assert.deepEqual(mergePilot(old,bulk,"2020-06",true,g).observations,[[a,1],...old]);
 assert.deepEqual(mergePilot(old,bulk,null,"true",g).observations,[[a,1],...old]);
 assert.equal(tailPolicy({...policy,allowTail:false},conf,s,g).permitida,false);
 for(const estado of ["canal discontinuado","sustituido","sin conector","desconocido","activo"]){
  const vigencia={indicador:"vigente",canales:[{fuente:"datosgob:serie",estado},{fuente:"bcra:1",estado:"activo"}]};
  assert.equal(tailPolicy(policy,{...conf,vigencia},s,g).permitida,estado==="activo");
 }
 assert.equal(tailPolicy(policy,{...conf,vigencia:{indicador:"indicador discontinuado"}},s,g).permitida,false);
 assert.throws(()=>tailPolicy(policy,conf,s,"2020-02-30"),/inválido/);
}

// No depende del motor para recalcular los totales ni la versión de caché.
function verifySite(site){
 const ctx={window:{}};
 require("node:vm").runInNewContext(fs.readFileSync(path.join(site,"data.js"),"utf8"),ctx,{timeout:3000});
 const raw=ctx.window.ECO_DATA;
 const mass=path.join(site,"series-masivas");
 const catalog=new Map(read(path.join(mass,"catalogo.json")).map(s=>[s.id,s]));
 const report=read(path.join(site,"armonizacion.json")),state=fs.readFileSync(path.join(site,"estado_publico.js"));
 const html=fs.readFileSync(path.join(site,"index.html"),"utf8");
 assert.ok(html.includes('src="estado_publico.js?v='+sha(state).slice(0,16)+'"'));
 const published=JSON.parse(state.toString().replace(/^window\.ECO_ESTADO\s*=\s*/,"").replace(/;\s*$/,""));
 assert.equal(published.armonizacion.sha256,sha(fs.readFileSync(path.join(site,"armonizacion.json"))));
 const e=report.extensiones;
 assert.equal(Object.values(report.vigencia_orientativa).reduce((a,b)=>a+b,0),report.universo_masivo);
 assert.equal(e.autorizadas+e.bloqueadas,Object.keys(report.canonicas).length);
 let before=0,after=0,allowed=0;
 for(const row of report.detalle){
  if(row.estado==="diferencias"){
   assert.ok(row.estadisticas.diferencias>0);
   assert.ok(row.estadisticas.primera_diferencia<=row.estadisticas.ultima_diferencia);
  }
  if(row.estado==="coincidencia_numerica")assert.ok(row.revision);
  if(row.estado!=="piloto_habilitado")continue;
  const s=report.canonicas[row.id],stats=row.estadisticas,ext=row.extension;
  assert.deepEqual(s.meta.armonizacion.extension,ext);
  assert.equal(s.procedencia.length,s.observaciones.length);
  assert.equal(s.meta.n,s.observaciones.filter(([,v])=>v!==null).length);
  assert.equal(s.meta.n,stats.n_original+ext.anteriores+ext.posteriores);
  if(ext.permitida){
   allowed++;
   assert.equal(stats.fin_comun,stats.fin_original);
   for(const ch of row.vigencia_original?.canales||[])if(ch.fuente==="datosgob:"+row.id)assert.equal(ch.estado,"activo");
  }
  // Reconstruir el calendario original de forma independiente con Date.UTC.
  const x=raw[row.clave],values=new Map(s.observaciones),[year,month]=x.start.split("-").map(Number);
  const step=x.f==="T"?3:1,start=Math.floor((month-1)/step)*step;
  for(const [i,v] of x.v.entries()){
   const date=new Date(Date.UTC(year,start+i*step,1)).toISOString().slice(0,10);
   if(date.slice(0,7)!==row.evidencia.periodo_parcial)assert.equal(values.get(date),v,row.clave+" "+date);
  }
  let nBefore=0,nAfter=0,source;
  for(const [i,[d,v]] of s.observaciones.entries()){
   assert.equal(s.procedencia[i][0],d);
   if(i>0)assert.ok(s.observaciones[i-1][0]<d);
   assert.notEqual(d.slice(0,7),row.evidencia.periodo_parcial);
   if(v===null)continue;
   assert.ok(Number.isFinite(v));
   if(d<stats.inicio_original)nBefore++;
   if(d>stats.fin_original){
    assert.ok(ext.permitida);
    const next=new Date(d);
    next.setUTCMonth(next.getUTCMonth()+(row.frecuencia_original==="T"?3:1));
    assert.ok(next.toISOString().slice(0,10)<=e.fecha_perfil);
    nAfter++;
   }
   if(d<stats.inicio_original||d>stats.fin_original){
    assert.equal(s.procedencia[i][1],"datosgob:"+row.id);
    source??=new Map(read(path.join(mass,"bloques",catalog.get(row.id).bloque+".json"))[row.id]);
    assert.ok(Number.isFinite(source.get(d)));
    assert.equal(v,source.get(d)*row.escala);
   }
  }
  assert.equal(nBefore,ext.anteriores);assert.equal(nAfter,ext.posteriores);
  before+=nBefore;after+=nAfter;
 }
 assert.equal(allowed,e.autorizadas);assert.equal(before,e.anteriores);assert.equal(after,e.posteriores);
 return {pilotos:e.autorizadas+e.bloqueadas,anteriores:before,posteriores:after,autorizadas:allowed};
}

function synthetic(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"armonizacion-"));
 try{
  const motor=path.join(dir,"motor"),site=path.join(dir,"sitio"),mass=path.join(motor,"series-masivas");
  fs.mkdirSync(path.join(mass,"bloques"),{recursive:true});fs.mkdirSync(site);
  const put=(root,name,text)=>fs.writeFileSync(path.join(root,name),text);
  const id="92.1_TCV_0_0_21",unidad="$ por US$";
  const series={tc:{nombre:"Caso sintético",f:"M",unidad,fuentes:[{fuente:"datosgob",id}]}};
  const dates=months(-1,29),bulk=dates.map((d,i)=>[d,i]),v=bulk.slice(1,25).map(r=>r[1]);
  const data="window.ECO_DATA = "+JSON.stringify({tc:{start:"2020-01",f:"M",v,pp:"2022-02"}})+";";
  for(const root of [motor,site]){
   put(root,"data.js",data);
   put(root,"datos_meta.js",'window.ECO_META = {"series":{"tc":{"parcial":{"periodo":"2022-02"}}}};');
  }
  put(motor,"manifiesto_datos.js","window.ECO_MANIF = "+JSON.stringify({id:"original",archivos:{"data.js":sha(data)}})+";");
  put(motor,"catalogo_series.json",JSON.stringify({series}));
  const entry={id,titulo:"tipo_cambio_valuacion",fuente:"Banco Central de la República Argentina (BCRA)",unidad:"Pesos argentinos por dólar",frecuencia:"R/P1M",bloque:"ef",n:bulk.length,calidad:{vigencia:"reciente",calendario_valido:true}};
  const files={};
  fs.mkdirSync(path.join(site,"series-masivas","bloques"),{recursive:true});
  function save(name,value){
   const raw=JSON.stringify(value);
   files[name]={bytes:Buffer.byteLength(raw),sha256:sha(raw)};
   put(mass,name,raw);
   put(path.join(site,"series-masivas"),name,raw);
   put(mass,"manifiesto.json",JSON.stringify({version:2,id:"masivo",series:1,archivos:files}));
  }
  save("catalogo.json",[entry]);save("alias.json",{tc:{id,escala:1}});
  save("calidad.json",{auditadas:1,fecha:"2022-03-15",vigencia:{reciente:1}});
  save("bloques/ef.json",{[id]:bulk});
  put(site,"index.html",'<script src="estado_publico.js?v=ab12"></script>');
  put(site,"estado_publico.js","window.ECO_ESTADO = {};");
  const build=()=>run(motor,site,()=>{});
  build();
  assert.deepEqual(verifySite(site),{pilotos:1,anteriores:1,posteriores:1,autorizadas:1});
  const fingerprint=sha(fs.readFileSync(path.join(site,"armonizacion.json")));
  build();
  assert.equal(sha(fs.readFileSync(path.join(site,"armonizacion.json"))),fingerprint);
  series.tc.vigencia={indicador:"vigente",canales:[{fuente:"datosgob:"+id,estado:"canal discontinuado"}]};
  put(motor,"catalogo_series.json",JSON.stringify({series}));
  build();
  assert.deepEqual(verifySite(site),{pilotos:1,anteriores:1,posteriores:0,autorizadas:0});
  assert.notEqual(sha(fs.readFileSync(path.join(site,"armonizacion.json"))),fingerprint);
  save("calidad.json",{auditadas:1,fecha:"2022-03-15",vigencia:{historica:1}});
  assert.throws(build,/Vigencia masiva incoherente/);
  save("catalogo.json",[entry,entry]);assert.throws(build,/duplicado/);
  put(mass,"catalogo.json","[]");assert.throws(build,/Huella masiva inválida/);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}

unit();synthetic();
console.log("Controles de empalmes, vigencia, procedencia y versión de caché aprobados sobre datos de prueba.");
if(process.argv[2])console.log("Candidato real verificado",verifySite(process.argv[2]));
