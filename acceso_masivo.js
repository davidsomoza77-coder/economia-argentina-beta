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
// Una sola copia verificada por página. Nunca exponer objetos mutables de la caché.
let registroVerificado=null;
// Trabaja sobre el informe de integridad ya verificado. No une ni reescala datos.
function revisarEmpalmes(informe,{texto="",grupo="todos",orden="brecha",familia="",patron=""}={}){
 const grupos=["todos","coincidencia","diferencias","minima","baja","media","alta","unidos","ambos"];
 if(!grupos.includes(grupo)||!["","desfase","puntual","total","reciente","interior","dispersa","documental","extendida","directa"].includes(patron)||!["brecha","historia","nombre"].includes(orden))throw Error("Filtro de revisión desconocido");
 const normal=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const palabras=normal(texto).trim().split(/\s+/).filter(Boolean);
 const items=[],claves=new Set();
 const resumen={pares:0,comunes:0,anteriores:0,posteriores:0,con_diferencias:0,coincidencias:0};
 const natural=x=>Number.isSafeInteger(x)&&x>=0;
 for(const par of informe.detalle){
  const unido=par.estado==="piloto_habilitado",d=par.dictamen;
  if(unido?!["unidos","ambos"].includes(grupo):grupo==="unidos"||!["diferencias","coincidencia_numerica"].includes(par.estado))continue;
  const e=par.estadisticas,h=par.evidencia,coincide=unido||par.estado==="coincidencia_numerica";
  if((d&&d.decision!==(unido?"unir":"separar"))||(unido&&(!natural(par.extension?.anteriores)||!natural(par.extension?.posteriores)))||
    !par.id||!par.clave||claves.has(par.clave)||!e||!h||!natural(e.comunes)||!e.comunes||
    !natural(e.diferencias)||e.diferencias>e.comunes||!natural(h.extra_anteriores)||!natural(h.extra_posteriores)||
    !Number.isFinite(e.max_rel)||e.max_rel<0||coincide!==(e.diferencias===0)||coincide!==(e.max_rel<=1e-6)){
    throw Error("Correspondencia incompleta o contradictoria en el informe de armonización");
  }
  claves.add(par.clave);
  const rango=coincide?"coincidencia":e.max_rel<=.001?"minima":e.max_rel<=.01?"baja":e.max_rel<=.1?"media":"alta";
  if(!["todos","ambos","unidos"].includes(grupo)&&grupo!==rango&&!(grupo==="diferencias"&&!coincide))continue;
  if(familia&&d?.familia!==familia)continue;
  if(patron==="directa"){if(!d?.historia_api)continue}
  else if(patron==="documental"){if(unido||!coincide)continue}
  else if(patron==="extendida"){if(!par.extension?.anteriores)continue}
  else if(patron&&patron!==d?.patron)continue;
  const campos=normal([par.nombre,par.clave,par.id,par.fuente,d?.criterio,d?.familia,d?.motivo,d?.titulo,d?.accion,h.titulo_masivo,h.descripcion_masiva,h.distribucion_masiva].join(" "));
  if(!palabras.every(p=>campos.includes(p)))continue;
  resumen.pares++;resumen.comunes+=e.comunes;
  resumen.anteriores+=h.extra_anteriores;resumen.posteriores+=h.extra_posteriores;
  if(coincide)resumen.coincidencias++;else resumen.con_diferencias++;
  items.push(par);
 }
 items.sort((a,b)=>(orden==="historia"?b.evidencia.extra_anteriores-a.evidencia.extra_anteriores:
   orden==="brecha"?b.estadisticas.max_rel-a.estadisticas.max_rel:0)||
   a.nombre.localeCompare(b.nombre,"es")||a.clave.localeCompare(b.clave,"es"));
 return {version:1,original:informe.original,masivo:informe.masivo,filtros:{texto,grupo,orden,familia,patron},resumen,
   formula:"Máximo de |a − b| / max(1, |a|, |b|) sobre fechas con dos datos, luego de aplicar la escala declarada.",
   alcance:"La historia disponible se contabiliza antes de aplicar la política. La extensión entre catálogos y la historia opcional de la API son vías separadas. La primera se informa en extension y la segunda en dictamen.historia_api. Una discrepancia no establece su causa.",
   items};
}
function crear(base="series-masivas",fetcher=globalThis.fetch){
  const path=base.replace(/\/$/,""),norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  let catalogo,aliases,manifestPromise,indiceUniversal;const cache=new Map();
  async function manifest(){if(!manifestPromise)manifestPromise=(async()=>{const r=await fetcher(path+"/manifiesto.json",{cache:"no-cache"});if(!r.ok)throw Error("Manifiesto no disponible: "+r.status);const m=await r.json();if(m.version!==2||!/^([a-f0-9]{64})$/.test(m.id)||!m.archivos)throw Error("Manifiesto incompatible");
    const version=root.ECO_ESTADO?.catalogo_ampliado?.id;
    if(version&&m.id!==version)throw Error("Cambió el catálogo durante la sesión. Recargá la página para trabajar con la nueva versión.");
    return m;})().catch(e=>{manifestPromise=null;throw e});return manifestPromise;}
  async function json(file){const m=await manifest(),expected=m.archivos[file];if(!expected)throw Error("Archivo no declarado: "+file);const res=await fetcher(path+"/"+file+"?v="+expected.sha256.slice(0,20));if(!res.ok)throw Error("No se pudo cargar "+file+": "+res.status);const raw=await res.arrayBuffer();if(raw.byteLength!==expected.bytes)throw Error("Tamaño inválido: "+file);const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",raw))).map(b=>b.toString(16).padStart(2,"0")).join("");if(hash!==expected.sha256)throw Error("Huella inválida: "+file);return JSON.parse(new TextDecoder().decode(raw));}
  async function catalog(){if(!catalogo)catalogo=(async()=>{const data=await json("catalogo.json");if(!Array.isArray(data))throw Error("Catálogo incompatible");return data.map(frecuenciaObservada).map(x=>({...x,_texto:norm([x.id,x.titulo,x.descripcion,x.fuente,x.catalogo,x.dataset,x.unidad,x.dataset_titulo,x.distribucion_titulo,x.responsable].join(" "))}));})().catch(e=>{catalogo=null;throw e});return catalogo;}
  async function buscar(q="",opt={}){const all=await catalog(),terms=norm(q).trim().split(/\s+/).filter(Boolean);const items=all.filter(s=>terms.every(t=>s._texto.includes(t))&&(!opt.frecuencia||s.frecuencia===opt.frecuencia)&&(!opt.catalogo||s.catalogo===opt.catalogo)&&(!opt.minObs||s.n>=opt.minObs)&&(opt.maxFaltantes==null||(s.calidad?.faltantes_pct!=null&&s.calidad.faltantes_pct<=opt.maxFaltantes))&&(!opt.vigencia||s.calidad?.vigencia===opt.vigencia)&&(!opt.sinConstantes||s.calidad?.constante===false)&&(!opt.calendarioValido||s.calidad?.calendario_valido===true)&&(!opt.alerta||s.calidad?.alertas.includes(opt.alerta)));const off=Math.max(0,opt.offset||0),lim=Math.min(200,Math.max(1,opt.limit||40));return {total:items.length,items:items.slice(off,off+lim).map(({_texto,...s})=>s)};}
  async function serie(id){const all=await catalog(),m=all.find(x=>x.id===id);if(!m)throw Error("Serie no disponible: "+id);if(!/^[a-f0-9]{2}$/.test(m.bloque))throw Error("Bloque inválido");if(!cache.has(m.bloque)){const v=await json("bloques/"+m.bloque+".json");cache.set(m.bloque,v);if(cache.size>8)cache.delete(cache.keys().next().value);}const data=cache.get(m.bloque)[id];if(!Array.isArray(data)||data.filter(x=>x[1]!=null).length!==m.n)throw Error("Serie incompleta");const correccion=m.correccion_frecuencia?verificarFrecuencia(m,data,await serie(m.correccion_frecuencia.referencia)):null;const {_texto,...meta}=m;
    if(/^(?:10[14][.]2_|43[2-9][.])/.test(id)){
      await armonizacion();
      const control=cotejo(id);if(control)meta.cotejo=control;
    }
    return {meta:{...meta,...(correccion?{correccion_frecuencia:correccion,calidad_fuente:meta.calidad}:{}),vintage:(await manifest()).id},observaciones:data.map(x=>x.slice())};}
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
  let armoniaPromise,vigencia,equivalencias;
  function cotejo(id){
    const e=equivalencias;
    if(!e||!id)return null;
    const k=baseId(id),x=e.fiscales[k],ipc=e.ipc;
    if(x){
      const d=e.distribuciones[x.k];
      const fechas=x.valores?"El archivo y el CSV coinciden en "+d.lapso+". ":"Cambió el tramo respecto de la captura. Revisar el archivo. ";
      const titulo=x.conflicto?"El título indica "+d.titulo_anios+". ":"";
      const unidad=x.unidades?"Unidad en revisión. El catálogo dice variación porcentual y la descripción indica "+d.unidad+". No interpretar como porcentaje ni empalmar automáticamente.":"Verificar la unidad antes de combinar.";
      return {tipo:"aif",fecha:e.fecha,huella:e.huella,nota:fechas+titulo+unidad,distribucion:d.codigo,url:d.fuente.url,conflicto:x.conflicto,intervalo:d.lapso,unidad_declarada:x.unidad,unidad_descripcion:d.unidad};
    }
    if(ipc.ids.includes(k)){
      const preferida=k===ipc.ids[1],respaldada=preferida&&ipc.verificada&&(!id.startsWith("api:")||id===ipc.id);
      const nota=respaldada?"IPC-GBA · Principales aperturas. "+ipc.metodo+" Contraste con INDEC desde 2017.":
        !preferida&&ipc.equivalente?"El archivo coincide con principales aperturas. Revisar las diferencias de los canales antes de actualizar capítulos.":"Revisión pendiente para esta edición del IPC-GBA.";
      return {tipo:"ipc",fecha:e.fecha,huella:e.huella,nota,preferida:respaldada,compartida:ipc.equivalente,
       url:(preferida?ipc.fuentes.principales:ipc.fuentes.capitulos).url,fuente_mensual:ipc.fuentes.divisiones.url,
       periodos:preferida?[]:ipc.diferencias};
    }
    return null;
  }
  const baseId=id=>id.replace(/^historia:/,"original:").replace(/^api:/,"");
  function cobertura(id){
    if(!vigencia||!id)return null;
    const item=vigencia.series[baseId(id)];
    if(!item)return null;
    const c={...item};
    if(item.api){
      const {extra,...a}=item.api,proof=vigencia.lotes[a.lote];
      c.api={...a,fecha:proof.fecha,sha256:proof.sha256,nuevos:extra?.length||0};
      if(id.startsWith("api:")&&extra?.length){
        c.estado=a.sin_revalidar?"revision":"confirmada";
        c.ampliada=true;c.fin=a.hasta;
      }
    }
    return structuredClone(c);
  }
  async function ampliada(id){
    const r=await armonizacion(),k=baseId(id),rec=r?.vigencia?.series[k]?.api;
    if(!rec?.extra?.length||rec.control!=="ampliable"||r.canonicas[k]||r.detalle.some(x=>x.id===k))
      throw Error("La serie no tiene una ampliación vigente de la API.");
    const s=await serie(k),m=s.meta,proof=r.vigencia.lotes[rec.lote];
    const step=({"R/P1M":1,"R/P3M":3,"R/P1Y":12})[m.frecuencia];
    const rows=structuredClone(rec.extra);
    if(!step||m.vintage!==r.masivo||m.fin!==s.observaciones.at(-1)?.[0]||rec.hasta!==rows.at(-1)?.[0]||
       await huella([r.masivo,k,proof.sha256,rows])!==rec.vintage)throw Error("La actualización cambió. Recargá el catálogo.");
    const d=new Date(m.fin);
    for(const [date,value] of rows){
      d.setUTCMonth(d.getUTCMonth()+step);
      if(!Number.isFinite(value)||d.toISOString().slice(0,10)!==date)throw Error("Extensión de calendario inválida");
    }
    const detalle={politica:"continuidad-api-v1",id:k,consulta:proof.fecha,sha256:proof.sha256,masivo:r.masivo,
       hasta_archivo:m.fin,desde_api:rows[0][0],hasta_api:rec.hasta,observaciones:rows.length,comunes:rec.comunes,
       max_rel:rec.max_rel,sin_revalidar:!!rec.sin_revalidar,url:proof.url};
    const {calidad,...prev}=m;
    const z={meta:{...prev,id,...(m.cotejo?{cotejo:cotejo(id)}:{}),titulo:m.titulo+" · API hasta "+rec.hasta.slice(0,7),fin:rec.hasta,n:m.n+rows.length,
       armonizacion:detalle,calidad_fuente:calidad,vintage:rec.vintage},
       observaciones:s.observaciones.concat(rows),
       procedencia:s.observaciones.map(([d])=>[d,"archivo:"+k]).concat(rows.map(([d])=>[d,"api:"+k]))};
    root.ECO_NATIVO.preparar(z);
    return z;
  }
  async function armonizacion(){
    const info=root.ECO_ESTADO?.armonizacion;if(!info)return null;
    if(!armoniaPromise)armoniaPromise=(async()=>{const m=await manifest();if(info.masivo!==m.id)throw Error("Versión masiva de armonización no coincide");
      const r=await fetcher("armonizacion.json?v="+info.sha256.slice(0,20));if(!r.ok)throw Error("Armonización no disponible");
      const raw=await r.arrayBuffer();if(raw.byteLength!==info.bytes)throw Error("Tamaño de armonización inválido");
      const h=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",raw))).map(b=>b.toString(16).padStart(2,"0")).join("");
      if(h!==info.sha256)throw Error("Huella de armonización inválida");const z=JSON.parse(new TextDecoder().decode(raw));if(z.original!==info.original||z.masivo!==m.id)throw Error("Identidad de armonización inválida");
      if(root.ECO_ESTADO?.vigencia&&(!z.vigencia||z.vigencia.version!==1||
         z.vigencia.resumen.total!==root.ECO_ESTADO.vigencia.total||
         Object.keys(z.vigencia.series).length!==z.vigencia.resumen.total))throw Error("Informe de vigencia incompleto");
      if(z.equivalencias&&(z.equivalencias.masivo!==z.masivo||z.equivalencias.version!==1))throw Error("Edición de cotejo incompatible");
      equivalencias=z.equivalencias;
      vigencia=z.vigencia;return z;
    })().catch(e=>{armoniaPromise=null;throw e});return armoniaPromise;
  }
  async function canonica(id){const r=await armonizacion();return r?.canonicas[id]??null;}
  const formato="ecoarg.series.derivadas.v1",registroKey="ecoarg-beta.series.derivadas.v1",respaldoKey=registroKey+".respaldo";
  function validarDerivada(z){
    if(z?.meta?.uso?.version===2){
      if(!root.ECO_VARIABLES)throw Error("Falta el adaptador de variables");
      root.ECO_VARIABLES.validar(z);return z;
    }
    if(!z?.meta||!Array.isArray(z.observaciones)||z.observaciones.length>10000||z.meta.derivacion?.tipo!=="estadistico_muestral_trimestral"||z.meta.estructura!=="serie_temporal"||z.meta.frecuencia!=="R/P3M"||typeof z.meta.titulo!=="string"||typeof z.meta.unidad!=="string")throw Error("Serie derivada incompatible");
    if(z.observaciones.some(r=>!Array.isArray(r)||r.length!==2||typeof r[0]!=="string")||
       !Array.isArray(z.procedencia)||z.procedencia.length!==z.observaciones.length||
       z.procedencia.some((r,i)=>!Array.isArray(r)||r.length!==2||r[0]!==z.observaciones[i][0]||typeof r[1]!=="string"||!r[1].startsWith("EPH:")))throw Error("Procedencia trimestral incompatible");
    root.ECO_NATIVO.preparar(z);
    const valid=z.observaciones.filter(r=>r[1]!==null);
    if(!valid.length||z.meta.n!==valid.length||z.meta.inicio!==valid[0][0]||z.meta.fin!==valid.at(-1)[0])throw Error("Cobertura derivada inconsistente");
    return z;
  }
  async function huella(z){
    const bytes=new TextEncoder().encode(JSON.stringify(z));
    const hash=await globalThis.crypto.subtle.digest("SHA-256",bytes);
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  }
  async function verificarCopia(z){
    try{validarDerivada(z);}catch{return false;}
    const {registro,...meta}=z.meta;
    const tipo=meta.uso?.version===2?2:1;
    if(registro?.version!==tipo||typeof registro.id_origen!=="string"||!registro.id_origen||(tipo===1&&!registro.id_origen.startsWith("eph:"))||
       !/^derivada:[a-f0-9]{64}$/.test(meta.id)||meta.id!=="derivada:"+registro.huella_snapshot)return false;
    // V1 calculó la huella ANTES de sustituir el id y añadir meta.registro.
    meta.id=registro.id_origen;
    return await huella({...z,meta})===registro.huella_snapshot;
  }
  async function revisarLista(lista){
    if(!Array.isArray(lista)||lista.length>100)throw Error("Registro local incompatible");
    const checks=await Promise.all(lista.map(verificarCopia));
    const ids=new Set(),series=lista.filter((z,i)=>{
      if(!checks[i]||ids.has(z.meta.id))return false;
      ids.add(z.meta.id);
      return true;
    });
    return {series,excluidas:lista.length-series.length};
  }
  function leerRegistro(){
    if(!root.localStorage)throw Error("Almacenamiento local no disponible");
    // Lectura compatible con el primer registro. Al modificarlo se crea una
    // copia exclusiva de la BETA, sin escribir ni borrar la clave anterior.
    return root.localStorage.getItem(registroKey)??root.localStorage.getItem(formato);
  }
  function recordar(raw,estado){
    registroVerificado={raw,estado:JSON.stringify(estado)};
  }
  // Compatibilidad síncrona para consumidores que acaban de guardar o verificar.
  // Tras recargar, esperar estadoDerivadas() antes de consultar la vista síncrona.
  function derivadas(){
    try{return registroVerificado?.raw===leerRegistro()?JSON.parse(registroVerificado.estado).series:[];}
    catch{return [];}
  }
  async function estadoDerivadas(){
    try{
      const raw=leerRegistro();
      if(registroVerificado?.raw===raw)return JSON.parse(registroVerificado.estado);
      if(!globalThis.crypto?.subtle||!root.ECO_NATIVO?.preparar)throw Error("No se puede verificar la integridad del registro en este navegador");
      let lista;
      try{lista=raw===null?[]:JSON.parse(raw);}catch{lista=null;}
      const estado=Array.isArray(lista)&&lista.length<=100?await revisarLista(lista):
        {series:[],excluidas:1,problema:"No se pudo leer la estructura del registro local."};
      if(raw!==leerRegistro())throw Error("El registro cambió durante la lectura. Volvé a intentarlo.");
      if(estado.excluidas&&!estado.problema)estado.problema="Se omitieron "+estado.excluidas+" entradas dañadas o repetidas.";
      recordar(raw,estado);
      return estado;
    }catch(e){return {series:[],excluidas:0,problema:e.message};}
  }
  function escribir(raw,series){
    if(series.length>100)throw Error("Registro lleno. Se admiten hasta 100 series guardadas.");
    const next=JSON.stringify(series);
    if(raw!==leerRegistro())throw Error("El registro cambió en otra pestaña. Volvé a intentarlo.");
    try{root.localStorage.setItem(registroKey,next);}
    catch{throw Error("No se pudo guardar. Verificá el espacio y los permisos del navegador.");}
    recordar(next,{series,excluidas:0});
  }
  async function agregar(copias){
    const raw=leerRegistro();
    const {series,problema}=await estadoDerivadas();
    if(problema)throw Error(problema+" Revisá las series guardadas antes de continuar.");
    const ids=new Set(series.map(z=>z.meta.id)),nuevas=copias.filter(z=>!ids.has(z.meta.id));
    if(nuevas.length)escribir(raw,[...series,...nuevas]);
    return nuevas.length;
  }
  async function registrarDerivada(z){
    validarDerivada(z);
    const version=z.meta.uso?.version===2?2:1;
    if(z.meta.registro||typeof z.meta.id!=="string"||!z.meta.id||(version===1&&!z.meta.id.startsWith("eph:")))throw Error("Se requiere una serie de origen");
    const snapshot=JSON.parse(JSON.stringify(z)),hash=await huella(snapshot);
    snapshot.meta={...snapshot.meta,id:"derivada:"+hash,registro:{version,id_origen:snapshot.meta.id,huella_snapshot:hash}};
    await agregar([snapshot]);
    return snapshot;
  }
  function eliminarDerivada(id){
    const list=derivadas(),next=list.filter(z=>z.meta.id!==id);
    if(next.length===list.length)throw Error("Serie ausente o registro modificado. Volvé a consultarlo.");
    if(JSON.parse(registroVerificado.estado).problema)throw Error("Revisá las entradas dañadas antes de eliminar una serie.");
    escribir(registroVerificado.raw,next);
  }
  function repararDerivadas(){
    const raw=leerRegistro();
    if(!registroVerificado||registroVerificado.raw!==raw)throw Error("Verificá el registro actual antes de repararlo.");
    const {series,excluidas}=JSON.parse(registroVerificado.estado);
    if(!excluidas)throw Error("No hay entradas para aislar");
    let key=respaldoKey;
    for(let i=1;root.localStorage.getItem(key)!==null&&root.localStorage.getItem(key)!==raw;i++)key=respaldoKey+"."+i;
    try{root.localStorage.setItem(key,raw);}catch{throw Error("No hay espacio para respaldar. El registro original permanece intacto.");}
    escribir(raw,series);
  }
  async function restaurarDerivadas(texto){
    if(typeof texto!=="string"||texto.length>8*1024*1024)throw Error("La copia supera 8 MiB");
    let copia;
    try{copia=JSON.parse(texto);}catch{throw Error("El archivo no contiene JSON válido");}
    if(copia?.formato!==formato||!Array.isArray(copia.series)||!copia.series.length)throw Error("Copia de variables incompatible");
    const {series,excluidas}=await revisarLista(copia.series);
    if(excluidas)throw Error("La copia tiene series dañadas o repetidas. No se importó ninguna.");
    return agregar(series);
  }
  function ephCatalogo(){
    if(!root.ECO_NATIVO?.serieEPH||!root.EPH_SERIES)return [];
    const N=root.ECO_NATIVO,out=[];
    for(const k of Object.keys(N.EPH_INDICADORES))for(const rg of Object.keys(N.EPH_REGIONES)){
      try{out.push(N.serieEPH(root.EPH_SERIES,k,rg,root.ECO_MANIF?.id||null));}catch(e){/* Only candidates with data enter the catalog. */}
    }return out;
  }
  // Se ordena el catálogo grande una sola vez por versión. Se vuelven a leer
  // las series locales en cada consulta para reflejar cambios entre pestañas.
  const collator=new Intl.Collator("es");
  const order=(a,b)=>collator.compare(a.titulo,b.titulo)||a.id.localeCompare(b.id);
  const indexar=x=>({...x,_clave:norm(x.clave_original),_id:norm(x.id),_titulo:norm(x.titulo)});
  function indexarCatalogo(all,report,keys){
    if(indiceUniversal?.all===all&&indiceUniversal.report===report&&indiceUniversal.keys===keys)return indiceUniversal;
    const canonical=report?.canonicas||{},byKey=new Set(Object.values(canonical).map(z=>z.meta.clave_original));
    const porId=new Map(all.map(m=>[m.id,m]));
    const list=all.map(m=>{
      const z=canonical[m.id],meta=z?.meta||m,key=meta.clave_original;
      const texto=z?m._texto+" "+norm([meta.titulo,key,keys?.[key]?.nombre,(keys?.[key]?.etiquetas||[]).join(" ")].join(" ")):m._texto;
      return indexar({id:m.id,titulo:meta.titulo||m.id,unidad:meta.unidad,frecuencia:meta.frecuencia,n:meta.n,
        inicio:meta.inicio,fin:meta.fin,fuente:meta.fuente||m.fuente||m.responsable||m.catalogo,origen:z?"armonizada":"masiva",clave_original:key||null,_texto:texto});
    }).sort(order);
    return indiceUniversal={all,report,keys,list,porId,byKey,armonizadas:Object.keys(canonical).length};
  }
  async function buscarUniversal(q="",opt={}){
    const [all,report,guardadas]=await Promise.all([catalog(),armonizacion(),estadoDerivadas()]);
    const keys=root.ECO_CAT?.series,raw=root.ECO_DATA||{},dynamic=[];
    const {list,porId,byKey,armonizadas}=indexarCatalogo(all,report,keys||null);
    const directas=opt.origen==="historia";
    const historiaPorClave=directas?new Map((report?.detalle||[]).filter(p=>p.dictamen?.historia_api).map(p=>[p.clave,p.dictamen.historia_api])):null;
    for(const [k,c] of Object.entries(keys||{})){
      const s=raw[k];
      if(byKey.has(k)||!s?.v?.some(Number.isFinite)||!["M","T"].includes(c.f)||s.f!==c.f||!c.unidad)continue;
      const h=historiaPorClave?.get(k),id=(h?"historia:":"original:")+k;
      const ficha=vigencia?.series["original:"+k];
      const titulo=(c.nombre||s.nombre||k)+(h?" · historia desde "+h.desde.slice(0,4):"");
      dynamic.push(indexar({id,titulo,unidad:c.unidad,frecuencia:c.f==="T"?"R/P3M":"R/P1M",origen:h?"historia":"original",
        clave_original:k,n:(ficha?.n??s.v.filter(Number.isFinite).length)+(h?.anteriores||0),inicio:h?.desde||ficha?.inicio,fin:ficha?.fin,fuente:s.fuente||c.fuente,
        _texto:norm([id,titulo,s.id,h?.id,h?.fuente,c.unidad,c.categoria,(c.etiquetas||[]).join(" ")].join(" "))}));
    }
    const eph=ephCatalogo();
    for(const z of [...eph,...guardadas.series]){
      const m=z.meta;
      dynamic.push(indexar({id:m.id,titulo:m.titulo,unidad:m.unidad,frecuencia:m.frecuencia,n:m.n,inicio:m.inicio,fin:m.fin,
        uso:m.uso,origen:m.registro?"derivada":"eph",fuente:m.fuente,clave_original:null,_texto:norm([m.id,m.titulo,m.unidad,m.fuente,m.registro?.id_origen,m.uso?.titulo_origen,JSON.stringify(m.derivacion?.especificacion||{})].join(" "))}));
    }
    const query=norm(q).trim(),terms=query.split(/\s+/).filter(Boolean);
    const buckets=Array.from({length:9},()=>[]);
    const conAPI=opt.origen==="api", usaCierre=opt.cierre||"";
    const auditoria=opt.inventario===true;
    const covered=x=>vigencia?.series[x.origen==="historia"?"original:"+x.clave_original:x.id];
    const incluir=(x,ficha)=>{
      if(auditoria&&x.origen==="derivada")return false;
      if(!usaCierre)return true;
      if(!ficha)return false;
      if(usaCierre==="alternativa")return ficha.par?.fin>x.fin;
      if(usaCierre==="nuevos")return !!ficha.api?.extra?.length;
      if(usaCierre==="revisadas")return ["revision","revision_previa"].includes(ficha.api?.control);
      if(usaCierre==="csv")return !!ficha.csv;
      if(usaCierre==="fob")return !!ficha.ica;
      if(usaCierre==="alertas_indec")return !!ficha.contraste_indec?.diferencias?.length;
      if(usaCierre==="suspendidas")return !!ficha.api?.suspendida;
      if(usaCierre.startsWith("csv_"))return ficha.csv?.resultado===usaCierre.slice(4);
      if(usaCierre==="fallo")return !!ficha.api?.sin_revalidar||ficha.api?.control==="sin_respuesta";
      if(usaCierre==="indec")return !!ficha.oficial;
      return ficha.estado===usaCierre;
    };
    dynamic.sort(order);
    // Fusión estable, con precedencia para identificadores y títulos exactos.
    for(let i=0,j=0;i<list.length||j<dynamic.length;){
      const x=j===dynamic.length||(i<list.length&&order(list[i],dynamic[j])<=0)?list[i++]:dynamic[j++];
      if(opt.frecuencia&&x.frecuencia!==opt.frecuencia&&x.uso?.destino!==opt.frecuencia)continue;
      if(conAPI?!covered(x)?.api?.extra?.length:opt.origen&&x.origen!==opt.origen)continue;
      if(query&&!terms.every(t=>x._texto.includes(t)))continue;
      const ficha=covered(x);
      if(!incluir(x,ficha))continue;
      // Los identificadores exactos conservan prioridad, incluso para una versión menos reciente.
      const mejor=ficha?.estado==="confirmada"||ficha?.par?.fin<x.fin;
      const anterior=ficha?.par?.fin>x.fin||ficha?.estado==="discontinuada";
      const inicial=auditoria&&!usaCierre&&!opt.origen&&!opt.frecuencia;
      const prioridad=inicial&&ficha?.oficial?(x.clave_original==="ipc"?0:1):inicial&&ficha?.api?.extra?.length?2:8;
      const rank=!query?prioridad:x._id===query||x._clave===query?0:x._titulo===query?1:
        (x._titulo.startsWith(query)?2:5)+(mejor?0:anterior?2:1);
      buckets[rank].push(x);
    }
    const filtered=buckets[0].concat(...buckets.slice(1));
    const offset=Math.max(0,opt.offset||0),limit=Math.min(200,Math.max(1,opt.limit||20));
    const origenes={masiva:list.length-armonizadas,armonizada:armonizadas,original:dynamic.length-eph.length-guardadas.series.length,
      eph:eph.length,derivada:guardadas.series.length};
    if(directas){
      origenes.historia=dynamic.filter(x=>x.origen==="historia").length;
      origenes.original-=origenes.historia;
    }
    if(conAPI){origenes.api=vigencia?.resumen.ampliables||0;origenes.masiva-=origenes.api}
    const show=auditoria&&opt.todos?filtered:filtered.slice(offset,offset+limit);
    return {total:filtered.length,universo:list.length+dynamic.length-(auditoria?guardadas.series.length:0),armonizadas,origenes,
      items:show.map(({_texto,_titulo,_id,_clave,...x})=>{
        if(conAPI){const a=covered(x).api;x.origen="api";x.id="api:"+x.id;x.fin=a.hasta;x.n+=a.extra.length;}
        x.vigencia=cobertura(x.id);
        const control=cotejo(x.id);if(control)x.cotejo=control;
        if(root.ECO_CLASIFICAR&&!auditoria&&x.origen!=="derivada"){
          const b=porId.get(x.id.replace(/^api:/,""));
          x.perfil=root.ECO_CLASIFICAR.ficha(x,b,keys?.[x.clave_original],report?.canonicas?.[x.id]?.meta?.vintage||(b?report?.masivo:report?.original));
        }
        return x;
      })};
  }
  async function serieUniversal(id){
    if(id.startsWith("api:"))return ampliada(id);
    if(id.startsWith("historia:")){
      const k=id.slice(9),r=await armonizacion(),z=r?.historia_api?.[k];
      const p=r?.detalle.find(x=>x.clave===k),h=p?.dictamen?.historia_api;
      if(!z||!h||!z.prefijo?.length||h.id!==p.id||r.original!==root.ECO_MANIF?.id||p.extension)throw Error("Historia directa sin certificación vigente");
      const original=await serieUniversal("original:"+k),m=original.meta;
      const filas=z.prefijo.map(([d,v])=>[d,v]);
      if(m.unidad!==p.unidad_original||m.frecuencia!==p.frecuencia_masiva||m.inicio!==h.inicio_comun||
         filas[0][0]!==h.desde||filas.at(-1)[0]!==h.hasta||h.hasta>=original.observaciones[0][0]||
         filas.length!==h.anteriores+h.nulos||filas.filter(x=>Number.isFinite(x[1])).length!==h.anteriores)
        throw Error("La historia y la serie original no corresponden a la misma ventana");
      const serie={meta:{...m,id,titulo:m.titulo+" · historia desde "+h.desde.slice(0,4),original:false,fuente:h.fuente,
        vintage:z.vintage,inicio:h.desde,n:m.n+h.anteriores,armonizacion:{politica:"api-directa-v1",clave:k,original:r.original,
          historia_api:{...h},nota:"Historia obtenida del mismo identificador de la API. Se preservan originales y faltantes. El archivo masivo se mantiene separado."}},
        observaciones:filas.concat(original.observaciones),procedencia:filas.map(([d])=>[d,"datosgob:"+h.id]).concat(original.procedencia)};
      root.ECO_NATIVO.preparar(serie);
      return serie;
    }
    if(id.startsWith("derivada:")){const {series,problema}=await estadoDerivadas(),z=series.find(z=>z.meta.id===id);if(!z)throw Error(problema||"Serie derivada no guardada en este navegador");return z;}
    if(id.startsWith("eph:")){const [prefix,k,rg,...rest]=id.split(":");if(rest.length||!root.ECO_NATIVO?.serieEPH||!root.EPH_SERIES)throw Error("Serie EPH no disponible");return root.ECO_NATIVO.serieEPH(root.EPH_SERIES,k,rg,root.ECO_MANIF?.id||null);}
    if(id.startsWith("original:")){const k=id.slice(9);if(!root.ECO_NATIVO?.desdeOriginal)throw Error("Adaptador original no disponible");return root.ECO_NATIVO.desdeOriginal(k,root.ECO_DATA?.[k],root.ECO_CAT?.series?.[k],root.ECO_META?.series?.[k],root.ECO_MANIF?.id);}
    return await canonica(id)||await serie(id);
  }
  return {cotejo,buscar,serie,legacy,manifest,calidad,coincidencias,revisiones,armonizacion,canonica,cobertura,buscarUniversal,serieUniversal,registrarDerivada,derivadas,estadoDerivadas,eliminarDerivada,repararDerivadas,restaurarDerivadas};
}
if(typeof module==="object"&&module.exports)module.exports={crear,revisarEmpalmes,frecuenciaObservada,verificarFrecuencia};else root.ECO_MASIVO={crear,revisarEmpalmes};
})(typeof window!=="undefined"?window:globalThis);
