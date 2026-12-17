/* Catálogo ampliado integrado al Explorador, sin cargar datos masivos al inicio. */
(function(){
"use strict";
const A=window.APP, E=window.ECO, $=id=>document.getElementById(id),panel=$("masivoPanel");
if(!panel||!window.ECO_MASIVO)return;
const api=window.ECO_MASIVO.crear(), q=$("masivoQ"), status=$("masivoEstado"), results=$("masivoResultados"), pag=$("masivoPag"), ficha=$("masivoFicha");
let page=0,seq=0,selSeq=0,selected=null,frequencySource=null,limit=12,timer;
const model={y:null,x:[],fit:null};
const button=(label,fn)=>{const b=document.createElement("button");b.type="button";b.className="btn alt";b.textContent=label;b.addEventListener("click",fn);return b;};
const line=(parent,label,value)=>{const p=document.createElement("p");p.className="small";const b=document.createElement("b");b.textContent=label+": ";p.append(b,document.createTextNode(value??"No disponible"));parent.append(p);};
async function buscar(){const n=++seq;status.textContent="Consultando catálogo…";try{
 const filtros={alerta:$("masivoAlerta")?.value,catalogo:$("masivoCat")?.value,frecuencia:$("masivoF")?.value,vigencia:$("masivoV")?.value,minObs:Math.max(0,+($("masivoMin")?.value||0)),maxFaltantes:$("masivoMax")?.value===""||!$("masivoMax")?null:+$("masivoMax").value,sinConstantes:!!$("masivoNC")?.checked,calendarioValido:!!$("masivoCV")?.checked};
 const r=await api.buscar(q.value,{offset:page*limit,limit,...filtros});if(n!==seq)return;
 status.textContent=r.total.toLocaleString("es-AR")+" resultados · datos de fuente, validación estructural";results.replaceChildren();pag.replaceChildren();
 for(const m of r.items){const box=document.createElement("div");box.style.cssText="border-bottom:1px solid var(--line);padding:6px 0";
 const b=button(m.titulo||m.id,()=>detalle(m.id));b.style.cssText="text-align:left;white-space:normal;width:100%";box.append(b);line(box,"Datos",[m.unidad,m.frecuencia,m.fin].filter(Boolean).join(" · "));if(m.calidad)line(box,"Perfil",m.n+" obs. · "+m.calidad.vigencia+" · "+(m.calidad.faltantes_pct==null?"faltantes no evaluables":m.calidad.faltantes_pct+"% faltantes"));results.append(box);}
 const prev=button("Anterior",()=>{page--;buscar()});prev.disabled=page===0;
 const next=button("Siguiente",()=>{page++;buscar()});next.disabled=(page+1)*limit>=r.total;
 const p=document.createElement("span");p.textContent=" "+(page+1)+" / "+Math.max(1,Math.ceil(r.total/limit))+" ";pag.append(prev,p,next);
}catch(e){if(n===seq){status.textContent="Catálogo ampliado no disponible: "+e.message;results.replaceChildren();pag.replaceChildren();}}}
async function detalle(id){const n=++selSeq;ficha.replaceChildren();line(ficha,"Serie","Cargando…");try{const s=await api.serie(id);if(n!==selSeq)return;selected=s;frequencySource=s;ficha.replaceChildren();
 const h=document.createElement("h4");h.textContent=s.meta.titulo||id;ficha.append(h);
 line(ficha,"ID oficial",id);if(s.meta.dataset_titulo)line(ficha,"Conjunto de datos",s.meta.dataset_titulo);if(s.meta.distribucion_titulo)line(ficha,"Distribución",s.meta.distribucion_titulo);if(s.meta.responsable)line(ficha,"Responsable",s.meta.responsable);line(ficha,"Fuente",["datos.gob.ar",s.meta.fuente,s.meta.catalogo,s.meta.dataset].filter(Boolean).join(" · "));
 const sourceLink=document.createElement("a");sourceLink.href="https://apis.datos.gob.ar/series/api/series/?ids="+encodeURIComponent(id)+"&metadata=full";sourceLink.target="_blank";sourceLink.rel="noopener noreferrer";sourceLink.textContent="Consultar serie en la API oficial";ficha.append(sourceLink);line(ficha,"Versión del catálogo",s.meta.vintage);line(ficha,"Unidad",s.meta.unidad);line(ficha,"Frecuencia",s.meta.frecuencia);line(ficha,"Cobertura",s.meta.inicio+" a "+s.meta.fin+" · "+s.meta.n+" observaciones");
 if(s.meta.descripcion)line(ficha,"Descripción",s.meta.descripcion);
 if(window.ECO_ESTADO?.armonizacion){
  const d=document.createElement("details");d.className="meto";const sum=document.createElement("summary");sum.textContent="Armonización con catálogo original";d.append(sum);
  const body=document.createElement("div");d.append(body);ficha.append(d);
  d.addEventListener("toggle",async()=>{if(!d.open||body.dataset.loaded)return;body.replaceChildren();try{
   const r=await api.armonizacion();if(!r){line(body,"Estado","Sin auditoría disponible");return;}
   const matches=r.detalle.filter(x=>x.id===id);if(!matches.length){line(body,"Estado","Sin correspondencia original registrada.");body.dataset.loaded="1";return;}
   for(const z of matches){line(body,"Correspondencia",z.nombre+" · "+z.estado.replaceAll("_"," "));line(body,"Escala",String(z.escala));if(z.estadisticas){const e=z.estadisticas;line(body,"Solapamiento",e.comunes+" períodos · "+e.coinciden+" coincidencias a precisión 1e-6");line(body,"Diferencia máxima relativa escalada",e.max_rel==null?"No evaluable":(100*e.max_rel).toPrecision(5)+"%");}}
   const z=r.canonicas[id];if(z){
    line(body,"Piloto canónico",z.meta.inicio+" a "+z.meta.fin+" · "+z.meta.n+" observaciones · "+z.meta.unidad);
    line(body,"Regla","Historia adicional de la fuente masiva; original preservado en su ventana; sin imputación. Piloto, no certificación metodológica.");if(z.meta.armonizacion?.nota)line(body,"Nota de política",z.meta.armonizacion.nota);
    body.append(button("Graficar serie armonizada",()=>{selected=z;frequencySource=z;$("masivoNativoTitulo").textContent=z.meta.titulo+" · piloto armonizado";dibujarNativo()}),button("Volver al gráfico de fuente",()=>{selected=s;frequencySource=s;$("masivoNativoTitulo").textContent=s.meta.titulo;dibujarNativo()}));
    if(window.ECO_NATIVO)body.append(button("Usar armonizada como Y",()=>elegirModelo("y",z)),button("Añadir armonizada como X",()=>elegirModelo("x",z)));
    body.append(button("CSV armonizado con procedencia",()=>{const src=new Map(z.procedencia),cell=x=>'"'+String(x??"").replaceAll('"','""')+'"';const rows=[["fecha","valor","unidad","fuente","vintage"],...z.observaciones.map(([d,v])=>[d,v,z.meta.unidad,src.get(d),z.meta.vintage])];const blob=new Blob([rows.map(row=>row.map(cell).join(",")).join("\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="armonizada_"+z.meta.clave_original+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}));
   }else line(body,"Empalme","No habilitado; se conservan ambas series.");
   body.dataset.loaded="1";
  }catch(e){line(body,"Error",e.message);}});
 }
 const c=s.meta.calidad;if(c){const d=document.createElement("details");d.className="meto";const sum=document.createElement("summary");sum.textContent="Perfil estadístico y alertas";d.append(sum);
 line(d,"Vigencia orientativa",c.vigencia+" · "+c.dias_desde_ultimo+" días desde último dato");
 line(d,"Cobertura",c.n+" observaciones · "+c.dias_historia+" días de historia");line(d,"Faltantes",c.faltantes_pct==null?"No evaluables con calendario hábil desconocido o desalineado":c.faltantes_pct+"%");
 line(d,"Nulos explícitos",String(c.nulos_explicitos));line(d,"Calendario",c.calendario_valido?"Alineación estructural válida":"No validado");if(c.patron_fechas)line(d,"Patrones mes-día de la fuente",c.patron_fechas.join(", "));
 line(d,"Saltos atípicos",c.saltos_atipicos==null?"Muestra insuficiente":c.saltos_atipicos+" de "+c.cambios_evaluados+" cambios consecutivos");
 line(d,"Coincidencias", [c.coincidencia_valores?c.coincidencia_valores.cantidad+" series con valores iguales":null,c.coincidencia_titulo?c.coincidencia_titulo.cantidad+" títulos iguales":null].filter(Boolean).join(" · ")||"Sin coincidencias según reglas actuales");
 for(const [tipo,label] of [["coincidencia_valores","Ver series con valores coincidentes"],["coincidencia_titulo","Ver series con títulos coincidentes"]])if(c[tipo]){
  const cont=document.createElement("div");let off=0;
  const mostrar=async()=>{try{const r=await api.coincidencias(id,tipo,off,12);cont.replaceChildren();line(cont,"Coincidencias",r.total+" otras series; no implican equivalencia metodológica.");for(const m of r.items){cont.append(button(m.titulo||m.id,()=>detalle(m.id)));line(cont,"Identidad",[m.id,m.dataset_titulo,m.unidad].filter(Boolean).join(" · "));}const prev=button("Anterior",()=>{off-=12;mostrar()});prev.disabled=off===0;const next=button("Siguiente",()=>{off+=12;mostrar()});next.disabled=off+12>=r.total;cont.append(prev,next);}catch(e){line(cont,"Error",e.message);}};
  d.append(button(label,()=>{off=0;mostrar()}),cont);
 }
 const cambios=document.createElement("div");d.append(button("Consultar revisiones de la última descarga",async()=>{cambios.replaceChildren();try{const r=await api.revisiones();if(!r){line(cambios,"Revisiones","Sin comparación entre descargas publicada.");return;}const z=r.detalle.find(x=>x.id===id);line(cambios,"Descarga anterior",r.anterior);if(r.series_nuevas.includes(id))line(cambios,"Estado","Serie nueva respecto de la descarga anterior.");else if(!z)line(cambios,"Estado","Sin cambios detectados en observaciones ni metadatos comparados.");else for(const [k,n] of Object.entries(z.cambios))line(cambios,k.replaceAll("_"," "),String(n));if(z?.metadatos?.length)line(cambios,"Campos modificados",z.metadatos.join(", "));}catch(e){line(cambios,"Error",e.message);}}),cambios);
 line(d,"Alertas",c.alertas.join(" · ")||"Sin alertas de este perfil");line(d,"Alcance","Indicadores exploratorios, no certificación económica ni prueba de duplicación semántica.");ficha.append(d);}
 if(window.ECO_NATIVO?.convertir){
  const d=document.createElement("details");d.className="meto";const h=document.createElement("summary");h.textContent="Cambiar periodicidad";d.append(h);
  line(d,"Alcance","Elegí una regla acorde al concepto económico. Los períodos incompletos quedan sin dato. Desagregación estimada, no observada. Diarias requieren calendario validado.");
  const controls=document.createElement("div");controls.className="exbar";
  const fq=document.createElement("select"),rule=document.createElement("select");fq.id="masivoConvertF";rule.id="masivoConvertRegla";fq.setAttribute("aria-label","Periodicidad deseada");rule.setAttribute("aria-label","Regla de conversión");
  for(const [k,label] of [["R/P1M","Mensual"],["R/P3M","Trimestral"],["R/P6M","Semestral"],["R/P1Y","Anual"]])fq.add(new Option(label,k));
  for(const [k,label] of [["","Elegí regla"],["suma","Suma (flujos)"],["media","Media simple (niveles)"],["cierre","Cierre (stocks)"],["compuesta_pct","Capitalización (% periódica)"],["reparto_uniforme","Reparto uniforme (flujo estimado)"],["nivel_constante","Nivel constante (estimado)"]])rule.add(new Option(label,k));
  fq.value=s.meta.frecuencia;controls.append(fq,rule);d.append(controls);
  const result=document.createElement("div");result.id="masivoConvertEstado";d.append(result);
  const view=()=>{const z=window.ECO_NATIVO.convertir(frequencySource,fq.value,rule.value);if(z===frequencySource)throw Error("Elegí una frecuencia distinta de la fuente");return z;};
  const run=fn=>{result.replaceChildren();try{const z=view();line(result,"Representación",z.meta.conversion.naturaleza+" · "+z.meta.n+" períodos con dato · "+z.meta.conversion.regla);line(result,"Origen",z.meta.conversion.observaciones_origen+" observaciones disponibles; no cambia la identidad.");fn(z);}catch(e){line(result,"Error",e.message);}};
  d.append(button("Graficar periodicidad elegida",()=>run(z=>{selected=z;$("masivoNativoTitulo").textContent=z.meta.titulo+" · "+z.meta.conversion.naturaleza;dibujarNativo()})),
   button("Usar conversión como Y",()=>run(z=>elegirModelo("y",z))),button("Añadir conversión como X",()=>run(z=>elegirModelo("x",z))),
   button("CSV de periodicidad elegida",()=>run(z=>{const periods=new Map(z.periodos_origen),cell=x=>'"'+String(x??"").replaceAll('"','""')+'"';const rows=[["serie_id","fecha","valor","unidad","naturaleza","regla","periodos_origen","vintage"],...z.observaciones.map(([d,v])=>[z.meta.id,d,v,z.meta.unidad,z.meta.conversion.naturaleza,z.meta.conversion.regla,periods.get(d).join(";"),z.meta.vintage])];const blob=new Blob([rows.map(r=>r.map(cell).join(",")).join("\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="periodicidad_"+z.meta.id.replace(/[^a-z0-9_-]/gi,"_")+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})),
   button("Restaurar frecuencia original",()=>{selected=frequencySource;$("masivoNativoTitulo").textContent=selected.meta.titulo;result.replaceChildren();dibujarNativo()}));ficha.append(d);
 }
 const csv=button("CSV histórico completo",()=>{const cell=x=>'"'+String(x??"").replaceAll('"','""')+'"';const m=s.meta;
 const body=[["serie_id","fecha","valor","unidad","frecuencia","fuente"],...s.observaciones.map(([d,v])=>[m.id,d,v,m.unidad,m.frecuencia,m.fuente||m.catalogo])].map(r=>r.map(cell).join(",")).join("\n");
 const u=URL.createObjectURL(new Blob([body],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=u;a.download="serie_"+m.id.replace(/[^a-z0-9_-]/gi,"_")+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});ficha.append(csv);if(window.ECO_NATIVO){ficha.append(button("Usar como Y en MCO nativo",()=>elegirModelo("y",s)),button("Añadir como X en MCO nativo",()=>elegirModelo("x",s)),button("Abrir MCO nativo",abrirModelo));}
 try{const z=window.ECO_MASIVO_PUENTE.preparar(s,A.SR.idx);line(ficha,"Ventana de análisis",z.excluidas+" observaciones fuera de la malla vigente (incluidas en CSV). Sin agregación implícita.");ficha.append(button("Agregar al análisis",()=>{try{const k=A.registrarMasiva(z);if(z.serie.f==="T")$("xpFq").value="T";if(!A.xpAgregar(k))line(ficha,"Análisis","La serie ya está seleccionada o se alcanzó el máximo de ocho.");else line(ficha,"Análisis","Serie incorporada al comparador.");}catch(e){line(ficha,"No se pudo agregar",e.message);}}));}catch(e){line(ficha,"Análisis",e.message);}
 const native=$("masivoNativo");if(native){native.hidden=false;$("masivoNativoTitulo").textContent=s.meta.titulo||id;$("masivoNativoTr").value="niv";$("masivoNativoInfo").textContent="Historia nativa completa, sin convertir frecuencia.";dibujarNativo();}
 const table=document.createElement("table");table.className="stack";const tbody=document.createElement("tbody");for(const [d,v] of s.observaciones.slice(-8).reverse()){const tr=document.createElement("tr");for(const val of [d,v==null?"Sin dato":String(v)]){const td=document.createElement("td");td.textContent=val;tr.append(td);}tbody.append(tr);}table.append(tbody);ficha.append(table);
}catch(e){if(n===selSeq){ficha.replaceChildren();line(ficha,"Error",e.message);}}}
if(window.ECO_ESTADO?.armonizacion){const audit=document.createElement("div");const summary=button("Auditoría de compatibilidad de catálogos",async()=>{audit.replaceChildren();try{const r=await api.armonizacion();line(audit,"Correspondencias",r.alias_registrados+" de "+r.universo_original+" claves originales");for(const [k,n] of Object.entries(r.conteos))line(audit,k.replaceAll("_"," "),String(n));line(audit,"Alcance",r.nota);const a=document.createElement("a");a.href="armonizacion.json?v="+window.ECO_ESTADO.armonizacion.sha256.slice(0,20);a.download="auditoria_armonizacion.json";a.textContent="Descargar auditoría completa";audit.append(a);}catch(e){line(audit,"Error",e.message);}});status.before(summary,audit);}
panel.addEventListener("toggle",()=>{if(panel.open&&!results.childNodes.length)buscar();});
let resumenCargado=false;
$("masivoFiltros")?.addEventListener("toggle",async()=>{if(resumenCargado||!$("masivoFiltros").open)return;try{const v=await api.calidad();$("masivoResumen").textContent=v.auditadas.toLocaleString("es-AR")+" series auditadas al "+v.fecha+" · "+(v.vigencia.reciente||0).toLocaleString("es-AR")+" recientes · "+(v.vigencia.historica||0).toLocaleString("es-AR")+" históricas";const cat=$("masivoCat");if(cat&&v.catalogos){for(const [k,z] of Object.entries(v.catalogos).sort())cat.add(new Option(k+" ("+z.total.toLocaleString("es-AR")+")",k));}resumenCargado=true;}catch(e){$("masivoResumen").textContent="Perfil agregado no disponible: "+e.message;}});
const filterIds=["masivoAlerta","masivoCat","masivoF","masivoV","masivoMin","masivoMax","masivoNC","masivoCV"];
for(const id of filterIds)$(id)?.addEventListener("change",()=>{page=0;buscar();});
function resetFiltros(){for(const id of filterIds){const el=$(id);if(!el)continue;if(el.type==="checkbox")el.checked=false;else el.value=id==="masivoMin"?"0":"";}page=0;}
$("masivoReset")?.addEventListener("click",()=>{resetFiltros();buscar();});
$("masivoPreset")?.addEventListener("click",()=>{resetFiltros();$("masivoF").value="R/P1M";$("masivoV").value="reciente";$("masivoMin").value="120";$("masivoMax").value="5";$("masivoNC").checked=true;$("masivoCV").checked=true;buscar();});
q.addEventListener("input",()=>{clearTimeout(timer);seq++;page=0;timer=setTimeout(buscar,180);});
function dibujarNativo(){
 if(!selected||!window.ECO_NATIVO)return;
 const note=$("masivoNativoInfo"),tr=$("masivoNativoTr").value;
 try{const data=window.ECO_NATIVO.malla(selected,tr),windowN=+$("masivoNativoRango").value,visible=windowN?data.slice(-windowN):data;
 const unit=["vp","vi"].includes(tr)?"%":tr==="b100"?"índice base 100":tr==="log"?"logaritmo":selected.meta.unidad;
 A.chart("masivoNativoCanvas",{type:"line",data:{labels:visible.map(z=>z[0]),datasets:[A.ds(unit,visible.map(z=>z[1]),0,{spanGaps:false,pointRadius:0})]},options:{scales:{x:{ticks:{maxTicksLimit:10}},y:{title:{display:true,text:unit}}}}});
 note.textContent=visible.length+" de "+data.length+" períodos · "+selected.meta.frecuencia+" · "+unit+" · "+(selected.meta.conversion?selected.meta.conversion.naturaleza+" ("+selected.meta.conversion.regla+"); origen "+selected.meta.conversion.desde+". ":"Datos en frecuencia de origen. ")+"Las variaciones requieren el período calendario exacto." ;
 }catch(e){note.textContent=e.message;if(A.CH.masivoNativoCanvas){A.CH.masivoNativoCanvas.destroy();delete A.CH.masivoNativoCanvas;}}
}
$("masivoNativoTr")?.addEventListener("change",dibujarNativo);$("masivoNativoRango")?.addEventListener("change",dibujarNativo);
async function abrir(id){location.hash="#observatorio";document.querySelector('#obsSub [data-v="cat"]').click();panel.open=true;resetFiltros();q.value=id;page=0;await buscar();await detalle(id);$("masivoNativo")?.scrollIntoView({block:"nearest"});}
// Se utiliza el mismo E.ols de Econometría; no se mantiene otro estimador.
const host=$("ecoTs"),card=document.createElement("div");card.className="card";card.style.gridColumn="1/-1";card.id="masivoMco";
card.innerHTML='<h3>Econometría con frecuencia e historia nativas</h3><label>Estimador<select id="masivoMetodo"><option value="mco">MCO</option><option value="iv">Variables instrumentales (2SLS)</option></select></label><p id="masivoIvNota" hidden class="note">Asigná a cada X un rol: exógena, endógena o instrumento excluido. 2SLS usa HC1; la identificación causal requiere instrumentos válidos.</p><p class="note">Elegí Y y hasta seis X desde el catálogo ampliado. Se alinean por fecha y frecuencia; las conversiones se eligen explícitamente en la ficha de cada serie.</p><details class="meto" id="masivoOriginalPicker"><summary>Agregar indicadores del catálogo original</summary><label>Buscar indicador<input id="masivoOriginalQ" type="search" placeholder="IPC, reservas, riesgo país, PIB…"></label><div id="masivoOriginalResultados"></div><p class="note" id="masivoOriginalEstado" role="status"></p></details><details class="meto" id="masivoUniversalPicker"><summary>Buscar en todos los catálogos</summary><div class="exbar"><label>Buscar indicador<input id="masivoUniversalQ" type="search" placeholder="Nombre, identificador o fuente"></label><label>Frecuencia<select id="masivoUniversalF"><option value="">Todas</option><option value="R/P1D">Diaria</option><option value="R/P1M">Mensual</option><option value="R/P3M">Trimestral</option><option value="R/P6M">Semestral</option><option value="R/P1Y">Anual</option></select></label></div><p class="note" id="masivoUniversalEstado" role="status"></p><div id="masivoUniversalResultados"></div><div id="masivoUniversalPag"></div></details><div id="masivoMcoVariables"></div><div class="exbar"><label>Errores estándar<select id="masivoMcoSe"><option value="hac">HAC (Newey-West)</option><option value="hc1">Robustos HC1</option><option value="clasico">Clásicos</option></select></label><label>Desde<input type="date" id="masivoMcoDesde"></label><label>Hasta<input type="date" id="masivoMcoHasta"></label></div><div id="masivoMcoRiesgo" class="msg warn" hidden><strong>Advertencia metodológica: datos desagregados estimados</strong><p>El aumento de frecuencia no crea observaciones independientes. Puede generar autocorrelación artificial, relaciones mecánicas e inferencia inválida; HC1 y HAC no garantizan corregirlo.</p><div id="masivoMcoRiesgoDetalle"></div><label class="chkl"><input type="checkbox" id="masivoMcoExploratorio">Comprendo las limitaciones y deseo estimar de todos modos.</label><label class="chkl"><input type="checkbox" id="masivoMcoInferencia" disabled>Mostrar también inferencia convencional condicional (errores estándar, t y p; validez no garantizada).</label></div><div id="masivoMcoAcciones"></div><p id="masivoMcoEstado" role="status" class="note"></p><div id="masivoMcoSalida"></div>';
if(host)host.prepend(card);
const variables=$("masivoMcoVariables"),out=$("masivoMcoSalida"),msg=$("masivoMcoEstado");
function invalidar(){model.fit=null;if(out)out.replaceChildren();if(msg)msg.textContent="Estimación pendiente.";}
function actualizarRiesgo(reset=true){
 const panel=$("masivoMcoRiesgo"),acepta=$("masivoMcoExploratorio"),inf=$("masivoMcoInferencia"),detail=$("masivoMcoRiesgoDetalle");if(!panel)return;
 const items=[...(model.y?[["Y",model.y]]:[]),...model.x.map((v,i)=>["X"+(i+1),v])].filter(([,z])=>z.s.meta.conversion?.naturaleza==="estimado");
 panel.hidden=items.length===0;detail.replaceChildren();
 for(const [rol,z] of items){const c=z.s.meta.conversion;line(detail,rol,z.s.meta.titulo+" · "+c.desde+" → "+c.hasta+" · "+c.regla+" · "+c.observaciones_origen+" observaciones de origen disponibles");}
 if(reset||!items.length){acepta.checked=false;inf.checked=false;}
 inf.disabled=!acepta.checked;if(inf.disabled)inf.checked=false;
}
function cambiarEspecificacion(){invalidar();actualizarRiesgo(true);}
function pintarModelo(){if(!variables)return;variables.replaceChildren();const items=[...(model.y?[["Y",model.y]]:[]),...model.x.map((v,i)=>["X"+(i+1),v])];
 if(!items.length)line(variables,"Variables","Todavía no seleccionadas.");
 for(const [role,z] of items){const row=document.createElement("div");row.className="exbar";line(row,role,z.s.meta.titulo+" · "+z.s.meta.frecuencia+(z.s.meta.conversion?" · "+z.s.meta.conversion.naturaleza+" · "+z.s.meta.conversion.regla:""));const sel=document.createElement("select");sel.setAttribute("aria-label","Transformación "+role);
 for(const [k,label] of [["niv","Nivel"],["vp","Variación % período anterior"],["vi","Variación % interanual"],["dif","Diferencia"],["log","Logaritmo"],["b100","Base 100"]])sel.add(new Option(label,k));
 sel.value=z.tr;sel.onchange=()=>{z.tr=sel.value;cambiarEspecificacion();};row.append(sel);if(role!=="Y"&&$("masivoMetodo").value==="iv"){const iv=document.createElement("select");iv.setAttribute("aria-label","Rol IV "+role);for(const [v,l] of [["ex","Exógena"],["en","Endógena"],["z","Instrumento excluido"]])iv.add(new Option(l,v));iv.value=z.iv||"ex";iv.onchange=()=>{z.iv=iv.value;cambiarEspecificacion()};row.append(iv);}
 const origin=z.origen||z.s;if(!origin.meta.conversion&&origin.meta.frecuencia!=="R/P1D"){
  const fq=document.createElement("select"),rule=document.createElement("select");fq.setAttribute("aria-label","Periodicidad "+role);rule.setAttribute("aria-label","Regla temporal "+role);
  for(const [k,label] of [["R/P1M","Mensual"],["R/P3M","Trimestral"],["R/P6M","Semestral"],["R/P1Y","Anual"]])fq.add(new Option(label,k));fq.value=z.s.meta.frecuencia;
  for(const [k,label] of [["","Elegí regla"],["suma","Suma"],["media","Media"],["cierre","Cierre"],["compuesta_pct","Capitalización %"],["reparto_uniforme","Reparto estimado"],["nivel_constante","Nivel constante estimado"]])rule.add(new Option(label,k));rule.value=z.s.meta.conversion?.regla||"";
  const aux=document.createElement("input");aux.type="search";aux.placeholder="Nombre o ID del indicador auxiliar";aux.setAttribute("aria-label","Indicador auxiliar "+role);
  const auxResults=document.createElement("div"),auxStatus=document.createElement("p");auxResults.setAttribute("aria-label","Resultados auxiliar "+role);auxStatus.setAttribute("role","status");auxStatus.className="small";
  let auxChoice=null,auxSeq=0,auxTimer,chosen=[];
  const chosenHost=document.createElement('div');chosenHost.setAttribute('aria-label','Auxiliares Chow-Lin '+role);
  const renderChosen=()=>{chosenHost.replaceChildren();for(const m of chosen){const p=document.createElement('div');line(p,'Auxiliar',m.titulo+' · '+m.id);p.append(button('Quitar auxiliar '+m.id,()=>{chosen=chosen.filter(a=>a.id!==m.id);renderChosen()}));chosenHost.append(p);}};
  const eligible=()=>{const step={"R/P1M":1,"R/P3M":3,"R/P1Y":12};return !!step[origin.meta.frecuencia]&&!!step[fq.value]&&step[origin.meta.frecuencia]>step[fq.value]};
  async function searchAux(){const seq=++auxSeq,query=aux.value.trim(),dest=fq.value;auxResults.replaceChildren();if(!eligible()||!query){auxStatus.textContent="Elegí una frecuencia superior en detalle y buscá un indicador.";return;}
   auxStatus.textContent="Buscando…";try{const r=await api.buscarUniversal(query,{frecuencia:dest,limit:15});if(seq!==auxSeq||!row.isConnected)return;
    auxStatus.textContent=r.total+" coincidencias · se muestran hasta 15; verificá pertinencia y cobertura.";
    for(const m of r.items){if(m.id===origin.meta.id)continue;const choice=button(m.titulo+" · "+m.id,()=>{if(method.value==="chow_lin"){if(chosen.some(a=>a.id===m.id)||chosen.length>=5){auxStatus.textContent="Auxiliar repetido o máximo de cinco.";return;}chosen.push(m);renderChosen();auxChoice=null;aux.value="";}else{auxChoice=m;aux.value=m.titulo;}auxSeq++;auxResults.replaceChildren();auxStatus.textContent="Seleccionado: "+m.id+" · "+m.frecuencia+" · "+(m.unidad||"");});auxResults.append(choice);line(auxResults,"Fuente y cobertura",[m.origen,m.inicio,m.fin].filter(Boolean).join(" · "));}
   }catch(e){if(seq===auxSeq)auxStatus.textContent=e.message;}
  }
  aux.addEventListener("input",()=>{auxChoice=null;auxSeq++;auxResults.replaceChildren();clearTimeout(auxTimer);auxTimer=setTimeout(searchAux,180);});
  fq.addEventListener("change",()=>{chosen=[];renderChosen();auxChoice=null;aux.value="";auxSeq++;clearTimeout(auxTimer);auxResults.replaceChildren();auxStatus.textContent="Seleccioná un auxiliar de la nueva frecuencia.";});
  aux.addEventListener("keydown",e=>{if(e.key==="ArrowDown"&&auxResults.querySelector("button")){e.preventDefault();auxResults.querySelector("button").focus();}});
  const method=document.createElement("select");method.setAttribute("aria-label","Método Denton "+role);for(const [v,l] of [["cholette","Denton-Cholette"],["denton","Denton"],["chow_lin","Chow-Lin (GLS AR1)"]])method.add(new Option(l,v));
  const mode=document.createElement("select");mode.setAttribute("aria-label","Variante Denton "+role);for(const [v,l] of [["additive","Aditivo"],["proportional","Proporcional"]])mode.add(new Option(l,v));
  const agg=document.createElement("select");agg.setAttribute("aria-label","Restricción Denton "+role);for(const [v,l] of [["","Elegí restricción"],["sum","Suma"],["mean","Media"],["first","Inicio"],["last","Cierre"]])agg.add(new Option(l,v));
  const details=document.createElement("details"),summary=document.createElement("summary");summary.textContent="Desagregar con indicador auxiliar (estimado)";const rho=document.createElement("input");rho.type="number";rho.step="any";rho.min="-0.989";rho.max="0.989";rho.placeholder="rho automático (vacío)";rho.setAttribute("aria-label","Rho Chow-Lin "+role);
  const neg=document.createElement("input");neg.type="checkbox";const negLabel=document.createElement("label");negLabel.append(neg,document.createTextNode(" Permitir resultados negativos"));
  details.append(summary,aux,auxStatus,auxResults,chosenHost,method,mode,rho,agg,negLabel);
  const syncMethod=()=>{const chow=method.value==="chow_lin";mode.hidden=chow;rho.hidden=!chow;chosenHost.hidden=!chow;auxChoice=null;chosen=[];renderChosen();aux.value="";auxSeq++;auxResults.replaceChildren();auxStatus.textContent=chow?"Seleccioná de uno a cinco indicadores distintos.":"Seleccioná un indicador auxiliar.";};method.addEventListener("change",syncMethod);rho.hidden=true;chosenHost.hidden=true;
  const apply=button("Aplicar Denton "+role,async()=>{apply.disabled=true;try{const chow=method.value==="chow_lin",ids=chow?chosen.map(m=>m.id):[auxChoice?.id];if(!eligible()||!ids.length||ids.some(id=>!id)||!agg.value)throw Error("Elegí frecuencia, auxiliares y restricción");
   const dest=fq.value,options={method:method.value,mode:mode.value,aggregation:agg.value,rho:chow&&rho.value!==""?Number(rho.value):null,allowNegative:neg.checked};
   if(chow&&options.rho!==null&&(!Number.isFinite(options.rho)||Math.abs(options.rho)>.989))throw Error("rho fuera del intervalo permitido");
   const indicators=await Promise.all(ids.map(id=>api.serieUniversal(id)));
   if(![model.y,...model.x].includes(z)||!row.isConnected||fq.value!==dest||method.value!==options.method||mode.value!==options.mode||agg.value!==options.aggregation||neg.checked!==options.allowNegative||JSON.stringify(chow?chosen.map(m=>m.id):[auxChoice?.id])!==JSON.stringify(ids)||(chow&&(rho.value===""?null:Number(rho.value))!==options.rho))return;
   z.s=window.ECO_NATIVO.desagregar(origin,dest,chow?indicators:indicators[0],options);invalidar();pintarModelo();
  }catch(e){msg.textContent=e.message}finally{apply.disabled=false}});
  method.addEventListener("change",()=>{apply.textContent=(method.value==="chow_lin"?"Aplicar Chow-Lin ":"Aplicar Denton ")+role;});
  if(z.s.meta.conversion?.ajuste){const fit=z.s.meta.conversion.ajuste;line(row,"Chow-Lin","rho="+fit.rho.toFixed(5)+" · "+fit.modo_rho+(fit.limite_rho?" · cercano al límite":""));line(row,"Coeficientes GLS",fit.beta.map((v,i)=>(i?"X"+i:"Constante")+"="+v.toPrecision(6)).join(" · "));line(row,"Auxiliares",z.s.meta.conversion.indicadores.map(x=>x.id).join(" · "));}
  details.append(apply);row.append(details);
  row.append(fq,rule,button("Aplicar frecuencia "+role,()=>{try{z.s=window.ECO_NATIVO.convertir(origin,fq.value,rule.value);invalidar();pintarModelo()}catch(e){msg.textContent=e.message}}));
 }
 row.append(button("Quitar "+role,()=>{if(role==="Y")model.y=null;else model.x=model.x.filter(x=>x!==z);invalidar();pintarModelo();}));variables.append(row);}
 actualizarRiesgo(true);
}
async function originalNativo(k,usarCanonica=true){
 const raw=window.ECO_DATA?.[k],c=window.ECO_CAT?.series?.[k],m=window.ECO_META?.series?.[k];
 if(usarCanonica&&window.ECO_ESTADO?.armonizacion){const r=await api.armonizacion(),match=r?.detalle.find(z=>z.clave===k&&z.estado==="piloto_habilitado");if(match&&r.canonicas[match.id])return r.canonicas[match.id];}
 return window.ECO_NATIVO.desdeOriginal(k,raw,c,m,window.ECO_MANIF?.id);
}
function pintarOriginal(){
 const host=$("masivoOriginalResultados"),query=$("masivoOriginalQ");if(!host||!query)return;host.replaceChildren();const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();const terms=norm(query.value).trim().split(/\s+/).filter(Boolean);
 const items=Object.entries(window.ECO_CAT?.series||{}).filter(([k,c])=>window.ECO_DATA?.[k]?.v?.some(Number.isFinite)&&["M","T"].includes(c.f)&&terms.every(t=>norm([k,c.nombre,c.unidad,c.categoria,c.id,(c.etiquetas||[]).join(" ")].join(" ")).includes(t)));
 line(host,"Resultados",items.length+" indicadores; se muestran hasta 15. Las correspondencias piloto usan historia armonizada si está disponible.");
 for(const [k,c] of items.slice(0,15)){const row=document.createElement("div");row.className="exbar";line(row,c.nombre,k+" · "+c.f+" · "+c.unidad);for(const role of ["y","x"]){row.append(button(role==="y"?"Usar como Y":"Añadir como X",async()=>{const status=$("masivoOriginalEstado");try{const s=await originalNativo(k);elegirModelo(role,s,status); }catch(e){status.textContent=e.message;}}));}host.append(row);}
}
function elegirModelo(role,s,feedback=ficha){try{window.ECO_NATIVO.preparar(s);const z={s,origen:s,tr:"niv"};
 if(role==="y"){if(model.x.some(v=>v.s.meta.id===s.meta.id))throw Error("La variable ya se usa como regresor");model.y=z;}
 else{if(model.y?.s.meta.id===s.meta.id||model.x.some(v=>v.s.meta.id===s.meta.id))throw Error("La variable ya está seleccionada");if(model.x.length>=6)throw Error("Máximo seis regresores");model.x.push(z);}
 invalidar();pintarModelo();line(feedback,"MCO nativo",role==="y"?"Dependiente seleccionada. Buscá al menos un regresor.":"Regresor añadido.");
 }catch(e){line(feedback,"MCO nativo",e.message);}}
function abrirModelo(){if(A.irEconometria)A.irEconometria("ts");else{location.hash="#econometria";document.querySelector('#ecoSub [data-v="ts"]')?.click();}card.scrollIntoView({block:"start"});}
function ejecutarModelo(){invalidar();try{if(!model.y||!model.x.length)throw Error("Seleccioná una dependiente y al menos un regresor desde el catálogo ampliado.");
 const iv=$("masivoMetodo").value==="iv",spec=z=>({serie:z.s,transformacion:z.tr}),ex=model.x.filter(z=>(z.iv||"ex")==="ex"),en=model.x.filter(z=>z.iv==="en"),ins=model.x.filter(z=>z.iv==="z"),vars=iv?[model.y,...ex,...en]:[model.y,...model.x],op={se:$("masivoMcoSe").value,desde:$("masivoMcoDesde").value||null,hasta:$("masivoMcoHasta").value||null,exploratorio:$("masivoMcoExploratorio").checked,inferenciaConvencional:$("masivoMcoInferencia").checked},fit=iv?window.ECO_NATIVO.estimarIV(E,{y:spec(model.y),exogenas:ex.map(spec),endogenas:en.map(spec),instrumentos:ins.map(spec)},op):window.ECO_NATIVO.estimar(E,vars.map(z=>z.s),vars.map(z=>z.tr),op);
 model.fit=fit;const r=fit.resultado;msg.textContent=fit.fechas.length+" observaciones completas · "+fit.fechas[0]+" a "+fit.fechas.at(-1)+" · "+fit.frecuencia+" · "+fit.interpretacion;
 if(fit.riesgo_metodologico){const w=document.createElement("div");w.className="msg warn";w.setAttribute("role","note");line(w,"Advertencia metodológica",fit.riesgo_metodologico.advertencia);line(w,"Inferencia",fit.riesgo_metodologico.inferencia==="omitida"?"Omitida":"Convencional condicional; validez no establecida");line(w,"Tamaño de muestra",fit.fechas.length+" filas de ajuste; no equivale al número de observaciones independientes.");for(const z of fit.riesgo_metodologico.variables)line(w,z.rol,z.titulo+" · "+z.frecuencia_origen+" → "+z.frecuencia_ajuste+" · "+z.observaciones_origen_disponibles+" datos de origen disponibles");out.append(w);}
 const table=document.createElement("table");table.className="stack";const th=document.createElement("thead"),hr=document.createElement("tr");
 for(const z of (fit.riesgo_metodologico?.inferencia==="convencional_condicional_no_validada"?["Variable","Coeficiente","Error estándar condicional","t condicional","p condicional"]:["Variable","Coeficiente","Error estándar","t","p"])){const c=document.createElement("th");c.textContent=z;hr.append(c);}th.append(hr);table.append(th);const tb=document.createElement("tbody");
 r.b.forEach((v,i)=>{const row=document.createElement("tr"),name=i===0?"Constante":vars[i].s.meta.titulo;for(const z of [name,v,r.se?.[i],r.t?.[i],r.p?.[i]]){const c=document.createElement("td");c.textContent=typeof z==="number"?(Number.isFinite(z)?z.toLocaleString("es-AR",{maximumSignificantDigits:7}):"No disponible"):String(z??"No disponible");row.append(c);}tb.append(row);});table.append(tb);out.append(table);line(out,"R²",Number.isFinite(r.r2)?r.r2.toFixed(5):"No disponible");for(const warning of r.warn||[])line(out,"Advertencia",warning.replace("en meses, no en filas","en períodos de la frecuencia nativa, no en filas"));
 out.append(button("Exportar resultado JSON",()=>{const blob=new Blob([JSON.stringify(model.fit,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(iv?"2sls":"mco")+"_nativo.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}));
 }catch(e){msg.textContent=e.message;}}
if(host){const ejecutar=button("Estimar MCO nativo",ejecutarModelo);$("masivoMetodo").onchange=()=>{const iv=$("masivoMetodo").value==="iv";ejecutar.textContent=iv?"Estimar 2SLS nativo":"Estimar MCO nativo";$("masivoIvNota").hidden=!iv;$("masivoMcoSe").disabled=iv;invalidar();pintarModelo();};$("masivoMcoAcciones").append(ejecutar,button("Elegir otras series",()=>{location.hash="#observatorio";document.querySelector('#obsSub [data-v="cat"]')?.click();panel.open=true;q.focus();}),button("Limpiar",()=>{model.y=null;model.x=[];invalidar();pintarModelo();}));for(const id of ["masivoMcoSe","masivoMcoDesde","masivoMcoHasta"])$(id).onchange=cambiarEspecificacion;$("masivoMcoExploratorio").onchange=()=>{invalidar();actualizarRiesgo(false)};$("masivoMcoInferencia").onchange=invalidar;pintarModelo();}
let universalSeq=0,universalPage=0,universalTimer;
async function pintarUniversal(reset=false){if(reset)universalPage=0;const seq=++universalSeq,host=$("masivoUniversalResultados"),state=$("masivoUniversalEstado"),pag=$("masivoUniversalPag");if(!host)return;state.textContent="Consultando universo integrado…";try{
 const r=await api.buscarUniversal($("masivoUniversalQ").value,{frecuencia:$("masivoUniversalF").value,offset:universalPage*15,limit:15});if(seq!==universalSeq)return;host.replaceChildren();pag.replaceChildren();state.textContent=r.total.toLocaleString("es-AR")+" resultados de "+r.universo.toLocaleString("es-AR")+" representaciones seleccionables; "+r.armonizadas+" empalmes habilitados. Las correspondencias no verificadas se mantienen separadas.";
 for(const m of r.items){const row=document.createElement("div");row.className="exbar";line(row,m.titulo,[m.origen,m.frecuencia,m.unidad,m.fin||m.clave_original].filter(Boolean).join(" · "));for(const role of ["y","x"])row.append(button(role==="y"?"Usar como Y":"Añadir como X",async()=>{try{const s=await api.serieUniversal(m.id);elegirModelo(role,s,state)}catch(e){state.textContent=e.message;}}));host.append(row);}
 const prev=button("Anterior",()=>{universalPage--;pintarUniversal()});prev.disabled=universalPage===0;const next=button("Siguiente",()=>{universalPage++;pintarUniversal()});next.disabled=(universalPage+1)*15>=r.total;pag.append(prev,document.createTextNode(" "+(universalPage+1)+" / "+Math.max(1,Math.ceil(r.total/15))+" "),next);
 }catch(e){if(seq===universalSeq){host.replaceChildren();pag.replaceChildren();state.textContent=e.message;}}}
$("masivoUniversalQ")?.addEventListener("input",()=>{clearTimeout(universalTimer);universalSeq++;universalTimer=setTimeout(()=>pintarUniversal(true),180)});
$("masivoUniversalF")?.addEventListener("change",()=>pintarUniversal(true));$("masivoUniversalPicker")?.addEventListener("toggle",()=>{if($("masivoUniversalPicker").open)pintarUniversal(true)});
$("masivoOriginalQ")?.addEventListener("input",pintarOriginal);$("masivoOriginalPicker")?.addEventListener("toggle",()=>{if($("masivoOriginalPicker").open)pintarOriginal()});
A.masivo={buscar,detalle,api,abrir,modelo:model,originalNativo,preparar:s=>window.ECO_MASIVO_PUENTE.preparar(s,A.SR.idx)};
})();
