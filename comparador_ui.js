/* Comparaciones locales. El catálogo sólo se consulta al buscar. */
(function(root){
"use strict";
const C=root.ECO_COMPARADOR, N=root.ECO_NATIVO, V=root.ECO_VARIABLES;
const $=key=>document.getElementById("freq"+key);
const num=x=>x===null?"Sin dato":x.toLocaleString("es-AR",{maximumSignificantDigits:8});
const el=(tipo,texto,clase)=>{
 const z=document.createElement(tipo);
 if(texto!=null)z.textContent=texto;
 if(clase)z.className=clase;
 return z;
};
const opciones=(control,items)=>{
 for(const [key,label] of Object.entries(items))control.add(new Option(label,key));
};
function montar({A,api,button,auxiliares,descargarJSON,hayModelo,cargarModelo}){
 const panel=$("Panel"),q=$("Buscar"),filtro=$("Origen"),busqueda=$("BusquedaEstado"),lista=$("Resultados");
 const historia=$("Historia"),conApi=$("Api");
 const fq=$("Destino"),tr=$("Escala"),desde=$("Desde"),hasta=$("Hasta"),seleccion=$("Series"),estado=$("Estado");
 const resultado=$("Salida"),tabla=$("Tabla"),abrirModelo=$("Modelo");
 const colores=["#2479c2","#d14a58","#158878","#9e7312","#8e5abc","#c15b17","#65718c"];
 const rol=i=>i?"X"+i:"Y";
 let entradas=[],vista=null,ticket=0,timer,carga=0;
 opciones(fq,C.frecuencias);opciones(filtro,C.frecuencias);opciones(tr,C.transformaciones);tr.add(new Option("Individual por serie","individual"));
 const inicial="Buscá por nombre o código, filtrá por frecuencia o probá el ejemplo.";
 busqueda.textContent=inicial;
 function verPanel(objetivo=panel.querySelector("summary")){
  const enfocar=()=>requestAnimationFrame(()=>{
   if(!panel.getClientRects().length)return;
   A.CH.freqGrafico?.resize();
   const destino=objetivo===panel.querySelector("summary")?panel:objetivo;
   destino.scrollIntoView({block:"start"});
   objetivo.focus({preventScroll:true});
  });
  panel.open=true;
  if(location.hash!=="#observatorio/cat"){
   root.addEventListener("hashchange",enfocar,{once:true});
   location.hash="#observatorio/cat";
  }else{
   if(document.getElementById("obsCat").hidden)document.querySelector('#obsSub [data-v="cat"]')?.click();
   enfocar();
  }
 }
 function cerrarBusqueda(vaciar=false){
  clearTimeout(timer);ticket++;$("Menu").hidden=true;
  lista.replaceChildren();$("Paginador").replaceChildren();
  if(vaciar){q.value="";filtro.value="";}
  busqueda.textContent=inicial;
 }
 function pagina(host,pag,n,limite,fn){
  const paginas=Math.ceil(n/limite);
  host.replaceChildren();
  if(paginas<2)return;
  const ant=button("Anterior",()=>fn(pag-1)),sig=button("Siguiente",()=>fn(pag+1));
  ant.disabled=pag===0;sig.disabled=pag+1>=paginas;
  host.append(ant,el("span",(pag+1)+" de "+paginas),sig);
 }
 async function buscar(pag=0){
  const seq=++ticket,limite=10;
  if(!q.value.trim()&&!filtro.value&&!historia.checked&&!conApi.checked){cerrarBusqueda();return;}
  busqueda.textContent="Buscando…";
  try{
   const r=await api.buscarUniversal(q.value.trim(),{origen:historia.checked?"historia":conApi.checked?"api":"",frecuencia:filtro.value,offset:pag*limite,limit:limite});
   if(seq!==ticket)return;
   lista.replaceChildren();$("Menu").hidden=r.total===0;
   busqueda.textContent=r.total?r.total.toLocaleString("es-AR")+" coincidencias. Usá las flechas para recorrerlas y Enter para elegir.":"Sin coincidencias. Probá otro nombre o frecuencia.";
   for(const m of r.items){
    const b=button(m.titulo||m.id,async()=>{
     if(seq!==ticket)return;
     const turno=++carga;
     b.disabled=true;busqueda.textContent="Leyendo "+m.id+"…";
     try{
      const s=await api.serieUniversal(m.id);
      if(seq!==ticket||turno!==carga)return;
      incluir(s);cerrarBusqueda(true);q.focus({preventScroll:true});
     }catch(e){if(seq===ticket&&turno===carga)busqueda.textContent=e.message;}
     finally{b.disabled=false;}
    });
    b.append(el("span",[C.nombre(m.frecuencia),m.origen,m.id,m.unidad,m.inicio,m.fin].filter(Boolean).join(" · "),"small"));
    if(m.perfil){
     const p=m.perfil;
     b.append(el("span",[p.tema,p.prioridad,p.naturaleza,p.calidad,p.grupo_candidato?"Coincidencia en revisión · "+p.grupo_candidato:""].filter(Boolean).join(" · "),"small"));
    }
    if(m.uso)b.append(el("span","Guardada · "+C.nombre(m.uso.destino)+" · "+C.transformaciones[m.uso.tr],"small"));
    root.ECO_VIGENCIA.aviso(b,m);
    lista.append(b);
   }
   lista.scrollTop=0;pagina($("Paginador"),pag,r.total,limite,buscar);
   if(pag)lista.firstElementChild?.focus();
  }catch(e){if(seq===ticket){cerrarBusqueda();busqueda.textContent=e.message;}}
 }
 q.addEventListener("input",()=>{cerrarBusqueda();timer=setTimeout(()=>buscar(),180)});
 historia.onchange=conApi.onchange=filtro.onchange=e=>{
  if(e.target===historia&&historia.checked)conApi.checked=false;
  if(e.target===conApi&&conApi.checked)historia.checked=false;
  cerrarBusqueda();buscar();
 };
 panel.addEventListener("keydown",e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||e.target!==q&&!lista.contains(e.target))return;
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cerrarBusqueda(true);q.focus();return;}
  if(!["ArrowDown","ArrowUp"].includes(e.key)||!lista.childElementCount)return;
  e.preventDefault();e.stopPropagation();
  const i=[...lista.children].indexOf(e.target),step=e.key==="ArrowDown"?1:-1;
  if(i===0&&step<0)q.focus();
  else lista.children[i<0?(step>0?0:lista.children.length-1):Math.min(i+step,lista.children.length-1)].focus();
 });
 function armar(origen,s,destino=fq.value){
  N.preparar(origen);
  if(origen.meta.conversion)throw Error("Volvé a seleccionar la serie de origen.");
  const c=s?.meta.conversion,aplica=c?.hasta===destino;
  return {origen,regla:aplica&&!c.indicadores?c.regla:"",ajustada:aplica&&c.indicadores?s:null};
 }
 function incluir(origen,s){
  const uso=origen.meta.uso;
  if(uso)s=V.aplicar(origen).s;
  s??=origen;
  const identidad=x=>x.meta.id.replace(/^historia:/,"original:").replace(/^api:/,"");
  const index=entradas.findIndex(v=>identidad(v.origen)===identidad(origen));
  if(index!==-1)throw Error("Esta serie ya figura como "+rol(index)+".");
  if(entradas.length>=7)throw Error("Ya elegiste siete series. Quitá una para seguir.");
  if(!entradas.length)fq.value=C.frecuencias[s.meta.frecuencia]?s.meta.frecuencia:"R/P1M";
  const e=armar(origen,s);
  const previa=tr.value==="individual"?"niv":tr.value;
  e.tr=uso?.tr||previa;
  entradas.push(e);sincronizar();pintar();
 }
 function agregar(origen,s=origen){
  cerrarBusqueda(true);verPanel();
  try{incluir(origen,s);}catch(e){busqueda.textContent=e.message;}
 }
 function sincronizar(){
  tr.value=entradas.every(e=>(e.tr||"niv")===(entradas[0]?.tr||"niv"))?entradas[0]?.tr||"niv":"individual";
 }
 function invalidarRestauracion(mensaje){
  carga++;
  cerrarBusqueda(true);
  entradas=[];
  desde.value=hasta.value="";
  sincronizar();
  pintar();
  busqueda.textContent=mensaje;
 }
 function desdeModelo(vars,d,h,{abrir=true,muestra=null}={}){
  carga++;
  cerrarBusqueda(true);
  try{
   if(vars.length<2)throw Error("Elegí al menos dos series en Econometría para compararlas.");
   const frecuencia=vars[0].s.meta.frecuencia;
   if(!C.frecuencias[frecuencia])throw Error("El comparador admite frecuencias mensuales, trimestrales, semestrales y anuales.");
   if(vars.some(z=>z.s.meta.frecuencia!==frecuencia))throw Error("Elegí la misma frecuencia para todas las series en Econometría.");
   const lista=vars.map(z=>({...armar(z.origen||z.s,z.s,frecuencia),tr:z.tr||"niv"}));
   const comparacion=C.comparar(lista,{frecuencia,desde:d,hasta:h});
   const {base_comun,comunes}=comparacion.informe;
   const cambioBase=vars.some(z=>z.tr==="b100"&&z.s.meta.base_comparacion&&z.s.meta.base_comparacion!==base_comun);
   if(muestra&&(cambioBase||comunes.length!==muestra.length||comunes.some((f,i)=>f!==muestra[i])))
    throw Error("La comparación tiene otra base 100 o muestra efectiva.");
   fq.value=frecuencia;desde.value=d;hasta.value=h;entradas=lista;sincronizar();pintar(null,comparacion);
   if(!vista)throw Error(estado.textContent||"No se pudo preparar la comparación.");
   if(abrir)verPanel();
   busqueda.textContent=cambioBase
    ?"El intervalo cambió la base 100 a "+base_comun+". Prepará MCO desde esta comparación para estimar con esa base."
    :"Comparación del modelo. Se conservan las transformaciones y el intervalo.";
   return true;
  }catch(e){
   if(muestra)throw Error("No se pudo restaurar la comparación del proyecto. "+e.message+" Se conservó el análisis actual.");
   invalidarRestauracion(e.message);
   if(abrir)verPanel();
   return false;
  }
 }
 $("Ejemplo").onclick=async()=>{
  const boton=$("Ejemplo"),turno=++carga;
  cerrarBusqueda(true);boton.disabled=true;busqueda.textContent="Cargando ingresos de ocupados e IPC…";
  try{
   const [y,x]=await Promise.all(["eph:y_oc:total","original:ipc"].map(id=>api.serieUniversal(id)));
   if(turno!==carga||entradas.length)return;
   fq.value="R/P3M";tr.value="b100";
   entradas=[{...armar(y,y),tr:"b100"},{...armar(x,x),tr:"b100",regla:"media"}];pintar();
   busqueda.textContent="Ingreso medio nominal de ocupados en aglomerados EPH e IPC nacional. El IPC usa tres niveles mensuales completos por trimestre.";
  }catch(e){if(turno===carga)busqueda.textContent=e.message;}
  finally{boton.disabled=false;}
 };
 function pintar(foco,comparacion){
  seleccion.replaceChildren();
  const n=entradas.length;
  $("Config").hidden=!n;$("Ejemplo").hidden=!!n;
  $("Contador").textContent=n?n+" de 7 · "+C.nombre(fq.value):"Mensual · Trimestral · Semestral · Anual";
  entradas.forEach((e,i)=>{
   const m=e.origen.meta,alias=rol(i),row=el("div",null,"freqSerie"),line=el("div",null,"freqFila");
   const info=el("div",null,"freqAncho");
   row.setAttribute("role","group");row.setAttribute("aria-label","Serie "+alias);
   info.append(el("b",alias+" · "+(m.titulo||m.id)),el("div",[m.registro?"Versión "+m.id.slice(9,17):m.id,C.nombre(m.frecuencia),m.unidad,m.inicio,m.fin].filter(Boolean).join(" · "),"small mute"));
   if(m.cuentas_nacionales){
    info.append(el("div",[m.fuente,m.cuentas_nacionales.variante,m.cuentas_nacionales.ajuste].join(" · "),"small"));
    info.append(button("Ver ficha y gráfico",()=>A.masivo.abrir(m.id)));
   }
   root.ECO_VIGENCIA.aviso(info,m,api.cobertura(m.id));
   line.append(info);row.append(line);
   const dummy=m.derivacion?.tipo==="dummy";
   const opcionesRegla=dummy?[]:N.reglas(m.frecuencia,fq.value,m);
   const escala=el("select"),lab=el("label","Escala de "+alias);
   opciones(escala,dummy?{niv:"Niveles · dummy"}:C.transformaciones);
   escala.id="freqTr"+i;escala.value=e.tr||"niv";escala.disabled=dummy;
   escala.onchange=()=>{e.tr=escala.value;sincronizar();calcular();};
   lab.append(escala);line.append(lab);
   if(opcionesRegla.length){
    const label=el("label","Regla de "+alias,"freqMetodo"),regla=el("select");
    regla.setAttribute("aria-label","Regla de "+alias);regla.id="freqRegla"+i;
    regla.add(new Option("Elegí una regla",""));
    for(const [key,desc] of opcionesRegla)regla.add(new Option(desc,key));
    if(e.ajustada)regla.add(new Option("Ajuste con indicador aplicado","aux"));
    regla.value=e.ajustada?"aux":e.regla;
    regla.onchange=()=>{
     e.regla=regla.value;e.ajustada=null;
     pintar("freqRegla"+i);
    };
    label.append(regla);line.append(label);
    if(opcionesRegla.some(([k])=>k==="reparto_uniforme")&&!m.revision_frecuencia){
     auxiliares({row,origin:e.origen,fq:{value:fq.value},role:"serie "+alias,serie:e.ajustada,
      aplicar:s=>{e.regla="";e.ajustada=s;pintar("freqRegla"+i);}});
    }
    if(e.ajustada){
     const c=e.ajustada.meta.conversion;
     row.append(el("p",c.regla+" · "+c.indicadores.map(x=>x.id).join(", ")+" · Error de restricción "+c.error_restriccion.toExponential(2),"small"));
    }
   }else line.append(el("span","Sin conversión","small mute"));
   if(i)line.append(button("Hacer Y",()=>{entradas.splice(i,1);entradas.unshift(e);pintar("freqDestino");}));
   const quitar=button("Quitar",()=>{entradas.splice(i,1);sincronizar();if(!entradas.length)limpiar();else pintar("freqDestino");});
   quitar.setAttribute("aria-label","Quitar serie "+alias);line.append(quitar);if(!m.registro)root.ECO_VARIABLES_UI?.guardarFila(row,e,()=>fq.value,button);
   seleccion.append(row);
  });
  calcular(comparacion);
  if(foco)document.getElementById(foco)?.focus({preventScroll:true});
 }
 function limpiar(){
  carga++;cerrarBusqueda(true);historia.checked=conApi.checked=false;entradas=[];desde.value=hasta.value="";tr.value="niv";fq.value="R/P1M";pintar();q.focus();
 }
 $("Reset").onclick=limpiar;
 fq.onchange=()=>{for(const e of entradas){e.regla="";e.ajustada=null;}pintar();};
 tr.onchange=()=>{
  if(tr.value!=="individual"){
   for(const e of entradas)e.tr=e.origen.meta.derivacion?.tipo==="dummy"?"niv":tr.value;
   sincronizar();
  }
  pintar("freqEscala");
 };
 for(const fecha of [desde,hasta])fecha.oninput=()=>calcular();
 function borrar(){
  if(A.CH.freqGrafico){A.CH.freqGrafico.destroy();delete A.CH.freqGrafico;}
  vista=null;resultado.hidden=true;
  $("Alertas").replaceChildren();$("Leyenda").replaceChildren();tabla.replaceChildren();$("PagTabla").replaceChildren();
 }
 function etiquetaModelo(){
  abrirModelo.textContent=hayModelo()?"Reemplazar modelo con esta comparación":"Preparar MCO";
 }
 function calcular(comparacion){
  borrar();
  if(!entradas.length){estado.textContent="";return;}
  if(entradas.length<2){estado.textContent="Agregá otra serie para comparar.";return;}
  if(entradas.some(e=>e.origen.meta.derivacion?.tipo==="dummy"&&fq.value!==e.origen.meta.frecuencia)){
   estado.textContent="La dummy puntual requiere el calendario trimestral. Cambiá la frecuencia común o quitá la dummy.";return;
  }
  try{
   if(!desde.validity.valid||!hasta.validity.valid)throw Error("Revisá las fechas del intervalo.");
   const r=comparacion||C.comparar(entradas,{frecuencia:fq.value,tr:tr.value==="individual"?"niv":tr.value,desde:desde.value,hasta:hasta.value});
   const m=r.informe;
   estado.textContent=m.comunes.length+" de "+m.fechas.length+" períodos con datos simultáneos · "+m.desde+" a "+m.hasta+(m.base_comun?" · Base 100 en "+m.base_comun:"");
   for(const t of m.advertencias)$("Alertas").append(el("p",t));
   resultado.hidden=false;
   const esDummy=s=>s.derivacion?.tipo==="dummy";
   const continuas=m.series.filter(s=>!esDummy(s)),bandas=continuas.length>0&&continuas.length<m.series.length;
   const datasets=m.series.map((s,i)=>{
    const estimada=s.naturaleza==="estimado",color=colores[i];
    const legend=el("div"),mark=el("i");
    mark.style.borderTop="3px "+(estimada?"dashed":"solid")+" "+color;
    const simple=N.reglas(s.frecuencia_origen,m.frecuencia).find(([key])=>key===s.regla);
    const desc=bandas&&esDummy(s)?"Franja en el trimestre marcado":simple?simple[1]:estimada?"Estimada · "+s.regla:"Frecuencia de origen";
    const fuente=s.fuente||s.armonizacion?.clave||s.id;
    legend.append(mark,el("b",rol(i)+" · "+s.titulo+" · "+C.transformaciones[s.transformacion]+" · "+s.unidad),el("span"," · "+desc+" · "+s.validos+" valores"));
    const ficha=el("details");
    ficha.append(el("summary","Fuente y método de "+rol(i)),el("div",[fuente,s.id,C.nombre(s.frecuencia_origen),s.unidad_origen,s.vintage].filter(Boolean).join(" · ")));
    const h=s.armonizacion?.historia_api;
    if(h)ficha.append(el("div","Historia directa de "+h.id+" · "+h.anteriores+" datos anteriores y "+h.nulos+" faltantes conservados. Desde "+h.inicio_comun+" se usa la serie original."));
    if(s.derivacion?.definicion)ficha.append(el("p",s.derivacion.definicion));
    if(s.conversion)ficha.append(el("p",s.conversion.supuesto));
    if(estimada)legend.append(el("div",s.periodos_origen_comunes+" períodos de origen representados en las "+m.comunes.length+" fechas comunes.","small"));
    if(s.revision_frecuencia?.nota)ficha.append(el("p",s.revision_frecuencia.nota));
    if(s.correccion_frecuencia?.nota)ficha.append(el("p",s.correccion_frecuencia.nota));
    if(s.derivacion?.advertencia)ficha.append(el("p",s.derivacion.advertencia));
    legend.append(ficha);$("Leyenda").append(legend);
    if(bandas&&esDummy(s))return A.ds(rol(i)+" · "+s.titulo,s.valores,i,{
     type:"bar",yAxisID:"evento",order:5,grouped:false,barPercentage:1,categoryPercentage:1,
     backgroundColor:color+"38",borderWidth:0,clip:0
    });
    return A.ds(rol(i)+" · "+s.unidad,s.valores,i,{spanGaps:false,tension:0,borderColor:color,backgroundColor:color,
     borderDash:estimada?[6,4]:[],pointRadius:ctx=>s.valores.length<=30||
      (s.valores[ctx.dataIndex-1]==null&&s.valores[ctx.dataIndex+1]==null)?2:0});
   });
   const unidades=new Set((bandas?continuas:m.series).map(s=>s.unidad));
   A.chart("freqGrafico",{type:"line",data:{labels:m.fechas,datasets},options:{
    plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.dataset.label+" · "+num(c.parsed.y)}}},
    scales:{x:{offset:bandas,ticks:{maxTicksLimit:8,maxRotation:35}},y:{title:{display:unidades.size===1,text:[...unidades][0]}},
     ...(bandas?{evento:{axis:"y",type:"linear",min:0,max:1,display:false,grid:{display:false}}}:{})}
   }});
   if(!A.CH.freqGrafico)throw Error("No se pudo abrir el gráfico.");
   vista=r;pintarTabla(0);
   etiquetaModelo();
   $("ModeloNota").textContent="La primera serie es Y. Se conservan las reglas, la escala y el intervalo. "+(m.series.some(s=>s.requiere_advertencia)?"Estimar requiere aceptación expresa. La inferencia queda desactivada por defecto.":"La estimación usa los períodos con datos completos.");
  }catch(e){borrar();estado.textContent=e.message;}
 }
 function pintarTabla(pag){
  const m=vista.informe,limite=10;
  tabla.replaceChildren();
  const tit=tabla.createTHead().insertRow();
  for(const label of ["Período",...m.series.map((s,i)=>rol(i)+" · "+s.unidad)]){
   const th=el("th",label);th.scope="col";tit.append(th);
  }
  const tbody=tabla.createTBody();
  for(let j=pag*limite;j<Math.min(m.fechas.length,(pag+1)*limite);j++){
   const i=m.fechas.length-1-j,row=tbody.insertRow(),h=el("th",m.fechas[i]);h.scope="row";row.append(h);
   for(const s of m.series){
    const cell=row.insertCell(),r=s.referencias[i],g=r.periodos;
    cell.textContent=num(s.valores[i]);
    if(r.avisos)cell.append(el("small",r.avisos.join(" · ")));
    const txt=g.length>1?g[0]+" a "+g.at(-1):g[0]||"Sin registro";
    cell.append(el("small",txt+(r.referencia?" · Ref. "+r.referencia:""),"mute"));
   }
  }
  pagina($("PagTabla"),pag,m.fechas.length,limite,pintarTabla);
 }
 $("Csv").onclick=()=>{
  if(!vista)return;
  const url=URL.createObjectURL(new Blob(["\ufeff",C.csv(vista.informe)],{type:"text/csv;charset=utf-8"}));
  const a=el("a");a.href=url;a.download="comparacion_frecuencias.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 $("Json").onclick=()=>{if(vista)descargarJSON(vista.informe,"comparacion_frecuencias.json");};
 abrirModelo.onclick=()=>{if(vista)cargarModelo(vista,{desde:desde.value,hasta:hasta.value});};
 panel.addEventListener("toggle",()=>{if(panel.open&&vista){A.CH.freqGrafico?.resize();etiquetaModelo();}});
 root.addEventListener("hashchange",()=>{if(vista)etiquetaModelo();});
 return {agregar,desdeModelo,invalidarRestauracion,abrirPanel:verPanel,haySeries:()=>!!entradas.length};
}
root.ECO_COMPARAR_UI={montar};
})(window);
