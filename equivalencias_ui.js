/* Ficha por concepto y controles de los canales. Mantiene accesibles todos los identificadores. */
(function(root){
"use strict";
const $=k=>document.getElementById("eq"+k);
function el(tag,txt,cls){
 const x=document.createElement(tag);
 if(txt!=null)x.textContent=txt;
 if(cls)x.className=cls;
 return x;
}
const fmt=v=>v==null?"—":Number(v).toLocaleString("es-AR",{maximumFractionDigits:6});
const trimestre=d=>d?d.slice(0,4)+"T"+(1+Math.floor((Number(d.slice(5,7))-1)/3)):"sin cobertura";
const norm=s=>String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replaceAll("_"," ");
function link(label,url){
 if(!/^https:\/\/(?:www\.indec\.gob\.ar|(?:infra|apis)\.datos\.gob\.ar)\//.test(url))return el("span","Enlace no disponible");
 const a=el("a",label);a.href=url;a.rel="noopener noreferrer";a.target="_blank";return a;
}
function montar({api,button,comparador,abrir,descargarJSON}){
 const panel=$("Panel"),out=$("Contenido"),status=$("Estado"),filtro=$("Vista"),q=$("Buscar");
 if(!panel)return;
 let e,hoja=0,ticket=0;
 function boton(label,fn,id){
  const b=button(label,async()=>{
   b.disabled=true;
   try{await fn()}catch(err){status.textContent=err.message;}
   finally{b.disabled=false}
  });
  if(id)b.id="eq"+id;
  return b;
 }
 const comparar=id=>async()=>comparador.agregar(await api.serieUniversal(id));
 const fuente=id=>boton("Ver ficha original",()=>abrir(id));
 function visor(info,z){
  const row=el("div",null,"eqFila"),selector=el("select"),lab=el("label","Serie para el gráfico"),canvas=el("canvas"),box=el("div",null,"cv"),desc=el("p",null,"small");
  selector.id="eqSerie";canvas.id="eqGrafico";canvas.setAttribute("role","img");canvas.setAttribute("aria-label","IPC-GBA trimestral en niveles");box.style.height="242px";
  if(z.completa)selector.add(new Option("Historia con la ampliación verificada",z.id));
  selector.add(new Option("Archivo original · Principales aperturas",z.ids[1]));
  selector.add(new Option("Archivo original · Capítulos",z.ids[0]));
  if(z.completa)selector.add(new Option("Solo el tramo de la API","tramo"));
  lab.append(selector);row.append(lab);
  let filas=[],turno=0;
  const bajar=boton("Descargar serie (CSV)",()=>{
   const cell=v=>'"'+String(v??"").replaceAll('"','""')+'"';
   const raw=[["fecha","nivel","id","canal","version","fecha_cotejo","url","metodo","observacion"],...filas].map(r=>r.map(cell).join(",")).join("\r\n");
   const url=URL.createObjectURL(new Blob(["\ufeff",raw],{type:"text/csv;charset=utf-8"})),a=el("a");
   a.download="ipc_gba_trimestral.csv";a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  },"Csv");
  row.append(bajar);box.append(canvas);info.append(row,box,desc);
  async function pintar(){
   const n=++turno,A=root.APP,val=selector.value;
   bajar.disabled=true;filas=[];desc.textContent="Cargando la serie…";
   A.CH.eqGrafico?.destroy();delete A.CH.eqGrafico;
   try{
    const id=val==="tramo"?z.id:val,s=await api.serieUniversal(id);
    if(n!==turno||!canvas.isConnected)return;
    const canales=new Map(s.procedencia||[]),m=s.meta,origen=id.replace(/^api:/,"");
    const rows=s.observaciones.map(([d,v])=>{
     const canal=canales.get(d)||"archivo:"+origen;
     const url=canal.startsWith("api:")?z.fuentes.api_principales.url:m.cotejo.url;
     return [d,v,origen,canal,m.vintage,e.fecha,url,z.metodo,m.cotejo.nota];
    }).filter(r=>val!=="tramo"||r[3].startsWith("api:"));
    if(!rows.length)throw Error("El tramo ya no está disponible.");
    const extras=rows.filter(r=>r[3].startsWith("api:"));
    const data=rows.map(r=>r[1]),last=rows.at(-1);
    A.chart("eqGrafico",{type:"line",data:{labels:rows.map(r=>trimestre(r[0])),datasets:[A.ds("IPC-GBA · dic. 2016 = 100",data,0,{
     tension:0,spanGaps:false,pointRadius:rows.map(r=>r[3].startsWith("api:")?5:rows.length===1?4:1.5),
     pointBackgroundColor:rows.map(r=>r[3].startsWith("api:")?"#138578":"#2d79c0")})]},
     options:{scales:{x:{ticks:{maxTicksLimit:8}},y:{ticks:{maxTicksLimit:5}}}}});
    desc.textContent=trimestre(last[0])+" · "+fmt(last[1])+" puntos. "+(rows.length-extras.length)+" trimestres de archivo y "+extras.length+" de la API. "+
      (extras.length?"El punto verde marca la ampliación desde "+trimestre(extras[0][0])+". ":"")+m.cotejo.nota;
    filas=rows;bajar.disabled=false;
   }catch(err){if(n===turno)desc.textContent=err.message;}
  }
  selector.onchange=pintar;
  pintar();
 }
 function ipc(){
  const z=e.ipc,[otro,principal]=z.ids,info=el("article");
  info.append(el("h3","IPC-GBA · Nivel general trimestral"),
   el("p",z.verificada?"Usá la serie de principales aperturas hasta "+trimestre(z.fin)+". "+z.metodo:"El archivo cambió respecto del cotejo. Revisá los originales antes de elegir la serie."),
   el("p",z.equivalente?"Los dos archivos coinciden en "+z.comunes+" trimestres. Conservamos ambos identificadores y distinguimos las actualizaciones de cada canal.":"Los dos archivos requieren una nueva revisión para agruparlos.","small"));
  const acciones=el("div",null,"eqFila");
  if(z.id)acciones.append(boton("Comparar hasta "+trimestre(z.fin),comparar(z.id),"Usar"));
  acciones.append(boton("Abrir principales aperturas",()=>abrir(principal),"Principal"),boton("Abrir capítulos",()=>abrir(otro),"Otro"));
  info.append(acciones);visor(info,z);
  if(z.diferencias.length)info.append(el("p","En "+z.diferencias.length+" trimestres, los canales consultados de capítulos difieren de su archivo guardado. No reemplazamos esos datos.","eqAviso"));
  if(z.verificada&&!z.completa)info.append(el("p","Se recomienda solo el archivo cotejado. Cualquier ampliación posterior requiere un control adicional."));
  const detalle=el("details"),box=el("div",null,"eqScroll"),tabla=el("table");
  detalle.append(el("summary","Cotejo por trimestre y fuentes"),el("p",z.referencia));
  const th=el("tr");
  for(const h of ["Período","Archivo 104.2","CSV 101.8","API 104.2","INDEC¹","Archivo 101.2","CSV 101.2","API 101.2"])th.append(el("th",h));
  tabla.createTHead().append(th);
  const tb=tabla.createTBody();
  for(const f of [...z.filas].reverse()){
   const tr=el("tr");tr.append(el("th",f.periodo));
   for(const n of [f.archivo,f.valor,f.api,f.indec,f.otro,f.csv_capitulos,f.api_capitulos])tr.append(el("td",fmt(n)));
   if(z.diferencias.includes(f.d))tr.className="eqContraste";
   tb.append(tr);
  }
  box.tabIndex=0;box.setAttribute("aria-label","Comparación de fuentes del IPC-GBA");box.append(tabla);
  detalle.append(box,el("p","¹ Promedio de los niveles mensuales del INDEC por divisiones. El guion indica que no se dispone de los tres meses o de la observación del canal. El identificador 104.2 corresponde a la distribución 101.8.","small"));
  const links=el("div",null,"eqFila");
  for(const [k,label] of Object.entries({divisiones:"INDEC · divisiones",aperturas:"INDEC · aperturas",mensual:"Economía · mensual",principales:"CSV 101.8",capitulos:"CSV 101.2",api_principales:"API 104.2",api_capitulos:"API 101.2"}))links.append(link(label,z.fuentes[k].url));
  detalle.append(links);info.append(detalle);out.append(info);
  return "Contraste del "+e.fecha+" · "+z.filas.filter(i=>i.indec!=null).length+" trimestres con tres meses del INDEC.";
 }
 function filaFiscal(id){
  const x=e.fiscales[id],d=e.distribuciones[x.k],c=api.cotejo(id),a=el("article");
  a.append(el("h4",x.descripcion||x.titulo),el("p",d.zona+" · "+d.lapso+" · "+id,"small"),
   el("p",c.nota,x.unidades?"eqAviso":"small"));
  const acciones=el("div",null,"eqFila");
  acciones.append(fuente(id),boton("Comparar original",comparar(id)),link("CSV "+d.codigo,d.fuente.url),link("Metadatos",d.metadatos.url));
  a.append(acciones);return a;
 }
 function filaGrupo(g){
  const a=el("article");
  a.append(el("h4",e.nombres[g.ids[0]][0]),el("p",g.motivo),el("p",g.ids.length+" series · "+g.n+" observaciones · "+g.desde+" a "+g.hasta+" · "+g.grupo,"small"));
  if(g.estado==="equivalente")a.append(boton("Ir al cotejo del IPC-GBA",()=>cambiar("ipc")));
  const d=el("details");d.append(el("summary","Consultar las fuentes"));
  for(const id of g.ids){
   const [nombre,dist,f,unidad,fuenteOriginal]=e.nombres[id];
   d.append(el("p",nombre+" · "+id),el("p",[dist,fuenteOriginal,unidad,f].filter(Boolean).join(" · "),"small"),fuente(id));
  }
  a.append(d);return a;
 }
 function dibujar(){
  if(!e)return;
  const tipo=filtro.value,esIPC=tipo==="ipc",fiscal=tipo.startsWith("aif"),s=e.resumen;
  root.APP.CH.eqGrafico?.destroy();delete root.APP.CH.eqGrafico;
  out.replaceChildren();$("Pag").replaceChildren();$("Campo").hidden=esIPC;
  if(esIPC){status.textContent=ipc();return;}
  const terms=norm(q.value).split(/\s+/).filter(Boolean),ok=t=>terms.every(w=>norm(t).includes(w));
  const list=fiscal?Object.entries(e.fiscales).filter(([id,x])=>{
   const d=e.distribuciones[x.k];
   return (tipo!=="aifFechas"||x.conflicto)&&ok([id,x.descripcion,x.titulo,d.zona,d.lapso,d.codigo,d.unidad].join(" "));
  }).map(([id])=>id):e.grupos.filter(g=>(tipo==="grupos"||g.estado===tipo)&&ok([g.grupo,g.motivo,...g.ids.flatMap(id=>[id,...e.nombres[id]])].join(" ")));
  const n=6,paginas=Math.max(1,Math.ceil(list.length/n));
  hoja=Math.max(0,Math.min(hoja,paginas-1));
  status.textContent=fmt(list.length)+(fiscal?" series":" grupos")+" · "+(list.length?"Página "+(hoja+1)+" de "+paginas:"Quitá filtros o probá otra búsqueda.");
  out.append(el("p",fiscal?fmt(s.cotejadas)+" de "+fmt(s.aif)+" series coinciden con su CSV. En "+fmt(s.titulos)+" casos el título indica otro intervalo. Las unidades de "+fmt(s.unidades)+" series están en revisión.":"Se mantienen los identificadores originales. De "+s.grupos+" grupos, "+s.equivalentes+" comparten ficha, "+s.separados+" se mantienen separados y "+s.revisar+" requieren revisión conceptual.","small"));
  for(const i of list.slice(n*hoja,n*hoja+n))out.append(fiscal?filaFiscal(i):filaGrupo(i));
  const ir=p=>{hoja=p;dibujar();status.focus();};
  if(paginas>1){
   const ant=boton("Anterior",()=>ir(hoja-1)),sig=boton("Siguiente",()=>ir(hoja+1));
   ant.disabled=hoja===0;sig.disabled=hoja===paginas-1;
   $("Pag").append(ant,sig);
  }
 }
 function cambiar(tipo){filtro.value=tipo;q.value="";hoja=0;dibujar();status.focus()}
 async function cargar(){
  const n=++ticket;status.textContent="Comprobando la edición del catálogo…";
  try{
   const r=await api.armonizacion();
   if(n!==ticket)return;
   if(!r?.equivalencias||r.equivalencias.masivo!==r.masivo)throw Error("No se encontró un cotejo para esta edición.");
   e=r.equivalencias;$("Json").disabled=false;dibujar();
  }catch(err){e=null;out.replaceChildren();$("Json").disabled=true;status.textContent=err.message+" Volvé a abrir el panel para reintentar.";}
 }
 panel.addEventListener("toggle",()=>{if(panel.open)cargar()});
 filtro.addEventListener("change",()=>cambiar(filtro.value));
 q.addEventListener("input",()=>{hoja=0;dibujar()});
 $("Json").addEventListener("click",()=>{if(e)descargarJSON(e,"equivalencias_"+e.fecha+".json")});
 if(panel.open)cargar();
}
root.ECO_EQUIVALENCIAS={montar};
})(globalThis);
