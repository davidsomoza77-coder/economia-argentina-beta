"use strict";
const fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto");
const conciliacion=require("./conciliacion.cjs");
const N=require("../motor_nativo.js");
const {frecuenciaObservada, verificarFrecuencia}=require("../acceso_masivo.js");
const hash=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
const step={"R/P1M":1,"R/P3M":3,"R/P6M":6,"R/P1Y":12};
const check=(ok,why)=>{if(!ok)throw Error("Vigencia. "+why)};
function ord(date,f){
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||new Date(date).toISOString().slice(0,10)!==date)throw Error("Fecha inválida");
 if(f==="R/P1D")return Date.parse(date)/86400000;
 check(step[f],"Periodicidad desconocida");
 return Math.floor((Number(date.slice(0,4))*12+Number(date.slice(5,7))-1)/step[f]);
}
function estado({actual,fin,f,limite,valida=true,baja=false,oficial,via,fallo=false}){
 if(baja)return "discontinuada";
 if(fallo||!valida)return "revision";
 const lag=ord(actual,f)-ord(fin,f);
 if(lag<0||(lag===0&&f!=="R/P1D"))return "revision";
 if(oficial){
  if(oficial.periodo_oficial>fin.slice(0,7))return "demorada";
  if(oficial.periodo_oficial===fin.slice(0,7)&&oficial.vigente===true)return "confirmada";
  return "revision";
 }
 if(via){
  if(["metadatos","revision","revision_previa","respuesta_invalida","calendario","hueco","revisar_tramo"].includes(via.control))return "revision";
  if(["ampliable","con_original"].includes(via.control)&&via.hasta>fin)return "demorada";
 }
 if(lag>limite)return "historica";
 if(via?.control==="coincide"&&via.hasta===fin)return "confirmada";
 return "reciente";
}
function auditar({report,site,motor,readJS,verified,catalog,quality,meta,legacy}){
 const load=(file,k)=>readJS(path.join(site,file+".js"),k);
 const state=load("estado_publico","ECO_ESTADO"),cat=load("catalogo","ECO_CAT").series;
 const read=name=>fs.existsSync(path.join(motor,name))?JSON.parse(fs.readFileSync(path.join(motor,name))):null;
 const indec=read("beta_vigencia_indec.json"),canal=read("beta_cobertura.json");
 check(!canal||canal.version===1&&canal.masivo===report.masivo,"canal de otra versión");
 const control=read("beta_conciliacion.json");
 check(!control||control.version===1&&control.masivo===report.masivo,"distribuciones de otra versión");
 const stats={csv:0,periodos:0,resultados:{},observaciones_csv:0,fob:0,agregados:0,alertas:0,suspendidas:0,retenidas:0,
   incidencias:Object.keys(control?.errores||{}).length};
 const actual=new Date(Date.parse(state.generado)-10800000).toISOString().slice(0,10);
 const limites=quality.criterios.rezago_max_periodos;
 const series=Object.create(null),counts={},sources={},byBlock=new Map(),fix=new Map();
 const refs=new Set(catalog.map(frecuenciaObservada).map(m=>m.correccion_frecuencia?.referencia).filter(Boolean));
 const xtra=new Set(Object.keys(canal?.series||{})),active=new Set(report.detalle.map(p=>p.id).filter(Boolean));
 const daily=state.actualizacion_beta?.masivo;
 const summary={fecha:actual,total:0,estados:counts,origenes:sources,pares:0,original_mas_larga:0,masiva_mas_larga:0,
   recientes_con_alternativa:0,ampliables:0,nuevos:0,diferencias:0,pendientes:0,controles_indec:0,observaciones_masivas:0,correcciones:0,
   perfil:quality.fecha,consulta_masiva:daily?.catalogo_id===report.masivo?daily.fecha:null,
   api:canal?.resumen||null,limites,conciliacion:stats};
 function add(m,source,fields,options={}){
  const {id,frecuencia:f,fin}=m;
  check(id&&fin&&m.inicio&&m.n>0&&!Object.hasOwn(series,id)&&Number.isInteger(limites[f]),"identidad o frecuencia de "+id);
  const status=estado({actual,fin,f,limite:limites[f],...options});
  series[id]={estado:status,...fields};
  counts[status]=(counts[status]||0)+1;
  sources[source]=(sources[source]||0)+1;summary.total++;
  return series[id];
 }
 for(const m of catalog){
  if(!byBlock.has(m.bloque))byBlock.set(m.bloque,[]);
  byBlock.get(m.bloque).push(m);
 }
 const corrections=[];
 for(const [block,list] of byBlock){
  const data=verified("bloques/"+block+".json");
  check(Object.keys(data).length===list.length,"inventario "+block);
  for(const raw of list){
   const m=frecuenciaObservada(raw),rows=data[m.id];
   let n=0,first=null,last=null,prev="";
   for(const row of rows){
    const [d,v]=row;
    check(row.length===2&&typeof d==="string"&&d>prev&&/^\d{4}-\d\d-\d\d$/.test(d)&&
       new Date(d).toISOString().slice(0,10)===d&&(v===null||Number.isFinite(v)),"observación en "+m.id);
    if(v!==null){n++;first??=d;last=d}
    prev=d;
   }
   check(n===m.n&&n===m.calidad.n&&first===m.inicio&&last===m.fin&&last===m.calidad.ultimo,"cobertura "+m.id);
   summary.observaciones_masivas+=n;
   if(refs.has(m.id))fix.set(m.id,{meta:m,observaciones:rows});
   if(m.correccion_frecuencia)corrections.push([m,rows]);
   xtra.delete(m.id);
   if(report.canonicas[m.id])continue;
   const via=canal?.series[m.id],fields={};
   const proof=via&&canal.lotes[via.lote];
   const alerta=conciliacion.ajustar({m,rows,fields,via,proof,control,masivo:report.masivo,stats});
   if(via){
    check(proof&&(!via.hasta||Number.isFinite(ord(via.hasta,m.frecuencia))),"prueba API "+m.id);
    fields.api={...via};delete fields.api.base;
    // Los alias que se muestran armonizados ya se contaron por su identidad de destino.
    if(["revision","revision_previa"].includes(via.control))summary.diferencias++;
    if(via.control==="sin_respuesta"||via.sin_revalidar)summary.pendientes++;
    if(via.control==="ampliable"){
     const ext=via.extra,limit=ord(new Date(Date.parse(proof.fecha)-10800000).toISOString().slice(0,10),m.frecuencia);
     check(!active.has(m.id)&&!m.correccion_frecuencia&&m.calidad.calendario_valido&&/^[a-f0-9]{64}$/.test(proof.sha256)&&
       proof.url.startsWith("https://apis.datos.gob.ar/series/api/series/?ids=")&&new URL(proof.url).searchParams.get("ids").split(",").includes(m.id)&&
       ext.length&&via.comunes>=({"R/P1M":36,"R/P3M":12,"R/P1Y":5})[m.frecuencia]&&via.max_rel<=1e-6&&
       ext.length*step[m.frecuencia]<=24&&ext.at(-1)[0]===via.hasta&&prev===last&&ext.every(([d,v],i)=>
        d.endsWith("-01")&&(Number(d.slice(5,7))-1)%step[m.frecuencia]===0&&Number.isFinite(v)&&
        ord(d,m.frecuencia)===ord(last,m.frecuencia)+1+i&&ord(d,m.frecuencia)<Math.min(limit,ord(actual,m.frecuencia))),"ampliación incompatible "+m.id);
     if(alerta){
      fields.api.control="conflicto_indec";fields.api.suspendida=ext;delete fields.api.extra;
      stats.suspendidas++;stats.retenidas+=ext.length;
     }else{
      fields.api.vintage=hash([report.masivo,m.id,proof.sha256,ext]);
      summary.ampliables++;summary.nuevos+=ext.length;
     }
    }else check(!via.extra,"valores sin habilitación");
   }
   add(m,"masiva",fields,{via,fallo:alerta,valida:!!m.correccion_frecuencia||m.calidad.calendario_valido});
  }
 }
 check(!xtra.size&&(!canal||summary.nuevos+stats.retenidas===canal.resumen.nuevos&&Object.keys(canal.series).length===canal.resumen.objetivo),"cobertura de canal");
 for(const [m,rows] of corrections){verificarFrecuencia(m,rows,fix.get(m.correccion_frecuencia.referencia));summary.correcciones++}
 for(const p of report.detalle){
  const k=p.clave,c=cat[k],base=N.desdeOriginal(k,legacy[k],c,meta[k],report.original);
  const canon=report.canonicas[p.id],s=canon||base,m=s.meta;
  const prim=indec?.series?.[k],fecha=indec?.fecha;
  const matched=prim&&!prim.error&&prim.incorporado===c.ultimo_periodo&&prim.incorporado===base.meta.fin.slice(0,7)&&
     /^https:\/\/www\.indec\.gob\.ar\//.test(prim.fuente)&&/^\d{4}-\d\d$/.test(prim.periodo_oficial)&&
     Date.parse(fecha)<=Date.parse(state.generado)&&Date.parse(state.generado)-Date.parse(fecha)<=48*3600000;
  const oficial=matched?{...prim,fecha}:null;
  if(oficial)summary.controles_indec++;
  const source=s.procedencia.findLast(([d])=>d===m.fin)?.[1]||m.fuente;
  const item=add(m,canon?"armonizada":"original",{inicio:m.inicio,fin:m.fin,n:m.n,fuente:source,
    consulta:c.ultima_consulta,...(c.parcial?{parcial_excluido:c.parcial.periodo}:{}),...(oficial?{oficial}:{})},
    {oficial,baja:c.vigencia?.indicador==="indicador discontinuado",fallo:!!c.error});
  if(!canon&&p.estadisticas&&["coincidencia_numerica","diferencias"].includes(p.estado)){
   const other=series[p.id],a=m.fin,b=p.estadisticas.fin_masivo;
   check(other&&b&&m.frecuencia===p.frecuencia_masiva,"par "+k);
   summary.pares++;
   item.par={id:p.id,fin:b};other.par={id:m.id,fin:a};
   if(a>b){summary.original_mas_larga++;if(p.vigencia_masiva==="reciente")summary.recientes_con_alternativa++}
   if(b>a)summary.masiva_mas_larga++;
  }
 }
 const eph=load("eph_series","EPH_SERIES");
 for(const k in N.EPH_INDICADORES)for(const rg in N.EPH_REGIONES){
  const z=N.serieEPH(eph,k,rg,report.original);
  add(z.meta,"eph",{fuente:z.meta.fuente});
 }
 check(summary.total===report.universo_masivo+report.universo_original-Object.keys(report.canonicas).length+sources.eph,"total integrado");
 return {version:1,resumen:summary,fuentes_ica:conciliacion.fuentes,lotes:canal?.lotes||[],series};
}
module.exports={auditar,estado,ord};
