// v16: explorador de series (catálogo universal, fichas, favoritos, comparador, frecuencia común, transformaciones, fórmulas propias,
// exportación) y conversor de tasas.
{
const A = window.APP, { E, SR, $, nf, sg, esc, PAL, chart, ds, tile } = A, S = SR.S, idx = SR.idx;
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* el navegador no deja guardar: queda en memoria */ } };
const download = (name, text, type) => { const url = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" })), a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500); };

/* Revisión 15 (168): registro central del catálogo. Las altas, cambios y bajas de series (fórmulas propias) se notifican a quien
   mantiene un índice (buscador global, listas y selectores), que lo reconstruye en el momento. */
A.catalogo = A.catalogo || (() => { const subs = []; let version = 0; return { suscribir: fn => subs.push(fn), notificar: (tipo, clave) => { version++; subs.forEach(fn => { try { fn(tipo, clave, version); } catch (e) { /* un suscriptor con error no frena a los demás */ } }); }, version: () => version }; })();
/* ================= Fórmulas propias (motor común de core6.js: frecuencia, unidad, linaje y dominio) ================= */
const CATP = () => window.ECO_CAT;
const FXK = "ecoarg-beta.formulas.v1";
// Registra (o actualiza) una serie en todos los selectores (Observatorio y Econometría) sin rehacer la página.
function registrar(k, grupo = "Mis fórmulas") {
  const o = `<option value="${k}">${esc(S[k].n)}</option>`;
  ["obsA", "obsB", "fS"].forEach(id => { const el = $(id); if (!el) return; const op = el.querySelector(`option[value="${k}"]`); if (op) op.textContent = S[k].n; else el.insertAdjacentHTML("beforeend", o); });
  const y = $("tsY");
  if (y) { const op = y.querySelector(`option[value="${k}"]`); if (op) op.textContent = S[k].n; else { let g = y.querySelector(`optgroup[label="${grupo}"]`); if (!g) { y.insertAdjacentHTML("beforeend", `<optgroup label="${grupo}"></optgroup>`); g = y.querySelector(`optgroup[label="${grupo}"]`); } g.insertAdjacentHTML("beforeend", o); } }
  const x = $("tsX"); if (x) { const inp = x.querySelector(`input[value="${k}"]`); if (inp) inp.parentElement.lastChild.textContent = S[k].n; else x.insertAdjacentHTML("beforeend", `<label><input type="checkbox" value="${k}">${esc(S[k].n)}</label>`); }
  ["OBS", "TSV"].forEach(L => { if (A[L] && !A[L].includes(k)) A[L].push(k); }); if (A.TSALL && !A.TSALL.includes(k)) A.TSALL.push(k);
}
function crearFormula(f, persist = true) {
  const existia = !!S[f.key];
  const r = E.formula.crear(f.expr, S, idx.length, { idx, SR, CAT: CATP() });
  const k = f.key;
  S[k] = Object.assign({ n: f.nombre, deriv: true, formula: f.expr, fx: true, invalidos: r.invalidos, motor: r.motor, reglaFx: r.regla, avisos: r.avisos }, E.formula.serie(r));
  if (f.unidad) S[k].u = f.unidad;
  if (f.regla && f.regla !== "auto" && r.f !== "T") { S[k].agg = f.regla; delete S[k].recBase; delete S[k].coc; }
  registrar(k);
  if (persist) { const L = lsGet(FXK, []).filter(z => z.key !== k); L.push({ key: f.key, nombre: f.nombre, expr: f.expr, unidad: f.unidad || "", regla: f.regla || "auto" }); lsSet(FXK, L); }
  A.catalogo.notificar(existia ? "cambio" : "alta", k);
  return r;
}
// quita una serie de todos los selectores (la operación inversa de registrar)
function desregistrar(k) {
  ["obsA", "obsB", "fS", "tsY"].forEach(id => { const el = $(id); const op = el && el.querySelector(`option[value="${CSS.escape(k)}"]`); if (op) op.remove(); });
  const inp = $("tsX") && $("tsX").querySelector(`input[value="${CSS.escape(k)}"]`); if (inp) inp.parentElement.remove();
  ["OBS", "TSV", "TSALL"].forEach(L => { if (A[L]) { const i = A[L].indexOf(k); if (i >= 0) A[L].splice(i, 1); } });
}
// dependientes directos e indirectos de una serie: otras fórmulas y proyectos guardados que la usan
A.fxDependientes = k => {
  const L = lsGet(FXK, []), usa = d => E.formula.tokens(d.expr).filter(z => z.t === "id").map(z => z.v), out = new Set(), pend = [k];
  while (pend.length) { const x = pend.pop(); L.forEach(d => { if (!out.has(d.key) && d.key !== k && usa(d).includes(x)) { out.add(d.key); pend.push(d.key); } }); }
  let proyectos = []; try { proyectos = (JSON.parse(localStorage.getItem("ecoarg-beta.proyectos.v1") || "[]") || []).filter(p => JSON.stringify(p).includes('"' + k + '"')).map(p => p.nombre || p.id); } catch (e) { /* sin almacenamiento */ }
  return { formulas: [...out], proyectos };
};
// baja segura: no se borra una fórmula de la que dependen otras (no quedan resultados huérfanos); los proyectos que la usan se avisan
A.fxBorrar = k => {
  const dep = A.fxDependientes(k);
  if (dep.formulas.length) return { ok: false, motivo: "otras fórmulas dependen de ella: " + dep.formulas.join(", ") + ". Borrá primero esas fórmulas." };
  lsSet(FXK, lsGet(FXK, []).filter(z => z.key !== k)); delete S[k]; desregistrar(k); A.catalogo.notificar("baja", k);
  return { ok: true, proyectos: dep.proyectos };
};
// Definiciones de fórmulas que usa un proyecto, con sus dependencias transitivas (revisión 07, punto 77)
A.fxDefs = usados => {
  const L = lsGet(FXK, []), K = new Map(L.map(d => [d.key, d])), out = new Map();
  const agrega = k => { if (out.has(k) || !K.has(k)) return; const d = K.get(k); E.formula.tokens(d.expr).filter(z => z.t === "id").forEach(z => agrega(z.v)); out.set(k, { key: d.key, nombre: d.nombre, expr: d.expr, unidad: d.unidad || "", regla: d.regla || "auto", motor: 1, huella: E.formula.huella(d), deps: E.formula.tokens(d.expr).filter(z => z.t === "id" && S[z.v]).map(z => z.v) }); };
  usados.forEach(agrega);
  return [...out.values()];
};
// Importa las fórmulas de un proyecto: orden topológico, conflicto de identificador sin sobrescribir, referencias válidas
A.fxImportar = defs => {
  if (!Array.isArray(defs) || !defs.length) return { ok: true, nuevas: 0 };
  const orden = E.formula.ordenar(defs); let nuevas = 0;
  for (const d of orden) {
    if (d.huella && E.formula.huella(d) !== d.huella) throw new Error("la fórmula «" + d.key + "» no coincide con su huella");
    const loc = lsGet(FXK, []).find(z => z.key === d.key);
    if (S[d.key] && !S[d.key].fx) throw new Error("el identificador «" + d.key + "» ya es una serie de la plataforma");
    if (loc || S[d.key]) { if (loc && E.formula.huella(loc) === E.formula.huella(d)) continue; throw new Error("conflicto: la fórmula «" + d.key + "» ya existe en este navegador con otra definición; renombrala o borrala para importar el proyecto (no se sobrescribe)"); }
    crearFormula(d, true); nuevas++;
  }
  REG = regs(); fxLista();
  return { ok: true, nuevas };
};

lsGet(FXK, []).forEach(f => { try { crearFormula(f, false); } catch (e) { /* una fórmula guardada que ya no vale se ignora */ } });

/* ================= Explorador ================= */
const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const FAVK = "ecoarg-beta.favoritas.v1";
let fav = new Set(lsGet(FAVK, [])), sel = [], ficha = null, rango = 0;
// Revisión 14 (UX-29 y UX-30): transformación y eje por serie; «Aplicar a todas» solo es un atajo
const trSel = {}, ejeSel = {};
const trDe = k => trSel[k] || "niv";
const regs = () => {
  const R = E.catalogoSeries(SR, window.ECO_DATA, window.ECO_CAT);
  Object.keys(S).filter(k => S[k].fx).forEach(k => { const r = R.find(z => z.key === k); if (r) Object.assign(r, { categoria: "Mis fórmulas", id: "formula:" + k, fx: true, nota: "Fórmula: " + S[k].formula }); });
  R.forEach(r => { r._q = norm([r.nombre, r.key, r.catKey, r.id, r.fuente, r.categoria, (r.etiquetas || []).join(" "), r.unidad, sinonimos(r), fuenteDe(r)].join(" ")); });
  return R;
};
const FREQ = { M: "Mensual", T: "Trimestral", D: "Diaria" };
const ORG = { datosgob: "datos.gob.ar", bcra: "BCRA", bcracamb: "BCRA", argdatos: "ArgentinaDatos", fred: "FRED (Reserva Federal de St. Louis)" };
// sinónimos de uso habitual para el buscador (revisión 14): se buscan por nombre, sinónimo o fuente
const SIN = [[/\bmep\b/i, "dolar bolsa mep"], [/contado con liqui|\bccl\b/i, "ccl cable contado con liquidacion"], [/mayorista|a3500/i, "dolar oficial tipo de cambio mayorista a3500"], [/\bipc\b|precios al consumidor/i, "inflacion precios ipc"],
  [/\bemae\b/i, "actividad economica pbi mensual"], [/badlar/i, "tasa plazo fijo mayorista"], [/reservas/i, "reservas bcra dolares"], [/riesgo pa|embi/i, "riesgo pais embi spread"], [/salario/i, "sueldos remuneraciones"], [/desocup/i, "desempleo"], [/\bblue\b|informal/i, "dolar blue paralelo"]];
function sinonimos(r) { const t = (r.nombre || "") + " " + (r.key || ""); return SIN.filter(([re]) => re.test(t)).map(z => z[1]).join(" "); }
// Estado de una serie (revisión 07, punto 79): un dato viejo nunca se presenta como vigente. Se informan la discontinuidad en la
// fuente, el error de la última consulta y la demora respecto del mes en curso.
const metaCat = r => (((window.ECO_CAT || {}).series || {})[r.raw || r.catKey || r.key]) || {};
const estado = r => {
  if (r.sinDatos) return r.error ? "Sin datos: " + r.error.detalle : "Catalogada; llega con la primera actualización";
  const m = metaCat(r), hoy = new Date().getFullYear() * 12 + new Date().getMonth();
  const e = E.estadoSerie(m, r.hasta - (r.f === "T" ? 2 : 0), r.f, hoy);
  return "Último dato " + (r.f === "T" ? E.labQ(r.hasta) : E.lab(r.hasta)) + ". " + e.texto;
};
let REG = regs();
function initFiltros() {
  const cats = [...new Set(REG.map(r => r.categoria))].sort((a, b) => a.localeCompare(b, "es"));
  $("xpCat").innerHTML = '<option value="">Todas</option>' + cats.map(c => `<option>${esc(c)}</option>`).join("");
}
// Paginación e índice de búsqueda (revisión 06, punto 69): cada registro guarda su texto normalizado y la tabla muestra una página.
const PAG = 50; let pagina = 0, ultimoFiltro = "";
let catalogoPrueba = null; // solo para medir la escala con catálogos sintéticos
function lista() {
  const q = norm($("xpQ").value).split(/\s+/).filter(Boolean), c = $("xpCat").value, f = $("xpF").value, o = $("xpO").value, sf = $("xpFav").checked;
  const firma = [q.join(" "), c, f, o, sf].join("|"); if (firma !== ultimoFiltro) { pagina = 0; ultimoFiltro = firma; }
  const R = E.buscar(REG.filter(r => (!c || r.categoria === c) && (!f || r.f === f) && (!o || (o === "pub" ? !r.derivada && !r.sinDatos : o === "der" ? r.derivada && !r.fx : o === "fx" ? r.fx : r.sinDatos)) && (!sf || fav.has(r.key || r.catKey))), $("xpQ").value);
  const np = Math.max(1, Math.ceil(R.length / PAG)); pagina = Math.min(pagina, np - 1);
  $("xpN").textContent = `${R.length} de ${REG.length} series. ${REG.filter(r => !r.derivada && !r.sinDatos).length} publicadas por sus fuentes, ${REG.filter(r => r.derivada && !r.fx).length} derivadas, ${REG.filter(r => r.fx).length} fórmulas propias y ${REG.filter(r => r.sinDatos).length} catalogadas que se completan con la primera actualización.`;
  $("xpTab").tBodies[0].innerHTML = R.slice(pagina * PAG, (pagina + 1) * PAG).map(r => { const k = r.key || r.catKey, on = sel.includes(r.key); return `<tr data-k="${esc(k)}" class="${ficha === k ? "on" : ""}"><td><button class="star${fav.has(k) ? " on" : ""}" data-fav="${esc(k)}" aria-label="Favorita">${fav.has(k) ? "★" : "☆"}</button></td><td style="text-align:left;cursor:pointer" data-fi="${esc(k)}" tabindex="0"><b>${esc(r.nombre)}</b><br><span class="small mute">${esc(r.unidad || "")}${r.sinDatos ? "" : " · " + E.lab(r.desde) + " a " + E.lab(r.hasta)}${r.parcial ? " · parcial " + esc(r.parcial.per) : ""}${metaCat(r).discontinuada ? ' · <b class="dn">discontinuada</b>' : metaCat(r).error ? ' · <b class="dn">falló la última consulta</b>' : ""}</span></td><td style="text-align:left" class="small">${esc(fuenteDe(r))}</td><td>${(FREQ[r.f] || "").slice(0, 3)}.</td><td>${r.key ? `<input type="checkbox" data-cmp="${esc(r.key)}"${on ? " checked" : ""}${!on && sel.length >= 8 ? " disabled" : ""} aria-label="Comparar ${esc(r.nombre)}">` : ""}</td></tr>`; }).join("");
  $("xpPag").innerHTML = np > 1 ? `<button class="btn alt" data-pg="0"${pagina ? "" : " disabled"}>« Primera</button><button class="btn alt" data-pg="${pagina - 1}"${pagina ? "" : " disabled"}>‹ Anterior</button><span class="small">Página ${pagina + 1} de ${np} · filas ${pagina * PAG + 1} a ${Math.min(R.length, (pagina + 1) * PAG)} de ${R.length}</span><button class="btn alt" data-pg="${pagina + 1}"${pagina < np - 1 ? "" : " disabled"}>Siguiente ›</button><button class="btn alt" data-pg="${np - 1}"${pagina < np - 1 ? "" : " disabled"}>Última »</button>` : "";
  return { total: R.length, paginas: np, pagina };
}
// Prueba de escala: reemplaza el catálogo por uno sintético y mide (solo la usan las pruebas automáticas)
A.xpEscala = n => { const t0 = performance.now(), cat = { series: {} }; for (let i = 0; i < n; i++) cat.series["syn" + i] = { nombre: "Serie sintética " + i, fuente: "prueba", id: "syn:" + i, unidad: "x", f: i % 3 ? "M" : "T", tipo: "indice", categoria: "Sintética " + (i % 20), etiquetas: ["prueba", "lote" + (i % 50)] };
  const R = E.catalogoSeries(SR, window.ECO_DATA, cat); R.forEach(r => { r._q = norm([r.nombre, r.key, r.catKey, r.id, r.fuente, r.categoria, (r.etiquetas || []).join(" "), r.unidad].join(" ")); });
  const real = REG; REG = R.concat(real.filter(r => !r.sinDatos)); const t1 = performance.now(); $("xpQ").value = ""; const a = lista(); const filasDom = $("xpTab").tBodies[0].rows.length; const t2 = performance.now(); $("xpQ").value = "sintética " + (n - 1); const b = lista(); const t3 = performance.now();
  const out = { registros: REG.length, total: a.total, paginas: a.paginas, filasDom, hallada: b.total >= 1 && $("xpTab").tBodies[0].textContent.includes("Serie sintética " + (n - 1)), msIndice: t1 - t0, msLista: t2 - t1, msBusqueda: t3 - t2, bytesCatalogo: JSON.stringify(cat).length };
  REG = real; $("xpQ").value = ""; lista(); return out; };
function verFicha(k) {
  ficha = k; const r = REG.find(z => (z.key || z.catKey) === k); if (!r) return;
  const x = r.key ? S[r.key] : null, ult = [];
  if (x) for (let i = x.v.length - 1; i >= 0 && ult.length < 12; i--) if (x.v[i] != null) ult.push([idx[i], x.v[i]]);
  const meta = (window.ECO_CAT && window.ECO_CAT.series && window.ECO_CAT.series[r.raw || r.dep || r.catKey]) || {};
  const fila = (a, b) => b ? `<tr><td style="text-align:left">${a}</td><td style="text-align:left">${b}</td></tr>` : "";
  const ulv = ult.length ? ult[0] : null, fi = A.fichaIndicador && r.key ? A.fichaIndicador(r.key) : null;
  $("xpFicha").innerHTML = `<h3>${esc(r.nombre)}</h3><p><span class="et">${esc(fi ? fi.estado : r.derivada ? "Calculado" : "Publicado")}</span> ${esc(fuenteDe(r))} · ${esc(r.unidad || "sin unidad")} · ${esc((FREQ[r.f] || "").toLowerCase())}${r.sinDatos ? "" : " · " + E.lab(r.desde) + " a " + (r.f === "T" ? E.labQ(r.hasta) : E.lab(r.hasta))}</p>`
    + (ulv ? `<p>Último valor: <b>${nf(ulv[1], Math.abs(ulv[1]) < 100 ? 2 : 0)}</b> (${x.f === "T" ? E.labQ(ulv[0]) : E.lab(ulv[0])})</p>` : "")
    + `<p class="small mute">${esc(estado(r))}</p><details class="meto"><summary>Ficha completa y metodología</summary><table class="stack"><tbody>${fila("Identificador", esc(r.id))}${fila("Fuente", esc(r.fuente || meta.fuente || ""))}${fila("Identificador en la fuente", esc(r.id_original || meta.id_original || ""))}${fila("Unidad", esc(r.unidad || ""))}${fila("Frecuencia", (FREQ[r.f] || "") + (r.fn && r.fn !== r.f ? ", nativa " + (FREQ[r.fn] || r.fn).toLowerCase() : ""))}${fila("Tipo", esc(r.tipo || ""))}${fila("Categoría", esc(r.categoria))}${fila("Etiquetas", esc((r.etiquetas || []).join(", ")))}${fila("Cobertura", r.sinDatos ? "" : E.lab(r.desde) + " a " + E.lab(r.hasta) + " (" + r.n + " observaciones)")}${fila("Estado", esc(estado(r)))}${fila("Dato parcial", r.parcial ? esc(r.parcial.per + ": " + nf(r.parcial.v, 2) + " con datos hasta " + r.parcial.corte + " (no entra en las estimaciones)") : "")}${fila("Imputaciones", r.imp ? esc(r.imp.join(", ") + " (solo las usa la derivada que lo declara)") : "")}${fila("Regla para pasar a trimestral", r.key && S[r.key] ? esc(E.reglaAgreg(r.key, SR, window.ECO_CAT).etiqueta) : "")}${fila("Se calcula a partir de", r.derivada ? esc(x && x.formula ? x.formula : (r.dep || "")) : "")}${fila("Notas de auditoría", (metaCat(r).notas_auditoria || []).map(esc).join("<br>"))}${fila("Procedencia por tramo", meta.origen ? esc(meta.origen.map(o => o.fuente + " " + o.desde + " a " + o.hasta).join("; ")) : "")}${fila("Última consulta a la fuente", esc(meta.ultima_consulta || ""))}${fila("Licencia", esc(r.licencia || meta.licencia || ""))}${fila("Nota", esc(r.nota || ""))}</tbody></table></details>`
    + (ult.length ? `<details class="meto"><summary>Últimos 12 datos</summary><table class="stack"><tbody>${ult.map(([t, v]) => `<tr><td>${x.f === "T" ? E.labQ(t) : E.lab(t)}</td><td>${nf(v, Math.abs(v) < 100 ? 2 : 0)}</td></tr>`).join("")}</tbody></table></details>` : "")
    + (NATIVAS.has(r.raw || r.catKey) ? `<p style="margin:10px 0 0"><button class="btn alt" data-nat="${esc(r.raw || r.catKey)}">Ver los datos diarios</button></p><div id="xpNat"></div>` : "")
    + (r.key ? `<p style="margin:10px 0 0"><button class="btn alt" data-add="${esc(r.key)}">${sel.includes(r.key) ? "Quitar del comparador" : "Agregar al comparador"}</button>${r.fx ? ` <button class="btn alt" data-delfx="${esc(r.key)}">Borrar fórmula</button>` : ""}</p>` : "");
  lista();
}
// Especificación del análisis (revisión 06, punto 68): el gráfico, el CSV y la regresión salen del mismo objeto y del mismo motor.
function espec() {
  const trs = sel.map(trDe), comunTr = trs.every(t => t === trs[0]) ? trs[0] : null;
  return { version: E.ESPEC_VERSION, motor: "core6", series: sel.map(k => ({ k, tr: trDe(k), eje: ejeSel[k] || "auto" })), transformacion: comunTr || "mixta", frecuencia: $("xpFq").value, meses: rango || null,
           faltantes: "se excluyen; la muestra común usa solo períodos con todas las series", datos: E.dataId().id, release: (window.ECO_META || {}).release || null, creado: new Date().toISOString() };
}
const TRN = { niv: "nivel", vp: "variación % contra el período anterior", vi: "variación % interanual", b100: "índice, primer período común = 100", log: "logaritmo", dif: "diferencia contra el período anterior" };
/* Organismo que publica la serie; las calculadas por la plataforma nombran el organismo de la serie de origen. */
function fuenteDe(r) {
  const meta = (window.ECO_META || {}).series && window.ECO_META.series[r.raw || r.dep] || {}, f0 = r.fuente || meta.fuente || "";
  const f = ORG[f0] || f0 || (String(r.id || "").split(":")[0] in ORG ? ORG[String(r.id).split(":")[0]] : "");
  if (r.fx) return "Mi fórmula";
  return r.derivada ? "Cálculo propio" + (f ? " sobre " + f : "") : f || "–";
}
const TRCORTO = { niv: "Nivel", vp: "Var. % período", vi: "Var. % interanual", b100: "Índice = 100", log: "Logaritmo", dif: "Diferencia", pm3: "Prom. móvil 3", pm12: "Prom. móvil 12", sm12: "Suma móvil 12" };
// Revisión 15 (165): la unidad resultante distingue el horizonte de las variaciones (contra el período anterior o interanual), así
// dos porcentajes de distinta naturaleza no comparten eje.
// una serie en «%» declara su horizonte (mensual, interanual o anual) según su definición, para no mezclar tasas de distinta naturaleza
const uBase = k => { const u = S[k].u || "", n = S[k].n || ""; if (u !== "%") return u; return "%" + (/interanual/i.test(n) ? " interanual" : /mensual/i.test(n) ? " mensual" : /trimestral|trimestre/i.test(n) ? " trimestral" : /anual|TNA|TEA/i.test(n) ? " anual" : ""); };
const unidadTr = (k, tr) => tr === "vp" ? "% contra el período anterior" : tr === "vi" ? "% interanual" : tr === "b100" ? "índice" : tr === "log" ? "logaritmo" : tr === "sm12" ? uBase(k) + ", suma de 12 meses" : tr === "dif" ? uBase(k) + ", diferencia" : uBase(k);
const esTasa = (k, tr) => tr === "vp" || tr === "vi" || (tr !== "b100" && tr !== "log" && /%|pp|pb/.test(S[k].u || ""));
function pintarSel() {
  $("xpSel").innerHTML = sel.length ? sel.map((k, i) => `<div class="xr" data-k="${esc(k)}"><span class="sw" style="background:${PAL[i % PAL.length]}"></span><b title="${esc(S[k].n)}">${esc(S[k].n)}</b>
    <select data-tr aria-label="Transformación de ${esc(S[k].n)}">${Object.entries(TRCORTO).map(([v, t]) => `<option value="${v}"${trDe(k) === v ? " selected" : ""}>${t}</option>`).join("")}</select>
    <select data-eje aria-label="Eje de ${esc(S[k].n)}"><option value="auto"${(ejeSel[k] || "auto") === "auto" ? " selected" : ""}>Eje automático</option><option value="izq"${ejeSel[k] === "izq" ? " selected" : ""}>Eje izquierdo</option><option value="der"${ejeSel[k] === "der" ? " selected" : ""}>Eje derecho</option></select>
    <span class="mv"><button data-up aria-label="Subir"${i ? "" : " disabled"}>↑</button><button data-down aria-label="Bajar"${i < sel.length - 1 ? "" : " disabled"}>↓</button><button data-quitar="${esc(k)}" aria-label="Quitar ${esc(S[k].n)}">✕</button></span></div>`).join("")
    : '<p class="note" style="margin:0">Agregá hasta 8 series desde la lista o con el buscador global.</p>';
}
let paneles = [];
function comparar() {
  const fqSel = $("xpFq").value; pintarSel();
  const borrar = id => { if (A.CH[id]) { A.CH[id].destroy(); delete A.CH[id]; } };
  const borrarExtra = () => { Object.keys(A.CH).filter(id => /^xpChart\d+$/.test(id)).forEach(borrar); $("xpPaneles").innerHTML = ""; };
  if (!sel.length) { borrar("xpChart"); borrarExtra(); paneles = []; $("xpNota").textContent = ""; $("xpCor").innerHTML = '<p class="note">Elegí al menos dos series con período común.</p>'; $("xpDatos").tHead.innerHTML = ""; $("xpDatos").tBodies[0].innerHTML = ""; $("xpMet").innerHTML = ""; return null; }
  const sp = espec(), z = E.aplicarEspec(sp, SR, window.ECO_CAT), { fq, V: M, I, comun } = z, trs = z.trs;
  if (trs.includes("b100")) sp.base = z.base;
  const lab = i => fq === "T" ? E.labQ(idx[i]) : E.lab(idx[i]);
  /* Revisión 15 (165): las series se agrupan por unidad resultante (dimensión, escala, transformación y horizonte). Cada eje lleva
     una sola unidad; cada panel, hasta dos unidades; si hay más grupos se agregan paneles. Tasas y niveles van en paneles
     distintos. «Un solo eje» solo se aplica si todas las series tienen la misma unidad (por ejemplo, todas en base 100). */
  const unid = sel.map((k, j) => unidadTr(k, trs[j])), grupos = [...new Set(unid)], tasaG = g => sel.some((k, j) => unid[j] === g && esTasa(k, trs[j]));
  const pedirUno = $("xpEsc").value === "uno", unoValido = pedirUno && grupos.length === 1;
  const lado = g => { const v = sel.map((k, j) => unid[j] === g ? ejeSel[k] : null).filter(x => x && x !== "auto"); return v[0] || "auto"; };
  const armar = gs => { const out = []; for (let i = 0; i < gs.length; i += 2) out.push(gs.slice(i, i + 2)); return out; };
  const pgs = unoValido ? [grupos] : armar(grupos.filter(g => !tasaG(g))).concat(armar(grupos.filter(tasaG)));
  const separar = pgs.length > 1;
  const titulo = gs => gs.map(g => g || "sin unidad").join(" · ");
  const dibujar = (cv, gs) => {
    let izq = gs[0], der = gs[1] || null; if (der && (lado(izq) === "der" || lado(der) === "izq")) [izq, der] = [der, izq];
    const js = sel.map((_, j) => j).filter(j => gs.includes(unid[j])), eje = j => unid[j] === izq ? "y0" : "y1", scales = { x: { ticks: { maxTicksLimit: 10 } } };
    scales.y0 = { position: "left", title: { display: true, text: izq || "" } };
    if (der) scales.y1 = { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: der } };
    chart(cv, { type: "line", data: { labels: I.map(lab), datasets: js.map(j => ds(S[sel[j]].n + (trs[j] === "niv" ? "" : " (" + TRCORTO[trs[j]].toLowerCase() + ")"), I.map(i => M[j][i]), j, { yAxisID: eje(j), spanGaps: false, pointRadius: fq === "T" ? 2 : 0, tension: 0 })) }, options: { scales } });
  };
  const rangoTxt = I.length ? lab(I[0]) + " a " + lab(I[I.length - 1]) : "sin datos";
  $("xpTit1").textContent = titulo(pgs[0]) + " · " + rangoTxt;
  dibujar("xpChart", pgs[0]);
  borrarExtra();
  $("xpPaneles").innerHTML = pgs.slice(1).map((gs, i) => `<div id="xpPanel${i + 2}" class="xpPanel"><p class="small" style="margin:10px 0 4px"><b>${esc(titulo(gs))}</b> · ${esc(rangoTxt)}${gs.some(tasaG) && !pgs[0].some(tasaG) ? " (tasas y variaciones, panel separado de los niveles)" : ""}</p><div class="cv sm"><canvas id="xpChart${i + 2}"></canvas></div></div>`).join("");
  pgs.slice(1).forEach((gs, i) => dibujar("xpChart" + (i + 2), gs));
  paneles = pgs.map((gs, i) => ({ canvas: i ? "xpChart" + (i + 1) : "xpChart", unidades: gs, titulo: titulo(gs), series: sel.filter((k, j) => gs.includes(unid[j])) }));
  const reglas = fq === "T" ? sel.map((k, j) => `${j + 1}. ${S[k].n}: ${z.reglas[j]}`).join("; ") + ". " : "";
  $("xpNota").textContent = (fq === "T" && fqSel === "M" ? "Hay series trimestrales: todo se muestra trimestral (las trimestrales no se desagregan ni se inventan meses intermedios). " : "") + (fq === "T" ? "Cómo se pasa cada serie a trimestral: " + reglas + "Un trimestre con algún mes faltante queda vacío. " : "")
    + "Cada serie se lleva primero a la frecuencia común y después se transforma, una sola vez. "
    + (fq === "T" && trs.some(t => t === "vp" || t === "dif") ? "La variación se calcula contra el trimestre anterior. " : "")
    + (sel.some((k, j) => (trs[j] === "vp" || trs[j] === "vi") && /%|pp|puntos/.test(S[k].u || "")) ? "Para series que ya son tasas o porcentajes conviene la diferencia (en puntos) antes que la variación porcentual. " : "")
    + (z.sinBase ? "No hay un período común con valores válidos y distintos de cero dentro del rango elegido: no se puede calcular la base 100. " : z.base != null ? "Base 100 en " + lab(idx.indexOf(z.base)) + " (primer período común visible). " : "")
    + (pedirUno && !unoValido ? "No se usa un solo eje: las series tienen unidades distintas (" + grupos.join("; ") + "); para compararlas en un eje común llevalas a base 100. " : "")
    + (separar ? "Cada eje tiene una sola unidad y cada panel hasta dos; las tasas y variaciones van en un panel aparte de los niveles. " : "") + (z.sinComun ? "Sin muestra común: " + z.sinComun + "." : comun.length ? "Muestra común: " + lab(comun[0]) + " a " + lab(comun[comun.length - 1]) + " (" + comun.length + " períodos)." : "");
  $("xpMet").innerHTML = `<table class="stack"><thead><tr><th style="text-align:left">Serie</th><th style="text-align:left">Transformación</th><th style="text-align:left">Unidad resultante</th><th style="text-align:left">Fuente</th></tr></thead><tbody>${sel.map((k, j) => { const r = REG.find(x => x.key === k) || {}; return `<tr><td style="text-align:left">${esc(S[k].n)}</td><td style="text-align:left">${esc(TRN[trs[j]] || trs[j])}</td><td style="text-align:left">${esc(unidadTr(k, trs[j]))}</td><td style="text-align:left">${esc(fuenteDe(r))}</td></tr>`; }).join("")}</tbody></table><p class="small mute">Especificación versión ${sp.version} · datos ${esc(sp.datos)} · release ${esc(sp.release || "")}</p>`;
  const vis = I.slice(-240);
  $("xpDatos").tHead.innerHTML = `<tr><th>Período</th>${sel.map((k, j) => `<th>${esc(S[k].n)}<br><span class="small mute">${esc(unidadTr(k, trs[j]))}</span></th>`).join("")}</tr>`;
  $("xpDatos").tBodies[0].innerHTML = vis.slice().reverse().map(i => `<tr><td>${lab(i)}</td>${M.map(a => `<td>${a[i] == null ? "–" : nf(a[i], Math.abs(a[i]) < 100 ? 2 : 0)}</td>`).join("")}</tr>`).join("");
  if (sel.length > 1 && comun.length > 5) {
    const cor = (a, b) => { const xs = comun.map(i => a[i]), ys = comun.map(i => b[i]), mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length; let sxy = 0, sxx = 0, syy = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; syy += (ys[i] - my) ** 2; }); return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null; };
    $("xpCor").innerHTML = `<h3 style="margin-top:4px">Correlaciones en la muestra común</h3><p class="note">Con las transformaciones elegidas, ${comun.length} períodos. Una correlación alta entre niveles con tendencia puede ser espuria.</p><div class="scroll"><table class="stack"><thead><tr><th></th>${sel.map((k, j) => `<th>${j + 1}</th>`).join("")}</tr></thead><tbody>${sel.map((k, i) => `<tr><td style="text-align:left">${i + 1}. ${esc(S[k].n)}</td>${sel.map((_, j) => { const c = cor(M[i], M[j]); return `<td>${c == null ? "–" : nf(c, 2)}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  } else $("xpCor").innerHTML = '<p class="note">' + (sel.length < 2 ? "Elegí al menos dos series." : "Hay menos de 6 períodos comunes: no se calculan correlaciones.") + "</p>";
  return { ...z, M, tr: z.tr, trs, spec: sp };
}
A.xpEstado = () => sel.length ? espec() : null;
A.xpRestaurar = sp => { const n = E.normalizarEspec(sp); if (!n || !n.series.every(z => S[z.k])) return false; sel = n.claves.slice(0, 8); n.series.forEach(z => { trSel[z.k] = z.tr; ejeSel[z.k] = z.eje || "auto"; }); if (sp.frecuencia) $("xpFq").value = sp.frecuencia; rango = sp.meses || 0; $("xpR").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(+x.dataset.r === rango))); lista(); comparar(); return true; };
// Alta bajo demanda: sólo se registra la serie solicitada, no las miles del catálogo remoto.
A.registrarMasiva = z => {
  const {key:k,serie:s,meta:m}=z;
  if(S[k] && S[k].src?.id!==s.src.id)throw Error("Identificador ocupado");
  S[k]=s;
  const c=window.ECO_CAT.series;
  c[k]={nombre:s.n,unidad:s.u,id:"datosgob:"+m.id,fuente:"datos.gob.ar / "+(m.fuente||m.catalogo),f:s.f,fn:s.f,tipo:"sin clasificar",categoria:"Catálogo masivo",licencia:"Ver fuente original",descripcion:s.nota};
  registrar(k,"Catálogo masivo");
  REG=regs();const filtro=$("xpCat").value;initFiltros();$("xpCat").value=filtro;
  A.catalogo.notificar("alta",k);lista();
  return k;
};
A.xpAgregar = k => { if (!S[k] || sel.includes(k) || sel.length >= 8) return false; sel = sel.concat(k); lista(); comparar(); return true; };
function exportarCSV() {
  const z = comparar(); if (!z) return;
  const id = E.dataId(), cab = ["# ECONOMÍA Argentina · exportado el " + new Date().toISOString().slice(0, 19).replace("T", " "), "# Datos: " + (id.canon || id.id) + (window.ECO_META && window.ECO_META.release ? " · release " + window.ECO_META.release : ""), "# Transformación: " + (z.tr === "mixta" ? "una por serie" : TRN[z.tr]) + " · frecuencia " + (z.fq === "T" ? "trimestral" : "mensual")]
    .concat(sel.map((k, j) => `# ${j + 1}. ${k}: ${S[k].n} [${unidadTr(k, z.trs[j])}] · ${TRN[z.trs[j]] || z.trs[j]}` + (z.fq === "T" ? " · a trimestral: " + z.reglas[j] : "") + (S[k].formula ? " = " + S[k].formula : "")))
    .concat(["# Especificación: " + JSON.stringify(z.spec)]);
  const filas = ["periodo," + sel.join(",")].concat(z.I.map(i => (z.fq === "T" ? E.labQ(idx[i]) : E.lab(idx[i])) + "," + z.M.map(a => a[i] == null ? "" : +a[i].toPrecision(10)).join(",")));
  download("series_" + sel.join("_").slice(0, 60) + ".csv", cab.concat(filas).join("\n"), "text/csv");
}
/* Revisión 15 (166): la imagen incluye todos los paneles visibles, con título, unidades, período, fuentes, estado de los datos y
   la identificación del release, a partir de la especificación vigente (se vuelve a dibujar antes de exportar). */
A.xpPaneles = () => paneles.map(p => ({ canvas: p.canvas, titulo: p.titulo, series: p.series.slice() }));
function imagenComparador() {
  const z = comparar(); if (!z || !paneles.length) return null;
  const cvs = paneles.map(p => $(p.canvas)).filter(Boolean), esc2 = window.devicePixelRatio || 1, ancho = Math.max(...cvs.map(c => c.width)), pad = 24 * esc2, lin = 18 * esc2;
  const lab = i => z.fq === "T" ? E.labQ(idx[i]) : E.lab(idx[i]), rangoTxt = z.I.length ? lab(z.I[0]) + " a " + lab(z.I[z.I.length - 1]) : "";
  const pie = sel.map((k, j) => { const r = REG.find(x => x.key === k) || {}; return (j + 1) + ". " + S[k].n + " [" + unidadTr(k, z.trs[j]) + "; " + (TRN[z.trs[j]] || z.trs[j]) + "] · " + fuenteDe(r) + (S[k].estado ? " · " + S[k].estado : ""); });
  const id = E.dataId(), meta = "ECONOMÍA Argentina · " + (z.fq === "T" ? "trimestral" : "mensual") + " · " + rangoTxt + " · datos " + (id.canon || id.id) + (window.ECO_META && window.ECO_META.release ? " · release " + window.ECO_META.release : "");
  const alto = pad + lin * 1.5 + cvs.reduce((a, c) => a + c.height + lin * 1.6, 0) + lin * (pie.length + 2) + pad;
  const out = document.createElement("canvas"); out.width = ancho + 2 * pad; out.height = Math.ceil(alto);
  const g = out.getContext("2d"); g.fillStyle = "#ffffff"; g.fillRect(0, 0, out.width, out.height); g.fillStyle = "#111827";
  let y = pad + lin; g.font = `bold ${15 * esc2}px sans-serif`; g.fillText("Comparador de series · " + rangoTxt, pad, y); y += lin * 0.6;
  paneles.forEach((p, i) => { const c = cvs[i]; if (!c) return; y += lin; g.font = `bold ${12 * esc2}px sans-serif`; g.fillText(p.titulo, pad, y); y += lin * 0.6; g.drawImage(c, pad, y); y += c.height; });
  y += lin; g.font = `${11 * esc2}px sans-serif`; g.fillStyle = "#374151"; pie.forEach(t => { g.fillText(t.slice(0, 180), pad, y); y += lin; }); g.fillText(meta, pad, y);
  return out;
}
A.xpImagen = imagenComparador;
function exportarPNG() { const c = imagenComparador(); if (!c) return; const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = "comparador.png"; document.body.appendChild(a); a.click(); a.remove(); }
// Lleva la especificación completa a la regresión de series de tiempo: cada serie entra ya transformada y en la frecuencia común,
// con el período de la muestra común. Todo se hace en el mismo paso, sin esperar temporizadores.
let especActiva = null;
function registrarEspec(sp) {
  const z = E.aplicarEspec(sp, SR, window.ECO_CAT), suf = j => (z.fq === "T" ? "trimestral" : "mensual") + (z.trs[j] === "niv" ? "" : ", " + TRN[z.trs[j]]);
  const keys = z.claves.map((k, j) => {
    const kk = "esp" + (j + 1);
    S[kk] = { n: S[k].n + " (" + suf(j) + ")", u: unidadTr(k, z.trs[j]), v: z.V[j], f: z.fq === "T" ? "T" : undefined, deriv: true, espec: true, dep: k };
    registrar(kk, "Desde el explorador"); return kk;
  });
  for (let j = z.claves.length + 1; S["esp" + j]; j++) { const o = document.querySelector(`#tsY option[value="esp${j}"]`); if (o) o.remove(); const c = document.querySelector(`#tsX input[value="esp${j}"]`); if (c) c.parentElement.remove(); delete S["esp" + j]; }
  especActiva = { spec: E.normalizarEspec(sp), keys, z };
  return especActiva;
}
A.especActiva = () => especActiva && especActiva.spec;
A.aplicarEspecUI = sp => { const n = sp && E.normalizarEspec(sp); if (!n || !n.claves.length || !n.claves.every(k => S[k])) return false; registrarEspec(n); return true; };
A.tsNota = (r, yk, x) => {
  if (!especActiva || !S[yk] || !S[yk].espec) return "";
  const sp = especActiva.spec, z = especActiva.z, fq = z.fq === "T";
  const lab = t => fq ? E.labQ(t) : E.lab(t), ef = r.lab && r.lab.length ? lab(r.lab[0]) + " a " + lab(r.lab[r.lab.length - 1]) : "–";
  const igual = z.desde != null && r.lab && r.lab[0] === z.desde && r.lab[r.lab.length - 1] === z.hasta;
  return `<p class="msg ok">Especificación traída del explorador: ${esc(sp.claves.map((k, j) => S[k].n + " (" + (TRN[sp.trs[j]] || sp.trs[j]) + ")").join(", "))}; frecuencia ${fq ? "trimestral" : "mensual"}${fq ? " (" + esc(z.reglas.join("; ")) + ")" : ""}${sp.meses ? "; últimos " + sp.meses / 12 + " años" : ""}. Muestra común del comparador: ${z.comun.length} períodos${z.desde != null ? " (" + lab(z.desde) + " a " + lab(z.hasta) + ")" : ""}. Muestra efectiva de la regresión: ${r.n} observaciones (${ef})${igual ? ", la misma del comparador" : ", distinta de la del comparador por los rezagos o los controles elegidos"}.</p>`;
};
function aEconometria() {
  if (!sel.length) return;
  const e = registrarEspec(espec()), z = e.z;
  location.hash = "#econometria"; if (A.route) A.route();
  const b = document.querySelector('#ecoSub button[data-v="ts"]'); if (b && b.getAttribute("aria-pressed") !== "true") b.click();
  // Revisión 15 (167): transferencia atómica. Se reinician todos los controles y la especificación por regresor (#tsXspec), las
  // series llegan ya transformadas desde el explorador (nivel en econometría: no se transforman otra vez), la muestra es la común
  // del comparador o, si no hay, la completa, y se borra el resultado anterior antes de estimar con el contrato nuevo.
  $("tsPreset").value = "custom"; if ($("tsXspec")) $("tsXspec").value = "{}"; if($("tsFq")) $("tsFq").value="auto";
  $("tsY").value = e.keys[0];
  $("tsX").querySelectorAll("input").forEach(i => { i.checked = e.keys.slice(1).includes(i.value); });
  $("tsYt").value = "niv"; $("tsXt").value = "niv"; $("tsL").value = 0; $("tsYlag").checked = false; if ($("tsSe")) $("tsSe").value = "hac";
  const opF = $("tsFrom").options, opT = $("tsTo").options;
  if (z.desde != null) { $("tsFrom").value = z.desde; $("tsTo").value = z.hasta; } else if (opF.length && opT.length) { $("tsFrom").value = opF[0].value; $("tsTo").value = opT[opT.length - 1].value; }
  if ($("tsMsg")) $("tsMsg").innerHTML = "";
  A.transferencia = { huella: E.huellaEspec ? E.huellaEspec(e.spec) : JSON.stringify(e.spec), claves: e.keys.slice(), origen: e.spec.claves.slice(), transformadas: true };
  $("tsY").dispatchEvent(new Event("change", { bubbles: true }));
}
function cdRun() { REG = regs(); initFiltrosOnce(); lista(); if (ficha) verFicha(ficha); comparar(); }
let filtrosListos = false; const initFiltrosOnce = () => { if (!filtrosListos) { initFiltros(); filtrosListos = true; } };
$("xpTab").addEventListener("click", e => {
  const f = e.target.closest("[data-fav]"); if (f) { const k = f.dataset.fav; fav.has(k) ? fav.delete(k) : fav.add(k); lsSet(FAVK, [...fav]); lista(); return; }
  const fi = e.target.closest("[data-fi]"); if (fi) { verFicha(fi.dataset.fi); return; }
});
$("xpTab").addEventListener("keydown", e => { const fi = e.target.closest("[data-fi]"); if (fi && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); verFicha(fi.dataset.fi); } });
$("xpTab").addEventListener("change", e => { const c = e.target.closest("[data-cmp]"); if (!c) return; const k = c.dataset.cmp; sel = c.checked ? sel.concat(k).slice(0, 8) : sel.filter(x => x !== k); lista(); comparar(); });
// Datos diarios nativos: se cargan solo cuando se piden (un archivo por serie, generado por el actualizador)
const NATIVAS = new Set(Object.entries((window.ECO_CAT || {}).series || {}).filter(([k, c]) => c && c.nativa_diaria && c.ultimo_periodo).map(([k]) => k));
function verNativa(k) {
  const pintar = () => { const n = (window.ECO_NAT || {})[k]; if (!n) { $("xpNat").innerHTML = '<p class="msg warn">No se pudo cargar el archivo de datos diarios.</p>'; return; } const o = n.obs.filter(z => z[1] != null).slice(-15).reverse(); $("xpNat").innerHTML = `<p class="note">${n.obs.length} observaciones diarias (${esc(n.fuente)}). Últimas 15:</p><table class="stack"><tbody>${o.map(([f, v]) => `<tr><td>${f.split("-").reverse().join("/")}</td><td>${nf(v, Math.abs(v) < 100 ? 4 : 2)}</td></tr>`).join("")}</tbody></table>`; };
  if (window.ECO_NAT && window.ECO_NAT[k]) return pintar();
  const s = document.createElement("script"); s.src = "nativas/" + encodeURIComponent(k) + ".js"; s.onload = pintar; s.onerror = pintar; document.head.appendChild(s);
}
$("xpFicha").addEventListener("click", e => {
  const nt = e.target.closest("[data-nat]"); if (nt) { verNativa(nt.dataset.nat); return; }
  const b = e.target.closest("[data-add]"); if (b) { const k = b.dataset.add; sel = sel.includes(k) ? sel.filter(x => x !== k) : sel.concat(k).slice(0, 8); verFicha(ficha); comparar(); return; }
  const d = e.target.closest("[data-delfx]"); if (d) { const k = d.dataset.delfx, r = A.fxBorrar(k);
    if (!r.ok) { $("xpFicha").insertAdjacentHTML("beforeend", `<p class="msg warn">No se borró: ${esc(r.motivo)}</p>`); return; }
    sel = sel.filter(x => x !== k); ficha = null; $("xpFicha").innerHTML = "<h3>Ficha de la serie</h3><p class=\"note\">Fórmula borrada y quitada de todos los selectores y del buscador." + (r.proyectos.length ? " Ojo: la usan los proyectos guardados " + esc(r.proyectos.join(", ")) + "; al abrirlos se va a avisar que falta." : "") + "</p>"; REG = regs(); fxLista(); lista(); comparar(); }
});
$("xpPag").addEventListener("click", e => { const b = e.target.closest("[data-pg]"); if (!b || b.disabled) return; pagina = +b.dataset.pg; lista(); });
$("xpSel").addEventListener("click", e => {
  const b = e.target.closest("[data-quitar]"); if (b) { sel = sel.filter(x => x !== b.dataset.quitar); lista(); comparar(); return; }
  const r = e.target.closest(".xr"), up = e.target.closest("[data-up]"), dn = e.target.closest("[data-down]"); if (!r || (!up && !dn)) return;
  const i = sel.indexOf(r.dataset.k), j = up ? i - 1 : i + 1; if (j < 0 || j >= sel.length) return; [sel[i], sel[j]] = [sel[j], sel[i]]; comparar();
});
["xpQ", "xpCat", "xpF", "xpO", "xpFav"].forEach(id => $(id).addEventListener(id === "xpQ" ? "input" : "change", lista));
["xpFq", "xpEsc"].forEach(id => $(id).addEventListener("change", comparar));
$("xpTr").addEventListener("change", () => { const v = $("xpTr").value; if (v) sel.forEach(k => { trSel[k] = v; }); comparar(); });
$("xpSel").addEventListener("change", e => { const r = e.target.closest(".xr"); if (!r) return; const k = r.dataset.k;
  if (e.target.matches("[data-tr]")) { trSel[k] = e.target.value; $("xpTr").value = ""; } if (e.target.matches("[data-eje]")) ejeSel[k] = e.target.value; comparar(); });
$("xpTabs").addEventListener("click", e => { const b = e.target.closest("button[data-x]"); if (!b) return; $("xpTabs").querySelectorAll("button").forEach(x => { const on = x === b; x.setAttribute("aria-pressed", String(on)); $("xpV-" + x.dataset.x).hidden = !on; }); if (b.dataset.x === "gra") comparar(); });
$("xpGuardar").addEventListener("click", () => { if ($("pjOpen")) $("pjOpen").click(); });
$("xpXls").addEventListener("click", () => {
  const z = comparar(); if (!z || !E.libroXlsx) return;
  const x = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), col = n => { let s = ""; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const fila = (r, cs) => `<row r="${r}">` + cs.map((c, j) => c == null || c === "" ? "" : typeof c === "number" ? `<c r="${col(j)}${r}"><v>${c}</v></c>` : `<c r="${col(j)}${r}" t="inlineStr"><is><t>${x(c)}</t></is></c>`).join("") + "</row>";
  const L = [["ECONOMÍA Argentina · " + new Date().toISOString().slice(0, 10) + " · release " + ((window.ECO_META || {}).release || "")], ["Período"].concat(sel.map((k, j) => S[k].n + " · " + (TRN[z.trs[j]] || z.trs[j]) + " [" + unidadTr(k, z.trs[j]) + "]"))]
    .concat(z.I.map(i => [z.fq === "T" ? E.labQ(idx[i]) : E.lab(idx[i])].concat(z.M.map(a => a[i] == null ? null : +a[i].toPrecision(12)))));
  const hoja = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + L.map((r, i) => fila(i + 1, r)).join("") + "</sheetData></worksheet>";
  // hoja de metadatos (recomendación de la revisión 15): unidad, transformación, frecuencia, período, linaje, regla de agregación y release
  const lab2 = i => z.fq === "T" ? E.labQ(idx[i]) : E.lab(idx[i]), per = z.I.length ? lab2(z.I[0]) + " a " + lab2(z.I[z.I.length - 1]) : "";
  const MD = [["Clave", "Serie", "Unidad resultante", "Transformación", "Frecuencia", "Período", "Fuente", "Regla de agregación", "Fórmula", "Release"]].concat(sel.map((k, j) => { const r = REG.find(q => q.key === k) || {};
    return [k, S[k].n, unidadTr(k, z.trs[j]), TRN[z.trs[j]] || z.trs[j], z.fq === "T" ? "trimestral" : "mensual", per, fuenteDe(r), z.fq === "T" ? z.reglas[j] : "sin agregación", S[k].formula || "", (window.ECO_META || {}).release || ""]; })).concat([[], ["Especificación", JSON.stringify(z.spec)]]);
  const hojaMD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + MD.map((r, i) => fila(i + 1, r)).join("") + "</sheetData></worksheet>";
  const b = E.libroXlsx([["Datos", hoja], ["Metadatos", hojaMD]]), url = URL.createObjectURL(new Blob([b], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })), a = document.createElement("a");
  a.href = url; a.download = "series_" + sel.join("_").slice(0, 60) + ".xlsx"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
});
$("xpR").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; rango = +b.dataset.r; $("xpR").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); comparar(); });
$("xpCsv").addEventListener("click", exportarCSV); $("xpPng").addEventListener("click", exportarPNG); $("xpEco").addEventListener("click", aEconometria);
// Revisión 11, punto 112: las series del comparador, con su transformación, frecuencia y rango, pasan a un informe personalizado
$("xpInf").addEventListener("click", () => { if (!sel.length || !A.prepararInforme) return; A.prepararInforme(espec()); });  // el AnalysisSpec completo (revisión 12, punto 123)
function fxLista() { const L = lsGet(FXK, []); $("xpFxList").innerHTML = L.length ? L.map(f => `<li><b>${esc(f.nombre)}</b> = <code>${esc(f.expr)}</code> <span class="mute">(${esc(f.key)})</span></li>`).join("") : "<li class=\"mute\">Todavía no creaste series con fórmulas. Se guardan en este navegador.</li>"; }
$("xpFxAdd").addEventListener("click", () => {
  const expr = $("xpFx").value.trim(), nombre = $("xpFxN").value.trim() || expr, msg = $("xpFxMsg");
  msg.hidden = false; msg.className = "msg";
  try {
    if (!expr) throw new Error("escribí una fórmula");
    const key = "fx_" + (nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "serie");
    const r = crearFormula({ key, nombre, expr, unidad: $("xpFxU").value.trim(), regla: $("xpFxR").value });
    msg.textContent = `Serie «${nombre}» creada (${key}): frecuencia ${r.f === "T" ? "trimestral" : "mensual"}, unidad ${S[key].u || "sin unidad"}, calculada con ${r.deps.join(", ") || "constantes"}${r.regla ? " (" + r.regla + ")" : ""}. Para pasar a trimestral: ${E.reglaAgreg(key, SR, CATP()).etiqueta}. ${(r.avisos || []).map(x => x.charAt(0).toUpperCase() + x.slice(1) + ". ").join("")}${r.invalidos ? r.invalidos + " períodos quedaron sin valor porque la operación no está definida ahí (logaritmo de un número no positivo, división por cero, potencia no real o desborde). " : ""}Ya está en el comparador, en el Observatorio y entre las variables de Econometría.`;
    if (r.invalidos || (r.avisos || []).length || S[key].agg === "sinregla") msg.className = "msg warn";
    REG = regs(); fxLista(); sel = sel.includes(key) ? sel : sel.concat(key).slice(0, 8); verFicha(key); comparar();
  } catch (err) { msg.className = "msg warn"; msg.textContent = "No se pudo crear: " + err.message + "."; }
});
fxLista();
Object.assign(A.OBR, { cat: cdRun }); Object.assign(A.OBB, { cat: "obsCat" });

