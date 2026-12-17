// Cointegración de Johansen y VECM (revisión 09, punto 98). Muestra los resultados del motor Python (motor/cointegracion.py),
// verifica la huella combinada de los insumos contra los datos publicados y no reestima nada en el navegador.
// Revisión 12, punto 109: VECM configurable (2 a 4 variables) estimado por el motor local o por la línea de comandos.
{
const A = window.APP, { E, $, nf, esc, chart, ds } = A, CO = window.ECO_COINT;
const tile = (l, v, d, key) => A.tile(esc(l), esc(v), esc(d || ""), key);
let SRc = null;
const SRC = () => SRc || (SRc = E.buildSeries(window.ECO_DATA, window.ECO_CAT));
const pctxt = p => p == null ? "–" : p < 0.001 ? "<0,001" : nf(p, 3);
async function sha32(t) { if (!(window.crypto && crypto.subtle)) throw new Error("este navegador no permite calcular huellas en esta página"); const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 32); }
const esp = v => v == null ? "" : typeof v === "boolean" ? (v ? 1 : 0) : Array.isArray(v) ? v.join(",") : v;
function ciInit() {
  if (!CO) { $("ciConc").innerHTML = '<span class="msg warn">No están los resultados de cointegración (cointegracion_resultados.js).</span>'; return false; }
  if (!$("ciS").options.length || $("ciS").options.length !== Object.keys(CO.modelos).length + Object.keys(PROPIOS).length) {
    const v = $("ciS").value;
    $("ciS").innerHTML = Object.keys(CO.modelos).map(k => `<option value="${esc(k)}">${esc(CO.modelos[k].nombre)}</option>`).join("") + Object.keys(PROPIOS).map(k => `<option value="${esc(k)}">Propio: ${esc(PROPIOS[k].nombre)}</option>`).join("");
    if (v) $("ciS").value = v;
  }
  return true;
}
const PROPIOS = {};
const modelo = k => (CO && CO.modelos[k]) || PROPIOS[k];
const verificar = (k, m) => E.vigenciaVecm(m, SRC(), window.ECO_CAT, CO);  // compartida con los informes (core6)
const ocultar = si => Array.from($("ciTiles").parentElement.children).forEach(c => { if (c.id !== "ciConc") c.style.display = si ? "none" : ""; });
const VAL = {};  // revisión 11, punto 115: cada resultado se valida contra su contrato antes de mostrarse
async function ciRun() {
  E.invalidarNativo?.("ecoCoi");
  if (!ciInit()) return;
  const k = $("ciS").value, m = modelo(k);
  if (!m || !m.rango) { $("ciConc").textContent = "Este ejemplo no tiene un resultado válido publicado."; return; }
  if (!(k in VAL)) { try { VAL[k] = await E.verificarContrato(m, "vecm", true); } catch (e) { VAL[k] = ["no se pudo verificar: " + e.message]; } }
  if ($("ciS").value !== k) return;
  if (VAL[k].length) {
    ocultar(true); $("ciMeta").textContent = ""; $("ciVig").textContent = "";
    $("ciConc").innerHTML = '<span class="msg warn">Este resultado no se muestra porque no cumple su contrato: ' + VAL[k].slice(0, 5).map(esc).join("; ") + ".</span>"; return;
  }
  E.capturarNativo?.("ecoCoi","vecm",m);
  ocultar(false);
  const V = m.variables.map(v => v.serie), vv = $("ciV").value, vi = $("ciI").value;
  $("ciV").innerHTML = m.variables.map(v => `<option value="${esc(v.serie)}">${esc(v.nombre)}</option>`).join(""); if (V.includes(vv)) $("ciV").value = vv;
  $("ciI").innerHTML = m.variables.map(v => `<option value="${esc(v.serie)}">${esc(v.nombre)}</option>`).join(""); if (V.includes(vi)) $("ciI").value = vi;
  const pub = m.estado_publicacion === "último válido" ? ` Se muestra el último resultado válido: la corrida del ${m.fallo.fecha} falló (${m.fallo.motivos.join("; ")}).` : "";
  $("ciMeta").textContent = (PROPIOS[k] ? "Resultado propio (motor local o importado: íntegro, no autenticado). " + (m.justificacion ? "Justificación declarada: " + m.justificacion + ". " : "") : "") + `Cointegración ${CO.version} · statsmodels ${m.versiones.statsmodels} · Python ${m.versiones.python} · calculado el ${m.calculado}.${pub} Muestra común continua ${m.muestra.desde} a ${m.muestra.hasta} (${m.muestra.n} períodos). ${m.deterministico.charAt(0).toUpperCase() + m.deterministico.slice(1)}.`;
  $("ciVig").textContent = "Verificando los insumos…"; verificar(k, m).then(v => { if ($("ciS").value === k) $("ciVig").textContent = v.texto; });
  const R = m.rango, sens = R.sensibilidad_rezagos || {};
  $("ciTiles").innerHTML = [tile("Rango (traza al 5%)", String(R.traza_5), R.coinciden ? "El máximo autovalor da el mismo" : "El máximo autovalor da " + R.max_autovalor_5, true),
    tile("Rezagos del VECM", String(m.rezagos.k_ar_diff), "Por " + m.rezagos.criterio + " (BIC " + m.rezagos.bic + ", HQ " + m.rezagos.hqic + ")"),
    tile("Robustez a los rezagos", R.robusto ? "Mismo rango" : "Cambia el rango", Object.entries(sens).map(([c, x]) => c + " " + x.k_ar_diff + " → " + x.rango_traza).join(" · ")),
    tile("Diagnóstico de residuos", m.diagnostico ? "p = " + pctxt(m.diagnostico.blancura.p) : "–", m.diagnostico ? "Blancura (Portmanteau, " + m.diagnostico.blancura.rezagos + " rezagos); normalidad p = " + pctxt(m.diagnostico.normalidad.p) : "Sin VECM")].join("");
  const ori = m.orientacion || {};
  $("ciAvisos").innerHTML = (ori.tipo === "exploratorio" ? `<p class="msg warn"><b>Resultado exploratorio.</b> ${esc(ori.texto)}</p>` : "") + (m.avisos || []).map(a => `<p class="msg warn">${esc(a)}</p>`).join("");
  $("ciRango").tBodies[0].innerHTML = R.tabla.map(f => `<tr><td>r ≤ ${f.r0}</td><td>${nf(f.traza, 2)}</td><td>${nf(f.traza_crit[1], 2)}</td><td>${nf(f.max_autovalor, 2)}</td><td>${nf(f.max_crit[1], 2)}</td></tr>`).join("");
  const alt = m.alternativa_experimental;
  $("ciRangoN").textContent = "Resultado estándar: valores críticos tabulados del 95% (" + m.deterministico + "). Se rechaza la hipótesis nula cuando el estadístico supera el valor crítico." + (R.robusto ? "" : " El rango cambia con el número de rezagos: la conclusión no es robusta.") + (alt ? " Alternativa experimental, informada aparte: con valores críticos simulados para series sin deriva (" + alt.criticos.replicas + " réplicas, traza crítica " + nf(alt.criticos.traza, 2) + "), el rango sería " + alt.traza_5 + "." : "");
  $("ciInt").tBodies[0].innerHTML = m.variables.map(v => { const I = m.integracion[v.serie]; return `<tr><td style="text-align:left">${esc(v.nombre)}${v.transformacion === "log" ? " (log)" : ""}</td><td>${pctxt(I.niveles.adf_p)}</td><td>${pctxt(I.niveles.kpss_p)}</td><td>${pctxt(I.diferencias.adf_p)}</td><td style="text-align:left">${esc(I.lectura)}</td></tr>`; }).join("");
  $("ciConc").textContent = "Orientación: " + (ori.tipo || "–") + ". " + m.conclusion + " " + m.interpretacion;
  $("ciModelo").hidden = !m.modelo;
  if (!m.modelo) return;
  const M = m.modelo, r = M.beta[0].length;
  $("ciAB").tBodies[0].innerHTML = m.variables.map((v, i) => `<tr><td style="text-align:left">${esc(v.nombre)}</td><td>${M.beta[i].map(b => nf(b, 4)).join(" / ")}</td><td>${M.beta_ee[i].map(b => b ? nf(b, 4) : "–").join(" / ")}</td><td>${M.alpha[i].map(a => nf(a, 4)).join(" / ")}</td><td>${M.alpha_ee[i].map(a => nf(a, 4)).join(" / ")}</td></tr>`).join("");
  $("ciABN").textContent = `Relación${r > 1 ? "es" : ""} de largo plazo: ${M.relacion.join("; ")} (${M.normalizacion}). α mide cuánto corrige cada variable un desvío de esa relación por período: un α negativo y significativo en la variable normalizada indica que vuelve al equilibrio.`;
  const P = m.pronostico, h = P.historia, c = $("ciV").value, n = h.periodos.length, pad = a => Array(n).fill(null).concat(a);
  chart("ciC1", { type: "line", data: { labels: h.periodos.concat(P.periodos), datasets: [ds("Observado", h.series[c].concat(P.periodos.map(() => null)), 0, { pointRadius: 0 }), ds("Pronóstico", pad(P.series[c].media), 1, { borderDash: [5, 4], pointRadius: 0 }),
    ds("95% inferior", pad(P.series[c].inf95), 2, { pointRadius: 0, borderWidth: 1, borderDash: [2, 3] }), ds("95% superior", pad(P.series[c].sup95), 2, { pointRadius: 0, borderWidth: 1, borderDash: [2, 3] })] }, options: { scales: { x: { ticks: { maxTicksLimit: 10 } } } } });
  $("ciN1").textContent = P.nota;
  const I = m.impulso_respuesta, imp = $("ciI").value;
  chart("ciC2", { type: "line", data: { labels: Array.from({ length: I.periodos }, (_, i) => i), datasets: V.map((resp, j) => ds("Respuesta de " + resp, I.respuestas[resp + "←" + imp], j, { pointRadius: 0 })) }, options: { scales: { x: { title: { display: true, text: m.frecuencia === "T" ? "Trimestres" : "Meses" } } } } });
  $("ciIrfN").textContent = I.identificacion + " Es una descripción de la dinámica bajo esa identificación, no un efecto causal.";
}
$("ciCod").addEventListener("click", () => { const m = modelo($("ciS").value); if (!m) return; const url = URL.createObjectURL(new Blob([m.codigo], { type: "text/x-python" })), a = document.createElement("a"); a.href = url; a.download = "vecm_" + m.id + ".py"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500); });
["ciS", "ciV", "ciI"].forEach(id => $(id).addEventListener("change", ciRun));
/* ---------- VECM propio (punto 109) ---------- */
const cvMsg = (t, warn) => { $("vqMsg").innerHTML = t ? `<p class="msg${warn ? " warn" : ""}">${t}</p>` : ""; };
function cvInit() {
  if ($("vqS1").options.length) return;
  const S = SRC().S, ks = Object.keys(S).filter(k => S[k].v && S[k].v.filter(v => v != null).length >= 40).sort((a, b) => String(S[a].n).localeCompare(String(S[b].n), "es"));
  const ops = ks.map(k => `<option value="${esc(k)}">${esc(S[k].n)}</option>`).join("");
  ["vqS1", "vqS2"].forEach((id, i) => { $(id).innerHTML = ops; $(id).value = ["ccl", "mep"][i]; });
  ["vqS3", "vqS4"].forEach(id => { $(id).innerHTML = '<option value="">—</option>' + ops; });
}
function cvEspec() {
  const vs = [1, 2, 3, 4].map(i => ({ serie: $("vqS" + i).value, transformacion: $("vqT" + i).value })).filter(v => v.serie);
  const ent = id => $(id).value === "" ? null : Number($(id).value);
  const sp = { version: "vecm-spec-v1", variables: vs, desde: $("vqDesde").value || null, hasta: $("vqHasta").value || null, frecuencia: $("vqFq").value || null,
               rezagos: ent("vqRez"), rango: ent("vqRan"), deterministico: $("vqDet").value, horizonte: ent("vqH") || 12, justificacion: $("vqJus").value.trim() || null };
  const err = [];
  if (vs.length < 2) err.push("hacen falta al menos dos variables");
  if (new Set(vs.map(v => v.serie)).size !== vs.length) err.push("una variable aparece dos veces");
  if (sp.rezagos != null && !(Number.isInteger(sp.rezagos) && sp.rezagos >= 0 && sp.rezagos <= 12)) err.push("rezagos: entero de 0 a 12");
  if (sp.rango != null && !(Number.isInteger(sp.rango) && sp.rango >= 0 && sp.rango <= vs.length)) err.push("rango: entero de 0 a " + vs.length);
  if (!(Number.isInteger(sp.horizonte) && sp.horizonte >= 1 && sp.horizonte <= 36)) err.push("horizonte: de 1 a 36");
  if (sp.desde && sp.hasta && sp.desde > sp.hasta) err.push("las fechas están invertidas");
  if (sp.justificacion && (sp.justificacion.length < 20 || sp.justificacion.length > 600)) err.push("la justificación va de 20 a 600 caracteres");
  for (const v of vs) { try { E.insumoModelo(Object.assign({}, v, sp.frecuencia ? { frecuencia: sp.frecuencia } : {}), SRC(), window.ECO_CAT); } catch (e) { err.push(v.serie + ": " + e.message); } }
  if (err.length) throw new Error(err.join("; "));
  sp.datos = (window.ECO_MANIF || {}).id || null; sp.creada = new Date().toISOString().slice(0, 16);
  return sp;
}
async function cvMostrar(r, origen) {
  const mot = await E.verificarContrato(r, "vecm", true);
  if (mot.length) throw new Error("el resultado no pasa la validación: " + mot.slice(0, 4).join("; "));
  const k = "propio:" + r.id; PROPIOS[k] = r; VAL[k] = []; ciInit(); $("ciS").value = k; await ciRun();
  return k;
}
let cvCtl = null;
$("vqLoc").addEventListener("click", async () => {
  cvInit(); let sp; try { sp = cvEspec(); } catch (e) { cvMsg("No se puede estimar: " + esc(e.message) + ".", true); return; }
  cvCtl = new AbortController(); $("vqCan").hidden = false; $("vqLoc").disabled = true;
  try {
    const { resultado: r, vigencia: vg } = await E.motorLocal.estimar("vecm", sp, { senal: cvCtl.signal, progreso: t => cvMsg("Motor local: " + esc(t) + "…") });
    await cvMostrar(r); if (A.guardarEnRegistro) await A.guardarEnRegistro("vecm", r, "motor local"); cvMsg("Estimado con el motor local" + (r.desde_cache ? " (desde la caché)" : "") + ". Orientación: " + esc(r.orientacion.tipo) + ". " + esc(vg.texto));
  } catch (e) { cvMsg((e.message === "cancelado" ? "Estimación cancelada." : "No se pudo estimar con el motor local: " + esc(e.message) + ".") + " Si había un resultado válido, se conserva.", true); }
  finally { $("vqCan").hidden = true; $("vqLoc").disabled = false; cvCtl = null; }
});
$("vqCan").addEventListener("click", () => { if (cvCtl) cvCtl.abort(); });
$("vqVal").addEventListener("click", () => {
  cvInit(); let sp; try { sp = cvEspec(); } catch (e) { cvMsg("No se puede estimar: " + esc(e.message) + ".", true); return; }
  const nom = "especificacion_vecm_" + sp.variables.map(v => v.serie).join("_").replace(/[^\w-]+/g, "_") + ".json";
  const url = URL.createObjectURL(new Blob([JSON.stringify(sp, null, 1)], { type: "application/json" })), a = document.createElement("a"); a.href = url; a.download = nom; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
  cvMsg("Especificación lista. Estimala con <code>python motor/estimar_vecm.py " + esc(nom) + "</code> y cargá acá el resultado.");
});
$("vqRes").addEventListener("change", async ev => {
  const f = ev.target.files[0]; if (!f) return;
  try {
    if (f.size > E.LIMITES_RESULTADO.bytes) throw new Error("el archivo supera el tamaño máximo (5 MB)");
    const r = E.revisarJSON(await f.text()); await cvMostrar(r); if (A.guardarEnRegistro) await A.guardarEnRegistro("vecm", r, "importado");
    const v = await verificar(null, r); cvMsg("Resultado cargado: " + esc(v.texto), v.estado !== "vigente");
  } catch (e) { cvMsg("No se pudo cargar: " + esc(e.message), true); }
  ev.target.value = "";
});
$("vqBox").addEventListener("toggle", () => { if ($("vqBox").open) { cvInit(); if (!$("vqSrv").childElementCount) E.widgetMotorLocal($("vqSrv")); } });
Object.assign(A.ECOR, { coi: ciRun }); Object.assign(A.ECOB, { coi: "ecoCoi" });
if (A.route) A.route();
}
