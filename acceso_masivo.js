/* Capa de acceso a series masivas. No altera ni duplica las series legacy. */
(function(root){
"use strict";
function crear(base="series-masivas",fetcher=globalThis.fetch){
  const path=base.replace(/\/$/,""),norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  let catalogo,aliases,manifestPromise;const cache=new Map();
  async function manifest(){if(!manifestPromise)manifestPromise=(async()=>{const r=await fetcher(path+"/manifiesto.json",{cache:"no-cache"});if(!r.ok)throw Error("Manifiesto no disponible: "+r.status);const m=await r.json();if(m.version!==2||!/^\w{64}$/.test(m.id)||!m.archivos)throw Error("Manifiesto incompatible");return m;})().catch(e=>{manifestPromise=null;throw e});return manifestPromise;}
  async function json(file){const m=await manifest(),expected=m.archivos[file];if(!expected)throw Error("Archivo no declarado: "+file);const res=await fetcher(path+"/"+file+"?v="+expected.sha256.slice(0,20));if(!res.ok)throw Error("No se pudo cargar "+file+": "+res.status);const raw=await res.arrayBuffer();if(raw.byteLength!==expected.bytes)throw Error("Tamaño inválido: "+file);const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",raw))).map(b=>b.toString(16).padStart(2,"0")).join("");if(hash!==expected.sha256)throw Error("Huella inválida: "+file);return JSON.parse(new TextDecoder().decode(raw));}
  async function catalog(){if(!catalogo){const data=await json("catalogo.json");if(!Array.isArray(data))throw Error("Catálogo incompatible");catalogo=data.map(x=>({...x,_texto:norm([x.id,x.titulo,x.descripcion,x.fuente,x.catalogo,x.dataset,x.unidad,x.dataset_titulo,x.distribucion_titulo,x.responsable].join(" "))}));}return catalogo;}
  async function buscar(q="",opt={}){const all=await catalog(),terms=norm(q).trim().split(/\s+/).filter(Boolean);const items=all.filter(s=>terms.every(t=>s._texto.includes(t))&&(!opt.frecuencia||s.frecuencia===opt.frecuencia)&&(!opt.catalogo||s.catalogo===opt.catalogo)&&(!opt.minObs||s.n>=opt.minObs)&&(opt.maxFaltantes==null||(s.calidad?.faltantes_pct!=null&&s.calidad.faltantes_pct<=opt.maxFaltantes))&&(!opt.vigencia||s.calidad?.vigencia===opt.vigencia)&&(!opt.sinConstantes||s.calidad?.constante===false)&&(!opt.calendarioValido||s.calidad?.calendario_valido===true)&&(!opt.alerta||s.calidad?.alertas.includes(opt.alerta)));const off=Math.max(0,opt.offset||0),lim=Math.min(200,Math.max(1,opt.limit||40));return {total:items.length,items:items.slice(off,off+lim).map(({_texto,...s})=>s)};}
  async function serie(id){const all=await catalog(),m=all.find(x=>x.id===id);if(!m)throw Error("Serie no disponible: "+id);if(!/^[a-f0-9]{2}$/.test(m.bloque))throw Error("Bloque inválido");if(!cache.has(m.bloque)){const v=await json("bloques/"+m.bloque+".json");cache.set(m.bloque,v);if(cache.size>8)cache.delete(cache.keys().next().value);}const data=cache.get(m.bloque)[id];if(!Array.isArray(data)||data.filter(x=>x[1]!=null).length!==m.n)throw Error("Serie incompleta");const {_texto,...meta}=m;return {meta:{...meta,vintage:(await manifest()).id},observaciones:data.map(x=>x.slice())};}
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
  return {buscar,serie,legacy,manifest,calidad,coincidencias,revisiones,armonizacion,canonica};
}
if(typeof module==="object"&&module.exports)module.exports={crear};else root.ECO_MASIVO={crear};
})(typeof window!=="undefined"?window:globalThis);
