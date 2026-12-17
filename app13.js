// Empresas (revisión 13, puntos 141 y 142; v27, UX-34 a UX-37): presupuesto mensual bajo escenarios. Pantalla de inicio sin
// cálculo automático, importador guiado, editor básico y flujo presupuesto → validación → exposición → escenarios → resultados.
// Todo se calcula en este navegador; los presupuestos se guardan solo en el almacenamiento local y nunca se envían.
{
const A = window.APP, { E, $, nf, esc, chart, ds } = A;
const LS = "ecoarg-beta.empresas.v2", LS1 = "ecoarg-beta.empresa.v1";
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
// Revisión 15 (177): la escritura informa por qué falló (cuota llena o almacenamiento denegado) y nada se da por guardado sin persistir
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return { ok: true }; } catch (e) { return { ok: false, error: /quota/i.test(String(e && (e.name + e.message))) ? "el almacenamiento de este navegador está lleno" : "el navegador no deja guardar (" + ((e && e.name) || "sin permiso") + ")" }; } };
const lsCrudo = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const bajar = (nombre, datos, tipo) => { const url = URL.createObjectURL(new Blob([datos], { type: tipo })), a = document.createElement("a"); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000); };
const msg = (t, warn) => { const el = $("emMsg"); el.hidden = !t; el.className = "msg" + (warn ? " aviso" : " ok"); el.textContent = t || ""; };
const num = (v, d) => v == null || !Number.isFinite(v) ? "No disponible" : nf(v, d == null ? 1 : d);
// Revisión 15 (171): el editor usa el mismo intérprete estricto que los importadores, con el formato que declara el usuario.
let fmtNum = (() => { try { return localStorage.getItem("ecoarg-beta.formatoNumeros") === "punto" ? "punto" : "es-AR"; } catch (e) { return "es-AR"; } })();
const huellaDe = o => { const t = JSON.stringify(o); let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };

/* ---------- presupuestos guardados (lista local) ---------- */
let lista = lsGet(LS), danado = null;
// un JSON dañado no se pisa: se aparta para poder descargarlo y se sigue con una lista vacía en memoria
if (!Array.isArray(lista) && lsCrudo(LS) != null) { danado = lsCrudo(LS); try { localStorage.setItem(LS + ".danado", danado); } catch (e) { /* sin espacio: queda en memoria para descargar */ } lista = []; }
else if (!Array.isArray(lista)) { const v1 = lsGet(LS1); lista = v1 && v1.presupuesto ? [{ id: "p1", fecha: new Date().toISOString(), st: v1 }] : []; if (lista.length) lsSet(LS, lista); }
let estadoGuardado = { ok: true, fecha: null, error: null };
A.empresasGuardadas = () => lista.map(x => ({ id: x.id, nombre: x.st.presupuesto.nombre, fecha: x.fecha, meses: x.st.presupuesto.meses }));
// Revisión 14 (162): cada cálculo trabaja sobre una copia inmutable de los insumos (presupuesto, escenarios, release y versión del
// motor) con su huella calculada antes del primer await. Solo el último trabajo pedido puede publicarse; exportación, PDF y registro
// usan esa copia, nunca los controles actuales.
let st = null, resultados = [], sens = null, huellaCalc = null, abiertoId = null, calc = null, jobSeq = 0, calculando = false;
// Revisión 15 (177): guardado transaccional. Se arma la lista nueva aparte (con hasta 5 revisiones anteriores de cada presupuesto),
// se intenta persistir y solo si se pudo pasa a ser la lista vigente. No se descarta ningún presupuesto en forma automática.
const guardar = () => {
  if (!st || st.demo) return estadoGuardado;
  if (!abiertoId) abiertoId = "p" + Date.now().toString(36);
  const nueva = lista.slice(), i = nueva.findIndex(x => x.id === abiertoId), ahora = new Date().toISOString();
  const copia = JSON.parse(JSON.stringify(st)), prev = i >= 0 ? nueva[i] : null;
  const revs = prev ? [{ fecha: prev.fecha, st: prev.st }].concat(prev.revs || []).filter((r, j, a) => j === 0 || JSON.stringify(r.st) !== JSON.stringify(a[j - 1].st)).slice(0, 5) : [];
  const reg = { id: abiertoId, fecha: ahora, st: copia, revs: prev && JSON.stringify(prev.st) === JSON.stringify(copia) ? prev.revs || [] : revs };
  if (i >= 0) nueva[i] = reg; else nueva.unshift(reg);
  let r = lsSet(LS, nueva);
  if (!r.ok) { const sinRevs = nueva.map(x => Object.assign({}, x, { revs: [] })); r = lsSet(LS, sinRevs); if (r.ok) { lista = sinRevs; estadoGuardado = { ok: true, fecha: ahora, error: null, aviso: "se guardó sin revisiones anteriores por falta de espacio" }; pintarGuardado(); return estadoGuardado; } }
  if (r.ok) { lista = nueva; estadoGuardado = { ok: true, fecha: ahora, error: null }; }
  else estadoGuardado = { ok: false, fecha: estadoGuardado.fecha, error: r.error };
  pintarGuardado(); return estadoGuardado;
};
function pintarGuardado() {
  const el = $("emGuard"); if (!el) return;
  if (!st || st.demo) { el.textContent = st && st.demo ? "Demostración: no se guarda." : ""; el.className = "small mute"; return; }
  if (!estadoGuardado.ok) { el.innerHTML = "<b>Cambios sin guardar:</b> " + esc(estadoGuardado.error) + '. <button class="btn alt" id="emGuardBajar">Descargar el presupuesto (JSON)</button>'; el.className = "small aviso"; return; }
  el.textContent = estadoGuardado.fecha ? "Guardado en este navegador a las " + new Date(estadoGuardado.fecha).toTimeString().slice(0, 5) + (estadoGuardado.aviso ? " (" + estadoGuardado.aviso + ")" : "") + "." : ""; el.className = "small mute";
}
document.addEventListener("click", e => { if (e.target.id === "emGuardBajar" && st) bajar((st.presupuesto.nombre || "presupuesto").replace(/[^\w-]+/g, "_") + ".json", JSON.stringify(st.presupuesto, null, 1), "application/json"); });
/* respaldo integral versionado: presupuestos (con revisiones), proyectos y fórmulas propias de este navegador, con la identidad de
   los datos; se importa sin pisar nada (un identificador repetido entra con otro nombre) */
