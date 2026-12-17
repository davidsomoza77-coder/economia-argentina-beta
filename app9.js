// Laboratorio de series temporales (revisión 08, punto 81; revisión 09, puntos 91 a 97). Muestra los resultados del motor Python
// (motor/series_temporales.py): la página no reestima nada, así cada cifra es la que produjo statsmodels y se puede reproducir con
// el código publicado. Para cada modelo verifica su huella de insumos contra los datos publicados (punto 96) y muestra su estado
// de publicación (punto 91). Desde el panel "Modelo propio" se arma una especificación para estimar cualquier serie, fórmula o
// frecuencia con el motor local (motor/estimar.py) y se carga su resultado (punto 97).
{
const A = window.APP, { E, $, nf, esc, chart, ds } = A, LAB = window.ECO_LAB;
const tile = (l, v, d, key) => A.tile(esc(l), esc(v), esc(d || ""), key);  // todo el texto de un resultado se escapa (revisión 10, punto 107)
const PROPIOS = {};
let SRc = null;
const SRC = () => SRc || (SRc = E.buildSeries(window.ECO_DATA, window.ECO_CAT));  // el mismo armado que usa el exportador del motor
const pctxt = p => p == null ? "–" : p < 0.001 ? "<0,001" : nf(p, 3);
const nomMod = z => "ARIMA(" + z.orden.join(",") + ")" + (z.estacional ? "×(" + z.estacional.slice(0, 3).join(",") + ")" + z.estacional[3] : "");
const todos = () => Object.assign({}, LAB ? LAB.series : {}, PROPIOS);
const VIG = {};
const sha32 = E.sha32;
const especDe = r => Object.assign({}, r.especificacion || {}, r.formula ? { formula: r.formula } : { serie: r.serie });
const vigencia = (r, version) => E.vigenciaArima(r, SRC(), window.ECO_CAT, version);  // compartida con los informes (core6)
function arInit() {
  if (!LAB) { $("arMsg").innerHTML = '<p class="msg warn">No están los resultados del laboratorio (laboratorio_series.js).</p>'; return false; }
  const T = todos(), ks = Object.keys(T).filter(k => T[k].modelo), act = $("arS").value;
  $("arS").innerHTML = ks.map(k => `<option value="${esc(k)}">${PROPIOS[k] ? "Propio: " : ""}${esc(T[k].nombre)}${T[k].estado_publicacion === "último válido" ? " (último modelo válido)" : ""}</option>`).join("");
  if (ks.includes(act)) $("arS").value = act;
  if (!$("apSerie").options.length) {
    const S = SRC().S, k2 = Object.keys(S).filter(k => S[k].v && S[k].v.some(v => v != null)).sort((a, b) => String(S[a].n).localeCompare(String(S[b].n), "es"));
    $("apSerie").innerHTML = k2.map(k => `<option value="${esc(k)}">${esc(S[k].n)}</option>`).join("");
  }
  return true;
}
const ocultar = si => Array.from($("arTiles").parentElement.children).forEach(c => { if (c.id !== "arMsg") c.style.display = si ? "none" : ""; });
const VAL = {};  // revisión 11, puntos 113 y 114: cada resultado se valida contra su contrato (esquema, coherencia y huella) antes de mostrarse
async function arRun() {
  E.invalidarNativo?.("ecoAri");
  if (!arInit()) return;
  const k = $("arS").value, r = todos()[k];
  if (!r || !r.modelo) { $("arMsg").innerHTML = '<p class="msg warn">Esta especificación no tiene un modelo válido publicado.</p>'; return; }
  if (!(k in VAL)) { try { VAL[k] = await E.verificarContrato(r, "arima", true); } catch (e) { VAL[k] = ["no se pudo verificar: " + e.message]; } }
  if ($("arS").value !== k) return;
  if (VAL[k].length) {
    $("arMsg").innerHTML = '<p class="msg warn">Este resultado no se muestra porque no cumple su contrato: ' + VAL[k].slice(0, 5).map(esc).join("; ") + (VAL[k].length > 5 ? " (y " + (VAL[k].length - 5) + " más)" : "") + ".</p>";
    ocultar(true); $("arMeta").textContent = ""; $("arVig").textContent = ""; return;
  }
  E.capturarNativo?.("ecoAri","arima",r);
  ocultar(false); $("arMsg").innerHTML = "";
  const T = r.frecuencia === "T", ver = (PROPIOS[k] ? r.version_motor : LAB.version_motor), vers = r.versiones || LAB.versiones;
  const hs = r.evaluacion.expansiva.horizontes.map(h => h.h), hv = $("arH").value;
  $("arH").innerHTML = hs.map(h => `<option value="${h}">${h} ${T ? (h > 1 ? "trimestres" : "trimestre") : (h > 1 ? "meses" : "mes")}</option>`).join(""); if (hs.includes(+hv)) $("arH").value = hv;
  const m = r.seleccion.modelo, ev = r.evaluacion[$("arV").value], M = r.muestra;
  const pub = r.estado_publicacion === "último válido" ? ` Se muestra el último modelo válido, calculado el ${r.calculado}: la corrida del ${r.fallo.fecha} falló (${r.fallo.motivos.join("; ")}).` : "";
  const origen = PROPIOS[k] ? " Resultado importado: íntegro (su huella coincide con su contenido) pero no autenticado; la huella detecta cambios, no certifica quién lo calculó." : "";
  $("arMeta").textContent = `Motor ${ver} · statsmodels ${vers.statsmodels} · Python ${vers.python} · calculado el ${r.calculado || LAB.generado}${PROPIOS[k] ? " fuera de la plataforma" : ""}.${origen}${pub} Muestra ${M.desde} a ${M.hasta} (${M.n} observaciones${M.faltantes ? ", " + M.faltantes + " faltantes tratados como no observados, sin imputar" : ""}), en ${r.transformacion === "log" ? "logaritmo" : "nivel"}${r.regla_trimestral ? "; trimestral con la regla " + r.regla_trimestral : ""}.`;
  $("arVig").textContent = "Verificando los insumos contra los datos publicados…";
  vigencia(r, ver).then(v => { VIG[k] = v.estado; if ($("arS").value === k) { $("arVig").textContent = (v.estado === "vigente" ? "Vigente. " : v.estado === "obsoleto" ? "Desactualizado. " : "") + v.texto; $("arVig").dataset.estado = v.estado; } });
  const lb = r.diagnostico.ljung_box, lbC = lb.filter(z => z.estado === "calculado"), lbU = lbC[lbC.length - 1];
  const fila = ev.horizontes.find(h => h.h === +$("arH").value) || ev.horizontes[0], ci = fila.comparaciones.ingenuo, dmi = ci.dm || {};
  const veredicto = dmi.estado !== "calculado" ? "No calculable" : dmi.p < 0.05 ? (ci.rmse_modelo < ci.rmse_referencia ? "Mejor" : "Peor") : "Sin diferencia significativa";
  $("arTiles").innerHTML = [tile(r.seleccion.tipo === "manual" ? "Modelo indicado" : "Modelo elegido por AIC", nomMod(m), r.seleccion.tipo === "manual" ? "Orden manual" : r.seleccion.coinciden ? "El BIC elige el mismo" : "El BIC elige " + nomMod(r.seleccion.mejor_bic), true),
    tile("Residuos (Ljung-Box" + (lbU ? ", " + lbU.rezagos + " rezagos, " + lbU.gl + " g.l." : "") + ")", lbU ? "p = " + pctxt(lbU.p) : "No calculable", lbU ? (lbU.p < 0.05 ? "Queda autocorrelación sin explicar" : "Sin autocorrelación detectable") : (lb[0] && lb[0].motivo) || ""),
    tile("Contra el ingenuo a " + fila.h + (T ? " trim." : " mes" + (fila.h > 1 ? "es" : "")), veredicto, ci.n ? "RMSE " + nf(ci.rmse_modelo, 3) + " contra " + nf(ci.rmse_referencia, 3) + " en " + ci.n + " pronósticos comunes; " + (dmi.estado === "calculado" ? "Diebold-Mariano p = " + pctxt(dmi.p) : dmi.causa) : (dmi.causa || "sin pronósticos comunes")),
    tile("Próximo período", nf(r.pronostico.media[0], 2), "Entre " + nf(r.pronostico.inf95[0], 2) + " y " + nf(r.pronostico.sup95[0], 2) + " con 95% de probabilidad (" + r.pronostico.periodos[0] + ")")].join("");
  const H = r.historia, P = r.pronostico, labs = H.periodos.concat(P.periodos), nH = H.periodos.length, pad = a => Array(nH).fill(null).concat(a);
  chart("arC1", { type: "line", data: { labels: labs, datasets: [ds("Observado", H.valores.concat(P.media.map(() => null)), 0, { pointRadius: 0 }), ds("Pronóstico", pad(P.media).map((v, i) => (i === nH - 1 ? H.valores[nH - 1] : v)), 1, { borderDash: [5, 4], pointRadius: 0 }),
    ds("95% inferior", pad(P.inf95), 2, { pointRadius: 0, borderWidth: 1, borderDash: [2, 3] }), ds("95% superior", pad(P.sup95), 2, { pointRadius: 0, borderWidth: 1, borderDash: [2, 3] }),
    ds("80% inferior", pad(P.inf80), 3, { pointRadius: 0, borderWidth: 1 }), ds("80% superior", pad(P.sup80), 3, { pointRadius: 0, borderWidth: 1 })] }, options: { scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: r.unidad } } } } });
  $("arN1").textContent = (P.nota ? "El pronóstico es la " + P.nota + ". " : "") + "Los intervalos suponen que el modelo es correcto y no incluyen la incertidumbre de la elección del modelo ni de los parámetros. No es un pronóstico profesional: es un modelo estadístico univariado.";
  const barras = (id, v, nom) => chart(id, { type: "bar", data: { labels: v.map((_, i) => i), datasets: [ds(nom, v.map((x, i) => (i === 0 ? null : x)), 0), ds("Banda 95%", v.map(() => r.banda), 2, { type: "line", pointRadius: 0, borderDash: [4, 3], borderWidth: 1 }), ds("", v.map(() => -r.banda), 2, { type: "line", pointRadius: 0, borderDash: [4, 3], borderWidth: 1 })] }, options: { plugins: { legend: { display: false } }, scales: { y: { min: -1, max: 1 }, x: { title: { display: true, text: "Rezago" } } } } });
  barras("arC2", r.acf, "ACF"); barras("arC3", r.pacf, "PACF");
  $("arSel").tBodies[0].innerHTML = r.seleccion.top.map(z => `<tr${nomMod(z) === nomMod(m) ? ' style="font-weight:700"' : ""}><td style="text-align:left">${esc(nomMod(z))}</td><td>${nf(z.aic, 1)}</td><td>${nf(z.bic, 1)}</td></tr>`).join("");
  const df = r.seleccion.diferencias || {};
  $("arSelN").textContent = r.seleccion.tipo === "manual" ? "Orden indicado en la especificación; no hubo búsqueda." : `Se ajustaron ${r.seleccion.ajustes} modelos${r.seleccion.no_convergieron ? " (" + r.seleccion.no_convergieron + " no convergieron o no eran estacionarios e invertibles y se descartaron)" : ""}. El orden de diferenciación se fija antes de comparar, porque el AIC no es comparable entre distintos órdenes: d = ${df.d} (ADF p = ${pctxt(df.adf_p_nivel)}, KPSS p = ${pctxt(df.kpss_p_nivel)})${r.estacional ? ", D = " + df.D + (df.acf_estacional != null ? " (autocorrelación estacional " + nf(df.acf_estacional, 2) + ")" : "") : ""}.`;
  $("arPar").tBodies[0].innerHTML = r.modelo.parametros.map(p => `<tr><td style="text-align:left">${esc(p.nombre)}</td><td>${nf(p.valor, 4)}</td><td>${p.ee == null ? "–" : nf(p.ee, 4)}</td><td>${pctxt(p.p)}</td></tr>`).join("");
  $("arDiag").innerHTML = `<p class="note">Ljung-Box sobre los residuos de innovación (se descartan los primeros ${r.diagnostico.residuos_descartados}, d + D·s), con grados de libertad = rezagos − (p + q + P + Q): ${esc(lb.map(z => z.estado === "calculado" ? z.rezagos + " rezagos, " + z.gl + " g.l., p = " + pctxt(z.p) : z.rezagos + " rezagos, no calculable (" + z.motivo + ")").join("; "))}. Jarque-Bera p = ${pctxt(r.diagnostico.jarque_bera.p)}${r.diagnostico.jarque_bera.p < 0.05 ? " (los residuos no son normales: los intervalos pueden quedar cortos)" : ""}. Log-verosimilitud ${nf(r.modelo.loglik, 1)}.</p>`;
  const dmT = c => !c.dm ? "–" : c.dm.estado === "calculado" ? pctxt(c.dm.p) + (c.dm.hln ? "" : "*") : "n/c";
  $("arBt").tBodies[0].innerHTML = ev.horizontes.map(h => { const a = h.comparaciones.ingenuo, b = h.comparaciones.estacional; return `<tr><td>${h.h}</td><td>${a.n}</td><td>${a.n ? nf(a.rmse_modelo, 4) : "–"}</td><td>${a.n ? nf(a.rmse_referencia, 4) : "–"}</td><td>${dmT(a)}</td><td>${b.n}</td><td>${b.n ? nf(b.rmse_modelo, 4) : "–"}</td><td>${b.n ? nf(b.rmse_referencia, 4) : "–"}</td><td>${dmT(b)}</td></tr>`; }).join("");
  const est = fila.por_estado || {}, niv = ci.rmse_modelo_nivel != null ? ` En la escala original, a ${fila.h} ${T ? "trimestre(s)" : "mes(es)"}: RMSE ${nf(ci.rmse_modelo_nivel, 3)} del modelo contra ${nf(ci.rmse_referencia_nivel, 3)} del ingenuo.` : "";
  $("arBtN").textContent = `${r.evaluacion.tipo.charAt(0).toUpperCase() + r.evaluacion.tipo.slice(1)}. El orden (${nomMod(r.evaluacion.orden_fijo)}) se eligió con datos hasta ${r.evaluacion.orden_fijo.elegido_hasta}, antes del período evaluado, y los parámetros se reestiman en cada origen sin usar nada posterior${$("arV").value === "movil" ? ", con una ventana móvil de " + ev.ventana + " períodos" : ""}. ${ev.origenes} orígenes; a este horizonte: ${est.ok || 0} pronósticos válidos, ${est["fallo de ajuste"] || 0} con fallo de ajuste y ${est["objetivo faltante"] || 0} sin dato observado. Cada referencia se compara en su muestra común. Diebold-Mariano con varianza HAC de Bartlett sobre el calendario de orígenes (ancho h − 1); la corrección de Harvey, Leybourne y Newbold se aplica solo con orígenes consecutivos (* = sin corrección por huecos; n/c = no calculable). Errores en ${r.evaluacion.escala}.${niv}`;
}
const bajar = (nombre, txt, tipo) => { const url = URL.createObjectURL(new Blob([txt], { type: tipo })), a = document.createElement("a"); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500); };
$("arCod").addEventListener("click", () => { const r = todos()[$("arS").value]; if (r) bajar("arima_" + String(r.serie).replace(/[^\w-]+/g, "_") + ".py", r.codigo, "text/x-python"); });
$("arCsv").addEventListener("click", () => {
  const r = todos()[$("arS").value]; if (!r) return;
  const filas = []; for (const v of ["expansiva", "movil"]) for (const g of r.evaluacion[v].registros || []) filas.push([v].concat(g.map(x => x == null ? "" : x)).join(","));
  bajar("evaluacion_" + String(r.serie).replace(/[^\w-]+/g, "_") + ".csv", "# huella de insumos " + r.huella_insumos + "; escala " + r.evaluacion.escala + "\nventana," + r.evaluacion.columnas_registros.join(",") + "\n" + filas.join("\n") + "\n", "text/csv");
});
["arS", "arH", "arV"].forEach(id => $(id).addEventListener("change", arRun));