/* ================= Conversor de tasas ================= */
const ult = k => { const x = S[k]; if (!x) return null; for (let i = x.v.length - 1; i >= 0; i--) if (x.v[i] != null) return { v: x.v[i], t: idx[i] }; return null; };
const M = window.ECO_MERC || {};
const devFut = (() => { const f = (M.fut || []).slice(-1)[0]; if (!f || !M.spot) return null; const d = (new Date(f[1]) - new Date(M.fechaFut)) / 864e5; return { v: (Math.pow(f[2] / M.spot, 365 / d) - 1) * 100, c: f[0], d }; })();
{ const r = ult("rem12"), u = ult("fed"); if (r) $("ctI").value = nf(r.v, 1).replace(",", "."); if (devFut) $("ctD").value = devFut.v.toFixed(1); if (u) $("ctUS").value = u.v.toFixed(2);
  $("ctFu").textContent = "Valores iniciales: " + [r ? `inflación esperada del REM de ${E.lab(r.t)}` : "", devFut ? `devaluación implícita en el futuro ${devFut.c} del ${M.fechaFut.split("-").reverse().join("/")}, anualizada (incluye la prima por riesgo cambiario)` : "", u ? `tasa de la Reserva Federal de ${E.lab(u.t)}` : ""].filter(Boolean).join("; ") + ". Podés cambiarlos."; }
