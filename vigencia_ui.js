/* El inventario se calcula al construir el sitio. No hay consultas a terceros desde el navegador. */
(function(root){
"use strict";
const names={confirmada:"Al día con la fuente consultada",demorada:"Hay períodos posteriores",reciente:"Reciente por antigüedad",
 historica:"Histórica por antigüedad",revision:"En revisión",discontinuada:"Discontinuada"};
const frequencies={"R/P1D":"Diaria","R/P1M":"Mensual","R/P3M":"Trimestral","R/P6M":"Semestral","R/P1Y":"Anual"};
const source={masiva:"Archivo ampliado",armonizada:"Armonizada",original:"Original",eph:"Agregado EPH"};
const messages={metadatos:"Cambió la ficha o falta información de la fuente.",revision:"Difieren valores o faltantes. Se mantiene la descarga masiva.",
 revision_previa:"Cambió o desapareció una observación de la ampliación previa. Se suspendió la opción.",
 solapamiento:"Pocos datos comunes para ampliar.",api_anterior:"El archivo llega más lejos que la API.",
 hueco:"La ampliación dejaría un hueco.",calendario:"Hay fechas inconsistentes.",sin_cierre:"Sin un período cerrado comparable.",
 respuesta_invalida:"La API devolvió una respuesta inválida.",revisar_tramo:"Se requiere revisar la longitud o el nivel del tramo.",
 sin_respuesta:"Falló la consulta directa. Se mantiene el archivo.",con_original:"Hay otra versión para este indicador. Se conserva por separado."};
const number=v=>v.toLocaleString("es-AR");
function periodo(date,f){
 if(!date)return "Sin fecha";
 const [y,m]=date.split("-");
 if(f==="R/P1Y")return m==="01"?y:date;
 if(f==="R/P3M")return y+"T"+Math.ceil(Number(m)/3);
 if(f==="R/P6M"&&["01","07"].includes(m))return y+"S"+(m==="01"?1:2);
 return f==="R/P1M"?date.slice(0,7):date;
}
function texto(m,c=m.vigencia){
 if(!c)return "";
 const f=m.frecuencia,fin=m.fin||c.fin;
 const partes=[names[c.estado]];
 if(c.oficial)partes.push("INDEC · control "+c.oficial.fecha.slice(0,10));
 else if(c.api?.fecha)partes.push("API · control "+c.api.fecha.slice(0,10));
 if(c.api?.control==="sin_respuesta")partes.push(c.api.diferida?"Consulta pendiente":"Sin respuesta válida");
 if(c.api?.sin_revalidar)partes.push("Falló la última consulta. Se conserva el corte anterior.");
 if(c.api?.nuevos&&!c.ampliada)partes.push("Ampliación opcional hasta "+periodo(c.api.hasta,f));
 if(c.par?.fin>fin)partes.push("Otra versión llega a "+periodo(c.par.fin,f)+". Revisá la definición antes de elegir.");
 else if(c.par?.fin<fin)partes.push("Mayor cobertura reciente del par");
 if(c.api?.control==="revision")partes.push("Diferencias en "+number(c.api.diferencias)+" períodos");
 if(c.parcial_excluido)partes.push("Corte parcial excluido");
 return partes.join(" · ");
}
function el(tag,value,cls){
 const e=document.createElement(tag);
 if(value!=null)e.textContent=value;
 if(cls)e.className=cls;
 return e;
}
function aviso(parent,m,c=m.vigencia){
 const msg=texto(m,c);
 if(msg){const a=el("span",msg,"vigAviso");a.dataset.estado=c.estado;parent.append(a);}
}
function montar({api,button,comparador,descargarJSON}){
 const $=suffix=>document.getElementById("vig"+suffix);
 const panel=$("Panel"),s=root.ECO_ESTADO?.vigencia;
 if(!panel||!s)return;
 const input=$("Texto"),filter=$("Filtro"),freq=$("Frecuencia"),origin=$("Origen");
 const list=$("Lista"),nav=$("Pag"),result=$("Estado"),csv=$("Csv"),json=$("Json");
 $("Corte").textContent=number(s.total)+" series · "+s.fecha;
 const values={alternativa:"Otra versión llega más lejos",nuevos:"Con ampliación por API",indec:"Control directo de INDEC",
  revisadas:"Diferencias de valores",fallo:"Consulta sin completar",...names};
 for(const [ctrl,opts] of [[filter,values],[freq,frequencies],[origin,source]]){
   for(const [k,v] of Object.entries(opts))ctrl.add(new Option(v,k));
 }
 for(const [k,n] of Object.entries({indec:s.controles_indec,alternativa:s.original_mas_larga+s.masiva_mas_larga,
                                    nuevos:s.ampliables,revisadas:s.diferencias})){
  const b=button("",()=>{clear();filter.value=k;render(0);});
  b.append(el("b",number(n)),el("span",values[k]));b.dataset.opcion=k;
  $("Resumen").append(b);
 }
 const info=s.api?("Se consultaron "+number(s.api.consultadas)+" series del archivo en la API. "+
  (s.api.sin_respuesta?number(s.api.sin_respuesta)+" sin respuesta válida. ":"")+
  (s.api.omitidas?number(s.api.omitidas)+" pendientes de consulta. ":"")+
  "Podés incorporar "+number(s.nuevos)+" observaciones adicionales al comparar o estimar."):
  "Sin consulta directa adicional para este corte.";
 $("Explica").textContent=info+" Elegí un filtro para ver las series y sus fuentes.";
 function clear(){input.value=filter.value=freq.value=origin.value=""}
 let seq=0,timer;
 const filters=()=>({texto:input.value.trim(),cierre:filter.value,frecuencia:freq.value,origen:origin.value,inventario:true});
 const add=async(id,btn)=>{
  btn.disabled=true;
  try{const serie=await api.serieUniversal(id);comparador.agregar(serie)}
  catch(e){result.textContent=e.message}
  finally{btn.disabled=false}
 };
 function action(label,id){
  const b=button(label,()=>add(id,b));return b;
 }
 function draw(m){
  const c=m.vigencia,f=m.frecuencia,v=c.api,card=el("article"),data=el("div"),buttons=el("div",null,"vigTools");
  const title=el("h4",m.titulo.replaceAll("_"," "));
  data.append(title,el("span",[source[m.origen],frequencies[f],m.unidad,periodo(m.inicio,f)+" a "+periodo(m.fin,f)].filter(Boolean).join(" · "),"small"));
  aviso(data,m);
  const detail=el("details"),summary=el("summary","Fuente y controles");
  detail.append(summary,el("p",m.id+" · "+(m.fuente||c.fuente||"Sin fuente declarada")));
  if(c.fuente&&c.fuente!==m.fuente)detail.append(el("p","Procedencia del último dato · "+c.fuente));
  const consulta=c.consulta||(m.origen==="masiva"&&s.consulta_masiva);
  if(consulta)detail.append(el("p","Consulta del canal de origen · "+consulta.slice(0,10)));
  if(c.oficial)detail.append(el("p","Último período en INDEC · "+c.oficial.periodo_oficial));
  if(c.par)detail.append(el("p","Versión relacionada · "+c.par.id+" · hasta "+periodo(c.par.fin,f)+". Las series conservan sus diferencias de valores o metodología."));
  if(c.parcial_excluido)detail.append(el("p","Se excluyó el período parcial "+c.parcial_excluido+"."));
  if(v){
   if(v.hasta)detail.append(el("p","Último período cerrado en la API · "+periodo(v.hasta,f)));
   if(v.comunes)detail.append(el("p","Valores comparados · "+number(v.comunes)));
   if(v.diferida)detail.append(el("p","Consulta diferida. Se prioriza en la próxima actualización."));
   else if(messages[v.control])detail.append(el("p",messages[v.control]));
   if(v.ejemplo)detail.append(el("p",v.ejemplo[0]+" · archivo "+(v.ejemplo[1]??"sin dato")+" · API "+(v.ejemplo[2]??"sin dato")));
   if(v.nuevos)detail.append(el("p","Se conservan todas las observaciones del archivo. La opción ampliada añade "+v.nuevos+" períodos cerrados de la misma serie."));
  }
  const url=c.oficial?.fuente||(m.origen==="masiva"&&"https://apis.datos.gob.ar/series/api/series/?ids="+encodeURIComponent(m.id)+"&metadata=full");
  if(url){const a=el("a","Consultar la fuente");a.href=url;a.target="_blank";a.rel="noopener noreferrer";detail.append(a)}
  data.append(detail);
  if(comparador){
   if(v?.nuevos)buttons.append(action("Comparar con ampliación","api:"+m.id));
   if(c.par?.fin>m.fin)buttons.append(action("Comparar versión hasta "+periodo(c.par.fin,f),c.par.id));
   buttons.append(action("Agregar al comparador",m.id));
  }
  card.append(data,buttons);return card;
 }
 async function render(page=0){
  clearTimeout(timer);
  const ticket=++seq,opt=filters(),size=8;
  for(const b of $("Resumen").children)b.setAttribute("aria-pressed",b.dataset.opcion===filter.value?"true":"false");
  result.textContent="Consultando la cobertura…";csv.disabled=json.disabled=true;
  list.replaceChildren();nav.replaceChildren();
  try{
   const r=await api.buscarUniversal(opt.texto,{...opt,offset:page*size,limit:size});
   if(ticket!==seq)return;
   result.textContent=r.total?number(r.total)+" series · página "+(page+1)+" de "+number(Math.ceil(r.total/size)):"Sin coincidencias. Probá quitar un filtro.";
   list.append(...r.items.map(draw));csv.disabled=json.disabled=!r.total;
   if(r.total>size){
    const go=i=>{render(i);result.focus()};
    const a=button("Anteriores",()=>go(page-1)),b=button("Siguientes",()=>go(page+1));
    a.disabled=!page;b.disabled=(page+1)*size>=r.total;nav.append(a,b);
   }
  }catch(e){if(ticket===seq)result.textContent="No se pudo verificar el inventario. "+e.message}
 }
 async function download(asJSON){
  const opt=filters(),ticket=seq;
  try{
   const [r,report]=await Promise.all([api.buscarUniversal(opt.texto,{...opt,todos:true}),api.armonizacion()]);
   if(seq!==ticket)return;
   const name="vigencia_"+s.fecha;
   const info={fecha:s.fecha,original:report.original,masivo:report.masivo,sha256:root.ECO_ESTADO.armonizacion.sha256,
    filtros:opt,criterios:s,total:r.total};
   if(asJSON){
    const indexes=new Set(r.items.filter(m=>m.vigencia.api).map(m=>m.vigencia.api.lote));
    const lotes=Object.fromEntries([...indexes].map(k=>[k,report.vigencia.lotes[k]]));
    descargarJSON({...info,lotes,items:r.items},name+".json");return;
   }
   const rows=[["id","titulo","fuente","unidad","origen","frecuencia","inicio","ultimo_dato","observaciones","estado","otra_serie","ultimo_otra","fecha_control","ultimo_canal","contraste_api","nuevos","consulta_fallida","sha256_informe"]];
   for(const m of r.items){
    const v=m.vigencia;
    rows.push([m.id,m.titulo,m.fuente,m.unidad,m.origen,m.frecuencia,m.inicio,m.fin,m.n,v.estado,v.par?.id,v.par?.fin,
      v.oficial?.fecha||v.api?.fecha||v.consulta||(m.origen==="masiva"?s.consulta_masiva:""),v.oficial?.periodo_oficial||v.api?.hasta,
      v.api?.control,v.api?.nuevos,v.api?.sin_revalidar||v.api?.control==="sin_respuesta",info.sha256]);
   }
   const cell=x=>{let t=String(x??"");if(typeof x==="string"&&/^\s*[=+@-]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"'};
   const blob=new Blob(["\ufeff",rows.map(row=>row.map(cell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
   const link=el("a");link.href=URL.createObjectURL(blob);link.download=name+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }catch(e){result.textContent=e.message}
 }
 csv.onclick=()=>download(false);json.onclick=()=>download(true);
 $("Reset").onclick=()=>{clear();render();input.focus()};
 input.oninput=()=>{clearTimeout(timer);seq++;csv.disabled=json.disabled=true;timer=setTimeout(()=>render(),180)};
 for(const ctrl of [freq,filter,origin])ctrl.onchange=()=>render();
 panel.addEventListener("toggle",()=>{if(panel.open)render()});
}
root.ECO_VIGENCIA={montar,aviso,texto,periodo};
})(window);