/* ---------- Modelo propio (punto 97) ---------- */
const msgAp = (t, cls) => { $("apMsg").innerHTML = `<p class="msg ${cls || ""}">${t}</p>`; };
function especPropia() {
  const fx = $("apFx").value.trim(), sel = $("apSel").value, nums = t => t.trim() === "" ? null : t.split(",").map(x => Number(x.trim()));
  const sp = { version: "arima-spec-v1", transformacion: $("apTr").value, estacional: $("apEst").checked, seleccion: sel, tendencia: $("apTend").value, horizonte: Number($("apH").value) };
  if (fx) sp.formula = fx; else sp.serie = $("apSerie").value;
  if ($("apFrec").value) sp.frecuencia = $("apFrec").value;
  if ($("apDesde").value) sp.desde = $("apDesde").value;
  if ($("apHasta").value) sp.hasta = $("apHasta").value;
  if ($("apNa").checked) sp.faltantes = "kalman";
  if (sel === "manual") { sp.orden = nums($("apPdq").value); const e = nums($("apPdqE").value); if (e) sp.orden_estacional = e; }
  return sp;
}
function validarPropia(sp) {
  const err = [];
  const { id, s } = E.insumoModelo(sp, SRC(), window.ECO_CAT), T = s.f === "T", per = T ? 4 : 12;
  const pos = SRC().idx.map((t, i) => i).filter(i => !T || SRC().idx[i] % 12 % 3 === 2), ok = i => s.v[i] != null && Number.isFinite(s.v[i]);
  const a = pos.findIndex(ok); let b = pos.length - 1; while (b >= 0 && !ok(pos[b])) b--;
  const tramo = a < 0 ? [] : pos.slice(a, b + 1), n = tramo.filter(ok).length, falt = tramo.length - n, minimo = Math.max(30, 3 * per + 12);
  if (n < minimo) err.push(`muestra insuficiente: ${n} observaciones (mínimo ${minimo})`);
  if (falt && sp.faltantes !== "kalman") err.push(`la serie tiene ${falt} faltantes interiores y no se declaró cómo tratarlos`);
  if (sp.transformacion === "log" && tramo.some(i => ok(i) && s.v[i] <= 0)) err.push("logaritmo de valores no positivos");
  if (sp.seleccion === "manual") {
    const o = sp.orden || [];
    if (o.length !== 3 || o.some(x => !Number.isInteger(x) || x < 0) || o[0] > 6 || o[2] > 6 || o[1] > 2) err.push("orden (p, d, q) inválido: tres enteros, p y q hasta 6 y d hasta 2");
    if (sp.orden_estacional && (sp.orden_estacional.length !== 3 || sp.orden_estacional.some(x => !Number.isInteger(x) || x < 0 || x > 2))) err.push("orden estacional (P, D, Q) inválido: tres enteros de 0 a 2");
  }
  if (!Number.isInteger(sp.horizonte) || sp.horizonte < 1 || sp.horizonte > 36) err.push("el horizonte va de 1 a 36 períodos");
  return { err, id, s, n, falt, T };
}
async function armarPropia() {
  const sp = especPropia(), v = validarPropia(sp);
  if (v.err.length) throw new Error(v.err.join("; "));
  sp.huella_insumos_esperada = await sha32(E.textoInsumos(v.id, v.s, SRC().idx, sp, (LAB && LAB.version_motor) || ""));
  sp.datos = (window.ECO_MANIF || {}).id || null; sp.nombre = sp.formula || v.s.n; sp.creada = new Date().toISOString().slice(0, 16);
  return { sp, v };
}
$("apVal").addEventListener("click", async () => {
  try {
    let sp, v; try { ({ sp, v } = await armarPropia()); } catch (e) { msgAp("No se puede estimar: " + esc(e.message) + ".", "warn"); return; }
    const nom = "especificacion_" + (sp.serie || "formula").replace(/[^\w-]+/g, "_") + ".json";
    bajar(nom, JSON.stringify(sp, null, 1), "application/json");
    msgAp(`Especificación lista (${v.n} observaciones${v.falt ? ", " + v.falt + " faltantes como no observados" : ""}${v.T ? ", trimestral" : ""}). Estimala con <code>python motor/estimar.py ${esc(nom)}</code> y cargá acá el resultado.`);
  } catch (e) { msgAp("No se puede estimar: " + esc(e.message), "warn"); }
});
$("apRes").addEventListener("change", async ev => {
  const f = ev.target.files[0]; if (!f) return;
  try {
    if (f.size > E.LIMITES_RESULTADO.bytes) throw new Error("el archivo supera el tamaño máximo (5 MB)");
    const r = E.revisarJSON(await f.text()), mot = await E.verificarContrato(r, "arima", true);
    if (mot.length) throw new Error("el resultado no pasa la validación: " + mot.slice(0, 6).join("; ") + (mot.length > 6 ? " (y " + (mot.length - 6) + " más)" : ""));
    if (typeof r.version_motor !== "string") throw new Error("el archivo no trae la versión del motor");
    const k = "propio:" + (r.id || r.serie); PROPIOS[k] = r; VAL[k] = []; arInit(); $("arS").value = k; await arRun();
    const v = await vigencia(r, r.version_motor);
    const rg = A.guardarEnRegistro ? await A.guardarEnRegistro("arima", r, "importado") : null;
    msgAp("Resultado cargado: " + esc(v.texto) + (rg ? " Guardado en el registro (Observatorio → Informes)." : ""), v.estado === "vigente" ? "" : "warn");
  } catch (e) { msgAp("No se pudo cargar: " + esc(e.message), "warn"); }
  ev.target.value = "";
});
// Revisión 12, punto 110: estimación directa con el motor local (misma especificación que la línea de comandos)
E.widgetMotorLocal($("apSrv"));
let apCtl = null;
$("apLoc").addEventListener("click", async () => {
  let sp; try { ({ sp } = await armarPropia()); } catch (e) { msgAp("No se puede estimar: " + esc(e.message) + ".", "warn"); return; }
  apCtl = new AbortController(); $("apCan").hidden = false; $("apLoc").disabled = true;
  try {
    const { resultado: r, vigencia: vg } = await E.motorLocal.estimar("arima", sp, { senal: apCtl.signal, progreso: t => msgAp("Motor local: " + esc(t) + "…") });
    const k = "propio:" + (r.id || r.serie); PROPIOS[k] = r; VAL[k] = []; arInit(); $("arS").value = k; await arRun();
    const rg = A.guardarEnRegistro ? await A.guardarEnRegistro("arima", r, "motor local") : null;
    msgAp("Estimado con el motor local" + (r.desde_cache ? " (desde la caché)" : "") + ". " + esc(vg.texto) + (rg ? " Guardado en el registro (Observatorio → Informes)." : ""));
  } catch (e) { msgAp((e.message === "cancelado" ? "Estimación cancelada." : "No se pudo estimar con el motor local: " + esc(e.message) + ".") + " Si había un resultado válido, se conserva. También podés usar la línea de comandos.", "warn"); }
  finally { $("apCan").hidden = true; $("apLoc").disabled = false; apCtl = null; }
});
$("apCan").addEventListener("click", () => { if (apCtl) apCtl.abort(); });
Object.assign(A.ECOR, { ari: arRun }); Object.assign(A.ECOB, { ari: "ecoAri" });
if (A.route) A.route();
}
