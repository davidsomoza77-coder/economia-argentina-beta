// Auditoría reproducible de correspondencias; no modifica los almacenes fuente.
"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),crypto=require("node:crypto");
const policies={
  "tc": {
    "id": "92.1_TCV_0_0_21",
    "titulo": "tipo_cambio_valuacion",
    "unidad": "Pesos argentinos por dólar",
    "original": "$ por US$",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "min": 24,
    "rel": 0.000001,
    "allowTail": true
  },
  "badlar": {
    "id": "89.1_TIB_0_0_20",
    "titulo": "tasas_interes_badlar",
    "unidad": "Porcentaje (0-100)",
    "original": "% TNA",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "min": 24,
    "rel": 0.000001,
    "allowTail": true
  },
  "base": {
    "id": "331.1_SALDO_BASERIA__15",
    "titulo": "saldo_base_monetaria",
    "unidad": "En millones de pesos",
    "original": "$ millones",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "min": 24,
    "rel": 0.000001,
    "allowTail": false
  }
};
Object.assign(policies,{
  "recaud": {
    "id": "172.3_TL_RECAION_M_0_0_17",
    "titulo": "total_recaudacion",
    "descripcion": "Total recaudación. Anuales",
    "distribucion": "Principales subgrupos de recaudación tributaria. Millones de pesos. Datos mensuales",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Descripción dice anuales; identificador, distribución y calendario mensuales coinciden con el original. Mantener alerta de metadatos."
  },
  "recaud_iva": {
    "id": "142.3_IVA_2001_M_3",
    "titulo": "iva",
    "descripcion": "Iva de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_ganancias": {
    "id": "142.3_GANAN_2001_M_9",
    "titulo": "ganancias",
    "descripcion": "Ganancias de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_cheque": {
    "id": "142.3_CREDI_2001_M_24",
    "titulo": "creditos_debitos_cta_cte",
    "descripcion": "Creditos debitos cta cte de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_dex": {
    "id": "142.3_DEREC_2001_M_20",
    "titulo": "derechos_exportacion",
    "descripcion": "Derechos exportacion de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_bbpp": {
    "id": "142.3_BIENE_2001_M_17",
    "titulo": "bienes_personales",
    "descripcion": "Bienes personales de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_aportes": {
    "id": "142.3_APORT_2001_M_18",
    "titulo": "aportes_personales",
    "descripcion": "Aportes personales de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_contrib": {
    "id": "142.3_CONTR_2001_M_25",
    "titulo": "contribuciones_patronales",
    "descripcion": "Contribuciones patronales de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  }
});
function legacyRows(s){
 if(!s||!["M","T"].includes(s.f)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(s.start)||!Array.isArray(s.v))throw Error("formato legacy");
 const [y,m]=s.start.split("-").map(Number), step=s.f==="T"?3:1, start=y*12+(s.f==="T"?Math.floor((m-1)/3)*3:m-1);
 return s.v.map((v,i)=>{const t=start+i*step,d=String(Math.floor(t/12)).padStart(4,"0")+"-"+String(t%12+1).padStart(2,"0")+"-01";if(v!==null&&!Number.isFinite(v))throw Error("valor legacy no finito");return [d,v]});
}

function nativeRows(rows,frequency,scale){
 if(!Array.isArray(rows)||!Number.isFinite(scale)||scale<=0)throw Error("escala o datos inválidos");
 let last="";return rows.map(([d,v])=>{if(!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(d)||d<=last||(frequency==="T"&&(Number(d.slice(5,7))-1)%3!==0))throw Error("calendario masivo incompatible");last=d;if(v!==null&&!Number.isFinite(v*scale))throw Error("valor masivo no finito");return [d,v===null?null:v*scale]});
}

function contrast(old,bulk){
 const a=new Map(old),b=new Map(bulk),oa=old.filter(x=>x[1]!==null),ob=bulk.filter(x=>x[1]!==null);
 let comunes=0,exactos=0,coinciden=0,max_abs=0,max_rel=0;const ejemplos=[];
 for(const [d,v] of a){const w=b.get(d);if(v==null||w==null)continue;const abs=Math.abs(v-w),rel=abs/Math.max(1,Math.abs(v),Math.abs(w));comunes++;if(abs===0)exactos++;if(rel<=1e-6)coinciden++;else if(ejemplos.length<5)ejemplos.push({fecha:d,original:v,masivo:w,abs,rel});max_abs=Math.max(max_abs,abs);max_rel=Math.max(max_rel,rel)}
 return {n_original:oa.length,n_masivo:ob.length,inicio_original:oa[0]?.[0]??null,fin_original:oa.at(-1)?.[0]??null,inicio_masivo:ob[0]?.[0]??null,fin_masivo:ob.at(-1)?.[0]??null,comunes,exactos,coinciden,max_abs:comunes?max_abs:null,max_rel:comunes?max_rel:null,ejemplos};
}

function mergePilot(old,bulk,partial,allowTail){
 const valid=old.filter(x=>x[1]!==null);if(!valid.length)throw Error("original vacío");
 const first=valid[0][0],last=valid.at(-1)[0],p=partial?partial.slice(0,7)+"-01":null, out=new Map();
 for(const [d,v] of bulk){if((d<first||(allowTail&&d>last))&&(!p||d!==p))out.set(d,[v,"masivo"])}
 // No rellenar huecos internos ni sustituir observaciones originales, incluidos nulos.
 for(const [d,v] of old){if(d>=first&&d<=last)out.set(d,[v,"original"])}
 const dates=[...out.keys()].sort(), observations=dates.map(d=>[d,out.get(d)[0]]);
 return {observations,provenance:dates.map(d=>[d,out.get(d)[1]])};
}

function eligible(p,c,m,alias,stats){
 return !!p&&c.f==="M"&&m.frecuencia==="R/P1M"&&m.calidad?.calendario_valido===true&&p.id===m.id&&p.titulo===m.titulo&&p.unidad===m.unidad&&p.original===c.unidad&&p.fuente===m.fuente&&(!p.descripcion||p.descripcion===m.descripcion)&&(!p.distribucion||p.distribucion===m.distribucion_titulo)&&alias.escala===1&&c.fuentes?.some(x=>x.fuente==="datosgob"&&x.id===m.id&&(x.escala??1)===alias.escala)&&stats.comunes>=p.min&&stats.max_rel!==null&&stats.max_rel<=p.rel;
}

function selfTest(){
 const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("fixture: "+JSON.stringify(a)+" != "+JSON.stringify(b))};
 eq(legacyRows({f:"T",start:"2024-06",v:[1,null,3]}),[["2024-04-01",1],["2024-07-01",null],["2024-10-01",3]]);
 const old=[["2024-02-01",2],["2024-03-01",null],["2024-04-01",4]];
 const bulk=nativeRows([["2024-01-01",.01],["2024-02-01",.02],["2024-03-01",.03],["2024-04-01",.04],["2024-05-01",.05],["2024-06-01",.06]],"M",100);
 eq(contrast(old,bulk).comunes,2);eq(contrast(old,bulk).max_rel,0);
 eq(mergePilot(old,bulk,"2024-05",true).observations,[["2024-01-01",1],...old,["2024-06-01",6]]);
 eq(mergePilot(old,bulk,null,false).observations,[["2024-01-01",1],...old]);
 const p=policies.tc,c={f:"M",unidad:p.original,fuentes:[{fuente:"datosgob",id:p.id}]},m={id:p.id,titulo:p.titulo,unidad:p.unidad,fuente:p.fuente,frecuencia:"R/P1M",calidad:{calendario_valido:true}},s={comunes:24,max_rel:0};
 eq(eligible(p,c,m,{escala:1},s),true);eq(eligible(p,c,m,{escala:100},s),false);eq(eligible(p,c,{...m,unidad:"Otra"},{escala:1},s),false);eq(eligible(p,c,m,{escala:1},{...s,max_rel:.1}),false);eq(eligible(p,c,m,{escala:1},{...s,comunes:3}),false);
 let failed=false;try{nativeRows([["2024-02-01",1]],"T",1)}catch{failed=true}eq(failed,true);
}
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
function readJS(p,name){const context={window:{}};vm.runInNewContext(fs.readFileSync(p,"utf8"),context,{timeout:3000});const x=context.window[name];if(!x||typeof x!=="object")throw Error("Variable faltante "+name);return JSON.parse(JSON.stringify(x));}
function run(motor,site){
 const root=path.join(motor,"series-masivas"),manifest=read(path.join(root,"manifiesto.json"));
 const verified=f=>{const b=fs.readFileSync(path.join(root,f)),m=manifest.archivos[f];if(!m||m.bytes!==b.length||m.sha256!==sha(b))throw Error("Huella masiva inválida "+f);return JSON.parse(b)};
 const legacyManifest=readJS(path.join(motor,"manifiesto_datos.js"),"ECO_MANIF");
 const legacyHashes={};for(const name of ["data.js","datos_meta.js","catalogo_series.json"]){const hash=sha(fs.readFileSync(path.join(motor,name)));legacyHashes[name]=hash;if(name==="data.js"||legacyManifest.archivos[name]){if(legacyManifest.archivos[name]!==hash)throw Error("Huella legacy inválida "+name)}if(name!=="catalogo_series.json"&&sha(fs.readFileSync(path.join(site,name)))!==hash)throw Error("Candidato legacy distinto "+name)}
 const conf=read(path.join(motor,"catalogo_series.json")).series,legacy=readJS(path.join(motor,"data.js"),"ECO_DATA"),meta=readJS(path.join(motor,"datos_meta.js"),"ECO_META").series;
 const aliases=verified("alias.json"),cat=new Map(verified("catalogo.json").map(x=>[x.id,x])),blocks=new Map(),detail=[],canonical={};
 for(const [k,c] of Object.entries(conf)){
  const a=aliases[k],r={clave:k,nombre:c.nombre,unidad_original:c.unidad,frecuencia_original:c.f,estado:"sin_alias"};
  detail.push(r);if(!a)continue;r.id=a.id;r.escala=a.escala;const m=cat.get(a.id);
  if(!m)throw Error("Alias huérfano "+k);
  r.unidad_masiva=m.unidad;r.frecuencia_masiva=m.frecuencia;r.fuente=m.fuente;
  if(!legacy[k]){r.estado="sin_datos_originales";continue}
  if(!c.fuentes?.some(x=>x.fuente==="datosgob"&&x.id===a.id&&(x.escala??1)===a.escala)){r.estado="alias_no_confirmado";continue}
  if(({M:"R/P1M",T:"R/P3M"})[c.f]!==m.frecuencia||legacy[k].f!==c.f){r.estado="frecuencia_incompatible";continue}
  if(!/^[a-f0-9]{2}$/.test(m.bloque))throw Error("Bloque inválido");
  if(!blocks.has(m.bloque))blocks.set(m.bloque,verified("bloques/"+m.bloque+".json"));
  const rows=blocks.get(m.bloque)[a.id];if(!Array.isArray(rows)||rows.filter(x=>x[1]!==null).length!==m.n)throw Error("Serie incompleta "+a.id);
  let old,bulk;try{old=legacyRows(legacy[k]);bulk=nativeRows(rows,c.f,a.escala)}catch(e){r.estado="estructura_incompatible";r.motivo=e.message;continue}
  const partial=meta[k]?.parcial?.periodo||legacy[k].pp||null;
  if(partial)old=old.filter(([d])=>d.slice(0,7)!==partial.slice(0,7));
  const oldValid=old.filter(x=>x[1]!==null),first=oldValid[0]?.[0],last=oldValid.at(-1)?.[0],p=partial?partial.slice(0,7)+"-01":null;
  const extraBefore=bulk.filter(([d,v])=>v!==null&&first&&d<first&&d!==p).length,extraAfter=bulk.filter(([d,v])=>v!==null&&last&&d>last&&d!==p).length;
  r.evidencia={titulo_masivo:m.titulo,descripcion_masiva:m.descripcion,distribucion_masiva:m.distribucion_titulo,calendario_valido:m.calidad?.calendario_valido===true,fuentes_originales:c.fuentes,extra_anteriores:extraBefore,extra_posteriores:extraAfter,periodo_parcial:partial};
  r.estadisticas=contrast(old,bulk);r.estado=!r.estadisticas.comunes?"sin_solapamiento":r.estadisticas.max_rel<=1e-6?"coincidencia_numerica":"diferencias";
  if(r.estado==="diferencias"){const e=r.estadisticas;r.diagnostico=e.max_rel<=0.001?"diferencia_max_hasta_0_1_pct":e.max_rel<=0.01?"diferencia_max_hasta_1_pct":e.max_rel<=0.1?"diferencia_max_hasta_10_pct":"diferencia_max_mayor_10_pct";r.nota_diagnostico="Magnitud normalizada, no causa ni evidencia de revisión estadística.";}
  if(!eligible(policies[k],c,m,a,r.estadisticas))continue;
  if(canonical[a.id])throw Error("Dos políticas para mismo ID");
  const z=mergePilot(old,bulk,partial,policies[k].allowTail);
  const provenance=z.provenance.map(([d,origin])=>{if(origin==="masivo")return [d,"datosgob:"+a.id];const month=d.slice(0,7),src=(meta[k]?.origen||[]).find(x=>month>=x.desde&&month<=x.hasta);return [d,src?.fuente||"original:"+k]});
  const valid=z.observations.filter(x=>x[1]!==null),vintage=sha(JSON.stringify([legacyManifest.id,legacyHashes,manifest.id,k,policies[k],z.observations,provenance]));
  canonical[a.id]={meta:{id:a.id,clave_original:k,titulo:c.nombre,unidad:c.unidad,frecuencia:m.frecuencia,inicio:valid[0][0],fin:valid.at(-1)[0],n:valid.length,vintage,canonico:true,armonizacion:{original:legacyManifest.id,masivo:manifest.id,politica:"piloto-v1",clave:k,nota:policies[k].nota||null}},observaciones:z.observations,procedencia:provenance};
  r.estado="piloto_habilitado";r.n_canonica=valid.length;r.nota_politica=policies[k].nota||null;
 }
 const counts={},diagnosticos={};for(const r of detail){counts[r.estado]=(counts[r.estado]||0)+1;if(r.diagnostico)diagnosticos[r.diagnostico]=(diagnosticos[r.diagnostico]||0)+1;}
 const report={version:1,original:legacyManifest.id,huellas_originales:legacyHashes,masivo:manifest.id,universo_original:Object.keys(conf).length,universo_masivo:manifest.series,alias_registrados:Object.keys(aliases).length,conteos:counts,diagnosticos,detalle:detail,canonicas:canonical,nota:"Coincidencia numérica no certifica equivalencia metodológica. Sólo políticas piloto explícitas; originales preservados, no se rellenan huecos internos ni períodos parciales."};
 const candidates=detail.filter(r=>r.estado==="coincidencia_numerica"||r.estado==="diferencias").map(r=>({clave:r.clave,nombre:r.nombre,id:r.id,estado:r.estado,unidad_original:r.unidad_original,unidad_masiva:r.unidad_masiva,frecuencia_original:r.frecuencia_original,frecuencia_masiva:r.frecuencia_masiva,escala:r.escala,fuente:r.fuente,comunes:r.estadisticas.comunes,max_rel:r.estadisticas.max_rel,...r.evidencia})).sort((a,b)=>(a.estado==="diferencias")-(b.estado==="diferencias")||a.max_rel-b.max_rel||b.extra_anteriores-a.extra_anteriores||b.comunes-a.comunes);
 report.candidatos_revision=candidates;
 console.log("CANDIDATOS_ARMONIZACION",JSON.stringify(candidates.filter(r=>r.estado==="coincidencia_numerica"&&r.extra_anteriores>0).sort((a,b)=>b.extra_anteriores-a.extra_anteriores).slice(0,30)));
 const bytes=Buffer.from(JSON.stringify(report));fs.writeFileSync(path.join(site,"armonizacion.json"),bytes);
 const sp=path.join(site,"estado_publico.js"),state=readJS(sp,"ECO_ESTADO");state.armonizacion={version:1,sha256:sha(bytes),bytes:bytes.length,original:report.original,masivo:report.masivo,alias:report.alias_registrados,conteos:counts,pilotos:Object.keys(canonical).length};
 fs.writeFileSync(sp,"window.ECO_ESTADO = "+JSON.stringify(state)+";\n");
 console.log("ARMONIZACION",JSON.stringify({alias:report.alias_registrados,conteos:counts,diagnosticos,pilotos:Object.values(canonical).map(s=>({id:s.meta.id,n:s.meta.n,inicio:s.meta.inicio,fin:s.meta.fin}))}));
}
if(require.main===module){selfTest();console.log("Fixtures armonización OK");if(process.argv[2]!=="--test"){if(process.argv.length!==4)throw Error("Uso: node armonizar.cjs motor sitio");run(process.argv[2],process.argv[3])}}
module.exports={legacyRows,nativeRows,contrast,mergePilot,eligible,run};