function ctRun() {
  const T = E.tasas, v = parseFloat($("ctV").value), tipo = $("ctT").value, n = parseFloat($("ctN").value), P = parseFloat($("ctP").value), B = +$("ctB").value;
  const inf = parseFloat($("ctI").value), dev = parseFloat($("ctD").value), us = parseFloat($("ctUS").value), tea = T.aTEA(v, tipo, n, P, B);
  const dominio=Number.isInteger(n)&&n>0&&Number.isInteger(P)&&P>0&&[360,365].includes(B)&&[["ctI",inf],["ctD",dev],["ctUS",us]].every(([id,x])=>$(id).value===""||(Number.isFinite(x)&&x>-100));
  if (!dominio || !Number.isFinite(v) || !Number.isFinite(tea) || tea <= -1) { $("ctTiles").innerHTML = ""; $("ctTab").tBodies[0].innerHTML="";$("ctMk").tBodies[0].innerHTML="";if(A.CH.ctC1){A.CH.ctC1.destroy();delete A.CH.ctC1;} if(!dominio){$("ctMsg").textContent="Ingresá plazos enteros positivos y tasas esperadas mayores a −100%.";return;} $("ctMsg").innerHTML = `<p class="msg warn">${tipo === "tnad" ? "Con esa tasa adelantada y ese plazo el descuento supera el 100% del valor: no hay tasa equivalente." : "Ingresá una tasa válida."}</p>`; return; }
  $("ctMsg").innerHTML = "";
  const pc = x => nf(x * 100, Math.abs(x) < 0.01 ? 4 : 2) + "%", real = Number.isFinite(inf) ? (1 + tea) / (1 + inf / 100) - 1 : null, enUSD = Number.isFinite(dev) ? (1 + tea) / (1 + dev / 100) - 1 : null, brk = Number.isFinite(us) ? (1 + tea) / (1 + us / 100) - 1 : null;
  const ep = T.efPlazo(tea, P, B);
  $("ctTiles").innerHTML = [tile("Tasa efectiva anual", pc(tea), "Con año de " + B + " días", true), tile("Efectiva mensual", pc(T.efPlazo(tea, 30, B)), "TNA a 30 días " + pc(T.tna(tea, 30, B))), tile("Real esperada", real != null ? sg(real * 100, 2) + "%" : "–", "Descontada la inflación esperada de " + nf(inf, 1) + "%"), tile("Rendimiento en dólares esperado", enUSD != null ? sg(enUSD * 100, 2) + "%" : "–", brk != null ? "Gana a la tasa en dólares si la devaluación es menor que " + pc(brk) : "")].join("");
  const rows = [
    ["TNA con capitalización diaria", T.tna(tea, 1, B), "(1 + TEA)^(1/" + B + ") − 1, por " + B], ["TNA con capitalización semanal", T.tna(tea, 7, B), "Efectiva de 7 días por " + B + "/7"], ["TNA con capitalización cada 30 días", T.tna(tea, 30, B), "Efectiva de 30 días por " + B + "/30 (convención de plazos fijos y BADLAR)"],
    ...([1, 7, 30, B].includes(n) ? [] : [["TNA con capitalización cada " + n + " días", T.tna(tea, n, B), "Efectiva de " + n + " días por " + B + "/" + n]]), ["TNA sin capitalizar en el año", T.tna(tea, B, B), "Igual a la TEA"],
    ["Efectiva anual (TEA)", tea, "(1 + TNA·n/" + B + ")^(" + B + "/n) − 1"], ["Efectiva mensual (30 días)", T.efPlazo(tea, 30, B), "(1 + TEA)^(30/" + B + ") − 1"], ["Efectiva diaria", T.efPlazo(tea, 1, B), "(1 + TEA)^(1/" + B + ") − 1"],
    ["Efectiva por el plazo de " + P + " días", ep, "(1 + TEA)^(" + P + "/" + B + ") − 1. Interés por cada $100.000: $" + nf(ep * 1e5, 0)], ["TNA adelantada (descuento) a " + P + " días", T.adelantada(tea, P, B), "Descuento sobre el valor final que da la misma efectiva"],
    ["Continua anual", Math.log(1 + tea), "ln(1 + TEA)"], ["Real esperada (anual)", real, "(1 + TEA)/(1 + inflación esperada) − 1"], ["Real esperada (mensual)", real != null ? Math.pow(1 + real, 30 / B) - 1 : null, "Equivalente mensual de la real anual"],
    ["En dólares, con la devaluación esperada", enUSD, "(1 + TEA)/(1 + devaluación esperada) − 1"], ["Devaluación que la iguala con la tasa en dólares", brk, "(1 + TEA)/(1 + tasa en dólares) − 1"]
  ];
  $("ctTab").tBodies[0].innerHTML = rows.map(([a, x, c]) => `<tr><td style="text-align:left">${a}</td><td>${x == null || !Number.isFinite(x) ? "–" : pc(x)}</td><td style="text-align:left" class="small mute">${c}</td></tr>`).join("");
  const ns = [1, 7, 15, 30, 60, 90, 180, 365];
  chart("ctC1", { type: "bar", data: { labels: ns.map(d => d === 1 ? "diaria" : d + " días"), datasets: [ds("TNA equivalente", ns.map(d => T.tna(tea, d, B) * 100), 0)] }, options: { plugins: { legend: { display: false } }, scales: { y: { title: { display: true, text: "% nominal anual" } }, x: { title: { display: true, text: "Capitalización" } } } } });
  const mk = [];
  const add = (nombre, tna, teaM) => { const t = teaM != null ? teaM : Math.pow(1 + tna / 100 * 30 / 365, 365 / 30) - 1; mk.push([nombre, tna != null ? tna / 100 : T.tna(t, 30, 365), t, Number.isFinite(inf) ? (1 + t) / (1 + inf / 100) - 1 : null]); };
  const bd = ult("badlar"), pf = ult("pf30"), tm = ult("tamar"), td = ult("tdep30");
  if (bd) add(`BADLAR bancos privados (${E.lab(bd.t)})`, bd.v); if (tm) add(`TAMAR (${E.lab(tm.t)})`, tm.v); if (pf) add(`Plazo fijo de 30 a 59 días (${E.lab(pf.t)})`, pf.v); if (td) add(`Depósitos a 30 días (${E.lab(td.t)})`, td.v);
  (M.fija || []).slice(0, 3).forEach(f => mk.push([`LECAP/BONCAP ${f[0]}, TIR del ${M.fechaBonos.split("-").reverse().join("/")}`, T.tna(f[3] / 100, 30, 365), f[3] / 100, Number.isFinite(inf) ? (1 + f[3] / 100) / (1 + inf / 100) - 1 : null]));
  mk.push(["Tasa ingresada", T.tna(tea, 30, B), tea, real]);
  $("ctMk").tBodies[0].innerHTML = mk.map(([a, tna, t, r]) => `<tr${a === "Tasa ingresada" ? ' style="font-weight:700"' : ""}><td style="text-align:left">${esc(a)}</td><td>${pc(tna)}</td><td>${pc(t)}</td><td>${r == null ? "–" : sg(r * 100, 2) + "%"}</td></tr>`).join("");
}
["ctV", "ctT", "ctN", "ctP", "ctB", "ctI", "ctD", "ctUS"].forEach(id => $(id).addEventListener(id === "ctT" || id === "ctB" ? "change" : "input", ctRun));
Object.assign(A.FINR, { tas: ctRun }); Object.assign(A.FINB, { tas: "finTas" });
if (A.route) A.route();
}