const RESP = "ecoarg.respaldo";
function respaldo() {
  const leer = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  return { formato: RESP, version: 1, fecha: new Date().toISOString(), datos: (window.ECO_MANIF || {}).id || null, release: (window.ECO_META || {}).release || null,
    presupuestos: lista, proyectos: leer("ecoarg-beta.proyectos.v1") || [], formulas: leer("ecoarg-beta.formulas.v1") || [] };
}
A.empresasRespaldo = respaldo;
function importarRespaldo(o) {
  if (!o || o.formato !== RESP || o.version !== 1 || !Array.isArray(o.presupuestos)) throw new Error("no es un respaldo de ECONOMÍA Argentina (versión 1)");
  const malos = o.presupuestos.filter(x => !x || !x.st || !x.st.presupuesto || E.validarPresupuesto(x.st.presupuesto).length);
  if (malos.length) throw new Error(malos.length + " presupuestos del respaldo no son válidos");
  const nueva = lista.slice(), ids = new Set(nueva.map(x => x.id)); let n = 0, ren = 0;
  for (const x of o.presupuestos) { const dup = nueva.find(y => JSON.stringify(y.st) === JSON.stringify(x.st)); if (dup) continue; const c = JSON.parse(JSON.stringify(x)); if (ids.has(c.id)) { c.id = "p" + Date.now().toString(36) + n; ren++; } ids.add(c.id); nueva.push(c); n++; }
  const r = lsSet(LS, nueva); if (!r.ok) throw new Error(r.error + "; no se importó nada");
  lista = nueva;
  const extra = []; try { if (Array.isArray(o.proyectos) && o.proyectos.length) { const P = JSON.parse(localStorage.getItem("ecoarg-beta.proyectos.v1") || "[]"); const nuevos = o.proyectos.filter(p => !P.some(q => JSON.stringify(q) === JSON.stringify(p))); if (nuevos.length && lsSet("ecoarg-beta.proyectos.v1", P.concat(nuevos)).ok) extra.push(nuevos.length + " proyectos"); } } catch (e) { /* proyectos dañados: se informan abajo */ }
  if (Array.isArray(o.formulas) && o.formulas.length && A.fxImportar) { try { const f = A.fxImportar(o.formulas); if (f.nuevas) extra.push(f.nuevas + " fórmulas"); } catch (e) { extra.push("fórmulas no importadas (" + e.message + ")"); } }
  return { presupuestos: n, renombrados: ren, extra, datos: o.datos };
}

