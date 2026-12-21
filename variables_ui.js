(function(root){
"use strict";
const V=root.ECO_VARIABLES,N=root.ECO_NATIVO;
const $=id=>document.getElementById("var"+id);
const el=(tag,text,css)=>{
 const d=document.createElement(tag);if(text!=null)d.textContent=text;if(css)d.className=css;return d;
};
const opciones=(s,a)=>{s.replaceChildren();for(const [id,t] of Object.entries(a))s.add(new Option(t,id));};
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
const digest=x=>sha(new TextEncoder().encode(JSON.stringify(x)));
const proyectos="ecoarg-beta.proyectos.temporales.v1";
let ctx,calculo=0;
function mensaje(t){$("Estado").textContent=t;}
function guardarFila(row,e,destino,button){
 const box=el("div"),line=el("div",null,"freqFila"),name=el("input"),info=el("span");
 const abrir=button("Guardar con esta regla",()=>{
  line.hidden=!line.hidden;abrir.setAttribute("aria-expanded",String(!line.hidden));
  if(!line.hidden)name.focus();
 });
 line.hidden=true;abrir.setAttribute("aria-expanded","false");box.append(abrir);
 name.setAttribute("aria-label","Nombre de la copia");name.maxLength=120;name.value=(e.origen.meta.titulo||e.origen.meta.id).slice(0,120);
 info.setAttribute("role","status");
 line.append(name,button("Guardar en mis variables",async()=>{
  try{
   if(e.ajustada)throw Error("Los ajustes con auxiliares se conservan al guardar el proyecto MCO.");
   const z=await ctx.api.registrarDerivada(V.preparar(e.origen,name.value,destino(),e.regla,e.tr));
   info.textContent="Guardada · "+z.meta.titulo;await listar();
  }catch(err){info.textContent=err.message;}
 }));
 box.append(line,info);row.append(box);
}
async function cargarLaboral(spec){
 const {A}=ctx;
 return V.asalariados(root.EPH_SERIES.q,async t=>{
  mensaje("Leyendo EPH · "+t+" …");
  if(!A.MQ.includes(t))return A.cargarEPHVerificada(t);
  const path="microdatos/eph_"+t+".js",hash=root.ECO_MANIF.archivos[path];
  if(!hash)throw Error("Falta huella de la base "+t);
  const r=await fetch(path+"?v="+hash.slice(0,16));
  if(!r.ok)throw Error("No se pudo cargar "+t);
  const bytes=await r.arrayBuffer();
  if(await sha(bytes)!==hash)throw Error("La base "+t+" no coincide con esta versión. Recargá la página.");
  const body=new TextDecoder().decode(bytes),pos=body.indexOf("]=");
  if(pos<0||!body.slice(0,pos).includes(t))throw Error("Formato de base incompatible en "+t);
  return {base:JSON.parse(body.slice(pos+2).trim().replace(/;$/,"")),vintage:root.ECO_MANIF.id,sha256:hash};
 },spec);
}
const itcrm=async()=>{
 const z=await ctx.api.canonica("116.3_TCRMA_0_M_36");
 if(!z?.meta.canonico||z.meta.clave_original!=="itcrm")throw Error("La historia del ITCRM no está verificada en esta edición.");
 return {...z,meta:{...z.meta,fuente:"BCRA · ITCRM armonizado"}};
};
const receta=async(z,t,f,r,tr)=>ctx.api.registrarDerivada(V.preparar(z,t,f,r,tr));
async function calcular(){
 const tipo=$("Tipo").value,titulo=$("Nombre").value,tr=$("Tr").value,T="R/P3M";
 if(tipo==="dummy")return receta(V.dummy($("Inicio").value,$("Fin").value,$("Evento").value),titulo,T,"","niv");
 if(tipo==="laboral")return receta(await cargarLaboral({comun:$("Cobertura").value==="comun",tasa:$("Medida").value==="tasa"}),titulo,T,"",tr);
 if(tipo==="itcrm")return receta(await itcrm(),titulo,T,"media",tr);
 if(tipo==="formula"){
  const s=V.formula(ctx.A.SR,$("Expresion").value,root.ECO_MANIF.id,root.ECO);
  return receta(s,titulo,s.meta.frecuencia,"",tr);
 }
 const f=$("Archivo").files[0],unidad=$("Unidad").value.trim(),fq=$("Frecuencia").value,dec=$("Decimal").value;
 if(!f||f.size>8*1024*1024||!unidad)throw Error("Elegí un CSV de hasta 8 MiB e indicá su unidad.");
 const bytes=await f.arrayBuffer(),datos=root.ECO.parseCSV(new TextDecoder().decode(bytes),{dec});
 return receta(V.csv(datos,f.name,await sha(bytes),fq,unidad),titulo,fq,"",tr);
}
async function renovar(z){
 const m=z.meta,d=m.derivacion,u=m.uso,id=m.registro.id_origen;
 let fuente;
 if(d?.tipo==="asalariados")fuente=await cargarLaboral(d.especificacion);
 else if(d?.tipo==="formula"){
  fuente=V.formula(ctx.A.SR,d.especificacion.clave,root.ECO_MANIF.id,root.ECO);
  if(fuente.meta.derivacion.definicion!==d.definicion)throw Error("Cambió la fórmula. Guardala por separado.");
 }else fuente=id==="116.3_TCRMA_0_M_36"?await itcrm():await ctx.api.serieUniversal(id);
 if(fuente.meta.frecuencia!==m.frecuencia||fuente.meta.unidad!==m.unidad)throw Error("Cambió la unidad o frecuencia. Revisá la definición.");
 const copia=await receta(fuente,m.titulo,u.destino,u.regla,u.tr);
 mensaje(copia.meta.id===m.id?"La edición ya estaba guardada.":"Nueva versión guardada. La anterior sigue disponible.");
}
async function ejemplo(){
 if(ctx.comparador.haySeries()&&!confirm("¿Reemplazar la selección del gráfico por el ejemplo? Se conservan las variables guardadas."))return;
 const T="R/P3M",q=root.EPH_SERIES.q;
 const [base,x]=await Promise.all([cargarLaboral({}),itcrm()]);
 const y=await receta(base,"Asalariados EPH",T,"","vi");
 const cambio=await receta(x,"ITCRM trimestral",T,"media","vi");
 const d=await receta(V.dummy(q[0],q.at(-1),"2020T2"),"Dummy 2020T2",T,"","niv");
 ctx.comparador.desdeModelo([y,cambio,d].map(V.aplicar),"","");
 mensaje("Ejemplo listo. Las dos variaciones interanuales y la dummy se pueden buscar por nombre. Revisá el gráfico y elegí Preparar MCO.");
}
function leerProyectos(){
 const a=JSON.parse(localStorage.getItem(proyectos)||"[]");
 if(!Array.isArray(a)||a.some(x=>!x?.datos||typeof x.huella!=="string"))throw Error("No se pudo leer la lista de proyectos locales.");
 return a;
}
async function listar(){
 const seq=++calculo,{api,button,comparador}=ctx,{series,problema}=await api.estadoDerivadas();
 if(seq!==calculo)return;
 const host=$("Lista"),pr=$("Proyectos");
 host.replaceChildren();pr.replaceChildren();
 $("Contador").textContent=series.length+" guardadas";
 if(problema)host.append(el("p",problema+" Podés revisar las copias en Econometría."));
 for(const z of series){
  const m=z.meta,u=m.uso,d=m.derivacion;
  const row=el("div",null,"freqFila"),desc=el("div",null,"freqAncho");
  desc.append(el("b",m.titulo),el("div",[root.ECO_COMPARADOR.nombre(u?.destino||m.frecuencia),u?.regla,root.ECO_COMPARADOR.transformaciones[u?.tr||"niv"],m.fin,"Versión "+m.id.slice(9,17)].filter(Boolean).join(" · "),"small"));
  if(d?.definicion)desc.append(el("div",d.definicion,"small"));
  row.append(desc,button("Comparar",()=>comparador.agregar(z)));
  if(u&&!["dummy","csv"].includes(d?.tipo))row.append(button("Actualizar",()=>operar(()=>renovar(z))));
  row.append(button("Eliminar",async()=>{
   if(!confirm("¿Quitar esta edición de tus variables? Los proyectos guardados conservan su copia."))return;
   try{api.eliminarDerivada(m.id);await listar();}catch(e){mensaje(e.message);}
  }));
  host.append(row);
 }
 try{
  const list=leerProyectos();
  pr.append(el("b","Proyectos locales de MCO"));
  if(!list.length)pr.append(el("p","Los proyectos que guardes desde una estimación MCO aparecen aquí."));
  for(const {datos,huella} of list){
   const row=el("div",null,"freqFila"),fechas=datos.fit?.fechas;
   row.append(el("span",[datos.nombre||"Proyecto sin nombre",Array.isArray(fechas)?fechas.length+" filas":null,huella.slice(0,8)].filter(Boolean).join(" · "),"freqAncho"),
    button("Reabrir proyecto",()=>operar(async()=>{
     const anterior=" Se conservó el análisis actual.";
     if(await digest(datos)!==huella)throw Error("Proyecto alterado."+anterior);
     const {vars,op,fit}=datos,coeficientes=fit?.resultado?.b;
     if(!Array.isArray(vars)||vars.length<2||!vars.every(v=>typeof v?.s?.meta?.titulo==="string")||
        !op||!Array.isArray(fit?.fechas)||!Array.isArray(coeficientes)||!coeficientes.every(Number.isFinite))
      throw Error("Proyecto incompatible o con variables faltantes."+anterior);
     let replay;
     try{replay=N.estimar(root.ECO,vars.map(v=>v.s),vars.map(v=>v.tr),op);}
     catch(e){throw Error("No se pudo reestimar el proyecto. "+e.message+anterior);}
     if(JSON.stringify(replay.fechas)!==JSON.stringify(fit.fechas)||replay.resultado.b.length!==coeficientes.length||replay.resultado.b.some((x,i)=>Math.abs(x-coeficientes[i])>1e-9))
      throw Error("Los datos o el motor cambiaron."+anterior);
     ctx.abrir(vars,op,replay.fechas);
     mensaje("Proyecto abierto con sus datos originales.");
    },error=>{
     mensaje(error);
     $("Estado").focus();
    })),
    button("Quitar proyecto",async()=>{
     if(!confirm("¿Eliminar el proyecto guardado de este navegador?"))return;
     try{localStorage.setItem(proyectos,JSON.stringify(leerProyectos().filter(x=>x.huella!==huella)));await listar();}catch(e){mensaje(e.message);}
    }));
   pr.append(row);
  }
 }catch(e){pr.append(el("p",e.message));}
 root.dispatchEvent(new Event("ecoarg-registro"));
}
let trabajando=false;
async function operar(fn,mostrarError=mensaje){
 if(trabajando)return;
 trabajando=true;
 const controles=[...$("Panel").querySelectorAll("button,input,select")].filter(e=>!e.disabled);
 controles.forEach(e=>e.disabled=true);
 try{mensaje("Preparando…");await fn();}catch(e){mostrarError(e.message);}
 finally{trabajando=false;controles.forEach(e=>e.disabled=false);await listar();}
}
function montar(config){
 ctx=config;const C=root.ECO_COMPARADOR;
 $("ProyectosAbrir").onclick=()=>{
  $("Panel").open=true;
  ctx.comparador.abrirPanel($("Proyectos"));
 };
 const q=root.EPH_SERIES.q;
 $("Inicio").value=q[0];$("Fin").value=q.at(-1);
 opciones($("Frecuencia"),C.frecuencias);
 opciones($("Tr"),{niv:"Niveles",vi:"Variación interanual (%)",vp:"Variación por período (%)",dif:"Diferencia",log:"Logaritmo"});
 function sugerir(){
  const k=$("Tipo").value;
  for(const c of ["Dummy","Itcrm","Laboral","Csv","Formula"])$(c).hidden=c.toLowerCase()!==k;
  $("TrLabel").hidden=k==="dummy";$("Tr").value=["laboral","itcrm"].includes(k)?"vi":"niv";
  const formulas=Object.entries(ctx.A.SR.S).filter(([,s])=>s.fx);
  if(k==="formula")opciones($("Expresion"),Object.fromEntries(formulas.map(([id,s])=>[id,s.n])));
  $("Nombre").value={dummy:"Dummy "+$("Evento").value,itcrm:"ITCRM trimestral",laboral:($("Medida").value==="tasa"?"Tasa de asalarización":"Asalariados EPH")+($("Cobertura").value==="comun"?" · cobertura común":""),csv:"",formula:formulas[0]?.[1].n||""}[k];
 }
 $("Tipo").onchange=sugerir;
 $("Medida").onchange=$("Cobertura").onchange=()=>{const tr=$("Tr").value;sugerir();$("Tr").value=tr;};
 $("Evento").onchange=()=>{if($("Nombre").value.startsWith("Dummy "))$("Nombre").value="Dummy "+$("Evento").value;};
 $("Expresion").onchange=()=>{$("Nombre").value=ctx.A.SR.S[$("Expresion").value].n;};
 $("Panel").addEventListener("toggle",()=>{if($("Panel").open)listar();});
 $("Guardar").onclick=()=>operar(async()=>{const z=await calcular();mensaje("Guardada · "+z.meta.titulo+". Buscala por nombre o elegí Comparar.");});
 $("Ejemplo").onclick=()=>operar(ejemplo);
 root.addEventListener("storage",()=>listar());
 sugerir();listar();
}
function resultado({out,vars,op,fit,button,line}){
 const C=root.ECO_COMPARADOR;
 const cols=vars.map(v=>{
  const c=v.s.meta.conversion;
  return {origen:v.origen||v.s,tr:v.tr,regla:c&&!c.indicadores?c.regla:"",ajustada:c?.indicadores?v.s:null};
 });
 const fq=vars[0].s.meta.frecuencia;
 // El comparador no convierte series diarias a una grilla diaria.
 if(!C.frecuencias[fq]||cols.some(c=>c.origen.meta.conversion)){
  line(out,"Proyecto","Para guardar el recorrido completo usá series mensuales, trimestrales, semestrales o anuales desde el comparador.");
  return;
 }
 let informe;
 try{
  informe=C.comparar(cols,{frecuencia:fq,desde:op.desde,hasta:op.hasta}).informe;
  if(JSON.stringify(informe.comunes)!==JSON.stringify(fit.fechas))throw Error("Fechas de gráfico y estimación distintas.");
  const valores=vars.map(v=>new Map(N.transformar(v.s,v.tr)));
  const calendario=new Set(fit.fechas);
  const filas=[],exclusiones=[];
  informe.fechas.forEach((f,i)=>{
   if(!calendario.has(f)){
    exclusiones.push({fecha:f,faltantes:informe.series.filter(s=>s.valores[i]===null).map(s=>s.titulo)});return;
   }
   const fila=valores.map(m=>m.get(f));
   if(fila.some((x,j)=>x!==informe.series[j].valores[i]))throw Error("Revisá la escala y la base del gráfico.");
   filas.push(fila);
  });
  const datosY=vars[0].s.observaciones;
  for(const [fecha] of datosY){
   if(op.desde&&fecha<op.desde||op.hasta&&fecha>op.hasta||fecha>=informe.desde&&fecha<=informe.hasta)continue;
   exclusiones.push({fecha,faltantes:vars.filter((v,i)=>valores[i].get(fecha)==null).map(v=>v.s.meta.titulo)});
  }
  exclusiones.sort((a,b)=>a.fecha.localeCompare(b.fecha));
  fit.muestra={filas,exclusiones,detalle:informe};
  fit.opciones=op;
  for(const alerta of informe.advertencias)line(out,"Muestra",alerta);
  for(const [j,col] of informe.series.entries()){
   line(out,j?"X"+j:"Y",[col.titulo,C.transformaciones[col.transformacion],col.regla,col.unidad].join(" · "));
  }
  const tabla=el("details"),scroll=el("div",null,"scroll"),t=el("table");
  tabla.append(el("summary","Ver las "+filas.length+" filas del modelo y las exclusiones"));
  t.id="masivoMuestra";t.setAttribute("aria-label","Observaciones usadas en MCO");
  const head=t.createTHead().insertRow();
  for(const s of ["Fecha",...informe.series.map(z=>z.titulo+" · "+z.unidad)])head.append(el("th",s));
  const body=t.createTBody();
  for(const [i,r] of filas.slice(0,500).entries()){
   const row=body.insertRow();for(const x of [fit.fechas[i],...r])row.insertCell().textContent=String(x);
  }
  scroll.append(t);tabla.append(scroll);
  if(filas.length>500)tabla.append(el("p","Vista de las primeras 500 filas. El CSV contiene la muestra completa."));
  for(const e of exclusiones)line(tabla,e.fecha,"Sin dato o base válida en "+e.faltantes.join(", "));
  out.append(tabla);
 }catch(e){line(out,"Detalle no disponible",e.message);return;}
 const guardar=button("Guardar proyecto MCO",async()=>{
  try{
   const nombre=input.value.trim();if(!nombre)throw Error("Ingresá un nombre para el proyecto.");
   const datos=JSON.parse(JSON.stringify({nombre,vars,fit,op})),huella=await digest(datos);
   const list=leerProyectos();
   if(!list.some(x=>x.huella===huella))localStorage.setItem(proyectos,JSON.stringify([...list,{huella,datos}]));
   info.textContent="Proyecto guardado · "+huella.slice(0,8)+". Reabrilo en Mis variables y proyectos.";await listar();
  }catch(e){info.textContent="No se guardó el proyecto. "+e.message;}
 });
 const input=el("input"),info=el("p");
 info.setAttribute("role","status");info.id="varProyectoEstado";
 input.id="varProyectoNombre";input.setAttribute("aria-label","Nombre del proyecto MCO");input.maxLength=100;input.value="MCO · "+vars[0].s.meta.titulo.slice(0,80);
 out.append(button("Exportar muestra CSV",()=>{
  const url=URL.createObjectURL(new Blob(["\ufeff",C.csv(informe,true)],{type:"text/csv;charset=utf-8"}));
  const link=el("a");link.download="muestra_mco.csv";link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }),input,guardar,info,el("p","El proyecto se guarda solo en este navegador e incluye los valores y las fuentes de las variables usadas.","small"));
}
root.ECO_VARIABLES_UI={montar,resultado,guardarFila};
})(window);
