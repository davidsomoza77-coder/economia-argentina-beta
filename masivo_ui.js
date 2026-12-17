/* Catálogo ampliado integrado al Explorador, sin cargar datos masivos al inicio. */
(function(){
"use strict";
const A=window.APP, E=window.ECO, $=id=>document.getElementById(id),panel=$("masivoPanel");
if(!panel||!window.ECO_MASIVO)return;
const api=window.ECO_MASIVO.crear(), q=$("masivoQ"), status=$("masivoEstado"), results=$("masivoResultados"), pag=$("masivoPag"), ficha=$("masivoFicha");
let page=0,seq=0,selSeq=0,selected=null,limit=12,timer;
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
 line(ficha,"Unidad",s.meta.unidad);line(ficha,"Frecuencia",s.meta.frecuencia);line(ficha,"Cobertura",s.meta.inicio+" a "+s.meta.fin+" · "+s.meta.n+" observaciones");
 if(s.meta.descripcion)line(ficha,"Descripción",s.meta.descripcion);
 const csv=button("CSV histórico completo",()=>{const cell=x=>'"'+String(x??"").replaceAll('"','""')+'"';const m=s.meta;
 const body=[["serie_id","fecha","valor","unidad","frecuencia","fuente"],...s.observaciones.map(([d,v])=>[m.id,d,v,m.unidad,m.frecuencia,m.fuente||m.catalogo])].map(r=>r.map(cell).join(",")).join("\n");
 const u=URL.createObjectURL(new Blob([body],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=u;a.download="serie_"+m.id.replace(/[^a-z0-9_-]/gi,"_")+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});ficha.append(csv);
 try{const z=window.ECO_MASIVO_PUENTE.preparar(s,A.SR.idx);line(ficha,"Ventana de análisis",z.excluidas+" observaciones fuera de la malla vigente (incluidas en CSV). Sin agregación implícita.");ficha.append(button("Agregar al análisis",()=>{try{const k=A.registrarMasiva(z);if(z.serie.f==="T")$("xpFq").value="T";if(!A.xpAgregar(k))line(ficha,"Análisis","La serie ya está seleccionada o se alcanzó el máximo de ocho.");else line(ficha,"Análisis","Serie incorporada al comparador.");}catch(e){line(ficha,"No se pudo agregar",e.message);}}));}catch(e){line(ficha,"Análisis",e.message);}
 const native=$("masivoNativo");if(native){native.hidden=false;$("masivoNativoTitulo").textContent=s.meta.titulo||id;$("masivoNativoTr").value="niv";$("masivoNativoInfo").textContent="Historia nativa completa, sin convertir frecuencia.";dibujarNativo();}
 const table=document.createElement("table");table.className="stack";const tbody=document.createElement("tbody");for(const [d,v] of s.observaciones.slice(-8).reverse()){const tr=document.createElement("tr");for(const val of [d,v==null?"Sin dato":String(v)]){const td=document.createElement("td");td.textContent=val;tr.append(td);}tbody.append(tr);}table.append(tbody);ficha.append(table);
}catch(e){if(n===selSeq){ficha.replaceChildren();line(ficha,"Error",e.message);}}}
panel.addEventListener("toggle",()=>{if(panel.open&&!results.childNodes.length)buscar();});
q.addEventListener("input",()=>{clearTimeout(timer);seq++;page=0;timer=setTimeout(buscar,180);});
function dibujarNativo(){
 if(!selected||!window.ECO_NATIVO)return;
 const note=$("masivoNativoInfo"),tr=$("masivoNativoTr").value;
 try{const data=window.ECO_NATIVO.transformar(selected,tr),windowN=+$("masivoNativoRango").value,visible=windowN?data.slice(-windowN):data;
 const unit=["vp","vi"].includes(tr)?"%":tr==="b100"?"índice base 100":tr==="log"?"logaritmo":selected.meta.unidad;
 A.chart("masivoNativoCanvas",{type:"line",data:{labels:visible.map(z=>z[0]),datasets:[A.ds(unit,visible.map(z=>z[1]),0,{spanGaps:false,pointRadius:0})]},options:{scales:{x:{ticks:{maxTicksLimit:10}},y:{title:{display:true,text:unit}}}}});
 note.textContent=visible.length+" de "+data.length+" períodos de la fuente · "+selected.meta.frecuencia+" · "+unit+" · Las variaciones requieren el período calendario exacto; sin interpolación.";
 }catch(e){note.textContent=e.message;if(A.CH.masivoNativoCanvas){A.CH.masivoNativoCanvas.destroy();delete A.CH.masivoNativoCanvas;}}
}
$("masivoNativoTr")?.addEventListener("change",dibujarNativo);$("masivoNativoRango")?.addEventListener("change",dibujarNativo);
async function abrir(id){location.hash="#observatorio";document.querySelector('#obsSub [data-v="cat"]').click();panel.open=true;q.value=id;page=0;await buscar();await detalle(id);$("masivoNativo")?.scrollIntoView({block:"nearest"});}
A.masivo={buscar,detalle,api,abrir,preparar:s=>window.ECO_MASIVO_PUENTE.preparar(s,A.SR.idx)};
})();
