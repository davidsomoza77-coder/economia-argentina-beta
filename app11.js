// Informes (revisiones 11 y 12): informe de coyuntura con un clic e informes personalizados armados desde el explorador.
// Revisión 12: ReportSpec v2 con la transformación exacta del comparador (AnalysisSpec), gráficos por unidad y resumen ejecutivo.
// El modelo del informe lo arma informes.js con las mismas series que muestra la página (A.SR); el PDF y el Excel dibujan ese
// mismo modelo, así las cifras coinciden. La especificación (ReportSpec) se guarda en este navegador y se puede descargar.
{
const A = window.APP, { E, $, nf, esc, chart, ds } = A;
const LS = "ecoarg-beta.informe.v1";  // misma clave: una especificación v1 guardada se convierte a v2 al cargarla
const lsGet = () => { try { return JSON.parse(localStorage.getItem(LS) || "null"); } catch (e) { return null; } };
const lsSet = v => { try { localStorage.setItem(LS, JSON.stringify(v)); } catch (e) { /* sin almacenamiento: queda en memoria */ } };
const bajar = (nombre, datos, tipo) => { const url = URL.createObjectURL(new Blob([datos], { type: tipo })), a = document.createElement("a"); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500); };
const ctx = () => ({ SR: A.SR, META: window.ECO_META, CAT: window.ECO_CAT, MANIF: window.ECO_MANIF, LAB: window.ECO_LAB, COINT: window.ECO_COINT, PIB_EST: E.PIB_EST, DATA: window.ECO_DATA,
  ahora: (d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 19))(new Date()) });
let propia = lsGet() || null, ultimo = null;
const msg = (id, t, warn) => { const el = $(id); el.hidden = !t; el.className = "msg" + (warn ? " warn" : ""); el.textContent = t || ""; };
const nombreArchivo = (sp, ext) => (sp.tipo === "coyuntura" ? "informe_coyuntura" : "informe_" + (sp.titulo || "personalizado").normalize("NFD").replace(/[^\w]+/g, "_").replace(/_+/g, "_").slice(0, 40)) + "_" + ((window.ECO_META || {}).release || "datos") + "." + ext;

