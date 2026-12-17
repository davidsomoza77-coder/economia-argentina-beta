/* Capa de acceso a series masivas. No altera ni duplica las series legacy. */
(function(root){
"use strict";
// Correcciones explícitas: el calendario y el flujo se reconcilian con la serie mensual
// del mismo informe. Si una revisión futura rompe el contraste, la carga falla de forma segura.
const correccionesFrecuencia={
 "452.2_DERECHOS_EION_0_T_20_60":{desde:"R/P1Y",hasta:"R/P3M",meses:3,min:42,ref:"452.2_DERECHOS_EION_0_T_20_42"},
 "452.2_JUBILACIONVAS_0_T_36_28":{desde:"R/P1Y",hasta:"R/P3M",meses:3,min:42,ref:"452.2_JUBILACIONVAS_0_T_36_18"},
 "452.1_DERECHOS_EION_0_A_20_86":{desde:"R/P3M",hasta:"R/P1Y",meses:12,min:10,ref:"452.2_DERECHOS_EION_0_T_20_42"},
 "452.1_JUBILACIONVAS_0_A_36_30":{desde:"R/P3M",hasta:"R/P1Y",meses:12,min:10,ref:"452.2_JUBILACIONVAS_0_T_36_18"}
};
function frecuenciaObservada(m){
 const p=correccionesFrecuencia[m.id];if(!p||m.frecuencia!==p.desde||m.catalogo!=="sspm"||String(m.dataset)!=="452"||m.fuente!=="Secretaría de Hacienda, Ministerio de Economía"||m.unidad!=="Millones de pesos")return m;
 return {...m,frecuencia:p.hasta,frecuencia_declarada:p.desde,correccion_frecuencia:{version:2,estado:"contrastar_con_mensual_al_cargar",referencia:p.ref,regla:"suma de meses completos",nota:"Frecuencia declarada inconsistente con el calendario. Corrección condicionada a reconciliación íntegra de los valores con el mismo informe mensual."}};
}
function verificarFrecuencia(m,rows,ref){
 const p=correccionesFrecuencia[m.id],rm=ref.meta;
 if(!p||rm.id!==p.ref||rm.frecuencia!=="R/P1M"||rm.fuente!==m.fuente||rm.unidad!==m.unidad||rm.catalogo!==m.catalogo||String(rm.dataset)!==String(m.dataset)||rm.titulo!==m.titulo)throw Error("Contraste de frecuencia: referencia incompatible");
 const map=new Map();for(const [d,v] of ref.observaciones){if(!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(d)||map.has(d))throw Error("Contraste de frecuencia: calendario mensual inválido");map.set(d,v);}
 let n=0,prev=-Infinity,maxRel=0;
 for(const [d,v] of rows){
  if(!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(d))throw Error("Contraste de frecuencia: fecha inválida");
  const y=Number(d.slice(0,4)),mo=Number(d.slice(5,7))-1,t=y*12+mo;
  if(t<=prev||mo%p.meses!==0)throw Error("Contraste de frecuencia: fechas no alineadas");prev=t;
  if(v===null)continue;if(!Number.isFinite(v))throw Error("Contraste de frecuencia: valor inválido");
  let sum=0;for(let k=0;k<p.meses;k++){const j=t+k,key=String(Math.floor(j/12)).padStart(4,"0")+"-"+String(j%12+1).padStart(2,"0")+"-01",x=map.get(key);if(!Number.isFinite(x))throw Error("Contraste de frecuencia: faltan meses de referencia para "+d);sum+=x;}
  const rel=Math.abs(v-sum)/Math.max(1,Math.abs(v),Math.abs(sum));if(rel>1e-7)throw Error("Contraste de frecuencia: valor no reconciliado "+d);maxRel=Math.max(maxRel,rel);n++;
 }
 if(n<p.min||n!==m.n)throw Error("Contraste de frecuencia: evidencia insuficiente");
 return {...m.correccion_frecuencia,estado:"verificada",observaciones:n,max_rel:maxRel,vintage_referencia:rm.vintage,nota:"Todos los flujos observados coinciden con la suma de meses completos del mismo informe. Se preservan fechas, valores y frecuencia declarada de origen."};
}
function crear(base="series-masivas",fetcher=globalThis.fetch){
  const path=base.replace(/\/$/,""),norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  let catalogo,aliases,manifestPromise;const cache=new Map();
  async function manifest(){if(!manifestPromise)manifestPromise=(async()=>{const r=await fetcher(path+"/manifiesto.json",{cache:"no-cache"});if(!r.ok)throw Error("Manifiesto no disponible: "+r.status);const m=await r.json();if(m.version!==2||!/^\w{64}$/.test(m.id)||!m.archivos)throw Error("Manifiesto incompatible");return m;})().catch(e=>{manifestPromise=null;throw e});return manifestPromise;}
  async function json(file){const m=await manifest(),expected=m.archivos[file];if(!expected)throw Error("Archivo no declarado: "+file);const res=await fetcher(path+"/"+file+"?v="+expected.sha256.slice(0,20));if(!res.ok)throw Error("No se pudo cargar "+file+": "+res.status);const raw=await res.arrayBuffer();if(raw.byteLength!==expected.bytes)throw Error("Tamaño inválido: "+file);const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",raw))).map(b=>b.toString(16).padStart(2,"0")).join("");if(hash!==expected.sha256)throw Error("Huella inválida: "+file);return JSON.parse(new TextDecoder().decode(raw));}
  async function catalog(){if(!catalogo){const data=await json("catalogo.json");if(!Array.isArray(data))throw Error("Catálogo incompatible");catalogo=data.map(frecuenciaObservada).map(x=>({...x,_texto:norm([x.id,x.titulo,x.descripcion,x.fuente,x.catalogo,x.dataset,x.unidad,x.dataset_titulo,x.distribucion_titulo,x.responsable].join(" "))}));}return catalogo;}
  async function buscar(q="",opt={}){const all=await catalog(),terms=norm(q).trim().split(/\s+/).filter(Boolean);const items=all.filter(s=>terms.every(t=>s._texto.includes(t))&&(!opt.frecuencia||s.frecuencia===opt.frecuencia)&&(!opt.catalogo||s.catalogo===opt.catalogo)&&(!opt.minObs||s.n>=opt.minObs)&&(opt.maxFaltantes==null||(s.calidad?.faltantes_pct!=null&&s.calidad.faltantes_pct<=opt.maxFaltantes))&&(!opt.vigencia||s.calidad?.vigencia===opt.vigencia)&&(!opt.sinConstantes||s.calidad?.constante===false)&&(!opt.calendarioValido||s.calidad?.calendario_valido===true)&&(!opt.alerta||s.calidad?.alertas.includes(opt.alerta)));const off=Math.max(0,opt.offset||0),lim=Math.min(200,Math.max(1,opt.limit||40));return {total:items.length,items:items.slice(off,off+lim).map(({_texto,...s})=>s)};}
  async function serie(id){const all=await catalog(),m=all.find(x=>x.id===id);if(!m)throw Error("Serie no disponible: "+id);if(!/^[a-f0-9]{2}$/.test(m.bloque))throw Error("Bloque inválido");if(!cache.has(m.bloque)){const v=await json("bloques/"+m.bloque+".json");cache.set(m.bloque,v);if(cache.size>8)cache.delete(cache.keys().next().value);}const data=cache.get(m.bloque)[id];if(!Array.isArray(data)||data.filter(x=>x[1]!=null).length!==m.n)throw Error("Serie incompleta");const correccion=m.correccion_frecuencia?verificarFrecuencia(m,data,await serie(m.correccion_frecuencia.referencia)):null;const {_texto,...meta}=m;return {meta:{...meta,...(correccion?{correccion_frecuencia:correccion,calidad_fuente:meta.calidad}:{}),vintage:(await manifest()).id},observaciones:data.map(x=>x.slice())};}
  async function legacy(clave){aliases??=await json("alias.json");const a=aliases[clave];if(!a)return null;return {...await serie(a.id),escalaLegacy:a.escala};}
  async function calidad(){return json('calidad.json');}
  async function coincidencias(id,tipo,offset=0,limit=25){
    if(!["coincidencia_valores","coincidencia_titulo"].includes(tipo))throw Error("Tipo de coincidencia inválido");
    const all=await catalog(),m=all.find(x=>x.id===id),g=m?.calidad?.[tipo]?.grupo;
    if(!g)return {total:0,items:[]};
    const matches=all.filter(x=>x.id!==id&&x.calidad?.[tipo]?.grupo===g);
    return {total:matches.length,items:matches.slice(Math.max(0,offset),Math.max(0,offset)+Math.min(100,Math.max(1,limit))).map(({_texto,...x})=>x)};
  }
  let rev;
  async function revisiones(){const m=await manifest();if(!m.archivos["revisiones.json"])return null;rev??=await json("revisiones.json");return rev;}
  let armoniaPromise;
  async function armonizacion(){
    const info=root.ECO_ESTADO?.armonizacion;if(!info)return null;
    if(!armoniaPromise)armoniaPromise=(async()=>{const m=await manifest();if(info.masivo!==m.id)throw Error("Versión masiva de armonización no coincide");
      const r=await fetcher("armonizacion.json?v="+info.sha256.slice(0,20));if(!r.ok)throw Error("Armonización no disponible");
      const raw=await r.arrayBuffer();if(raw.byteLength!==info.bytes)throw Error("Tamaño de armonización inválido");
      const h=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",raw))).map(b=>b.toString(16).padStart(2,"0")).join("");
      if(h!==info.sha256)throw Error("Huella de armonización inválida");const z=JSON.parse(new TextDecoder().decode(raw));if(z.original!==info.original||z.masivo!==m.id)throw Error("Identidad de armonización inválida");return z;
    })().catch(e=>{armoniaPromise=null;throw e});return armoniaPromise;
  }
  async function canonica(id){const r=await armonizacion();return r?.canonicas[id]??null;}
  const registroKey="ecoarg.series.derivadas.v1";
  function validarDerivada(z){
    if(!z?.meta||!Array.isArray(z.observaciones)||z.observaciones.length>10000||z.meta.derivacion?.tipo!=="estadistico_muestral_trimestral"||z.meta.estructura!=="serie_temporal"||z.meta.frecuencia!=="R/P3M"||typeof z.meta.titulo!=="string"||typeof z.meta.unidad!=="string")throw Error("Serie derivada incompatible");
    root.ECO_NATIVO.preparar(z);
    const valid=z.observaciones.filter(r=>r[1]!==null);
    if(!valid.length||z.meta.n!==valid.length||z.meta.inicio!==valid[0][0]||z.meta.fin!==valid.at(-1)[0])throw Error("Cobertura derivada inconsistente");
    return z;
  }
  function derivadas(){
    const raw=root.localStorage?.getItem(registroKey);if(!raw)return [];
    const list=JSON.parse(raw);if(!Array.isArray(list)||list.length>100)throw Error("Registro local incompatible");
    return list.map(z=>{validarDerivada(z);if(!/^derivada:[a-f0-9]{64}$/.test(z.meta.id))throw Error("Identificador derivado inválido");return z;});
  }
  async function registrarDerivada(z){
    validarDerivada(z);
    const snapshot=JSON.parse(JSON.stringify(z)),bytes=new TextEncoder().encode(JSON.stringify(snapshot));
    const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes))).map(b=>b.toString(16).padStart(2,"0")).join("");
    snapshot.meta={...snapshot.meta,id:"derivada:"+hash,registro:{version:1,id_origen:z.meta.id,huella_snapshot:hash}};
    const list=derivadas();if(list.some(s=>s.meta.id===snapshot.meta.id))return snapshot;
    if(list.length>=100)throw Error("Registro lleno: eliminá una serie guardada antes de añadir otra");
    if(!root.localStorage)throw Error("Almacenamiento local no disponible");
    root.localStorage.setItem(registroKey,JSON.stringify([...list,snapshot]));return snapshot;
  }
  function eliminarDerivada(id){const list=derivadas(),next=list.filter(z=>z.meta.id!==id);if(next.length===list.length)throw Error("Serie guardada inexistente");root.localStorage.setItem(registroKey,JSON.stringify(next));}
  function ephCatalogo(){
    if(!root.ECO_NATIVO?.serieEPH||!root.EPH_SERIES)return [];
    const N=root.ECO_NATIVO,out=[];
    for(const k of Object.keys(N.EPH_INDICADORES))for(const rg of Object.keys(N.EPH_REGIONES)){
      try{out.push(N.serieEPH(root.EPH_SERIES,k,rg,root.ECO_MANIF?.id||null));}catch(e){/* Only candidates with data enter the catalog. */}
    }return out;
  }
  async function buscarUniversal(q="",opt={}){
    const all=await catalog(),report=await armonizacion(),canonical=report?.canonicas||{},byKey=new Map(Object.values(canonical).map(z=>[z.meta.clave_original,z.meta.id]));
    const keys=root.ECO_CAT?.series||{},raw=root.ECO_DATA||{},items=[];
    for(const m of all){const z=canonical[m.id],meta=z?.meta||m,legacyKey=meta.clave_original;items.push({id:m.id,titulo:meta.titulo,unidad:meta.unidad,frecuencia:meta.frecuencia,n:meta.n,inicio:meta.inicio,fin:meta.fin,origen:z?"armonizada":"masiva",clave_original:legacyKey||null,_texto:norm([m._texto,meta.titulo,legacyKey,keys[legacyKey]?.nombre,(keys[legacyKey]?.etiquetas||[]).join(" ")].join(" "))});}
    for(const [k,c] of Object.entries(keys)){const s=raw[k];if(byKey.has(k)||!s?.v?.some(Number.isFinite)||!["M","T"].includes(c.f)||s.f!==c.f||!c.unidad)continue;items.push({id:"original:"+k,titulo:c.nombre||s.nombre||k,unidad:c.unidad,frecuencia:c.f==="T"?"R/P3M":"R/P1M",origen:"original",clave_original:k,n:s.v.filter(Number.isFinite).length,_texto:norm([k,c.nombre,s.id,c.unidad,c.categoria,(c.etiquetas||[]).join(" ")].join(" "))});}
    for(const z of [...ephCatalogo(),...derivadas()]){const m=z.meta;items.push({id:m.id,titulo:m.titulo,unidad:m.unidad,frecuencia:m.frecuencia,n:m.n,inicio:m.inicio,fin:m.fin,origen:m.registro?"derivada":"eph",clave_original:null,_texto:norm([m.id,m.titulo,m.unidad,m.fuente,JSON.stringify(m.derivacion?.especificacion||{})].join(" "))});}
    const terms=norm(q).trim().split(/\s+/).filter(Boolean),query=norm(q).trim(),rank=x=>[norm(x.id),norm(x.clave_original)].includes(query)&&query?0:norm(x.titulo)===query?1:norm(x.titulo).startsWith(query)?2:3;
    const filtered=items.filter(x=>(!opt.frecuencia||x.frecuencia===opt.frecuencia)&&(!opt.origen||x.origen===opt.origen)&&terms.every(t=>x._texto.includes(t)));
    filtered.sort((a,b)=>rank(a)-rank(b)||a.titulo.localeCompare(b.titulo,"es")||a.id.localeCompare(b.id));
    const offset=Math.max(0,opt.offset||0),limit=Math.min(200,Math.max(1,opt.limit||20));
    return {total:filtered.length,universo:items.length,armonizadas:Object.keys(canonical).length,items:filtered.slice(offset,offset+limit).map(({_texto,...x})=>x)};
  }
  async function serieUniversal(id){
    if(id.startsWith("derivada:")){const z=derivadas().find(z=>z.meta.id===id);if(!z)throw Error("Serie derivada no guardada en este navegador");return z;}
    if(id.startsWith("eph:")){const [prefix,k,rg,...rest]=id.split(":");if(rest.length||!root.ECO_NATIVO?.serieEPH||!root.EPH_SERIES)throw Error("Serie EPH no disponible");return root.ECO_NATIVO.serieEPH(root.EPH_SERIES,k,rg,root.ECO_MANIF?.id||null);}
    if(id.startsWith("original:")){const k=id.slice(9);if(!root.ECO_NATIVO?.desdeOriginal)throw Error("Adaptador original no disponible");return root.ECO_NATIVO.desdeOriginal(k,root.ECO_DATA?.[k],root.ECO_CAT?.series?.[k],root.ECO_META?.series?.[k],root.ECO_MANIF?.id);}
    return await canonica(id)||await serie(id);
  }
  return {buscar,serie,legacy,manifest,calidad,coincidencias,revisiones,armonizacion,canonica,buscarUniversal,serieUniversal,registrarDerivada,derivadas,eliminarDerivada};
}
if(typeof module==="object"&&module.exports)module.exports={crear};else root.ECO_MASIVO={crear};
})(typeof window!=="undefined"?window:globalThis);
