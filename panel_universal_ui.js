/* Independent panel builder: explicit observational unit, provenance and sample. */
(function(){"use strict";
const host=document.getElementById("ecoPan"),P=window.ECO_PANEL,E=window.ECO,N=window.ECO_NATIVO;
if(!host||!P||!N)return;
const card=document.createElement("div");card.className="card";card.style.gridColumn="1/-1";
card.innerHTML='<h3>Panel universal · FE y RE</h3><p class="note">Panel geográfico EPH o tabla propia de unidades identificadas. Los cortes individuales EPH no son un panel longitudinal.</p><label>Método<select id="puMetodo"><option value="fe">Efectos fijos</option><option value="re">Efectos aleatorios (balanceado)</option></select></label><label>Origen<select id="puOrigen"><option value="eph">Aglomerados EPH</option><option value="propio">Tabla propia (tabulaciones)</option></select></label><div id="puEPH"><label>Dependiente<select id="puY"></select></label><div><b>Regresores</b><div class="chk" id="puX"></div></div><div class="exbar"><label>Desde<select id="puDesde"></select></label><label>Hasta<select id="puHasta"></select></label></div><p class="note">Indicadores en unidades originales. Los ingresos son nominales; advertencia: cambios de cuestionario y cobertura pueden afectar comparabilidad.</p></div><div id="puPropio" hidden><label>Tabla TSV: unidad, período, Y, X1… (encabezado obligatorio)<textarea id="puDatos" rows="6" placeholder="unidad&#9;periodo&#9;Y&#9;X1"></textarea></label><label>Fuente de identificación longitudinal<input id="puFuente" type="text" maxlength="200"></label><label><input type="checkbox" id="puIdentidad"> Confirmo que cada identificador representa la misma unidad en el tiempo.</label></div><label><input type="checkbox" id="puTiempo"> Efectos fijos de tiempo (requiere panel balanceado)</label><div id="puAcc"></div><p id="puEstado" role="status" class="note">Estimación pendiente.</p><div id="puSalida"></div>';
host.prepend(card);
const $=id=>document.getElementById(id),button=(t,f)=>{const b=document.createElement("button");b.type="button";b.className="btn alt";b.textContent=t;b.onclick=f;return b;};
const add=(el,t)=>{const p=document.createElement("p");p.textContent=t;el.append(p);};
let fit=null;
const labels=N.EPH_INDICADORES;
for(const [k,v] of Object.entries(labels)){
 $("puY").add(new Option(v[0],k));const l=document.createElement("label"),i=document.createElement("input");i.type="checkbox";i.value=k;i.checked=k==="act";l.append(i,document.createTextNode(" "+v[0]));$("puX").append(l);
}
$("puY").value="des";
const qs=[...new Set((window.EPH_AGLO||[]).map(r=>r.q))].sort();
for(const q of qs)for(const id of ["puDesde","puHasta"])$(id).add(new Option(q,q));$("puHasta").value=qs.at(-1)||"";
function invalidate(){fit=null;$("puSalida").replaceChildren();$("puEstado").textContent="Estimación pendiente.";exportar.disabled=true;}
function parse(s){
 if(s.length>8000000)throw Error("Tabla demasiado extensa");
 const lines=s.trim().split(/\r?\n/);const h=lines.shift().split("\t").map(x=>x.trim());if(h.length<4||h.length>15||h[0]!=="unidad"||h[1]!=="periodo"||h[2]!=="Y"||new Set(h).size!==h.length||h.some(x=>!x))throw Error("Encabezado requerido: unidad, periodo, Y y regresores separados por tabulaciones.");
 const rows=lines.map((line,i)=>{const c=line.split("\t").map(x=>x.trim());if(c.length!==h.length||!c[0]||!c[1]||c.slice(2).some(v=>!v||!Number.isFinite(Number(v))))throw Error("Fila inválida "+(i+2));return {id:c[0],periodo:c[1],y:Number(c[2]),x:c.slice(3).map(Number)};});
 return {rows,nombres:h.slice(3),op:{identidadVerificada:$("puIdentidad").checked,fuenteIdentidad:$("puFuente").value.trim(),tiempo:$("puTiempo").checked},excluidas:0};
}
function run(){invalidate();try{let sample;
 if($("puOrigen").value==="eph"){const x=[...$("puX").querySelectorAll("input:checked")].map(i=>i.value),y=$("puY").value;
 sample=P.desdeEPH(window.EPH_AGLO,y,x,{desde:$("puDesde").value,hasta:$("puHasta").value,tiempo:$("puTiempo").checked});sample.nombres=x.map(k=>labels[k][0]);sample.y=labels[y][0];}
 else sample=parse($("puDatos").value);
 const re=$("puMetodo").value==="re";fit=re?P.estimarRE(E,sample.rows,sample.op):P.estimar(E,sample.rows,sample.op);fit.variables=re?["Constante",...sample.nombres]:sample.nombres;fit.dependiente=sample.y||"Y";fit.excluidas=sample.excluidas;fit.vintage=$("puOrigen").value==="eph"?window.ECO_MANIF?.id||null:null;
 const out=$("puSalida");add(out,fit.estructura.unidad+" · "+fit.n+" filas · "+fit.g+" unidades · "+fit.t+" períodos · "+(fit.estructura.balanceado?"balanceado":"no balanceado")+" · "+fit.excluidas+" filas excluidas");if(re)add(out,"Theta: "+fit.theta.toPrecision(5)+" · varianza idiosincrática: "+fit.sigma_e2.toPrecision(6)+" · varianza individual: "+fit.sigma_alpha2.toPrecision(6)+(fit.varianza_truncada?" (truncada a cero)":""));else add(out,"R² within: "+fit.r2_within.toFixed(5)+" · grados de libertad: "+fit.df);
 const table=document.createElement("table");table.className="stack";const head=table.createTHead().insertRow();for(const t of ["Regresor","Coeficiente","Error estándar cluster"]){const th=document.createElement("th");th.textContent=t;head.append(th);}const tb=table.createTBody();
 fit.b.forEach((v,j)=>{const row=tb.insertRow();for(const value of [fit.variables[j],v.toPrecision(7),fit.se?fit.se[j].toPrecision(7):"Omitido"]){row.insertCell().textContent=value;}});out.append(table);for(const a of fit.advertencias)add(out,a);if(!fit.se)add(out,"Inferencia omitida: menos de 20 unidades.");$("puEstado").textContent="Estimación completada · "+fit.efectos;exportar.disabled=false;
 }catch(e){$("puEstado").textContent=e.message;}}
const exportar=button("Exportar resultado panel JSON",()=>{if(!fit)return;const a=document.createElement("a"),u=URL.createObjectURL(new Blob([JSON.stringify(fit,null,2)],{type:"application/json"}));a.href=u;a.download=fit.metodo.toLowerCase()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});exportar.disabled=true;
$("puAcc").append(button("Estimar panel universal",run),exportar);
$("puOrigen").onchange=()=>{$("puEPH").hidden=$("puOrigen").value!=="eph";$("puPropio").hidden=$("puOrigen").value!=="propio";invalidate();};
$("puMetodo").onchange=()=>{const re=$("puMetodo").value==="re";if(re)$("puTiempo").checked=false;$("puTiempo").disabled=re;invalidate();};
for(const id of ["puY","puX","puDesde","puHasta","puTiempo","puDatos","puFuente","puIdentidad"])$(id).addEventListener("input",invalidate);

// Separate 2x2 longitudinal design; no implicit treatment coding.
const dc=document.createElement("div");dc.className="card";dc.style.gridColumn="1/-1";dc.innerHTML='<h3>Diferencias en diferencias · panel 2 × 2 propio</h3><p class="note">Una fila por unidad y período. Grupo tratado constante (0/1), dos períodos y resultado numérico. No es un estimador para cortes repetidos o adopción escalonada.</p><label>Tabla TSV<textarea id="duDatos" rows="6" placeholder="unidad&#9;periodo&#9;tratado&#9;Y"></textarea></label><div class="exbar"><label>Período previo<input id="duPre"></label><label>Período posterior<input id="duPost"></label></div><label>Fuente de identidad longitudinal<input id="duFuente" maxlength="200"></label><label><input type="checkbox" id="duIdentidad"> Confirmo identidad longitudinal.</label><label><input type="checkbox" id="duAsignacion"> La asignación y dependencia se evalúan a nivel de unidad; comprendo las condiciones de inferencia.</label><div id="duAcc"></div><p id="duEstado" role="status"></p><div id="duSalida"></div>';host.append(dc);
let didFit=null;
function clearDid(){didFit=null;$("duSalida").replaceChildren();$("duEstado").textContent="Estimación pendiente.";didExport.disabled=true;}
function runDid(){clearDid();try{
 const raw=$("duDatos").value;if(raw.length>8000000)throw Error("Tabla demasiado extensa");
 const lines=raw.trim().split(/\r?\n/);if(lines.shift().split("\t").map(v=>v.trim()).join(",")!=="unidad,periodo,tratado,Y")throw Error("Encabezado requerido: unidad, periodo, tratado, Y.");
 const rows=lines.map((l,i)=>{const c=l.split("\t").map(v=>v.trim());if(c.length!==4||!c[0]||!c[1]||!["0","1"].includes(c[2])||!c[3]||!Number.isFinite(Number(c[3])))throw Error("Fila inválida "+(i+2));return {id:c[0],periodo:c[1],tratado:Number(c[2]),y:Number(c[3])};});
 didFit=P.estimarDiD(rows,{pre:$("duPre").value.trim(),post:$("duPost").value.trim(),identidadVerificada:$("duIdentidad").checked,fuenteIdentidad:$("duFuente").value.trim()});
 if(!$("duAsignacion").checked){didFit.se=null;didFit.inferencia="omitida_asignacion_no_declarada";}
 const o=$("duSalida");add(o,"Diferencia en diferencias: "+didFit.att.toPrecision(7));add(o,"Control: "+didFit.n_control+" unidades · cambio "+didFit.cambios[0].toPrecision(6));add(o,"Tratado: "+didFit.n_tratado+" unidades · cambio "+didFit.cambios[1].toPrecision(6));add(o,"Error estándar: "+(didFit.se===null?"Omitido":didFit.se.toPrecision(6)));for(const a of didFit.advertencias)add(o,a);$("duEstado").textContent="Estimación completada";didExport.disabled=false;
 }catch(e){$("duEstado").textContent=e.message;}}
const didExport=button("Exportar resultado DiD JSON",()=>{if(!didFit)return;const a=document.createElement("a"),u=URL.createObjectURL(new Blob([JSON.stringify(didFit,null,2)],{type:"application/json"}));a.href=u;a.download="did_panel.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});didExport.disabled=true;$("duAcc").append(button("Estimar DiD de panel",runDid),didExport);for(const id of ["duDatos","duPre","duPost","duFuente","duIdentidad","duAsignacion"])$(id).addEventListener("input",clearDid);
window.APP.panelUniversal={get resultado(){return fit;},get did(){return didFit;}};

})();