async function generar(sp, formato, msgId) {
  try {
    msg(msgId, "Armando el informe con los datos publicados…");
    const regs = E.registro ? await E.registro.listar() : [];
    const m = await E.armarInforme(sp, Object.assign(ctx(), { REGISTROS: new Map(regs.map(r => [r.id, r])) })); ultimo = m;
    if (formato === "pdf") bajar(nombreArchivo(sp, "pdf"), E.pdfInforme(m), "application/pdf");
    else if (formato === "xlsx") bajar(nombreArchivo(sp, "xlsx"), E.xlsxInforme(m), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    else vista(m);
    msg(msgId, (formato === "vista" ? "Informe armado" : "Informe descargado") + ": " + m.secciones.length + " secciones, datos al " + (m.corte || "").replace("T", " ") + " (release " + m.release + ")." + (m.avisos.length ? " Sin dato: " + m.avisos.join("; ") + "." : ""), m.avisos.length > 0);
    return m;
  } catch (e) { msg(msgId, "No se pudo armar el informe: " + e.message, true); return null; }
}

function vista(m) {
  const box = $("infVista"); box.hidden = false; if ($("infPrev")) { $("infPrev").hidden = false; setTimeout(() => $("infPrev").scrollIntoView({ block: "start", behavior: "auto" }), 0); }
  const fila = r => r.falta ? `<tr><td style="text-align:left">${esc(r.nombre)}</td><td colspan="5" class="mute">sin dato (${esc(r.motivo)})</td></tr>`
    : `<tr><td style="text-align:left">${esc(r.nombre)} <span class="mute">(${esc(r.unidad || "")})</span></td><td>${esc(E.periodoInforme(E.mi(r.periodo), r.f))}</td><td>${esc(E.fmtInforme(r.valor, r.unidad))}</td><td>${r.anterior == null ? "–" : esc(E.fmtInforme(r.anterior, r.unidad))}</td><td>${r.hace_un_anio == null ? "–" : esc(E.fmtInforme(r.hace_un_anio, r.unidad))}</td><td>${esc(r.estado)}</td></tr>`;
  const res = (m.resumen || []).filter(b => b.hechos.length || b.tension || b.alertas.length).map(b => `<p class="small" style="margin:6px 0 2px"><b>${esc(b.titulo)}</b></p>` + b.hechos.map(h => `<p class="small" style="margin:1px 0">• ${esc(h.texto)}</p>`).join("") + (b.tension ? `<p class="small" style="margin:1px 0">• ${esc(b.tension.texto)}</p>` : "") + b.alertas.map(a => `<p class="note" style="margin:1px 0">${esc(a.texto)}</p>`).join("")).join("");
  const graf = [];
  box.innerHTML = `<h3>${esc(m.titulo)}</h3><p class="note">Período ${esc(m.periodo.desde)} a ${esc(m.periodo.hasta)} · datos al ${esc((m.corte || "").replace("T", " "))} · release ${esc(m.release || "")} · datos ${esc(m.id_datos || "")}.${m.ventana.retrospectivo ? " " + esc(m.ventana.nota_retrospectiva) : ""}</p>` +
    `<div class="card"><h3>Resumen ejecutivo</h3>${res}</div>` +
    m.secciones.map(s => `<div class="card"><h3>${esc(s.titulo)}</h3>${s.texto.map(t => `<p class="small" style="margin:2px 0">${esc(t)}</p>`).join("")}
      <div class="scroll"><table class="stack inf-tab"><thead><tr><th style="text-align:left">Indicador</th><th>Período</th><th>Valor</th><th>Anterior</th><th>Hace un año</th><th>Estado</th></tr></thead><tbody>${s.filas.map(fila).join("")}</tbody></table></div>
      ${s.graficos.map(g => `<p class="small" style="margin:10px 0 2px"><b>${esc(g.titulo)}</b>${g.aviso ? ' <span class="mute">(' + esc(g.aviso) + ")</span>" : ""}</p>` + g.paneles.map(p => { const id = "infC" + graf.length; graf.push([g, p]); return `<p class="note" style="margin:2px 0">${esc(p.unidad)}${p.unidad2 ? " (eje izquierdo) · " + esc(p.unidad2) + " (eje derecho)" : ""}</p><div class="cv sm"><canvas id="${id}"></canvas></div>`; }).join("") + `<p class="note">Fuente: ${esc(g.fuente)}</p>`).join("")}</div>`).join("") +
    (m.econometria.length ? `<div class="card"><h3>Resultados econométricos</h3>${m.econometria.map(x => `<p class="small"><b>${esc(x.nombre || x.id)}</b>: ${x.incluido ? esc(x.tipo === "arima" ? x.orden + ", muestra " + x.muestra + ". Próximo período: " + E.fmtInforme(x.pronostico[0].media, x.unidad) + " (" + x.pronostico_tipo + "; 95%: " + E.fmtInforme(x.pronostico[0].inf95, x.unidad) + " a " + E.fmtInforme(x.pronostico[0].sup95, x.unidad) + "). " + x.evaluacion.metricas.filter(z => !z.no_calculable).map(z => "RMSE en escala " + z.escala + ": " + E.fmtInforme(z.rmse_modelo, "") + " contra " + E.fmtInforme(z.rmse_ingenuo, "") + " del ingenuo").join("; ") + ". " + x.nota : (x.tipo==="estimacion"?"Muestra "+x.muestra+". "+x.nota+" Parámetros: "+x.coeficientes.map(c=>c.nombre+" = "+E.fmtInforme(c.b,"coeficiente")).join("; "):x.tipo==="eph"||x.tipo==="mco"?"Muestra "+x.muestra+"; "+(x.metrica||"R²")+" "+E.fmtInforme(x.r2,"")+". "+x.nota:x.orientacion + ". " + x.nota)) : "no se incluye: " + esc(x.motivo)}</p>`).join("")}</div>` : "");
  graf.forEach(([g, p], n) => {
    const porId = id => g.series.find(x => x.columna === id), ss = p.series.map(porId).filter(Boolean), ss2 = (p.series2 || []).map(porId).filter(Boolean);
    const per = Array.from(new Set(ss.concat(ss2).flatMap(x => x.puntos.map(q => q[0])))).sort();
    const dsets = ss.map((x, i) => { const mp = new Map(x.puntos.map(q => [q[0], q[1]])); return ds(x.nombre, per.map(q => mp.has(q) ? mp.get(q) : null), i, x.f === "T" ? { pointRadius: 3 } : {}); })
      .concat(ss2.map((x, i) => { const mp = new Map(x.puntos.map(q => [q[0], q[1]])); return ds(x.nombre + " (eje derecho)", per.map(q => mp.has(q) ? mp.get(q) : null), i + ss.length, Object.assign({ yAxisID: "y2", borderDash: [5, 3] }, x.f === "T" ? { pointRadius: 3 } : {})); }));
    chart("infC" + n, { type: "line", data: { labels: per.map(q => E.periodoInforme(E.mi(q), "M")), datasets: dsets }, options: ss2.length ? { scales: { y2: { position: "right", grid: { drawOnChartArea: false } } } } : {} });
  });
}

/* ---------- informe personalizado ---------- */
const MEDIDAS = E.TRANSF_INFORME;
function espec() {
  const s = propia || {}, inds = (s.indicadores || []).map(x => Object.assign({}, x));
  return { version: E.INFORME_VERSION, tipo: "personalizado", titulo: $("ipTit").value.trim() || "Informe personalizado", notas: $("ipNotas").value.trim() || null,
    periodo: { desde: $("ipDesde").value || null, hasta: $("ipHasta").value || null, meses: $("ipDesde").value ? null : 36 }, frecuencia: $("ipFq").value || null,
    incluir_datos_propios: $("ipPropios").checked,
    secciones: [{ id: "series", titulo: "Series seleccionadas", notas: null, indicadores: inds,
      graficos: inds.length ? [{ titulo: $("ipTit").value.trim() || "Series seleccionadas", indicadores: inds.slice(0, 6).map(({ destacado, ...x }) => x), ejes: $("ipEjes").value || "paneles" }] : [] }],
    modelos: Array.from(document.querySelectorAll("#ipModelos input:checked")).map(i => ({ tipo: i.dataset.tipo, id: i.value })).concat(Array.from(document.querySelectorAll("#rgTab input[data-reg]:checked")).map(i => ({ tipo: "registro", id: i.dataset.reg }))).slice(0, 10),
    creado: new Date().toISOString().slice(0, 16), id_datos: (window.ECO_MANIF || {}).id || null, motor_informe: E.INFORME_MOTOR, plantilla: E.INFORME_PLANTILLA };
}
function pintarLista() {
  const L = (propia && propia.indicadores) || [];
  $("ipLista").innerHTML = L.length ? L.map((x, i) => `<li>${esc((A.SR.S[x.serie] || {}).n || x.serie || x.formula)} · <span class="mute">${esc(MEDIDAS[x.transformacion || "niv"] + (x.base ? " (base " + x.base + ")" : ""))}</span> <button class="btn alt" data-quitar="${i}" style="padding:0 6px">Quitar</button></li>`).join("") : '<li class="mute">Todavía no hay series. Agregalas acá o desde el explorador («Preparar informe»).</li>';
}
function guardar() { propia = Object.assign({}, propia || {}, { indicadores: (propia && propia.indicadores) || [] }); const sp = espec(); lsSet(Object.assign({ indicadores: propia.indicadores }, { espec: sp })); return sp; }
function cargarEspec(sp0) {
  const mg = E.migrarInforme(sp0, A.SR), sp = mg.sp, err = E.validarEspecInforme(sp);
  if (err.length) throw new Error(err.slice(0, 3).join("; "));
  propia = { indicadores: sp.secciones.flatMap(s => s.indicadores || []) };
  $("ipTit").value = sp.titulo || ""; $("ipNotas").value = sp.notas || ""; $("ipDesde").value = (sp.periodo && sp.periodo.desde) || ""; $("ipHasta").value = (sp.periodo && sp.periodo.hasta) || "";
  $("ipFq").value = sp.frecuencia || ""; $("ipPropios").checked = !!sp.incluir_datos_propios;
  const g0 = sp.secciones.flatMap(s => s.graficos || [])[0]; $("ipEjes").value = (g0 && g0.ejes) || "paneles";
  document.querySelectorAll("#ipModelos input").forEach(i => { i.checked = (sp.modelos || []).some(m => m.id === i.value && m.tipo === i.dataset.tipo); });
  document.querySelectorAll("#rgTab input[data-reg]").forEach(i=>i.checked=(sp.modelos||[]).some(m=>m.tipo==="registro"&&m.id===i.dataset.reg));
  pintarLista(); lsSet({indicadores:propia.indicadores,espec:sp});
  if(E.registro)pintarRegistro();
  return mg.avisos;
}
function infInit() {
  if (!$("ipSerie").options.length) {
    const S = A.SR.S, ks = Object.keys(S).filter(k => S[k].v && S[k].v.some(v => v != null)).sort((a, b) => String(S[a].n).localeCompare(String(S[b].n), "es"));
    $("ipSerie").innerHTML = ks.map(k => `<option value="${esc(k)}">${esc(S[k].n)}${S[k].fx ? " (fórmula propia)" : ""}</option>`).join("");
    const lab = (window.ECO_LAB || {}).series || {}, co = (window.ECO_COINT || {}).modelos || {};
    $("ipModelos").innerHTML = Object.keys(lab).filter(k => lab[k].modelo).map(k => `<label class="chkl"><input type="checkbox" data-tipo="arima" value="${esc(k)}">ARIMA: ${esc(lab[k].nombre)}</label>`).join("") +
      Object.keys(co).map(k => `<label class="chkl"><input type="checkbox" data-tipo="vecm" value="${esc(k)}">Cointegración: ${esc(co[k].nombre)}</label>`).join("");
    const g = lsGet(); if (g && g.espec) { try { cargarEspec(g.espec); } catch (e) { propia = { indicadores: [] }; } }
  }
  pintarLista();
}
function infRun() { infInit(); }  // v27 (UX-45): el informe no se arma al abrir; la vista previa se pide con «Ver en pantalla»
$("infCoyVer").addEventListener("click", () => generar(E.ESPEC_COYUNTURA, "vista", "infCoyMsg"));
$("infCoyPdf").addEventListener("click", () => generar(E.ESPEC_COYUNTURA, "pdf", "infCoyMsg"));
$("infCoyXls").addEventListener("click", () => generar(E.ESPEC_COYUNTURA, "xlsx", "infCoyMsg"));
$("ipAdd").addEventListener("click", () => { propia = propia || { indicadores: [] }; propia.indicadores = (propia.indicadores || []).concat([{ serie: $("ipSerie").value, transformacion: $("ipMed").value }]).slice(0, 40); pintarLista(); guardar(); });
$("ipLista").addEventListener("click", e => { const b = e.target.closest("[data-quitar]"); if (!b) return; propia.indicadores.splice(+b.dataset.quitar, 1); pintarLista(); guardar(); });
["ipTit", "ipNotas", "ipDesde", "ipHasta", "ipFq", "ipPropios", "ipEjes"].forEach(id => $(id).addEventListener("change", guardar));
$("ipModelos").addEventListener("change", guardar);
const conSeries = f => () => { const sp = guardar(); if (!sp.secciones[0].indicadores.length) { msg("ipMsg", "Agregá al menos una serie.", true); return; } f(sp); };
$("ipVer").addEventListener("click", conSeries(sp => generar(sp, "vista", "ipMsg")));
$("ipPdf").addEventListener("click", conSeries(sp => generar(sp, "pdf", "ipMsg")));
$("ipXls").addEventListener("click", conSeries(sp => generar(sp, "xlsx", "ipMsg")));
$("ipJson").addEventListener("click", conSeries(sp => bajar(nombreArchivo(sp, "json").replace(/\.json$/, "_especificacion.json"), JSON.stringify(sp, null, 1), "application/json")));
$("ipCargar").addEventListener("change", async ev => {
  const f = ev.target.files[0]; if (!f) return;
  try { const av = cargarEspec(E.revisarJSON(await f.text())); msg("ipMsg", "Especificación cargada." + (av.length ? " Convertida a la versión 2: " + av.join("; ") + "." : "")); } catch (e) { msg("ipMsg", "No se pudo cargar la especificación: " + e.message, true); }
  ev.target.value = "";
});
// desde el explorador: el AnalysisSpec del comparador completo (series, transformación exacta, frecuencia, ventana y base común)
A.prepararInforme = function (an0) {
  const an = E.normalizarEspec(an0), z = E.aplicarEspec(an, A.SR, window.ECO_CAT), base = an.trs.includes("b100") && z.base != null ? z.base : null;
  const iso = t => Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0");
  // revisión 14: cada serie entra con su propia transformación, sin reconfigurar nada
  propia = { indicadores: an.series.map(s => Object.assign({ serie: s.k, transformacion: s.tr }, s.tr === "b100" && base != null ? { base: iso(base) } : {})), analisis: an };
  location.hash = "#informes"; if (A.route) A.route();
  infInit();
  const ult = A.SR.idx[z.I.length ? Math.max(...z.I) : A.SR.idx.length - 1], t0 = an.meses ? ult - an.meses + 1 : null;
  $("ipFq").value = z.fq === "T" ? "T" : ""; $("ipDesde").value = t0 == null ? "" : iso(t0); $("ipHasta").value = an.meses ? iso(ult) : "";
  $("ipEjes").value = an.trs.every(t => t === "b100") ? "base100" : "paneles";
  pintarLista(); guardar();
  msg("ipMsg", "Se cargaron " + an.series.length + " series del comparador, cada una con su transformación (" + an.series.map(s => E.TRANSF_INFORME[s.tr] || s.tr).join("; ") + (base != null ? "; base " + iso(base) : "") + "), frecuencia y período. Revisá título y modelos, y descargá el informe.");
};
/* ---------- revisión 13, punto 131: registro de resultados y proyectos ---------- */
const TIPOS_REG = { estimacion:"Estimación · contrato común", eph:"EPH · microeconometría", arima: "ARIMA", vecm: "VECM", mco: "MCO" };
async function pintarRegistro() {
  let direct=$("ipRegistro23"); if(!direct){direct=document.createElement("div");direct.id="ipRegistro23";$("ipModelos").after(direct);}
  if (!E.registro) { $("rgCard").hidden = true; direct.textContent="Registro no disponible: requiere almacenamiento y origen seguro."; return; }
  let regs; try { regs=await E.registro.listar(); } catch(e) { direct.textContent="No se pudo leer el registro: "+e.message; msg("rgMsg","No se pudo leer el registro: "+e.message,true); return; } const sel = new Set(Array.from(document.querySelectorAll("#rgTab input[data-reg]:checked")).map(i => i.dataset.reg));
  const g = lsGet(); const enEspec = new Set(((g && g.espec && g.espec.modelos) || []).filter(m => m.tipo === "registro").map(m => m.id));
  $("rgTab").tBodies[0].innerHTML = regs.length ? regs.map(r => `<tr><td><input type="checkbox" data-reg="${esc(r.id)}"${sel.has(r.id) || enEspec.has(r.id) ? " checked" : ""} aria-label="Incluir en el informe"></td><td style="text-align:left"><input type="text" data-etq="${esc(r.id)}" value="${esc(r.meta.etiqueta)}" style="width:100%"></td><td>${esc(TIPOS_REG[r.tipo] || r.tipo)}</td><td>${esc(r.creado.replace("T", " ").slice(0, 16))}</td><td data-vig="${esc(r.id)}" class="mute">verificando…</td><td><button class="btn alt" data-borrar="${esc(r.id)}" style="padding:0 6px">Borrar</button></td></tr>`).join("")
    : '<tr><td colspan="6" class="mute">Todavía no hay resultados guardados. Se guardan solos al estimar con el motor local o al cargar un resultado en ARIMA o VECM.</td></tr>';
  direct.innerHTML='<h4>Resultados registrados</h4>'+ (regs.length?regs.map(r=>`<label class="chkl"><input type="checkbox" data-reg-direct="${esc(r.id)}"${sel.has(r.id)||enEspec.has(r.id)?" checked":""}>${esc(r.meta.etiqueta)} · ${esc(TIPOS_REG[r.tipo]||r.tipo)}</label>`).join(""):'<p class="mute">Sin resultados registrados.</p>');
  direct.onchange=e=>{const t=e.target;if(!t.dataset.regDirect)return;const i=[...$("rgTab").querySelectorAll("input[data-reg]")].find(i=>i.dataset.reg===t.dataset.regDirect);if(i){i.checked=t.checked;i.dispatchEvent(new Event("change",{bubbles:true}));}};
  for (const r of regs) E.verificarRegistro(r, A.SR, window.ECO_CAT, { LAB: window.ECO_LAB, COINT: window.ECO_COINT }).then(v => {
    const td = document.querySelector(`#rgTab [data-vig="${CSS.escape(r.id)}"]`); if (!td) return;
    td.textContent = !v.integro ? "alterado" : v.contrato.length ? "no cumple el contrato" : v.vigencia.estado === "vigente" ? "vigente" : v.vigencia.estado === "obsoleto" ? "desactualizado (se conserva)" : "no verificable";
    td.className = v.integro && !v.contrato.length && v.vigencia.estado === "vigente" ? "" : "mute";
  });
}
A.guardarEnRegistro = async function (tipo, r, origen) {
  if (!E.registro) return null;
  try { const rec = await E.registro.guardar(tipo, r, { origen }); pintarRegistro(); return rec; } catch (e) { return null; }
};
$("rgTab").addEventListener("change", async e => {
  const t = e.target;
  if (t.dataset.etq) { await E.registro.editar(t.dataset.etq, { etiqueta: t.value.trim() || "Sin etiqueta" }); msg("rgMsg", "Etiqueta actualizada (el contenido del resultado no cambia)."); }
  if (t.dataset.reg) {const i=[...document.querySelectorAll("#ipRegistro23 input")].find(i=>i.dataset.regDirect===t.dataset.reg);if(i)i.checked=t.checked;guardar();}
});
$("rgTab").addEventListener("click", async e => {
  const b = e.target.closest("[data-borrar]"); if (!b) return;
  if (!window.confirm("¿Borrar este resultado del registro de este navegador? No se puede deshacer.")) return;
  await E.registro.borrar(b.dataset.borrar); pintarRegistro(); msg("rgMsg", "Resultado borrado.");
});
$("rgExp").addEventListener("click", async () => {
  try {
    const sel = Array.from(document.querySelectorAll("#rgTab input[data-reg]:checked")).map(i => i.dataset.reg);
    const ids = sel.length ? sel : (await E.registro.listar()).map(r => r.id);
    const p = await E.registro.crearProyecto($("ipTit").value.trim() || "Proyecto de ECONOMÍA Argentina", $("ipNotas").value.trim());
    for (const id of ids) await E.registro.agregarAProyecto(p.id, { registro: id });
    await E.registro.agregarAProyecto(p.id, { informe: guardar() });
    const paq = await E.registro.exportarProyecto(p.id, { SR: A.SR, incluirPrivados: $("rgPriv").checked });
    bajar("proyecto_" + p.id.slice(0, 8) + ".json", JSON.stringify(paq), "application/json");
    msg("rgMsg", "Proyecto exportado con " + paq.registros.length + " resultados y la especificación del informe." + (paq.omitidos_por_datos_propios.length ? " Quedaron afuera " + paq.omitidos_por_datos_propios.length + " que usan datos propios (marcá «Incluir análisis con datos propios» para sumarlos)." : ""), paq.omitidos_por_datos_propios.length > 0);
  } catch (e) { msg("rgMsg", "No se pudo exportar: " + e.message, true); }
});
$("rgImp").addEventListener("change", async ev => {
  const f = ev.target.files[0]; if (!f) return;
  try {
    const paq = E.revisarJSON(await f.text()), r = await E.registro.importarProyecto(paq);
    const p = await E.registro.obtenerProyecto(r.proyecto), inf = (p.informes || []).slice(-1)[0];
    if (inf) { try { cargarEspec(inf); } catch (e) { /* el informe del proyecto no es válido para estos datos */ } }
    await pintarRegistro();
    msg("rgMsg", "Proyecto importado: " + r.importados.length + " resultados nuevos" + (r.repetidos.length ? ", " + r.repetidos.length + " ya estaban" : "") + (r.rechazados.length ? ", " + r.rechazados.length + " rechazados por no ser íntegros" : "") + (r.conflictos.length ? ", " + r.conflictos.length + " en conflicto (no se sobrescribieron)" : "") + ".", r.rechazados.length + r.conflictos.length > 0);
  } catch (e) { msg("rgMsg", "No se pudo importar: " + e.message, true); }
  ev.target.value = "";
});
A.informeCtx = ctx; A.bajarInforme = (m, sp, formato) => formato === "pdf" ? bajar(nombreArchivo(sp, "pdf"), E.pdfInforme(m), "application/pdf") : formato === "xlsx" ? bajar(nombreArchivo(sp, "xlsx"), E.xlsxInforme(m), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") : vista(m);
A.pintarRegistro = pintarRegistro;
// v27: Informes es una sección propia y el registro de resultados vive en Proyectos
A.MODS.informes = () => { infRun(); pintarRegistro(); };
A.MODS.proyectos = () => pintarRegistro();
if ($("infPrevCerrar")) $("infPrevCerrar").addEventListener("click", () => { $("infPrev").hidden = true; $("infVista").hidden = true; });
if (A.route) A.route();
}
