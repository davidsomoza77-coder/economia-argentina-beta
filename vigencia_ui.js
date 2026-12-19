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
const csvText={api:"Coincide con la API",archivo:"Coincide con el archivo masivo",otro:"Difiere de ambos valores",
  mixto:"El resultado varía según el período",historia:"Historia comprobada en CSV",ambos:"Compatible con ambos valores",
  sin_valor:"Sin valor en el CSV",sin_fecha:"Fecha ausente en el CSV"};
const cifra=x=>x==null?"sin dato":x.toLocaleString("es-AR",{maximumFractionDigits:10});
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
 if(c.api?.control==="revision")partes.push(c.api.diferencias===1?"Diferencia en un período":"Diferencias en "+number(c.api.diferencias)+" períodos");
 if(c.csv?.resultado==="historia")partes.push("Historia comprobada en CSV");
 if(c.ica)partes.push("Revisión de exportaciones FOB");
 if(c.contraste_indec?.diferencias.length)partes.push(c.api?.suspendida?"Ampliación suspendida por diferencias con INDEC":"Diferencias con INDEC");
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
 if(m.cotejo?.nota){const a=el("span",m.cotejo.nota,"vigAviso");a.dataset.estado=m.cotejo.preferida?"confirmada":"revision";parent.append(a);}
 const msg=texto(m,c);
 if(msg){const a=el("span",msg,"vigAviso");a.dataset.estado=c.estado;parent.append(a);}
}
function link(box,text,url){
 if(!/^https:\/\/(?:www\.indec\.gob\.ar|infra\.datos\.gob\.ar)\//.test(url))return;
 const a=el("a",text);a.href=url;a.target="_blank";a.rel="noopener noreferrer";box.append(a);
}
function cruce(detail,m,refs){
 const {csv,ica,contraste_indec:direct,api}=m.vigencia;
 const section=t=>{const b=el("div",null,"vigPrueba");b.append(el("strong",t));detail.append(b);return b};
 if(csv){
  const b=section("Distribución CSV · "+csvText[csv.resultado]);
  if(csv.resultado==="historia"){
   b.append(el("p","Se cotejaron "+number(csv.comunes)+" observaciones hasta "+periodo(m.fin,m.frecuencia)+". La coincidencia histórica no acredita publicaciones posteriores."));
   if(csv.vacias)b.append(el("p","Dos consultas individuales del "+new Date(csv.vacias[1].consulta).toLocaleDateString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})+" devolvieron el identificador esperado y cero filas."));
  }else{
   b.append(el("p",Object.entries(csv.conteos).map(([k,v])=>csvText[k]+" ("+number(v)+")").join(" · ")));
   if(csv.ejemplo)b.append(el("p",periodo(csv.ejemplo[0],m.frecuencia)+" · CSV "+cifra(csv.ejemplo[1]),"vigCifra"));
  }
  b.append(el("p","Último valor en el CSV · "+periodo(csv.ultimo,m.frecuencia)+" · Consulta del "+new Date(csv.consulta).toLocaleDateString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})));
  link(b,"Descargar CSV de origen",csv.url);
 }
 if(ica){
  const b=section("Exportaciones FOB · "+ica.rubro);
  const ref=(title,name)=>link(b,title,refs?.[name]?.url||"");
  if(ica.metodo==="agosto"){
   b.append(el("p","La primera publicación de agosto de 2026 coincide con el archivo. La revisión del INDEC de octubre coincide con la API."));
   ref("Anexo de septiembre","anexo_cuadros_18_09_26.xls");ref("Anexo de octubre","anexo_cuadros_19_10_26.xls");
  }else{
   if(ica.metodo==="septiembre")b.append(el("p","El INDEC publicó "+cifra(ica.archivo)+" para septiembre de 2025. En el cuadro del año siguiente figura "+cifra(ica.api)+", igual que en la API.","vigCifra"));
   if(ica.metodo==="trimestre"){
    b.append(el("p","El acumulado hasta septiembre de 2025 menos el de junio reproduce el tercer trimestre de la API. Se usaron dos ediciones del INDEC y se comprobó la suma de los tres meses.","vigCifra"));
    b.append(el("p",cifra(ica.septiembre)+" − "+cifra(ica.junio)+" = "+cifra(ica.api),"vigCifra"));
    ref("Acumulado a junio","cuadros_20_07_26.xls");
   }
   if(ica.metodo==="anual"){
    b.append(el("p","Cada total de 2025 se reconstruyó con los doce meses del mismo canal. La diferencia entre archivo y API se explica por septiembre."));
    b.append(el("p",Math.abs(ica.octubre[1]-ica.octubre[0])>1e-6?
       "El CSV incorpora además la revisión de octubre. El INDEC pasó de "+cifra(ica.octubre[0])+" a "+cifra(ica.octubre[1])+".":"Para octubre no hay una segunda diferencia.","vigCifra"));
    ref("Octubre de 2025","cuadros_19_11_25.xls");ref("Octubre revisado","cuadros_19_11_26.xls");
   }
   if(ica.metodo!=="trimestre")ref("Septiembre de 2025","cuadros_20_10_25.xls");
   ref("Septiembre revisado","cuadros_19_10_26.xls");
   b.append(el("p","Filas del INDEC · "+ica.filas.join(" y ")+". La coincidencia numérica se limita a este corte."));
  }
 }
 if(direct){
  const b=section("INDEC · "+direct.rubro+" · edición del 18/12/2026");
  b.append(el("p",number(direct.comparados)+" períodos de 2026 cotejados. "+(m.frecuencia==="R/P3M"?"El trimestre se calcula sumando tres meses completos.":"Se toman los valores mensuales del anexo.")));
  for(const x of direct.diferencias)b.append(el("p",periodo(x.fecha,m.frecuencia)+" · "+(x.origen==="archivo"?"Archivo":"Ampliación")+" "+cifra(x.valor)+" · INDEC "+cifra(x.oficial),"vigCifra"));
  if(api?.suspendida)b.append(el("p","Se suspendió la ampliación. El archivo original mantiene los valores de su publicación."));
  link(b,"Consultar el cuadro 3 del INDEC",direct.fuente);
 }
}
function montar({api,button,comparador,descargarJSON}){
 const $=suffix=>document.getElementById("vig"+suffix);
 const panel=$("Panel"),s=root.ECO_ESTADO?.vigencia;
 if(!panel||!s)return;
 const input=$("Texto"),filter=$("Filtro"),freq=$("Frecuencia"),origin=$("Origen");
 const list=$("Lista"),nav=$("Pag"),result=$("Estado"),csv=$("Csv"),json=$("Json");
 $("Corte").textContent=number(s.total)+" series · "+s.fecha;
 const values={alternativa:"Otra versión llega más lejos",nuevos:"Con ampliación por API",indec:"Control directo de INDEC",
  csv:"Contraste con CSV",fob:"Revisiones de exportaciones FOB",alertas_indec:"Diferencias con INDEC",suspendidas:"Ampliaciones suspendidas",
  ...Object.fromEntries(Object.entries(csvText).map(([k,label])=>["csv_"+k,"CSV · "+label])),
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
 const t=s.conciliacion;
 if(t&&$("Cruce")){
  $("Cruce").hidden=false;
  $("Balance").textContent="Se revisaron "+number(t.periodos)+" diferencias por fecha. En "+number(t.resultados.api||0)+" series el CSV coincide con la API en todos los períodos discutidos y en "+number(t.resultados.archivo||0)+" coincide con el archivo. "+(t.incidencias?number(t.incidencias)+" controles de CSV pendientes.":"");
  for(const [k,n] of [["fob",t.fob],["alertas_indec",t.alertas],["suspendidas",t.suspendidas],["csv_historia",t.resultados.historia]]){
   if(!n)continue;
   const jump=button(values[k]+" ("+number(n)+")",()=>{clear();filter.value=k;render(0);result.focus()});
   jump.dataset.opcion=k;$("Atajos").append(jump);
  }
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
 function draw(m,refs){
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
  cruce(detail,m,refs);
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
   const [r,report]=await Promise.all([api.buscarUniversal(opt.texto,{...opt,offset:page*size,limit:size}),api.armonizacion()]);
   if(ticket!==seq)return;
   result.textContent=r.total?number(r.total)+" series · página "+(page+1)+" de "+number(Math.ceil(r.total/size)):"Sin coincidencias. Probá quitar un filtro.";
   list.append(...r.items.map(m=>draw(m,report?.vigencia?.fuentes_ica)));csv.disabled=json.disabled=!r.total;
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
    descargarJSON({...info,lotes,fuentes_ica:report.vigencia.fuentes_ica,items:r.items},name+".json");return;
   }
   const rows=[["id","titulo","fuente","unidad","origen","frecuencia","inicio","ultimo_dato","observaciones","estado","otra_serie","ultimo_otra","fecha_control","ultimo_canal","contraste_api","nuevos","consulta_fallida","resultado_csv","ultimo_csv","fecha_csv","url_csv","sha256_csv","desglose_csv","periodo_fob","metodo_fob","valor_archivo","valor_api","valor_csv","diferencias_indec","ampliacion_suspendida","sha256_informe"]];
   for(const m of r.items){
    const v=m.vigencia;
    rows.push([m.id,m.titulo,m.fuente,m.unidad,m.origen,m.frecuencia,m.inicio,m.fin,m.n,v.estado,v.par?.id,v.par?.fin,
      v.oficial?.fecha||v.api?.fecha||v.consulta||(m.origen==="masiva"?s.consulta_masiva:""),v.oficial?.periodo_oficial||v.api?.hasta,
      v.api?.control,v.api?.nuevos,v.api?.sin_revalidar||v.api?.control==="sin_respuesta",
      v.csv?.resultado,v.csv?.ultimo,v.csv?.consulta,v.csv?.url,v.csv?.sha256,v.csv?.conteos&&JSON.stringify(v.csv.conteos),
      v.ica?.periodo,v.ica?.metodo,v.api?.ejemplo?.[1],v.api?.ejemplo?.[2],v.csv?.ejemplo?.[1],
      v.contraste_indec&&JSON.stringify(v.contraste_indec.diferencias),!!v.api?.suspendida,info.sha256]);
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