/* ---------- pantalla de inicio (UX-34): no se calcula nada hasta que el usuario elige ---------- */
function inicio() {
  $("emInicio").hidden = false; $("emTrabajo").hidden = true; $("emImpBox").hidden = true;
  if (danado) $("emRespNota").innerHTML = '<span class="aviso">La lista guardada de presupuestos estaba dañada y no se pudo leer: se apartó sin borrarla. <button class="btn alt" id="emDanBajar">Descargar la copia dañada</button></span>';
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(q => { if (q && q.quota) $("emCuota").textContent = "Este sitio usa " + nf((q.usage || 0) / 1048576, 1) + " MB de " + nf(q.quota / 1048576, 0) + " MB disponibles en este navegador."; }).catch(() => {});
  $("emMis").innerHTML = lista.length ? lista.map(x => `<li><span><b>${esc(x.st.presupuesto.nombre)}</b> <span class="small mute">${esc(x.st.presupuesto.meses[0])} a ${esc(x.st.presupuesto.meses[x.st.presupuesto.meses.length - 1])} · ${esc(String(x.fecha).slice(0, 10).split("-").reverse().join("/"))}</span></span><span><button class="btn alt" data-ab="${esc(x.id)}">Abrir</button> ${(x.revs || []).length ? ` <button class="btn alt" data-rev="${esc(x.id)}" title="Abre la versión guardada anterior como copia">Versión anterior</button>` : ""} <button class="btn alt" data-bo="${esc(x.id)}" aria-label="Borrar ${esc(x.st.presupuesto.nombre)}">Borrar</button></span></li>`).join("")
    : '<li class="small mute">Todavía no hay presupuestos guardados en este navegador.</li>';
}
$("emMis").addEventListener("click", e => {
  const a = e.target.closest("[data-ab]"), b = e.target.closest("[data-bo]");
  if (a) { const x = lista.find(z => z.id === a.dataset.ab); if (x) abrir(JSON.parse(JSON.stringify(x.st)), x.id); }
  const rv = e.target.closest("[data-rev]"); if (rv) { const x = lista.find(z => z.id === rv.dataset.rev); if (x && x.revs && x.revs[0]) { const c = JSON.parse(JSON.stringify(x.revs[0].st)); c.presupuesto.nombre += " (versión del " + String(x.revs[0].fecha).slice(0, 16).replace("T", " ") + ")"; abrir(c, null); msg("Se abrió la versión anterior como copia: al editarla se guarda como un presupuesto nuevo."); } }
  if (b && window.confirm("¿Borrar este presupuesto de este navegador? No se puede deshacer.")) { const nueva = lista.filter(z => z.id !== b.dataset.bo), r = lsSet(LS, nueva); if (r.ok) lista = nueva; else msg("No se pudo borrar: " + r.error + ".", true); inicio(); }
});
A.abrirPresupuesto = id => {const x=lista.find(z=>z.id===id);if(!x)return false;location.hash="#empresas";setTimeout(()=>abrir(JSON.parse(JSON.stringify(x.st)),x.id),0);return true;};
function abrir(nuevo, id) {
  st = nuevo; abiertoId = id || null; if (!st.escenarios) st.escenarios = E.escenariosDePartida(st.presupuesto); if (!st.refs) st.refs = [];
  resultados = []; sens = null; huellaCalc = null; calc = null; jobSeq++; calculando = false; guardar();
  $("emInicio").hidden = true; $("emImpBox").hidden = true; $("emTrabajo").hidden = false; msg("");
  pintarEditor(); pintarEscenarios(); paso("pre"); estado();
  if (A.MODS.proyectos && document.querySelector("#proyectos.on")) A.MODS.proyectos();
}
$("emVolver").addEventListener("click", () => { jobSeq++; calculando = false; inicio(); msg(""); });
$("emEj").addEventListener("click", () => abrir({ presupuesto: E.presupuestoEjemplo(), escenarios: null, demo: true }));
$("emNuevo").addEventListener("click", () => {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth() + 2, meses = Array.from({ length: 12 }, (_, i) => { const t = (y * 12 + m - 1) + i; return Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0"); });
  const MK = window.ECO_MERC || {}, cero = () => Array(12).fill(0);
  const cu = (id, nombre, tipo) => Object.assign({ id, nombre, tipo, valores: cero(), rezago_ajuste: 0, cobro_pago: { contado: 1, rezago: 0 } }, tipo === "ingreso" ? { traspaso_fx: 0, elasticidad: 0, indexacion: 0 } : { exposicion_fx: 0, indexacion: 0 });
  abrir({ presupuesto: { version: E.PRESUPUESTO_VERSION || E.presupuestoEjemplo().version, nombre: "Presupuesto nuevo", moneda: "ARS", unidad: "millones de pesos", meses, caja_inicial: 0, cxc_inicial: 0, cxp_inicial: 0,
    tipo_cambio: Array(12).fill(Math.round(MK.spot || 1000)), inflacion: Array(12).fill(2), cuentas: [cu("ventas", "Ventas", "ingreso"), cu("costos", "Costos", "costo"), cu("gastos", "Gastos", "gasto")] }, escenarios: null });
  msg("Presupuesto en blanco creado. El tipo de cambio arranca en el mayorista del " + String(MK.spotFecha || "").split("-").reverse().join("/") + " y la inflación en 2% mensual: son supuestos para editar en la tabla.");
});

/* ---------- editor básico (paso 1) ---------- */
const TIPO = { ingreso: "Ingreso", costo: "Costo", gasto: "Gasto" };
const fmtIn = v => v == null ? "" : fmtNum === "punto" ? String(+(+v).toFixed(6)) : String(+(+v).toFixed(6)).replace(".", ",");
function pintarEditor() {
  const P = st.presupuesto;
  $("emNom").value = P.nombre; $("emUnid").value = P.unidad; $("emCaja").value = P.caja_inicial || 0;
  $("emEd").tHead.innerHTML = "<tr><th style=\"text-align:left\">Cuenta</th><th>Tipo</th><th>Parte en dólares</th><th>Parte indexada</th>" + P.meses.map(m => `<th>${esc(m)}</th>`).join("") + "<th></th></tr>";
  const inp = (j, k, v, w) => `<input data-j="${j}" data-k="${k}" value="${esc(v)}" inputmode="decimal" style="width:${w || 74}px">`;
  const par = (k, t) => `<tr><td style="text-align:left"><b>${t}</b></td><td>Supuesto</td><td></td><td></td>${P[k].map((v, m) => `<td>${inp(k, m, fmtIn(v))}</td>`).join("")}<td></td></tr>`;
  $("emEd").tBodies[0].innerHTML = par("tipo_cambio", "Tipo de cambio (ARS por USD)") + par("inflacion", "Inflación mensual (%)")
    + P.cuentas.map((c, j) => `<tr><td style="text-align:left">${inp(j, "nombre", c.nombre || c.id, 170)}</td><td><select data-j="${j}" data-k="tipo">${Object.entries(TIPO).map(([k, t]) => `<option value="${k}"${c.tipo === k ? " selected" : ""}>${t}</option>`).join("")}</select></td>
      <td>${c.tipo === "ingreso" ? "–" : inp(j, "exposicion_fx", fmtIn(c.exposicion_fx || 0), 56)}</td><td>${inp(j, "indexacion", fmtIn(c.indexacion || 0), 56)}</td>${(c.valores || []).map((v, m) => `<td>${inp(j, m, fmtIn(v))}</td>`).join("")}<td><button class="btn alt" data-del="${j}" aria-label="Quitar ${esc(c.nombre || c.id)}">✕</button></td></tr>`).join("");
  $("emInfo").innerHTML = (st.demo ? '<span class="sello supuesto">Demostración: empresa ficticia</span> ' : "") + esc(`${P.nombre}: ${P.cuentas.length} cuentas, ${P.meses[0]} a ${P.meses[P.meses.length - 1]}, ${P.unidad}.`);
}
$("emEd").addEventListener("change", e => {
  const el = e.target, k = el.dataset.k, j = el.dataset.j; if (k == null) return;
  const P = st.presupuesto;
  const numero = () => { const r = E.leerNumero(el.value, fmtNum, { porcentaje: j === "inflacion" }); el.toggleAttribute("aria-invalid", !!r.error);
    if (r.error) { msg("No se tomó el valor: " + r.error + ". Corregilo o cambiá el formato de números.", true); throw r; } return r.v; };
  try {
  if (j === "tipo_cambio" || j === "inflacion") { const v = numero(); P[j][+k] = v; }
  else {
    const c = P.cuentas[+j];
    if (k === "nombre") c.nombre = el.value.trim() || c.id;
    else if (k === "tipo") { c.tipo = el.value; if (c.tipo === "ingreso") { delete c.exposicion_fx; c.traspaso_fx = c.traspaso_fx || 0; c.elasticidad = c.elasticidad || 0; } else { c.exposicion_fx = c.exposicion_fx || 0; delete c.traspaso_fx; delete c.elasticidad; } pintarEditor(); }
    else if (k === "exposicion_fx" || k === "indexacion") c[k] = numero();
    else c.valores[+k] = numero();
  }
  } catch (err) { if (err && err.error) {estado();return;} throw err; }
  msg(""); cambio();
});
$("emEd").addEventListener("click", e => { const b = e.target.closest("[data-del]"); if (!b) return; if (st.presupuesto.cuentas.length < 2) { msg("El presupuesto necesita al menos una cuenta.", true); return; } st.presupuesto.cuentas.splice(+b.dataset.del, 1); pintarEditor(); cambio(); });
$("emAdd").addEventListener("click", () => { const P = st.presupuesto; let n = P.cuentas.length + 1; while (P.cuentas.some(c => c.id === "cuenta_" + n)) n++; P.cuentas.push({ id: "cuenta_" + n, nombre: "Cuenta " + n, tipo: "gasto", valores: Array(P.meses.length).fill(0), exposicion_fx: 0, indexacion: 0, rezago_ajuste: 0, cobro_pago: { contado: 1, rezago: 0 } }); pintarEditor(); cambio(); });
for (const [id, k] of [["emNom", "nombre"], ["emUnid", "unidad"], ["emCaja", "caja_inicial"]]) $(id).addEventListener("change", e => { if (k === "caja_inicial") { const t = e.target.value.trim(), v = t === "" ? 0 : Number(t); if (!Number.isFinite(v)) { msg("La caja inicial tiene que ser un número.", true); return; } st.presupuesto[k] = v; } else st.presupuesto[k] = e.target.value.trim(); cambio(); });
$("emFmt").value = fmtNum;
$("emFmt").addEventListener("change", e => { fmtNum = e.target.value === "punto" ? "punto" : "es-AR"; try { localStorage.setItem("ecoarg-beta.formatoNumeros", fmtNum); } catch (x) { /* sin almacenamiento */ } if (st) pintarEditor(); });

/* ---------- validación (paso 2) y exposición (paso 3) ---------- */
function pintarValidacion() {
  const e = E.validarPresupuesto(st.presupuesto), P = st.presupuesto;
  $("emVal").innerHTML = e.length ? `<p class="msg aviso">Hay ${e.length} problemas que impiden calcular:</p><ul>${e.slice(0, 40).map(x => `<li class="small">${esc(x)}</li>`).join("")}</ul>`
    : `<p class="msg ok">El presupuesto pasa las validaciones: ${P.cuentas.length} cuentas, ${P.meses.length} meses consecutivos, tipo de cambio e inflación con un valor por mes, partes en dólares e indexadas entre 0 y 1 que no suman más de 1${P.deuda ? " y una deuda que no amortiza más que su saldo" : ""}.</p>`;
  return e;
}
function pintarExposicion() {
  const P = st.presupuesto, c = P.cuentas, pc = v => v == null ? "–" : nf(v * 100, 0) + "%";
  $("emCuN").textContent = P.nombre + " · " + P.meses[0] + " a " + P.meses[P.meses.length - 1] + " · " + P.unidad + " · caja inicial " + num(P.caja_inicial || 0) + (P.deuda ? " · deuda inicial " + num(P.deuda.saldo_inicial) + " al " + nf(P.deuda.tasa_mensual, 1) + "% mensual" : "");
  $("emCuT").tBodies[0].innerHTML = c.map(x => { const vals = x.valores || x.cantidades.map((q, i) => q * x.precios[i]), cp = x.cobro_pago || { contado: 1, rezago: 0 };
    return `<tr><td style="text-align:left">${esc(x.nombre || x.id)}</td><td>${TIPO[x.tipo]}</td><td>${num(vals.reduce((a, b) => a + (b || 0), 0))}</td><td>${x.tipo === "ingreso" ? "–" : pc(x.exposicion_fx || 0)}</td><td>${pc(x.indexacion || 0)}</td><td>${x.tipo === "ingreso" ? pc(x.traspaso_fx || 0) : "–"}</td><td>${pc(cp.contado)}${cp.rezago ? " (resto a " + cp.rezago + " meses)" : ""}</td></tr>`; }).join("");
}

/* ---------- escenarios (paso 4) ---------- */
const manuales = () => st.escenarios.filter(e => e.clase !== "referencia de expectativas o mercado");
function pintarEscenarios() {
  const P = st.presupuesto, opts = P.meses.map(m => `<option value="${m}">${m}</option>`).join("");
  pintarRefs(); if ($("emRefs").innerHTML && st.refs.some(r => r.release && r.release !== (window.ECO_META || {}).release)) $("emRefs").insertAdjacentHTML("afterbegin", '<p class="msg info">Algún escenario de referencia se armó con un release de datos anterior: conserva sus datos de origen. Para usar los del release actual, quitalo y agregalo de nuevo.</p>');
  $("emEsc").tBodies[0].innerHTML = manuales().map((s, i) => {
    const tc = (s.shocks || []).find(h => h.variable === "tc"), inf = (s.shocks || []).find(h => h.variable === "inflacion"), desde = (tc || inf || {}).desde || P.meses[0], pa = s.parametros || {};
    return `<tr><td><input data-i="${i}" data-k="nombre" value="${esc(s.nombre)}" maxlength="60" style="width:100%;min-height:44px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg)"></td><td><input type="number" step="any" data-i="${i}" data-k="tc" value="${tc ? tc.magnitud : 0}"></td>
      <td><input type="number" step="any" data-i="${i}" data-k="inf" value="${inf ? inf.magnitud : 0}"></td><td><select data-i="${i}" data-k="desde" style="min-width:110px">${opts.replace(`value="${desde}"`, `value="${desde}" selected`)}</select></td>
      <td><input type="number" step="0.05" min="0" max="1" data-i="${i}" data-k="tras" value="${pa.traspaso_fx != null ? pa.traspaso_fx : ""}" placeholder="de cada cuenta"></td><td><input type="number" step="1" min="0" max="6" data-i="${i}" data-k="rez" value="${pa.rezago_ajuste != null ? pa.rezago_ajuste : ""}" placeholder="de cada cuenta"></td></tr>`;
  }).join("");
}
function leerEscenarios() {
  const P = st.presupuesto;
  st.escenarios = manuales().map((s, i) => {
    const v = k => { const el = document.querySelector(`#emEsc [data-i="${i}"][data-k="${k}"]`); return el ? el.value : ""; }, n = k => { const x = v(k).trim(); return x === "" ? null : Number(x); };
    const desde = v("desde") || P.meses[0], tc = n("tc") || 0, inf = n("inf") || 0, tras = n("tras"), rez = n("rez");
    const mec = (tc ? "Tipo de cambio " + (tc > 0 ? "+" : "") + tc + "% contra el presupuesto" : "Sin desvío del tipo de cambio") + (inf ? "; inflación " + (inf > 0 ? "+" : "") + inf + " puntos mensuales" : "") + " desde " + desde + "; se trasladan según la exposición declarada de cada cuenta";
    return { version: E.ESCENARIO_VERSION, nombre: v("nombre").trim() || "Escenario " + (i + 1), tipo: "escenario", clase: "supuesto de usuario", mecanismo: mec, fuente: "supuesto del usuario, editable", probabilidad: null,
             shocks: [].concat(tc ? [{ variable: "tc", desde, magnitud: tc }] : [], inf ? [{ variable: "inflacion", desde, magnitud: inf }] : []),
             parametros: Object.assign({}, tras != null ? { traspaso_fx: tras } : {}, rez != null ? { rezago_ajuste: rez } : {}) };
  }).concat((st.refs || []).map(r => r.escenario));
}
$("emEsc").addEventListener("change", () => { leerEscenarios(); cambio(); });
/* escenarios de referencia (revisión 14, 141 y 142): REM y futuros con linaje; nunca se extrapola sin un supuesto del usuario */
const MK = window.ECO_MERC || {};
const refDatos = tipo => tipo === "rem"
  ? { enc: "20" + A.REMB.enc.slice(-2) + "-" + String(["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"].indexOf(A.REMB.enc.slice(0, 3)) + 1).padStart(2, "0"), encTexto: A.REMB.enc, m: A.REMB.m, e12: A.REMB.e12,
      // Revisión 15 (173): todos los nodos publicados del REM, sin años fijos en el código
      tc: Object.entries(MK.remTC || {}).map(([mes, v]) => ({ mes, v })).sort((a, b) => a.mes < b.mes ? -1 : 1), spot: { mes: (MK.spotFecha || MK.fechaFut).slice(0, 7), fecha: MK.spotFecha, v: MK.spot } }
  : { fecha: MK.fechaFut, spot: { mes: (MK.spotFecha || MK.fechaFut).slice(0, 7), fecha: MK.spotFecha, v: MK.spot }, fut: (MK.fut || []).map(f => ({ mes: f[1].slice(0, 7), v: f[2] })) };
let pide = null;
function agregarRef(tipo, opc) {
  if (tipo === "mercado" && MK.spotFecha !== MK.fechaFut) { msg("No se arma el escenario de futuros: el spot y los futuros son de ruedas distintas.", true); return; }
  const datos = refDatos(tipo), r = E.escenarioReferencia(st.presupuesto, tipo, datos, opc || {});
  if (r.escenario == null) {
    const f = r.faltan[0]; if (f.variable === "inicio") { msg(f.texto, true); return; }
    pide = { tipo, opc: opc || {}, variable: f.variable };
    $("emRefPide").hidden = false; $("emRefPide").innerHTML = `<p class="small" style="margin:0 0 6px">${esc(f.texto)}</p><label>${f.variable === "infDespues" ? "Inflación mensual supuesta (%)" : "Devaluación mensual supuesta (%)"}<input type="number" step="any" id="emRefVal"></label> <button class="btn" id="emRefOk">Agregar con este supuesto</button> <button class="btn alt" id="emRefNo">Cancelar</button>`;
    $("emRefVal").focus(); return;
  }
  pide = null; $("emRefPide").hidden = true;
  const e = E.validarEscenario(r.escenario, st.presupuesto); if (e.length) { msg("El escenario de referencia queda fuera de dominio: " + e.slice(0, 2).join("; "), true); return; }
  // se guardan los datos de la fuente usados: un release nuevo no cambia en forma retroactiva el escenario guardado
  st.refs = (st.refs || []).filter(x => x.tipo !== tipo).concat([{ tipo, opc: opc || {}, datos, release: (window.ECO_META || {}).release || null, escenario: r.escenario, linaje: r.linaje }]);
  leerEscenarios(); pintarEscenarios(); cambio(); msg("Se agregó el escenario «" + r.escenario.nombre + "». Revisá su linaje antes de calcular.");
}
$("emRefPide").addEventListener("click", e => {
  if (e.target.id === "emRefNo") { pide = null; $("emRefPide").hidden = true; return; }
  if (e.target.id !== "emRefOk" || !pide) return; const v = Number($("emRefVal").value); if ($("emRefVal").value.trim() === "" || !Number.isFinite(v)) { $("emRefVal").focus(); return; }
  agregarRef(pide.tipo, Object.assign({}, pide.opc, { [pide.variable]: v }));
});
$("emRefRem").addEventListener("click", () => agregarRef("rem"));
$("emRefFut").addEventListener("click", () => agregarRef("mercado"));
function pintarRefs() {
  const L = (st && st.refs) || [];
  $("emRefRem").textContent = "Agregar escenario REM (encuesta de " + A.REMB.enc + ")"; $("emRefFut").textContent = "Agregar escenario de futuros (rueda del " + String(MK.fechaFut || "").split("-").reverse().join("/") + ")";
  $("emRefs").innerHTML = L.map((r, i) => `<div class="ficha" style="margin-top:10px"><p><span class="sello supuesto">Referencia</span> <b>${esc(r.escenario.nombre)}</b> <button class="btn alt" data-qref="${i}" style="float:right">Quitar</button></p><p class="small"><b>Fuente:</b> ${esc(r.linaje.fuente)} · <b>Horizonte:</b> ${esc(r.linaje.horizonte)}</p>${r.linaje.nodos ? `<p class="small"><b>Nodos de la fuente:</b> ${esc(r.linaje.nodos)}</p>` : ""}<p class="small"><b>Transformación:</b> ${esc(r.linaje.transformacion)}</p><p class="small"><b>Extensión supuesta:</b> ${esc(r.linaje.extension)}</p></div>`).join("");
}
$("emRefs").addEventListener("click", e => { const b = e.target.closest("[data-qref]"); if (!b) return; st.refs.splice(+b.dataset.qref, 1); leerEscenarios(); pintarEscenarios(); cambio(); });

/* ---------- resultado vigente (UX-37): huella de los insumos y exportación bloqueada si cambiaron ---------- */
const huellaActual = () => huellaDe([st.presupuesto, st.escenarios]);
const edicionInvalida=()=>!!$("emEd").querySelector("[aria-invalid]");
const vigente = () => !edicionInvalida() && resultados.length > 0 && !calculando && huellaCalc === huellaActual();
function estado() {
  const ok = vigente();
  for (const id of ["emXls", "emPdf", "emReg"]) $(id).disabled = !ok;
  $("emCalc").disabled = edicionInvalida(); $("emCalc").textContent = calculando ? "Calculando… (volver a calcular)" : "Calcular escenarios";
  $("emEstado").className = "msg " + (ok ? "ok" : "aviso");
  $("emEstado").textContent = calculando ? "Calculando con los insumos del momento en que tocaste «Calcular». Si cambiás algo mientras tanto, ese resultado no se publica como vigente."
    : ok ? `Resultado vigente: calculado el ${new Date(calc.fecha).toLocaleString("es-AR")} con el presupuesto y los escenarios actuales (release de datos ${calc.release}, huella ${calc.huella}).`
    : resultados.length ? "Cambios pendientes: el presupuesto o los escenarios cambiaron después del cálculo. Los resultados de abajo corresponden al cálculo anterior; volvé a calcular para actualizarlos y poder exportar."
    : "Todavía no se calcularon los escenarios: andá al paso 4 y tocá «Calcular escenarios».";
}
// si cambia el presupuesto, los escenarios de referencia se rehacen con los MISMOS datos de la fuente que se guardaron
function refrescarRefs() {
  if (!st || !st.refs || !st.refs.length) return;
  const quitados = [];
  st.refs = st.refs.filter(x => { const r = E.escenarioReferencia(st.presupuesto, x.tipo, x.datos, x.opc); if (!r.escenario || E.validarEscenario(r.escenario, st.presupuesto).length) { quitados.push(x.escenario.nombre); return false; } x.escenario = r.escenario; x.linaje = r.linaje; return true; });
  st.escenarios = manuales0().concat(st.refs.map(x => x.escenario));
  if (quitados.length) msg("Se quitaron escenarios de referencia que ya no cubren el presupuesto: " + quitados.join(", ") + ". Volvé a agregarlos y completá el supuesto que falta.", true);
}
const manuales0 = () => st.escenarios.filter(e => e.clase !== "referencia de expectativas o mercado");
function cambio() { refrescarRefs(); guardar(); estado(); if (!$("emP-val").hidden) pintarValidacion(); if (!$("emP-exp").hidden) pintarExposicion(); }
async function calcular() {
  if(edicionInvalida()){msg("Corregí las celdas inválidas del presupuesto antes de calcular.",true);estado();return;}
  leerEscenarios();
  const e = E.validarPresupuesto(st.presupuesto); if (e.length) { paso("val"); msg("El presupuesto no pasa la validación: revisá el paso 2.", true); return; }
  // copia inmutable y huella ANTES del primer await
  const snap = Object.freeze({ presupuesto: JSON.parse(JSON.stringify(st.presupuesto)), escenarios: JSON.parse(JSON.stringify(st.escenarios)) });
  const job = ++jobSeq, huella = huellaDe([snap.presupuesto, snap.escenarios]), release = (window.ECO_META || {}).release || "sin release", motor = E.PRESUPUESTO_VERSION || "empresas";
  calculando = true; estado();
  try {
    const rs = []; for (const s of snap.escenarios) { rs.push(await E.calcularEscenario(snap.presupuesto, s)); if (job !== jobSeq) return; }
    const se = await E.sensibilidadEmpresa(snap.presupuesto, snap.escenarios[1] || snap.escenarios[0], {});
    if (job !== jobSeq) return;  // lo reemplazó un pedido posterior o se cambió de presupuesto: se descarta
    resultados = rs; sens = se; huellaCalc = huella; calc = { snap, huella, release, motor, fecha: Date.now(), job };
    calculando = false; guardar(); paso("res");
    msg(huellaCalc === huellaActual() ? "Escenarios calculados. Las identidades contables cierran en los " + rs.length + "." : "El cálculo terminó, pero los insumos cambiaron mientras tanto: el resultado queda como anterior y no se puede exportar.", huellaCalc !== huellaActual());
  } catch (err) {
    if (job !== jobSeq) return;
    calculando = false; msg("El cálculo falló y no se publicó: " + err.message + (resultados.length ? ". Se conservan los resultados anteriores, rotulados como tales." : ""), true);
  }
  estado();
}
$("emCalc").addEventListener("click", calcular);

/* ---------- resultados (paso 5): resumen, resultados, caja, sensibilidad ---------- */
function pintarResultados() {
  const P = calc ? calc.snap.presupuesto : st.presupuesto, R = resultados; if (!R.length) { $("emRes").tBodies[0].innerHTML = ""; return; }
  $("emRes").tBodies[0].innerHTML = R.map(r => { const c = r.filas.caja_final, mn = Math.min(...c), k = c.indexOf(mn);
    return `<tr><td style="text-align:left">${esc(r.nombre)}</td><td>${num(r.totales.ebitda)}</td><td>${r.totales.margen == null ? "No disponible" : nf(r.totales.margen * 100, 1) + "%"}</td><td>${num(mn)}</td><td>${esc(P.meses[k])}</td><td>${mn < 0 ? num(-mn) : "No hace falta"}</td><td>${num(r.totales.caja_final)}</td></tr>`; }).join("");
  $("emCmp").tBodies[0].innerHTML = R.map(r => `<tr><td>${esc(r.nombre)}</td><td>${num(r.totales.ebitda)}</td><td>${r.totales.margen == null ? "–" : num(r.totales.margen * 100) + "%"}</td><td>${num(r.totales.caja_final)}</td><td>${num(r.dolares.caja_final[r.meses.length - 1] * (E.escalaARS(r.presupuesto.unidad) || NaN), 0)}</td><td>${num(r.totales.cxc_final)}</td><td>${num(r.totales.cxp_final)}</td><td>${num(r.reales.ebitda.reduce((a, b) => a + b, 0))}</td></tr>`).join("");
  chart("emC1", { type: "line", data: { labels: P.meses, datasets: R.map((r, i) => ds(r.nombre, r.filas.caja_final, i)) } });
  chart("emC2", { type: "line", data: { labels: P.meses, datasets: R.map((r, i) => ds(r.nombre, r.filas.ebitda, i)) } });
  if (sens) { $("emSen").tHead.innerHTML = "<tr><th>Traspaso</th>" + sens.rezago.map(r => `<th>Rezago ${r}</th>`).join("") + "</tr>"; $("emSen").tBodies[0].innerHTML = sens.filas.map((f, i) => `<tr><td>${nf(sens.traspaso[i], 2)}</td>${f.map(x => `<td>${num(x.ebitda)}</td>`).join("")}</tr>`).join(""); }
}
const sel = (barra, attr, pre, k) => { $(barra).querySelectorAll("button").forEach(b => { const on = b.dataset[attr] === k; b.setAttribute("aria-pressed", String(on)); $(pre + b.dataset[attr]).hidden = !on; }); };
function paso(k) {
  sel("emPasos", "p", "emP-", k);
  if (k === "val") pintarValidacion(); if (k === "exp") pintarExposicion(); if (k === "res") { pintarResultados(); estado(); }
}
$("emPasos").addEventListener("click", e => { const b = e.target.closest("button[data-p]"); if (b) paso(b.dataset.p); });
$("emResT").addEventListener("click", e => { const b = e.target.closest("button[data-r]"); if (b) { sel("emResT", "r", "emR-", b.dataset.r); pintarResultados(); } });

/* ---------- exportación: solo con resultados vigentes ---------- */
const exigir = () => { if (vigente()) return true; estado(); msg("No se exporta: los resultados no corresponden al presupuesto y los escenarios actuales. Volvé a calcular.", true); return false; };
$("emXls").addEventListener("click", () => { if (exigir()) bajar("escenarios_empresa.xlsx", E.xlsxEmpresa(calc.snap.presupuesto, resultados), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); });
$("emPdf").addEventListener("click", () => { if (exigir()) bajar("escenarios_empresa.pdf", E.pdfEmpresa(calc.snap.presupuesto, resultados, sens), "application/pdf"); });
$("emReg").addEventListener("click", async () => {
  if (!exigir() || !E.registro) return;
  try { for (const r of resultados) await E.registro.guardar("escenario", r, { origen: "Empresas", etiqueta: calc.snap.presupuesto.nombre + " · " + r.nombre + " (huella " + calc.huella + ")" }); if (A.pintarRegistro) A.pintarRegistro(); msg("Se guardaron " + resultados.length + " escenarios en Proyectos (registro de resultados de este navegador)."); }
  catch (e) { msg("No se guardaron: " + e.message, true); }
});
$("emJson").addEventListener("click", () => bajar("presupuesto.json", JSON.stringify(st.presupuesto, null, 1), "application/json"));

/* ---------- importador guiado (UX-35) ---------- */
let imp = null;
const CAMPO_TXT = { id: "Código de la cuenta", nombre: "Nombre de la cuenta", tipo: "Tipo (ingreso, costo, gasto)", exposicion_fx: "Parte en dólares", indexacion: "Parte indexada", traspaso_fx: "Traspaso al precio", elasticidad: "Elasticidad", rezago_ajuste: "Rezago de ajuste", contado: "Parte al contado", rezago_cobro_pago: "Rezago de cobro o pago" };
function pintarImportacion() {
  const F = imp.todas.slice(imp.enc), cab = (F[0] || []).map(h => E.mesDeEncabezado(h) || h), m = imp.mapa; imp.filas = F;
  const opc = sel_ => '<option value="">(no está en el archivo)</option>' + cab.map((h, i) => `<option value="${i}"${sel_ === i ? " selected" : ""}>${esc(String(h === "" ? "columna " + (i + 1) : h))}</option>`).join("");
  $("emMap").tBodies[0].innerHTML = E.CAMPOS_IMPORTACION.map(k => `<tr><td style="text-align:left">${CAMPO_TXT[k]}</td><td style="text-align:left"><select data-mc="${k}">${opc(m.campos[k])}</select></td></tr>`).join("");
  $("emMeses").textContent = m.meses.length ? "Meses reconocidos: " + m.meses.length + " (" + m.meses[0].mes + " a " + m.meses[m.meses.length - 1].mes + ")." : "No se reconocieron columnas de mes: los encabezados tienen que ser meses, como 2027-01, ene-27 o una fecha de Excel.";
  const V = E.validarFilas(F, m, imp.sep, imp.enc, imp.fmt), tieneP = id => F.slice(1).some((f, j) => V[j] && V[j].estado === "parámetro" && String(f[m.campos.id != null ? m.campos.id : m.campos.nombre]).trim().toLowerCase() === id);
  const falta = { tc: !tieneP("tipo_cambio"), inf: !tieneP("inflacion"), caja: !tieneP("caja_inicial") };
  $("emSup").hidden = !falta.tc && !falta.inf && !falta.caja;
  $("emSupTc").closest("label").hidden = !falta.tc; $("emSupInf").closest("label").hidden = !falta.inf; $("emSupCaja").closest("label").hidden = !falta.caja;
  const MK = window.ECO_MERC || {}, RB = A.REMB || {};
  if (falta.tc && $("emSupTc").value === "" && MK.spot) $("emSupTc").value = Math.round(MK.spot);
  if (falta.inf && $("emSupInf").value === "" && RB.m) $("emSupInf").value = RB.m[0];
  $("emSupNota").textContent = "Valores sugeridos: " + (falta.tc ? "mayorista del " + String(MK.spotFecha || "").split("-").reverse().join("/") : "") + (falta.tc && falta.inf ? " e " : "") + (falta.inf ? "inflación mensual esperada por el REM para el mes próximo" : "") + ". Cambialos por los de tu presupuesto.";
  const MAX = 60, cols = cab.map((h, i) => i);
  $("emPrev").tHead.innerHTML = "<tr><th>Fila</th><th style=\"text-align:left\">Estado</th>" + cols.map(i => `<th>${esc(String(cab[i]))}</th>`).join("") + "</tr>";
  $("emPrev").tBodies[0].innerHTML = F.slice(1, MAX + 1).map((f, j) => { const r = V[j] || { estado: "error", errores: [] }, cls = r.estado === "error" ? ' style="background:var(--aviso)"' : "";
    return `<tr${cls}><td>${j + 2 + imp.enc}</td><td style="text-align:left">${r.estado === "error" ? "Error: " + esc(r.errores.join("; ")) : r.estado === "ok" ? "Cuenta" : r.estado === "parámetro" ? "Supuesto" : "Vacía (se ignora)"}</td>${cols.map(i => `<td>${esc(String(f[i] == null ? "" : typeof f[i] === "number" ? nf(f[i], Math.abs(f[i]) < 10 ? 2 : 0) : f[i]))}</td>`).join("")}</tr>`; }).join("");
  const nE = V.filter(r => r.estado === "error").length, nC = V.filter(r => r.estado === "ok").length;
  $("emPrevRes").textContent = `${nC} cuentas válidas, ${nE} filas con error${F.length - 1 > MAX ? " (se muestran las primeras " + MAX + " filas)" : ""}.`;
  $("emImpOk").disabled = nE > 0 || !nC || !m.meses.length;
}
$("emMap").addEventListener("change", e => { const k = e.target.dataset.mc; if (!k) return; if (e.target.value === "") delete imp.mapa.campos[k]; else imp.mapa.campos[k] = +e.target.value; pintarImportacion(); });
$("emImp").addEventListener("change", async ev => {
  const f = ev.target.files[0]; ev.target.value = ""; if (!f) return;
  if (f.size > 5e6) { msg("El archivo supera 5 MB.", true); return; }
  try {
    if (/\.json$/i.test(f.name)) { const p = JSON.parse(await f.text()), e = E.validarPresupuesto(p); if (e.length) throw new Error(e.slice(0, 4).join("; ")); abrir({ presupuesto: p, escenarios: null }); msg("Presupuesto cargado desde " + f.name + "."); return; }
    const xlsx = /\.xlsx$/i.test(f.name), bytes = xlsx ? new Uint8Array(await f.arrayBuffer()) : null;
    let filas = xlsx ? await E.filasDeXlsx(bytes) : E.filasDeCsv(await f.text());
    // en un libro se propone la primera hoja visible que tenga encabezados de mes (portadas e instrucciones se saltean)
    if (xlsx) for (const h of filas.hojas) { const F = h === filas.hoja ? filas : await E.filasDeXlsx(bytes, h); if (F.length > 1 && (F[E.filaEncabezado(F)] || []).some(x => E.mesDeEncabezado(x))) { filas = F; break; } }
    if (filas.length < 2 && !xlsx) throw new Error("el archivo no tiene filas de datos");
    imp = { nombre: f.name.replace(/\.[^.]+$/, ""), archivo: f.name, bytes, todas: filas, sep: filas.sep, enc: E.filaEncabezado(filas), fmt: xlsx ? fmtNum : E.formatoDeSeparador(filas.sep) };
    $("emImpFmt").value = imp.fmt;
    imp.mapa = E.mapearColumnas(filas[imp.enc]);
    $("emHojaL").hidden = !xlsx; $("emHoja").innerHTML = xlsx ? filas.hojas.map(h => `<option${h === filas.hoja ? " selected" : ""}>${esc(h)}</option>`).join("") : "";
    $("emEnc").value = imp.enc + 1;
    $("emImpArch").textContent = f.name + (xlsx ? " (" + filas.hojas.length + " hojas visibles)" : "") + ". El archivo se lee en este navegador y no se envía; no se ejecutan fórmulas, macros ni vínculos.";
    $("emSupTc").value = ""; $("emSupInf").value = "";
    $("emInicio").hidden = true; $("emImpBox").hidden = false; msg(""); pintarImportacion();
  } catch (e) { msg("No se pudo leer el archivo: " + e.message, true); }
});
$("emImpCan").addEventListener("click", () => { imp = null; inicio(); });
$("emImpFmt").addEventListener("change", e => { if (!imp) return; imp.fmt = e.target.value === "punto" ? "punto" : "es-AR"; pintarImportacion(); });
$("emHoja").addEventListener("change", async () => {
  try { const filas = await E.filasDeXlsx(imp.bytes, $("emHoja").value); imp.todas = filas; imp.enc = E.filaEncabezado(filas); imp.mapa = E.mapearColumnas(filas[imp.enc] || []); $("emEnc").value = imp.enc + 1; pintarImportacion(); }
  catch (e) { msg("No se pudo leer la hoja: " + e.message, true); }
});
$("emEnc").addEventListener("change", () => { const n = Math.max(1, Math.min(imp.todas.length - 1, Math.round(+$("emEnc").value || 1))); imp.enc = n - 1; $("emEnc").value = n; imp.mapa = E.mapearColumnas(imp.todas[imp.enc] || []); pintarImportacion(); });
$("emImpOk").addEventListener("click", () => {
  try {
    const n = id => { const v = $(id).value.trim(); return v === "" ? null : Number(v); };
    const p = E.presupuestoDesdeFilas(imp.filas, imp.mapa, imp.nombre, { tipo_cambio: n("emSupTc"), inflacion: n("emSupInf"), caja_inicial: n("emSupCaja") }, imp.sep, imp.enc, imp.fmt);
    const e = E.validarPresupuesto(p); if (e.length) throw new Error(e.slice(0, 4).join("; "));
    const nom = imp.nombre; imp = null; abrir({ presupuesto: p, escenarios: null }); msg("Presupuesto importado desde " + nom + ". Revisalo en los pasos 1 a 3 antes de calcular.");
  } catch (e) { msg("No se cargó: " + e.message, true); }
});
$("emPlantX").addEventListener("click", () => bajar("plantilla_presupuesto.xlsx", E.plantillaXlsx(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
$("emPlant").addEventListener("click", () => {
  const P = E.presupuestoEjemplo(), M = P.meses, fila = (a, vals) => a.concat(vals).join(";"), v = "parametro", g = ["", "", "", "", "", "", ""];
  const L = [["id", "nombre", "tipo", "exposicion_fx", "indexacion", "traspaso_fx", "elasticidad", "rezago_ajuste", "contado", "rezago_cobro_pago"].concat(M).join(";"),
    fila(["caja_inicial", "", v].concat(g), [P.caja_inicial]), fila(["tipo_cambio", "", v].concat(g), P.tipo_cambio), fila(["inflacion", "", v].concat(g), P.inflacion.map(x => String(x).replace(".", ","))),
    fila(["deuda_saldo", "", v].concat(g), [P.deuda.saldo_inicial]), fila(["deuda_tasa", "", v].concat(g), [String(P.deuda.tasa_mensual).replace(".", ",")]), fila(["deuda_amortizacion", "", v].concat(g), P.deuda.amortizacion), fila(["deuda_desembolsos", "", v].concat(g), P.deuda.desembolsos)]
    .concat(P.cuentas.map(c => fila([c.id, c.nombre, c.tipo, c.exposicion_fx || "", c.indexacion || "", c.traspaso_fx || "", c.elasticidad || "", c.rezago_ajuste || 0, String(c.cobro_pago.contado).replace(".", ","), c.cobro_pago.rezago], c.valores)));
  bajar("plantilla_presupuesto.csv", "﻿" + L.join("\r\n") + "\r\n", "text/csv");
});

let listo = false;
A.MODS.empresas = () => { if (!listo) { listo = true; inicio(); } else if (st && !$("emP-res").hidden) pintarResultados(); };
A.empresaActual = () => st && { st, resultados, vigente: vigente(), calc, calculando };
$("emRespBajar").addEventListener("click", () => bajar("respaldo_economia_argentina_" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(respaldo(), null, 1), "application/json"));
$("emRespCargar").addEventListener("change", async ev => {
  const f = ev.target.files[0]; ev.target.value = ""; if (!f) return;
  try { const r = importarRespaldo(JSON.parse(await f.text())); inicio(); msg("Respaldo importado: " + r.presupuestos + " presupuestos" + (r.renombrados ? " (" + r.renombrados + " con otro identificador para no pisar los existentes)" : "") + (r.extra.length ? ", " + r.extra.join(", ") : "") + "." + (r.datos && r.datos !== ((window.ECO_MANIF || {}).id || null) ? " El respaldo se hizo con otros datos (" + r.datos + "): los resultados se recalculan con los actuales." : "")); }
  catch (e) { msg("No se importó el respaldo: " + e.message + ".", true); }
});
document.addEventListener("click", e => { if (e.target.id === "emDanBajar" && danado) bajar("presupuestos_danados.json", danado, "application/json"); });
}
