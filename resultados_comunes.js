/* Rev23: interoperabilidad sin modificar contratos nativos ni recalcular coeficientes.
   La capa común no sustituye la validación científica específica. */
(function(C){'use strict';
const V='ecoarg-resultado-comun-v1', finite=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const copy=x=>x==null?null:JSON.parse(JSON.stringify(x));
const sha=async x=>{if(!globalThis.crypto?.subtle)throw Error('WebCrypto no disponible; usá un origen seguro');return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(C.canon(x))))).map(b=>b.toString(16).padStart(2,'0')).join('');};
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const qmonth=q=>typeof q==='string'&&/^\d{4}T[1-4]$/.test(q)?q.slice(0,4)+'-'+String(+q.at(-1)*3).padStart(2,'0'):null;
const qfirst=q=>qmonth(q)?q.slice(0,4)+"-"+String(+q.at(-1)*3-2).padStart(2,"0"):null;
C.qmesComun=qmonth;
C.muestraTrimestreComun=(q,n)=>({n,desde:qfirst(q),hasta:qmonth(q),frecuencia:"T"});
C.mesComun=t=>Number.isInteger(t)?Math.floor(t/12)+'-'+String(t%12+1).padStart(2,'0'):null;
C.bloqueComun=(nombre,r,nombres,n=null)=>({nombre,n: Number.isInteger(n)?n:Number.isInteger(r?.n)?r.n:null,coeficientes:nombres.map((nombre,i)=>({nombre,b:finite(r?.b?.[i]),ee:finite(r?.se?.[i]),t:finite(r?.t?.[i]),p:finite(r?.p?.[i]),efectoMarginal:finite(r?.ame?.[i])})),metricas:{r2:finite(r?.r2),convergio:typeof r?.conv==='boolean'?r.conv:null,errores:typeof r?.tipo==='string'?r.tipo:null},avisos:Array.isArray(r?.warn)?r.warn.map(String):[]});
C.resultadoComun=(tipo,r)=>{
 if(tipo==='estimacion')return copy(r);
 const m=r.muestra||{},s=r.especificacion||r.spec||r.escenario||null;
 let bloques=[],n=m.n??r.n??null,desde=m.desde??null,hasta=m.hasta??null;
 if(tipo==='mco'||tipo==='eph')bloques=[{nombre:tipo==='eph'?r.metodo:'MCO',n,coeficientes:(r.coeficientes||[]).map(c=>({nombre:c.nombre,b:finite(c.b),ee:finite(c.ee),t:finite(c.t),p:finite(c.p),efectoMarginal:finite(c.efectoMarginal)})),metricas:{r2:finite(r.r2),metrica:r.metrica||'R²',errores:r.errores||null},avisos:[]}];
 if(tipo==='eph'){desde=qfirst(s?.q?.[0]);hasta=qmonth(s?.q?.at(-1));}
 if(tipo==='arima'&&r.modelo)bloques=[{nombre:'ARIMA',n,coeficientes:(r.modelo.parametros||[]).map(c=>({nombre:c.nombre,b:finite(c.valor),ee:finite(c.ee),t:null,p:finite(c.p),efectoMarginal:null})),metricas:{aic:r.modelo.aic,bic:r.modelo.bic,convergio:r.modelo.convergio},avisos:[]}];
 if(tipo==='vecm'&&r.modelo){for(const k of ['alpha','beta','gamma']){const matriz=r.modelo[k]||[],ee=r.modelo[k+'_ee']||[];bloques.push({nombre:k,n,coeficientes:matriz.flatMap((row,i)=>row.map((b,j)=>({nombre:`${k}[${i+1},${j+1}]`,b:finite(b),ee:finite(ee[i]?.[j]),t:null,p:null,efectoMarginal:null}))),metricas:{},avisos:[]});}}
 return {contrato:V,metodo:tipo==='eph'?r.metodo:tipo,nombre:r.nombre||tipo,especificacion:copy(s),muestra:{n,desde,hasta,frecuencia:r.frecuencia|| (tipo==='eph'?'T':null)},bloques,diagnosticos:copy(r.diagnostico||r.estacionariedad||null),pronostico:copy(r.pronostico||null),avisos:copy(r.avisos||r.warnings||r.avisos_formula||[]),interpretacion:r.interpretacion||null,datos:r.datos||r.datos_globales||null,huella_insumos:r.huella_insumos||r.presupuesto?.huella||null,huella_nativa:r.huella_resultado||null,version_motor:r.version_motor||null,privado:r.privado===true,naturaleza:tipo==='escenario'?r.tipo:tipo==='arima'?'pronostico':tipo==='vecm'&&!r.modelo?'exploratorio':'estimacion',nativo:r.contrato||null};
};
C.validarComun=r=>{
 const e=[];if(!r||r.contrato!==V)return ['Contrato común desconocido'];
 if(typeof r.metodo!=='string'||!r.metodo||typeof r.nombre!=='string'||!r.nombre||!r.especificacion||typeof r.especificacion!=='object')e.push('Método, nombre o especificación inválidos');
 if(!r.muestra||!Number.isInteger(r.muestra.n)||r.muestra.n<1)e.push('Muestra inválida');
 const fecha=x=>x===null||typeof x==='string'&&/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(x);
 if(!r.muestra||![null,'M','T','A','S','D'].includes(r.muestra.frecuencia))e.push('Frecuencia inválida');
 if(r.muestra&&((r.muestra.desde===null)!==(r.muestra.hasta===null)))e.push('Cobertura temporal incompleta');
 if(!r.muestra||!fecha(r.muestra.desde)||!fecha(r.muestra.hasta)||r.muestra.desde&&r.muestra.hasta&&r.muestra.desde>r.muestra.hasta)e.push('Período inválido');
 if(!Array.isArray(r.bloques)||!r.bloques.length||!r.bloques.every(b=>b&&typeof b.nombre==='string'&&Number.isInteger(b.n)&&b.n>0&&Array.isArray(b.coeficientes)&&b.coeficientes.length&&b.coeficientes.every(c=>c&&typeof c.nombre==='string'&&Number.isFinite(c.b)&&['ee','t','p','efectoMarginal'].every(k=>c[k]===null||Number.isFinite(c[k]))&&(c.ee===null||c.ee>=0)&&(c.p===null||c.p>=0&&c.p<=1))))e.push('Bloques o coeficientes inválidos');
 if(!Array.isArray(r.avisos)||!r.avisos.every(a=>typeof a==='string')||!hash(r.huella_insumos)||typeof r.version_motor!=='string'||typeof r.privado!=='boolean'||typeof r.datos!=='string'||!['observado','simulado','privado'].includes(r.naturaleza))e.push('Procedencia, privacidad o advertencias inválidas');
 if((r.naturaleza==='privado')!==r.privado)e.push('Naturaleza y privacidad incoherentes');
 // Rev26: comprobaciones semánticas conservadoras, sin equiparar paneles a series individuales.
 if(r.especificacion&&typeof r.especificacion==='object'&&Object.keys(r.especificacion).length===0)e.push('Especificación vacía');
 const m=r.muestra;
 if(m&&m.desde&&m.hasta&&['M','T','A'].includes(m.frecuencia)&&/^(mco|mco\/mcp series|ar|arima|sarima|var|vecm)$/i.test(r.metodo)&&!m.multiuniverso){const mes=s=>Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;const paso={M:1,T:3,A:12}[m.frecuencia];if(m.n>Math.floor((mes(m.hasta)-mes(m.desde))/paso)+1)e.push('Muestra excede períodos disponibles');}
 const unique=xs=>new Set(xs).size===xs.length;
 if(Array.isArray(r.bloques)){
   if(!unique(r.bloques.map(b=>b?.nombre)))e.push('Bloques duplicados');
   for(const b of r.bloques){if(!b||!Array.isArray(b.coeficientes))continue;
     if(!b.nombre?.trim()||b.coeficientes.some(c=>typeof c?.nombre!=='string'||!c.nombre.trim())||!unique(b.coeficientes.map(c=>c?.nombre)))e.push('Nombres de parámetros vacíos o duplicados');
     if(b.metricas&&Number.isFinite(b.metricas.r2)&&b.metricas.r2>1)e.push('R² superior a uno');
     if(b.n>r.muestra?.n && !(r.muestra?.multiuniverso===true&&typeof b.universo==='string'&&b.universo.trim()))e.push('Muestra de bloque excede la muestra declarada');
   }
 }
 if(r.pronostico!==null){
   if(!Array.isArray(r.pronostico)||!r.pronostico.length)e.push('Pronóstico inválido');
   else {let anterior=r.muestra?.hasta||'';for(const f of r.pronostico){
     if(!f||!fecha(f.periodo)||!f.periodo||f.periodo<=anterior||!Number.isFinite(f.b)){e.push('Fecha o valor de pronóstico inválido');continue;}anterior=f.periodo;
     for(const nivel of ['80','95']){const lo=f['inf'+nivel],hi=f['sup'+nivel];if(lo==null&&hi==null)continue;if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo>hi||f.b<lo||f.b>hi)e.push('Intervalo de pronóstico inválido');}
   }}
 }
 const arbol=(x)=>x===null||typeof x==='string'||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x)||typeof x==='object'&&x!==null&&Object.values(x).every(arbol);
 if(!arbol(r.especificacion)||!arbol(r.diagnosticos)||!arbol(r.bloques))e.push('Metadatos no finitos o no serializables');
 return e;
};
C.sellarComun=async (r,insumos)=>{const x=copy(r);x.huella_insumos=await sha(insumos);const err=C.validarComun(x);if(err.length)throw Error(err.join('; '));x.huella_resultado=await sha(x);return x;};
C.verificarComun=async r=>{const e=C.validarComun(r);if(e.length)return e;const {huella_resultado,...rest}=r;return hash(huella_resultado)&&huella_resultado===await sha(rest)?[]:['Huella común no coincide'];};
/* No se comparan coeficientes entre ecuaciones, unidades, especificaciones o muestras diferentes. */
C.compatibilidadComun=(a,b)=>{
 if(!a||!b)return {compatible:false,motivo:'Faltan resultados'};
 if(a.metodo!==b.metodo||a.naturaleza!==b.naturaleza||a.datos!==b.datos||!a.huella_insumos||a.huella_insumos!==b.huella_insumos||C.canon(a.especificacion)!==C.canon(b.especificacion)||C.canon(a.muestra)!==C.canon(b.muestra))return {compatible:false,motivo:'No se acredita igualdad de método, datos, insumos, especificación y muestra'};
 const firma=x=>x.bloques?.map(b=>({nombre:b.nombre,n:b.n,universo:b.universo??null,parametros:b.coeficientes?.map(c=>c.nombre)}));
 if(a.privado!==b.privado||C.canon(firma(a))!==C.canon(firma(b)))return {compatible:false,motivo:'Bloques, parámetros o universos incompatibles'};
 return {compatible:true,motivo:'Coinciden método, insumos, especificación y parámetros; comparación descriptiva, no prueba de equivalencia'};
};
/* Capturas explícitas de resultados reales de pantalla, sin retener filas individuales. */
const cache=new Map(),nativos=new Map();
C.capturarNativo=(id,tipo,r)=>nativos.set(id,{tipo,resultado:copy(r)});
C.invalidarNativo=id=>nativos.delete(id);
C.nativoActual=id=>nativos.get(id)||null;
C.comunActual=id=>cache.get(id)||null;
C.invalidarComun=id=>cache.delete(id);
C.capturarComun=function(id,{metodo,nombre,especificacion,muestra,bloques,insumos,avisos=[],diagnosticos=null,pronostico=null,privado=false,naturaleza='observado'}){
 const r={contrato:V,metodo,nombre,especificacion:copy(especificacion),muestra:copy(muestra),bloques:copy(bloques),avisos:[...avisos,...bloques.flatMap(b=>b.avisos||[])],diagnosticos:copy(diagnosticos),pronostico:copy(pronostico),interpretacion:'Resultado de la pantalla; no acredita causalidad ni certificación científica.',datos:window.ECO_MANIF?.id||'no disponible',version_motor:'core-js Rev24',privado,naturaleza:privado?"privado":naturaleza};
 // La huella se inicia inmediatamente; solo se conserva la promesa y el resultado agregado.
 const p=C.sellarComun(r,insumos).then(x=>({resultado:x,error:null}),e=>({resultado:null,error:String(e.message||e)}));cache.set(id,p);return p;
};
})(window.ECO);
