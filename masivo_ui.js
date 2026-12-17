/* Catálogo ampliado integrado al Explorador, sin cargar datos masivos al inicio. */
(function(){
"use strict";
const A=window.APP, E=window.ECO, $=id=>document.getElementById(id),panel=$("masivoPanel");
if(!panel||!window.ECO_MASIVO)return;
const api=window.ECO_MASIVO.crear(), q=$("masivoQ"), status=$("masivoEstado"), results=$("masivoResultados"), pag=$("masivoPag"), ficha=$("masivoFicha");
let page=0,seq=0,selSeq=0,selected=null,limit=12,timer;
const model={y:null,x:[],fit:null};
const button=(label,fn)=>{const b=document.createElement("button");b.type="button";b.className="btn alt";b.textContent=label;b.addEventListener("click",fn);return b;};
const line=(parent,label,value)=>{const p=document.createElement("p");p.className="small";const b=document.createElement("b");b.textContent=label+": ";p.append(b,document.createTextNode(value??"No disponible"));parent.append(p);};
async function buscar(){const n=++seq;status.textContent="Consultando catálogo…";try{
 const r=await api.buscar(q.value,{offset:page*limit,limit});if(n!==seq)return;
 status.textContent=r.total.toLocaleString("es-AR")+" resultados · datos de fuente, validación estructural";results.replaceChildren();pag.replaceChildren();
 for(const m of r.items){const box=document.createElement("div");box.style.cssText="border-bottom:1px solid var(--line);padding:6px 0";
 const b=button(m.titulo||m.id,()=>detalle(m.id));b.style.cssText="text-align:left;white-space:normal;width:100%";box.append(b);line(box,"Datos",[m.unidad,m.frecuencia,m.fin].filter(Boolean).join(" · "));results.append(box);}
 const prev=button("Anterior",()=>{page--;buscar()});prev.disabled=page===0;
 const next=button("Siguiente",()=>{page++;buscar()});next.disabled=(page+1)*limit>=r.total;
 const p=document.createElement("span");p.textContent=" "+(page+1)+" / "+Math.max(1,Math.ceil(r.total/limit))+" ";pag.append(prev,p,next);
}catch(e){if(n===seq){status.textContent="Catálogo ampliado no disponible: "+e.message;results.replaceChildren();pag.replaceChildren();}}}
async function detalle(id){const n=++selSeq;ficha.replaceChildren();line(ficha,"Serie","Cargando…");try{const s=await api.serie(id);if(n!==selSeq)return;selected=s;ficha.replaceChildren();
 const h=document.createElement("h4");h.textContent=s.meta.titulo||id;ficha.append(h);
 line(ficha,"ID oficial",id);line(ficha,"Fuente",["datos.gob.ar",s.meta.fuente,s.meta.catalogo,s.meta.dataset].filter(Boolean).join(" · "));
 line(ficha,"Versión del catálogo",s.meta.vintage);line(ficha,"Unidad",s.meta.unidad);line(ficha,"Frecuencia",s.meta.frecuencia);line(ficha,"Cobertura",s.meta.inicio+" a "+s.meta.fin+" · "+s.meta.n+" observaciones");
 if(s.meta.descripcion)line(ficha,"Descripción",s.meta.descripcion);
 const csv=button("CSV histórico completo",()=>{const cell=x=>'"'+String(x??"").replaceAll('"','""')+'"';const m=s.meta;
 const body=[["serie_id","fecha","valor","unidad","frecuencia","fuente"],...s.observaciones.map(([d,v])=>[m.id,d,v,m.unidad,m.frecuencia,m.fuente||m.catalogo])].map(r=>r.map(cell).join(",")).join("\n");
 const u=URL.createObjectURL(new Blob([body],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=u;a.download="serie_"+m.id.replace(/[^a-z0-9_-]/gi,"_")+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});ficha.append(csv);if(window.ECO_NATIVO){ficha.append(button("Usar como Y en MCO nativo",()=>elegirModelo("y",s)),button("Añadir como X en MCO nativo",()=>elegirModelo("x",s)),button("Abrir MCO nativo",abrirModelo));}
 try{const z=window.ECO_MASIVO_PUENTE.preparar(s,A.SR.idx);line(ficha,"Ventana de análisis",z.excluidas+" observaciones fuera de la malla vigente (incluidas en CSV). Sin agregación implícita.");ficha.append(button("Agregar al análisis",()=>{try{const k=A.registrarMasiva(z);if(z.serie.f==="T")$("xpFq").value="T";if(!A.xpAgregar(k))line(ficha,"Análisis","La serie ya está seleccionada o se alcanzó el máximo de ocho.");else line(ficha,"Análisis","Serie incorporada al comparador.");}catch(e){line(ficha,"No se pudo agregar",e.message);}}));}catch(e){line(ficha,"Análisis",e.message);}
 const native=$("masivoNativo");if(native){native.hidden=false;$("masivoNativoTitulo").textContent=s.meta.titulo||id;$("masivoNativoTr").value="niv";$("masivoNativoInfo").textContent="Historia nativa completa, sin convertir frecuencia.";dibujarNativo();}
 const table=document.createElement("table");table.className="stack";const tbody=document.createElement("tbody");for(const [d,v] of s.observaciones.slice(-8).reverse()){const tr=document.createElement("tr");for(const val of [d,v==null?"Sin dato":String(v)]){const td=document.createElement("td");td.textContent=val;tr.append(td);}tbody.append(tr);}table.append(tbody);ficha.append(table);
}catch(e){if(n===selSeq){ficha.replaceChildren();line(ficha,"Error",e.message);}}}
panel.addEventListener("toggle",()=>{if(panel.open&&!results.childNodes.length)buscar();});
q.addEventListener("input",()=>{clearTimeout(timer);seq++;page=0;timer=setTimeout(buscar,180);});
function dibujarNativo(){
 if(!selected||!window.ECO_NATIVO)return;
 const note=$("masivoNativoInfo"),tr=$("masivoNativoTr").value;
 try{const data=window.ECO_NATIVO.malla(selected,tr),windowN=+$("masivoNativoRango").value,visible=windowN?data.slice(-windowN):data;
 const unit=["vp","vi"].includes(tr)?"%":tr==="b100"?"índice base 100":tr==="log"?"logaritmo":selected.meta.unidad;
 A.chart("masivoNativoCanvas",{type:"line",data:{labels:visible.map(z=>z[0]),datasets:[A.ds(unit,visible.map(z=>z[1]),0,{spanGaps:false,pointRadius:0})]},options:{scales:{x:{ticks:{maxTicksLimit:10}},y:{title:{display:true,text:unit}}}}});
 note.textContent=visible.length+" de "+data.length+" períodos de la fuente · "+selected.meta.frecuencia+" · "+unit+" · Las variaciones requieren el período calendario exacto; sin interpolación.";
 }catch(e){note.textContent=e.message;if(A.CH.masivoNativoCanvas){A.CH.masivoNativoCanvas.destroy();delete A.CH.masivoNativoCanvas;}}
}
$("masivoNativoTr")?.addEventListener("change",dibujarNativo);$("masivoNativoRango")?.addEventListener("change",dibujarNativo);
async function abrir(id){location.hash="#observatorio";document.querySelector('#obsSub [data-v="cat"]').click();panel.open=true;q.value=id;page=0;await buscar();await detalle(id);$("masivoNativo")?.scrollIntoView({block:"nearest"});}
// Se utiliza el mismo E.ols de Econometría; no se mantiene otro estimador.
const host=$("ecoTs"),card=document.createElement("div");card.className="card";card.style.gridColumn="1/-1";card.id="masivoMco";
card.innerHTML='<h3>MCO con frecuencia e historia nativas</h3><p class="note">Elegí Y y hasta seis X desde el catálogo ampliado. Se alinean por fecha y frecuencia; se excluyen faltantes, sin convertir datos diarios, mensuales o anuales entre sí.</p><div id="masivoMcoVariables"></div><div class="exbar"><label>Errores estándar<select id="masivoMcoSe"><option value="hac">HAC (Newey-West)</option><option value="hc1">Robustos HC1</option><option value="clasico">Clásicos</option></select></label><label>Desde<input type="date" id="masivoMcoDesde"></label><label>Hasta<input type="date" id="masivoMcoHasta"></label></div><div id="masivoMcoAcciones"></div><p id="masivoMcoEstado" role="status" class="note"></p><div id="masivoMcoSalida"></div>';
if(host)host.prepend(card);
const variables=$("masivoMcoVariables"),out=$("masivoMcoSalida"),msg=$("masivoMcoEstado");
function invalidar(){model.fit=null;if(out)out.replaceChildren();if(msg)msg.textContent="Estimación pendiente.";}
function pintarModelo(){if(!variables)return;variables.replaceChildren();const items=[...(model.y?[["Y",model.y]]:[]),...model.x.map((v,i)=>["X"+(i+1),v])];
 if(!items.length)line(variables,"Variables","Todavía no seleccionadas.");
 for(const [role,z] of items){const row=document.createElement("div");row.className="exbar";line(row,role,z.s.meta.titulo+" · "+z.s.meta.frecuencia);const sel=document.createElement("select");sel.setAttribute("aria-label","Transformación "+role);
 for(const [k,label] of [["niv","Nivel"],["vp","Variación % período anterior"],["vi","Variación % interanual"],["dif","Diferencia"],["log","Logaritmo"],["b100","Base 100"]])sel.add(new Option(label,k));
 sel.value=z.tr;sel.onchange=()=>{z.tr=sel.value;invalidar();};row.append(sel,button("Quitar "+role,()=>{if(role==="Y")model.y=null;else model.x=model.x.filter(x=>x!==z);invalidar();pintarModelo();}));variables.append(row);}
}
function elegirModelo(role,s){try{window.ECO_NATIVO.preparar(s);const z={s,tr:"niv"};
 if(role==="y"){if(model.x.some(v=>v.s.meta.id===s.meta.id))throw Error("La variable ya se usa como regresor");model.y=z;}
 else{if(model.y?.s.meta.id===s.meta.id||model.x.some(v=>v.s.meta.id===s.meta.id))throw Error("La variable ya está seleccionada");if(model.x.length>=6)throw Error("Máximo seis regresores");model.x.push(z);}
 invalidar();pintarModelo();line(ficha,"MCO nativo",role==="y"?"Dependiente seleccionada. Buscá al menos un regresor.":"Regresor añadido.");
 }catch(e){line(ficha,"MCO nativo",e.message);}}
function abrirModelo(){if(A.irEconometria)A.irEconometria("ts");else{location.hash="#econometria";document.querySelector('#ecoSub [data-v="ts"]')?.click();}card.scrollIntoView({block:"start"});}
function ejecutarModelo(){invalidar();try{if(!model.y||!model.x.length)throw Error("Seleccioná una dependiente y al menos un regresor desde el catálogo ampliado.");
 const vars=[model.y,...model.x],fit=window.ECO_NATIVO.estimar(E,vars.map(z=>z.s),vars.map(z=>z.tr),{se:$("masivoMcoSe").value,desde:$("masivoMcoDesde").value||null,hasta:$("masivoMcoHasta").value||null});
 model.fit=fit;const r=fit.resultado;msg.textContent=fit.fechas.length+" observaciones completas · "+fit.fechas[0]+" a "+fit.fechas.at(-1)+" · "+fit.frecuencia+" · "+fit.interpretacion;
 const table=document.createElement("table");table.className="stack";const th=document.createElement("thead"),hr=document.createElement("tr");
 for(const z of ["Variable","Coeficiente","Error estándar","t","p"]){const c=document.createElement("th");c.textContent=z;hr.append(c);}th.append(hr);table.append(th);const tb=document.createElement("tbody");
 r.b.forEach((v,i)=>{const row=document.createElement("tr"),name=i===0?"Constante":vars[i].s.meta.titulo;for(const z of [name,v,r.se[i],r.t[i],r.p[i]]){const c=document.createElement("td");c.textContent=typeof z==="number"?(Number.isFinite(z)?z.toLocaleString("es-AR",{maximumSignificantDigits:7}):"No disponible"):String(z??"No disponible");row.append(c);}tb.append(row);});table.append(tb);out.append(table);line(out,"R²",Number.isFinite(r.r2)?r.r2.toFixed(5):"No disponible");for(const warning of r.warn||[])line(out,"Advertencia",warning.replace("en meses, no en filas","en períodos de la frecuencia nativa, no en filas"));
 out.append(button("Exportar resultado JSON",()=>{const blob=new Blob([JSON.stringify(model.fit,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="mco_nativo.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}));
 }catch(e){msg.textContent=e.message;}}
if(host){$("masivoMcoAcciones").append(button("Estimar MCO nativo",ejecutarModelo),button("Elegir otras series",()=>{location.hash="#observatorio";document.querySelector('#obsSub [data-v="cat"]')?.click();panel.open=true;q.focus();}),button("Limpiar",()=>{model.y=null;model.x=[];invalidar();pintarModelo();}));for(const id of ["masivoMcoSe","masivoMcoDesde","masivoMcoHasta"])$(id).onchange=invalidar;pintarModelo();}
A.masivo={buscar,detalle,api,abrir,modelo:model,preparar:s=>window.ECO_MASIVO_PUENTE.preparar(s,A.SR.idx)};
})();
