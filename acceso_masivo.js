/* Capa de acceso a series masivas. No altera ni duplica las series legacy. */
(function(root){
"use strict";
function crear(base="series-masivas",fetcher=globalThis.fetch){
  const path=base.replace(/\/$/,""),norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  let catalogo,aliases;const cache=new Map();
  async function json(file){const res=await fetcher(path+"/"+file);if(!res.ok)throw Error("No se pudo cargar "+file+": "+res.status);return res.json();}
  async function catalog(){if(!catalogo){const data=await json("catalogo.json");if(!Array.isArray(data))throw Error("Catálogo incompatible");catalogo=data.map(x=>({...x,_texto:norm([x.id,x.titulo,x.descripcion,x.fuente,x.catalogo,x.dataset,x.unidad].join(" "))}));}return catalogo;}
  async function buscar(q="",opt={}){const all=await catalog(),terms=norm(q).trim().split(/\s+/).filter(Boolean);const items=all.filter(s=>terms.every(t=>s._texto.includes(t))&&(!opt.frecuencia||s.frecuencia===opt.frecuencia)&&(!opt.catalogo||s.catalogo===opt.catalogo));const off=Math.max(0,opt.offset||0),lim=Math.min(200,Math.max(1,opt.limit||40));return {total:items.length,items:items.slice(off,off+lim).map(({_texto,...s})=>s)};}
  async function serie(id){const all=await catalog(),m=all.find(x=>x.id===id);if(!m)throw Error("Serie no disponible: "+id);if(!/^[a-f0-9]{2}$/.test(m.bloque))throw Error("Bloque inválido");if(!cache.has(m.bloque)){const v=await json("bloques/"+m.bloque+".json");cache.set(m.bloque,v);if(cache.size>8)cache.delete(cache.keys().next().value);}const data=cache.get(m.bloque)[id];if(!Array.isArray(data)||data.filter(x=>x[1]!=null).length!==m.n)throw Error("Serie incompleta");const {_texto,...meta}=m;return {meta,observaciones:data.map(x=>x.slice())};}
  async function legacy(clave){aliases??=await json("alias.json");const a=aliases[clave];if(!a)return null;return {...await serie(a.id),escalaLegacy:a.escala};}
  return {buscar,serie,legacy};
}
if(typeof module==="object"&&module.exports)module.exports={crear};else root.ECO_MASIVO={crear};
})(typeof window!=="undefined"?window:globalThis);
