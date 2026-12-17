{
const A = window.APP, { E, SR, $, nf, sg, esc, PAL, chart, ds, tile, qLab, RGN, val, AGN } = A;
const outs = ids => ids.forEach(([i, d]) => { const o = $(i + "o"); if (o) o.textContent = nf(val(i), d); });
const lastK = k => SR.S[k].v.map((v, i) => v != null ? i : -1).filter(i => i >= 0).pop();
const ma3 = a => a.map((v, k) => k >= 2 && [a[k], a[k - 1], a[k - 2]].every(x => x != null) ? (a[k] + a[k - 1] + a[k - 2]) / 3 : null);
const sub = (navId, boxes, runners, getCur, setCur) => $(navId).addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; setCur(b.dataset.v); $(navId).querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); for (const k in boxes) $(boxes[k]).hidden = k !== getCur(); runners[getCur()](); });
const pesos = v => "$" + nf(v, 0);
const qNext = (q, d) => { let y = +q.slice(0, 4), t = +q.slice(-1) + d; while (t > 4) { t -= 4; y++; } while (t < 1) { t += 4; y--; } return y + "T" + t; };

/* ================= OBSERVATORIO: FISCAL Y MONETARIO ================= */
function fmRun() {
  const S = SR.S, k0 = SR.idx.indexOf(E.mi("2017-12")), ks = SR.idx.map((_, k) => k).filter(k => k >= k0), L = ks.map(k => E.lab(SR.idx[k]));
  const g = (key, kk) => S[key].v[kk], kp = lastK("rprim12"), km = lastK("m2pr"), kd = lastK("depuusd");
  const estQ = Object.values(E.PIB_INFO || {}).map(z => z.q);
  $("fmN1").textContent = "Base caja. Un punto por trimestre: la suma de los 12 meses que terminan en el cierre del trimestre, dividida por el PIB de esos mismos 4 trimestres. Los intereses son la diferencia entre ambos resultados." + (estQ.length ? " PIB estimado en: " + estQ.join(", ") + "." : "");
  const kpp = lastK("rprimp"), est = E.PIB_EST[kpp];
  $("fmTiles").innerHTML = [tile("Resultado primario, últimos 12 meses", sg(g("rprimp", kpp), 2) + "% del PIB", nf(g("rprim12", kp), 0) + " miles de millones de $ de " + E.lab(SR.idx[lastK("ipc")]) + (est ? " · PIB estimado" : ""), true), tile("Resultado financiero, últimos 12 meses", sg(g("rfinp", kpp), 2) + "% del PIB", "Intereses: " + nf(g("intp", kpp), 2) + "% del PIB"),
    tile("Recaudación total de ARCA", nf(g("recp", kpp), 1) + "% del PIB", "Últimos 12 meses, a " + E.lab(SR.idx[kpp])), tile("M2 privado descontada la inflación", sg(g("m2pr", km), 1) + "%", "Interanual, " + E.lab(SR.idx[km])), tile("Préstamos en pesos descontada la inflación", sg(g("prestr", km), 1) + "%", "Interanual"), tile("Depósitos privados en dólares", "US$ " + nf(g("depuusd", kd) / 1000, 1) + " mil millones", E.lab(SR.idx[kd]))].join("");
  const c1 = (k) => ks.map(kk => S[k].v[kk]);
  chart("fmC1", { type: "line", data: { labels: L, datasets: [ds("Resultado primario", c1("rprimp"), 0), ds("Resultado financiero", c1("rfinp"), 1), ds("Intereses", c1("intp"), 3, { borderDash: [5, 4] })] }, options: { scales: { x: { ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "% del PIB" } } } } });
  chart("fmC5", { type: "line", data: { labels: L, datasets: [ds("IVA", c1("ivap"), 0), ds("Ganancias", c1("ganp"), 1), ds("Derechos de exportación", c1("dexp"), 2), ds("Seguridad social", c1("aporp"), 3), ds("Total ARCA (eje derecho)", c1("recp"), 7, { yAxisID: "y1", borderColor: "#5b6573", backgroundColor: "#5b6573", borderDash: [5, 4] })] }, options: { scales: { x: { ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "% del PIB" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "% del PIB, total" } } } } });
  chart("fmC2", { type: "line", data: { labels: L, datasets: [["IVA", "ivar", 0], ["Ganancias", "ganr", 1], ["Derechos de exportación", "dexr", 2], ["Seguridad social", "aporr", 3]].map(([n, k, c]) => ds(n, ma3(S[k].v).filter((_, i) => i >= k0), c)) }, options: { scales: { x: { ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "% interanual real" } } } } });
  chart("fmC3", { type: "line", data: { labels: L, datasets: [ds("M2 privado", c1("m2pi"), 0), ds("Depósitos en pesos", c1("deppi"), 2), ds("Préstamos en pesos", c1("presti"), 1)] }, options: { scales: { x: { ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "índice ene-17 = 100" } } } } });
  chart("fmC4", { type: "line", data: { labels: L, datasets: [ds("Depósitos privados en dólares", c1("depuusd"), 4, { fill: true, backgroundColor: "rgba(45,121,192,.12)" })] }, options: { plugins: { legend: { display: false } }, scales: { x: { ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "US$ millones" } } } } });
  $("fmMsg").innerHTML = `<p class="msg">Todo está en términos reales: los montos fiscales se llevan a pesos de ${E.lab(SR.idx[lastK("ipc")])} y los agregados se deflactan con el IPC. Los derechos de exportación son muy volátiles por el calendario de la cosecha y los cambios de alícuotas; los diciembres concentran pagos de aguinaldo y caen fuerte en el resultado mensual, por eso se muestra el acumulado de 12 meses. Las series también están disponibles en la pestaña Series y como variables de las regresiones.</p>`;
}

/* ================= OBSERVATORIO: PIB Y PIB PER CÁPITA ================= */
function pibRun() {
  const S = SR.S, k0 = SR.idx.indexOf(E.mi("2017-12")), ks = SR.idx.map((_, k) => k).filter(k => k >= k0 && (SR.idx[k] % 3) === 2), L = ks.map(k => E.qlab ? E.qlab(SR.idx[k]) : (Math.floor((SR.idx[k] % 12) / 3) + 1) + "T" + Math.floor(SR.idx[k] / 12));
  const g = (key, k) => S[key].v[k], kL = ks.filter(k => g("pibusd", k) != null).pop(), kO = ks.filter(k => !E.PIB_EST[k] && g("pib", k) != null).pop();
  const lab = k => (Math.floor((SR.idx[k] % 12) / 3) + 1) + "T" + Math.floor(SR.idx[k] / 12), estL = E.PIB_EST[kL];
  $("pbiTiles").innerHTML = [tile("PIB, últimos 4 trimestres", "$" + nf(g("pib", kO), 0) + " billones", "Hasta el " + lab(kO) + " (último dato oficial)", true), tile("PIB en dólares", "US$ " + nf(g("pibusd", kL), 0) + " mil millones", "Hasta el " + lab(kL) + (estL ? " (estimado)" : "")), tile("PIB per cápita", "US$ " + nf(g("pibpc", kL), 0), "$" + nf(g("pibpcp", kL), 0) + " mil por habitante"), tile("Crecimiento real del PIB", sg(g("pibra", kO), 1) + "%", "Interanual, " + lab(kO))].join("");
  chart("pbiC1", { type: "bar", data: { labels: L, datasets: [{ type: "line", label: "PIB per cápita (US$, eje derecho)", data: ks.map(k => g("pibpc", k)), borderColor: PAL[1], backgroundColor: PAL[1], yAxisID: "y1", pointRadius: 2, borderWidth: 2 }, { label: "PIB (US$ miles de millones)", data: ks.map(k => g("pibusd", k)), backgroundColor: ks.map(k => E.PIB_EST[k] ? "rgba(45,121,192,.3)" : "rgba(45,121,192,.7)") }] }, options: { scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: "US$ miles de millones" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "US$ por habitante" } } } } });
  chart("pbiC2", { type: "bar", data: { labels: L, datasets: [{ type: "line", label: "PIB per cápita real (índice, eje derecho)", data: ks.map(k => g("pibpcr", k)), borderColor: PAL[0], backgroundColor: PAL[0], yAxisID: "y1", pointRadius: 2, borderWidth: 2 }, { label: "Crecimiento real interanual (%)", data: ks.map(k => g("pibra", k)), backgroundColor: ks.map(k => (g("pibra", k) || 0) < 0 ? PAL[1] : "rgba(42,157,143,.7)") }] }, options: { scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: "% interanual" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "1T2017 = 100" } } } } });
  // Año cerrado: diciembre (4 trimestres del año calendario). Año en curso: últimos 4 trimestres disponibles, rotulados como tales.
  const rows = [], kLast = ks.filter(k => g("pib", k) != null).pop();
  for (let y = 2017; y <= Math.floor(SR.idx[kLast] / 12); y++) {
    let kk = SR.idx.indexOf(E.mi(y + "-12")), partial = false; if (kk < 0 || g("pib", kk) == null) { kk = kLast; partial = true; if (Math.floor(SR.idx[kk] / 12) !== y) continue; }
    const kPrev = SR.idx.indexOf(SR.idx[kk] - 12);
    const real = kPrev >= 0 && S.pibpcr.v[kPrev] ? ((S.pibpcr.v[kk] * E.PIB_POP(SR.idx[kk])) / (S.pibpcr.v[kPrev] * E.PIB_POP(SR.idx[kPrev])) - 1) * 100 : null;
    const nm = partial ? `${y}: 4 trimestres hasta el ${lab(kk)}${E.PIB_EST[kk] ? ", estimado" : ""}` : String(y);
    rows.push(`<tr><td>${nm}</td><td>${nf(g("pib", kk), 1)}</td><td>${nf(g("pibusd", kk), 1)}</td><td>${nf(g("pibpc", kk), 0)}</td><td>${nf(g("pibpcp", kk), 0)}</td><td>${real != null ? sg(real, 1) : "–"}</td><td>${nf(E.PIB_POP(SR.idx[kk]) / 1e6, 2)}</td></tr>`); }
  $("pbiTab").tBodies[0].innerHTML = rows.reverse().join("");
  const inf = Object.values(E.PIB_INFO || {}).map(z => `El ${z.q} es estimado: se aplica al mismo trimestre de 2025 la variación interanual del IPC (meses usados: ${z.ipc.join(", ")}) y del EMAE (${z.emae.join(", ")}), comparando siempre los mismos meses de cada año.${z.partial ? ` Falta algún mes del trimestre; si el EMAE faltante quedara igual al último disponible, el PIB estimado cambiaría ${sg(z.sens, 2)}%.` : ""}`).join(" ");
  $("pbiMsg").innerHTML = `<p class="msg">INDEC publica el PIB de cada trimestre en valores anualizados. Cada dato trimestral se ubica en el mes de cierre de su trimestre, sin repetirse en los otros meses, y el PIB de un año es el promedio de sus 4 trimestres. El último dato oficial es el ${lab(kO)}. ${inf} El PIB en dólares usa el tipo de cambio mayorista oficial promedio de cada trimestre, que en los años de cepo (2019-2023) sobreestima el valor a tipo de cambio libre. La población sale de las proyecciones del INDEC 2010-2040 (anteriores al Censo 2022); las proyecciones basadas en el censo darían una población menor y un PIB per cápita algo más alto.</p>`;
}

/* ================= OBSERVATORIO: PROVINCIAS ================= */
const PV = window.ECO_PROV, PN = Object.keys(PV.v), NQ = PV.v[PN[0]].length, PQ = Array.from({ length: NQ }, (_, i) => qNext(PV.q0, i));
const TOT = PQ.map((_, i) => PN.reduce((s, p) => s + PV.v[p][i], 0));
$("pvSel").innerHTML = PN.map(p => `<label><input type="checkbox" value="${esc(p)}" ${["CABA", "Buenos Aires", "Córdoba", "Neuquén", "Santa Cruz", "Catamarca"].includes(p) ? "checked" : ""}>${esc(p)}</label>`).join("");
function pvRun() {
  const b = $("pvBase").value, iL = NQ - 1, iB = b === "yoy" ? iL - 4 : PQ.indexOf(b);
  const ch = p => (PV.v[p][iL] / PV.v[p][iB] - 1) * 100, rows = PN.map(p => ({ p, c: ch(p), n: PV.v[p][iL] })).sort((a, z) => z.c - a.c);
  const tot = (TOT[iL] / TOT[iB] - 1) * 100, up = rows.filter(r => r.c > 0).length;
  $("pvT1").textContent = `Variación del empleo registrado privado, ${qLab(PQ[iL])} contra ${qLab(PQ[iB])}`;
  $("pvTiles").innerHTML = [tile("Total de las 24 jurisdicciones", sg(tot, 1) + "%", nf(TOT[iL], 0) + " mil asalariados en " + qLab(PQ[iL]), true), tile("Provincias con más empleo", up + " de 24", ""), tile("La que más creció", esc(rows[0].p), sg(rows[0].c, 1) + "%"), tile("La que más cayó", esc(rows[23].p), sg(rows[23].c, 1) + "%")].join("");
  chart("pvC1", { type: "bar", data: { labels: rows.map(r => r.p), datasets: [{ label: "Variación %", data: rows.map(r => r.c), backgroundColor: rows.map(r => r.c >= 0 ? PAL[0] : PAL[1]) }] }, options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: "%" } }, y: { ticks: { autoSkip: false } } } } });
  const sel = [...$("pvSel").querySelectorAll("input:checked")].map(i => i.value);
  chart("pvC2", { type: "line", data: { labels: PQ.map(qLab), datasets: sel.map((p, j) => ds(p, PV.v[p].map(v => v / PV.v[p][0] * 100), j)).concat([ds("Total", TOT.map(v => v / TOT[0] * 100), 7, { borderDash: [5, 4], borderColor: "#5b6573", backgroundColor: "#5b6573" })]) }, options: { scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: "1T2016 = 100" } } } } });
  $("pvMsg").innerHTML = `<p class="msg">Neuquén se despega del resto por Vaca Muerta y es la provincia con más crecimiento del empleo privado desde 2016. Esta serie cubre solo asalariados privados registrados: no incluye empleo público, monotributistas ni informales, que en el norte del país pesan mucho más. Para la informalidad por región, ver Microdatos.</p>`;
}
$("pvBase").addEventListener("change", pvRun); $("pvSel").addEventListener("change", pvRun);

let obsCur2 = null;
Object.assign(A.OBR, { pib: pibRun, fm: fmRun, prov: pvRun }); Object.assign(A.OBB, { pib: "obsPib", fm: "obsFm", prov: "obsProv" });

/* ================= MICRODATOS: POBREZA E INGRESOS ================= */
const P = window.EPH_POB, OFP = { "2016S2": 30.3, "2023S2": 41.7, "2024S1": 52.9, "2024S2": 38.1, "2025S1": 31.6, "2025S2": 28.2, "2026S1": 32.3 }, OFI = { "2023S1": 9.3, "2023S2": 11.9, "2024S1": 18.1, "2024S2": 8.2, "2025S1": 6.9, "2025S2": 6.3, "2026S1": 7.5 };
$("pbQ").innerHTML = P.micro.slice().reverse().map(q => `<option value="${q}">${qLab(q)}</option>`).join("");
const REGS = [1, 43, 42, 40, 41, 44];
// Carga de hogares con caché por trimestre y una ficha de solicitud: si llega tarde la respuesta de un trimestre
// que ya no está elegido, se descarta. Los datos de referencia (canasta, población cubierta) vienen en EPH_POB.meta,
// así que el cálculo no depende de qué trimestre se cargó antes.
let pbTok = 0;
function loadH(q, cb) {
  window.EPH_HOG = window.EPH_HOG || {}; const tok = ++pbTok;
  if (window.EPH_HOG[q]) { $("pbLoad").hidden = true; return cb(window.EPH_HOG[q], q); }
  $("pbLoad").hidden = false; $("pbLoad").textContent = "Cargando los hogares del " + qLab(q) + "…";
  const sc = document.createElement("script"); sc.src = "microdatos/hog_" + q + ".js";
  sc.onload = () => { if (tok !== pbTok) return; $("pbLoad").hidden = true; if (window.EPH_HOG[q]) cb(window.EPH_HOG[q], q); else $("pbLoad").textContent = "La base de hogares del " + qLab(q) + " no tiene el formato esperado."; };
  sc.onerror = () => { if (tok === pbTok) { $("pbLoad").hidden = false; $("pbLoad").textContent = "No se pudo cargar la base de hogares."; } };
  document.body.appendChild(sc);
}
function pobRun() { const q = $("pbQ").value; loadH(q, (H, qq) => { if (qq === $("pbQ").value) pobCalc(H, qq); }); }
// Simulación de primera ronda (sin respuestas de comportamiento ni de precios), separada del dibujo para poder probarla
A.pobSim = (H, q, o) => E.pobSim(H, q, o, P, REGS);
function pobCalc(H, q) {
  outs([["pbA", 0], ["pbUn", 0], ["pbJ", 0], ["pbI", 0]]);
  ["pbAo", "pbUo", "pbJo"].forEach(id => $(id).textContent = pesos(val({ pbAo: "pbA", pbUo: "pbUn", pbJo: "pbJ" }[id])));
  // v27 (UX-42): en la vista «Pobreza e indigencia» no se aplica ninguna política simulada; solo en «Microsimulación»
  const conSim = $("mdPob").dataset.modo === "sim", pv = id => conSim ? val(id) : 0;
  const perP = $("pbU").value === "p", S0 = A.pobSim(H, q, { auh: pv("pbA"), uni: pv("pbUn"), jub: pv("pbJ"), inc: pv("pbI"), unit: $("pbU").value });
  const { T, R, hist, histS, nA, ref, sim } = S0, r = (a, b) => a / b * 100;
  A.ctxEPH(conSim ? "msim" : "pob", { trimestre: q, unidad: "hogares", universo: (perP ? "personas" : "hogares") + " de los 31 aglomerados urbanos con ingreso total familiar (el INDEC imputa los no declarados)", filtros: [],
    n_original: H.itf.length, n_filtrado: H.itf.length, n_efectivo: H.itf.length, n_detalle: perP ? "las tasas se expresan en personas: " + H.n.reduce((a, b) => a + b, 0).toLocaleString("es-AR") + " personas en esos hogares" : "", ponderador: "PONDIH", poblacion: T.w, exclusiones: [] });
  $("pbTiles").innerHTML = [tile("Pobreza" + (perP ? "" : " (hogares)"), nf(r(T.p, T.w), 1) + "%" + (sim ? " → " + nf(r(T.ps, T.w), 1) + "%" : ""), qLab(q) + (sim ? ", con las políticas simuladas" : ""), true), tile("Indigencia", nf(r(T.i, T.w), 1) + "%" + (sim ? " → " + nf(r(T.is, T.w), 1) + "%" : ""), ""),
    tile("Pobreza de 0 a 14 años", nf(r(T.kp, T.kw), 1) + "%" + (sim ? " → " + nf(r(T.kps, T.kw), 1) + "%" : ""), "Personas en hogares pobres"),
    tile("Costo directo anual, primera ronda", sim ? nf(S0.pctN, 2) + "% del PIB" : "0", sim ? "País, extrapolado (rango " + nf(S0.pctLo, 2) + "% a " + nf(S0.pctHi, 2) + "%). 31 aglomerados: $" + nf(S0.costA / 1e12, 2) + " billones de " + qLab(q) + " (" + nf(S0.pctU, 2) + "% del PIB)" : "Sin políticas no hay costo")].join("");
  $("pbNote").textContent = `Los montos se fijan en pesos de ${qLab(ref)} y se llevan al trimestre elegido con la canasta básica total del GBA (factor ${nf(S0.sc, 4)}). Niños potencialmente alcanzados por la AUH: ${nf(nA / 1e6, 2)} millones (menores de 18 en hogares sin asalariados registrados ni patrones; beneficiarios potenciales, no efectivos). La EPH capta mal algunas transferencias, así que la pobreza simulada es una aproximación. El costo es la transferencia bruta de primera ronda, sin financiamiento ni respuestas de empleo o precios, dividida por el PIB anualizado del ${qLab(q)}${S0.gdpEst ? " (estimado)" : ""}. Se extrapola al país con el factor ${nf(S0.natF, 2)} = población proyectada (${nf(S0.pop / 1e6, 1)} millones) / población que representan los hogares de la EPH (${nf(S0.popE / 1e6, 1)} millones); el rango supone que fuera de los aglomerados el costo por habitante es entre 20% menor y 20% mayor.`;
  const f = (a, b) => b ? a / b * 100 : null, rowF = (lbl, a0, a1, d) => `<tr><td>${lbl}</td><td>${nf(a0, d)}</td><td>${sim ? nf(a1, d) : "–"}</td><td>${sim ? sg(a1 - a0, d) : "–"}</td></tr>`;
  $("pbFgt").tBodies[0].innerHTML = rowF("Incidencia de la pobreza (FGT0, %)", f(T.p, T.w), f(T.ps, T.w), 2) + rowF("Brecha de pobreza (FGT1, %)", f(T.f1, T.w), f(T.f1s, T.w), 2) + rowF("Severidad (FGT2, %)", f(T.f2, T.w), f(T.f2s, T.w), 3) + rowF("Incidencia de la indigencia (%)", f(T.i, T.w), f(T.is, T.w), 2);
  $("pbFn").textContent = (perP ? "Sobre personas" : "Sobre hogares") + ", " + qLab(q) + ". La brecha promedia cuánto le falta a cada hogar para llegar a la línea (cero si no es pobre) y la severidad eleva esa distancia al cuadrado, así que pesa más a los más pobres. Una transferencia que no saca a nadie de la pobreza baja la brecha y la severidad sin mover la incidencia (Foster, Greer y Thorbecke, 1984).";
  // Serie temporal
  const L = P.q.map(qLab), semAt = s => { const y = s.slice(0, 4), h = s.slice(-1); return P.q.indexOf(y + "T" + (h === "1" ? 2 : 4)); };
  const semP = P.q.map(() => null), semI = P.q.map(() => null), ofP = P.q.map(() => null), ofI = P.q.map(() => null);
  Object.entries(P.sem).forEach(([s, v]) => { const i = semAt(s); if (i >= 0) { semP[i] = v.p; semI[i] = v.i; } });
  Object.entries(OFP).forEach(([s, v]) => { const i = semAt(s); if (i >= 0) ofP[i] = v; }); Object.entries(OFI).forEach(([s, v]) => { const i = semAt(s); if (i >= 0) ofI[i] = v; });
  chart("pbC1", { type: "line", data: { labels: L, datasets: [ds("Pobreza, trimestral", P.nat.map(z => z.p), 1, { borderWidth: 1, borderDash: [3, 3] }), ds("Pobreza, semestral", semP, 1, { pointRadius: 3 }), ds("Pobreza, INDEC", ofP, 7, { showLine: false, pointRadius: 6, pointStyle: "rectRot", borderColor: "#111", backgroundColor: "#111" }),
    ds("Indigencia, semestral", semI, 0, { pointRadius: 3 }), ds("Indigencia, INDEC", ofI, 7, { showLine: false, pointRadius: 5, pointStyle: "rectRot", borderColor: "#555", backgroundColor: "#555" }), ds("Pobreza de 0 a 14 años, trimestral", P.nat.map(z => z.p014), 3, { borderWidth: 1.5 })] }, options: { scales: { x: { ticks: { maxTicksLimit: 11 } }, y: { title: { display: true, text: "% de las personas" } } } } });
  $("pbN2").textContent = qLab(q) + (sim ? ", sin y con las políticas simuladas." : ".");
  const ds2 = [{ label: "Actual", data: REGS.map(g => r(R[g].p, R[g].w)), backgroundColor: PAL[1] }]; if (sim) ds2.push({ label: "Con las políticas", data: REGS.map(g => r(R[g].ps, R[g].w)), backgroundColor: PAL[0] });
  chart("pbC2", { type: "bar", data: { labels: REGS.map(g => RGN[g]), datasets: ds2 }, options: { scales: { y: { title: { display: true, text: "% pobres" } } } } });
  const hw = hist.reduce((a, b) => a + b, 0), labs = hist.map((_, i) => nf(i / 10, 1) + (i === 29 ? "+" : ""));
  const ds3 = [{ label: "Actual", data: hist.map(v => v / hw * 100), backgroundColor: hist.map((_, i) => i < 10 ? PAL[1] : "rgba(45,121,192,.55)") }]; if (sim) ds3.push({ type: "line", label: "Con las políticas", data: histS.map(v => v / hw * 100), borderColor: "#111", backgroundColor: "#111", pointRadius: 0, borderWidth: 2 });
  chart("pbC3", { type: "bar", data: { labels: labs, datasets: ds3 }, options: { scales: { x: { title: { display: true, text: "Ingreso del hogar / línea de pobreza" }, ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: "% de las personas" } } } } });
  const near = hist.slice(8, 10).reduce((a, b) => a + b, 0) / hw * 100, above = hist.slice(10, 12).reduce((a, b) => a + b, 0) / hw * 100;
  const qa = qNext(q, -4), ag = P.agl.filter(z => z.q === q).map(z => { const o = P.agl.find(x => x.q === qa && x.ag === z.ag); return { ag: z.ag, p: z.p, o: o ? o.p : null }; }).sort((a, z) => z.p - a.p);
  $("pbTab").tBodies[0].innerHTML = ag.map(z => `<tr><td>${esc(AGN[z.ag] || "Aglomerado " + z.ag)}</td><td>${nf(z.p, 1)}%</td><td>${z.o != null ? nf(z.o, 1) + "%" : "–"}</td><td>${z.o != null ? sg(z.p - z.o, 1) : "–"}</td></tr>`).join("");
  $("pbMsg").innerHTML = `<p class="msg">El cálculo replica el método del INDEC: ingreso total familiar contra la canasta básica regional multiplicada por los adultos equivalentes del hogar. La serie semestral queda entre 0,3 y 0,7 puntos por debajo del dato oficial; para igualarlo habría que subir la canasta entre 0,6% y 1,3%. Esa diferencia no crece con la inflación, así que no se explica solo por usar el promedio trimestral de la canasta: la causa exacta no está identificada y la réplica no es exacta. En el ${qLab(q)}, ${nf(near, 1)}% de las personas vive en hogares con ingresos entre 80% y 100% de su línea y ${nf(above, 1)}% entre 100% y 120%: por eso la pobreza reacciona tanto a pequeños cambios de ingreso o de canasta. Las tasas por aglomerado de un solo trimestre tienen error muestral alto.</p>`;
}
$("pbQ").addEventListener("change", pobRun); $("pbU").addEventListener("change", pobRun); ["pbA", "pbUn", "pbJ", "pbI"].forEach(id => $(id).addEventListener("input", pobRun));
Object.assign(A.MDR, { pob: pobRun }); Object.assign(A.MDB, { pob: "mdPob" });

/* ================= ECONOMETRÍA: NOWCAST CONTRA EL REM ================= */
const NWX = {
  inf: [["lag", "Inflación del mes anterior", "infm", 1, true], ["reme", "Lo que esperaba el REM para el mes", "reme", 0, true], ["ccl1", "Variación del CCL del mes anterior", "cclm", 1, true], ["dep1", "Variación del mayorista del mes anterior", "dep", 1, false], ["br1", "Brecha CCL del mes anterior", "brccl", 1, false]],
  act: [["ipi", "Producción industrial del mes", "ipia", 0, true], ["rec", "Recaudación real del mes", "recra", 0, true], ["imp", "Importaciones del mes", "impoa", 0, true], ["sipa", "Empleo registrado del mes", "sipaa", 0, false], ["lag", "EMAE del mes anterior", "emaea", 1, true]]
};
const MONS = SR.idx.filter(t => t >= E.mi("2019-01") && t <= E.mi("2026-06"));
$("nwFrom").innerHTML = MONS.map(t => `<option value="${t}">${E.lab(t)}</option>`).join(""); $("nwFrom").value = E.mi("2019-01");
function nwSetX() { const v = $("nwV").value; $("nwX").innerHTML = NWX[v].map(([k, n, , , on]) => `<label><input type="checkbox" value="${k}" ${on ? "checked" : ""}>${n}</label>`).join(""); }
nwSetX();
function nwRun() {
  const v = $("nwV").value, S = SR.S, yk = v === "inf" ? "infm" : "emaea", ch = [...$("nwX").querySelectorAll("input:checked")].map(i => i.value), spec = NWX[v].filter(x => ch.includes(x[0]));
  if (!spec.length) { $("nwTiles").innerHTML = '<p class="msg warn">Elegí al menos una variable.</p>'; return; }
  const yv = k => S[yk].v[k], xv = (k, pred) => spec.map(([key, , s, lag]) => { const kk = k - lag; if (s === yk && pred && pred[kk] != null && S[s].v[kk] == null) return pred[kk]; return S[s].v[kk] ?? null; });
  const N = SR.idx.length, f0 = SR.idx.indexOf(+$("nwFrom").value), fc = [], rem = [], rw = [], act = [], lab = [];
  for (let t = f0; t < N; t++) {
    if (yv(t) == null) continue; const xt = xv(t); if (xt.some(z => z == null)) continue;
    const Y = [], X = []; for (let s = 1; s < t; s++) { const xs = xv(s); if (yv(s) == null || xs.some(z => z == null)) continue; Y.push(yv(s)); X.push([1].concat(xs)); }
    if (Y.length < 24) continue; const o = E.ols(Y, X, { se: "clasico" }); if (!o) continue;
    fc.push(o.b.reduce((a, b, i) => a + b * ([1].concat(xt))[i], 0)); act.push(yv(t)); lab.push(SR.idx[t]);
    rem.push(v === "inf" ? S.reme.v[t] : null); rw.push(yv(t - 1) ?? null);
  }
  if (fc.length < 12) { $("nwTiles").innerHTML = '<p class="msg warn">Muy pocos meses para evaluar con esa combinación.</p>'; return; }
  const comb = fc.map((f, i) => rem[i] != null ? (f + rem[i]) / 2 : null);
  const C = [["Modelo", fc, 0], ...(v === "inf" ? [["REM", rem, 1], ["Promedio modelo y REM", comb, 2]] : []), ["Mes anterior (paseo aleatorio)", rw, 3]];
  // Muestra común: solo los meses en que todos los pronósticos y el dato existen, para comparar sobre los mismos meses
  const keep = act.map((a, i) => a != null && C.every(([, arr]) => arr[i] != null));
  const err = a => a.map((f, i) => keep[i] ? act[i] - f : null);
  const stat = a => { const e = err(a).filter(z => z != null); return { n: e.length, rmse: Math.sqrt(e.reduce((s, z) => s + z * z, 0) / e.length), mae: e.reduce((s, z) => s + Math.abs(z), 0) / e.length, bias: e.reduce((s, z) => s + z, 0) / e.length }; };
  const dm = a => E.dmTest(err(fc).filter(z => z != null), err(a).filter(z => z != null), 1);
  const St = C.map(([n, a]) => ({ n, s: stat(a) })), best = St.reduce((a, z) => z.s.rmse < a.s.rmse ? z : a);
  $("nwTab").tBodies[0].innerHTML = St.map(({ n, s }, j) => { const d = j ? dm(C[j][1]) : null; return `<tr><td>${n}</td><td>${nf(s.n, 0)}</td><td>${nf(s.rmse, 2)}</td><td>${nf(s.mae, 2)}</td><td>${sg(s.bias, 2)}</td><td>${j ? (d && d.p != null ? nf(d.p, 3) : "pérdidas idénticas") : "–"}</td></tr>`; }).join("");
  const L = lab.map(t => E.lab(t)), unit = v === "inf" ? "% mensual" : "% interanual";
  chart("nwC1", { type: "line", data: { labels: L, datasets: [ds("Efectivo", act, 7, { borderColor: "#111", backgroundColor: "#111", borderWidth: 2.5 })].concat(C.slice(0, v === "inf" ? 2 : 1).map(([n, a, c]) => ds(n, a, c, { borderDash: c ? [5, 4] : [] }))) }, options: { scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: unit } } } } });
  const other = v === "inf" ? rem : rw, eM = err(fc), eO = err(other); let cum = 0; const cs = eM.map((z, i) => { if (z != null && eO[i] != null) cum += eO[i] * eO[i] - z * z; return cum; });
  $("nwS2").textContent = `Suma acumulada de (error del ${v === "inf" ? "REM" : "paseo aleatorio"})² − (error del modelo)². Si sube, el modelo pronostica mejor en ese tramo.`;
  chart("nwC2", { type: "line", data: { labels: L, datasets: [ds("Ventaja del modelo", cs, 0, { fill: true, backgroundColor: "rgba(45,121,192,.12)" })] }, options: { plugins: { legend: { display: false } }, scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: "puntos²" } } } } });
  // Nowcast de los meses sin dato
  const kY = lastK(yk), pred = {}, fut = [];
  for (let t = kY + 1; t < N && t <= kY + 3; t++) {
    const xt = xv(t, pred); if (xt.some(z => z == null)) break;
    const Y = [], X = []; for (let s = 1; s <= kY; s++) { const xs = xv(s); if (yv(s) == null || xs.some(z => z == null)) continue; Y.push(yv(s)); X.push([1].concat(xs)); }
    const o = E.ols(Y, X, { se: "clasico" }); if (!o) break; const p = o.b.reduce((a, b, i) => a + b * ([1].concat(xt))[i], 0); pred[t] = p; fut.push([t, p]);
  }
  const sM = St[0].s, sR = v === "inf" ? St[1].s : St[St.length - 1].s, gain = (1 - sM.rmse / sR.rmse) * 100;
  $("nwT1").textContent = v === "inf" ? "Inflación mensual: efectiva, modelo y REM" : "Actividad: efectiva y modelo";
  $("nwS1").textContent = `Cada mes se reestima el modelo con los meses anteriores (ventana creciente) y se pronostica el siguiente. Es un ejercicio pseudo fuera de muestra: usa las series tal como están publicadas hoy, con sus revisiones, y no los datos que se conocían en cada fecha, así que no reproduce la información que tenía el REM. Las comparaciones usan los ${St[0].s.n} meses en que existen todos los pronósticos.`;
  $("nwTiles").innerHTML = [tile("Mejor pronóstico", esc(best.n), "Menor error cuadrático medio", true), tile(v === "inf" ? "Modelo contra REM" : "Modelo contra el mes anterior", (gain >= 0 ? "" : "+") + nf(Math.abs(gain), 0) + "% " + (gain >= 0 ? "menos error" : "más error"), "Error cuadrático medio")]
    .concat(fut.map(([t, p]) => tile("Nowcast de " + E.lab(SR.idx[t]), nf(p, 1) + "%", v === "inf" && S.reme.v[t] != null ? "El REM esperaba " + nf(S.reme.v[t], 1) + "%" : "Todavía sin dato oficial"))).join("");
  $("nwNote").textContent = v === "inf" ? "El REM se releva en los últimos días del mes anterior, así que el modelo usa la misma información que tenían los analistas. El CCL llega hasta noviembre y permite pronosticar meses donde el mayorista todavía no tiene dato." : "La producción industrial, la recaudación y las importaciones se publican antes que el EMAE, por eso sirven para anticiparlo. El REM no releva actividad mensual, así que la comparación es contra el dato del mes anterior.";
  $("nwMsg").innerHTML = `<p class="msg">La prueba de Diebold-Mariano compara el error cuadrático de cada pronóstico contra el del modelo; un p menor a 0,05 indica que la diferencia es significativa. Con muestras de pocos años y episodios extremos como diciembre de 2023, un solo mes puede mover mucho el resultado: el gráfico de ventaja acumulada muestra dónde se gana o se pierde.</p>`;
}
$("nwV").addEventListener("change", () => { nwSetX(); nwRun(); }); $("nwX").addEventListener("change", nwRun); $("nwFrom").addEventListener("change", nwRun);
Object.assign(A.ECOR, { now: nwRun }); Object.assign(A.ECOB, { now: "ecoNow" });

/* ================= FINANZAS: CURVA DE TASAS Y FUTUROS ================= */
const MK = window.ECO_MERC;
const fitLog = (pts) => { const o = E.ols(pts.map(r => r.y), pts.map(r => [1, Math.log(1 + r.x)]), { se: "clasico" }); return o ? (x => o.b[0] + o.b[1] * Math.log(1 + x)) : (() => null); };
const dDays = (a, b) => Math.round((Date.parse(b + (b.length === 7 ? "-15" : "")) - Date.parse(a)) / 864e5);
const fdt0 = x => x ? String(x).slice(0, 10).split("-").reverse().join("/") : "–";
function curRun() {
  const MK = window.ECO_MERC, d0 = MK.fechaBonos;
  // Tasa fija: LECAP y BONCAP son cero cupón, así que su TIR efectiva anual es la tasa de contado a su plazo
  const fx = MK.fija.map(r => ({ t: r[0], x: dDays(d0, r[1]) / 365, y: r[3], md: r[4] })), xMin = Math.min(...fx.map(z => z.x)), xMax = Math.max(...fx.map(z => z.x));
  const fF0 = fitLog(fx), fF = x => x >= xMin * 0.999 && x <= xMax * 1.001 ? fF0(x) : null;
  // CER: plazo equivalente = duration de Macaulay = duration modificada × (1 + TIR); se excluyen plazos menores a 0,05 años
  const cer = MK.cer.map(r => ({ t: r[0], x: r[4] * (1 + r[3] / 100), y: r[3], md: r[4] })), fC0 = fitLog(cer.filter(z => z.md >= 0.05));
  const sc = (title, xt) => ({ x: { title: { display: true, text: xt } }, y: { title: { display: true, text: title } } });
  const tt = xt => ({ tooltip: { callbacks: { label: c => (c.raw.t ? c.raw.t + ": " : "") + nf(c.raw.y, 1) + "% · " + xt + " " + nf(c.raw.x, 2) } } });
  const line = (f, a, b) => Array.from({ length: 31 }, (_, i) => { const x = a + (b - a) * i / 30; return { x, y: f(x) }; });
  chart("ycC1", { type: "scatter", data: { datasets: [ds("LECAP y BONCAP", fx.map(z => ({ x: z.x, y: z.y, t: z.t })), 0, { pointRadius: 5 }), ds("Ajuste (dentro del rango)", line(fF0, xMin, xMax), 3, { showLine: true, pointRadius: 0, borderDash: [5, 4] })] }, options: { plugins: tt("plazo"), scales: sc("TIR (% efectiva anual)", "Plazo al vencimiento (años)") } });
  chart("ycC2", { type: "scatter", data: { datasets: [ds("BONCER", MK.cer.map(r => ({ x: r[4], y: r[3], t: r[0] })), 2, { pointRadius: 5 })] }, options: { plugins: tt("duration"), scales: sc("TIR real (%)", "Duration modificada (años)") } });
  // v30: los Bonares y Globales del canje 2020 se calculan automáticamente con la rueda de cada día (MK.soberanos); la foto manual
  // queda solo para los bonos sin flujos cargados (AO27, AO28, AO29, AN29), rotulada con su fecha
  const SB = MK.soberanos && MK.soberanos.filas || [], enAuto = new Set(SB.map(r => r[0])), manual = MK.bonares.concat(MK.globales).filter(r => !enAuto.has(r[0]));
  const glo = SB.length ? SB.filter(r => r[1] === "Nueva York") : MK.globales, bon = SB.length ? SB.filter(r => r[1] !== "Nueva York") : MK.bonares;
  chart("ycC3", { type: "scatter", data: { datasets: [ds("Globales (ley Nueva York)" + (SB.length ? ", rueda del " + fdt0(MK.soberanos.rueda) : ""), glo.map(r => ({ x: r[4], y: r[3], t: r[0] })), 0, { pointRadius: 5 }), ds("Bonares (ley argentina)" + (SB.length ? ", rueda del " + fdt0(MK.soberanos.rueda) : ""), bon.map(r => ({ x: r[4], y: r[3], t: r[0] })), 1, { pointRadius: 5, pointStyle: "rectRot" })]
    .concat(SB.length && manual.length ? [ds("Otros Bonares, foto manual del " + fdt0(MK.fechaManual), manual.map(r => ({ x: r[4], y: r[3], t: r[0] })), 4, { pointRadius: 5, pointStyle: "triangle" })] : []) }, options: { plugins: tt("duration"), scales: sc("TIR en dólares (%)", "Duration modificada (años)") } });
  // Futuros: depreciación al vencimiento y tasas equivalentes. Revisión v27 (153): con un spot de otra rueda no se calcula
  // la depreciación, y el retorno cubierto exige tasa fija y futuros de fechas compatibles.
  const CM = E.compatMercado(MK), fdt = x => x ? String(x).slice(0, 10).split("-").reverse().join("/") : "No disponible";
  const S0 = MK.spot, df = MK.fechaFut, rows = MK.fut.map(([c, v, p, oi], i) => {
    const n = dDays(df, v), prevP = i ? MK.fut[i - 1][2] : S0, prevN = i ? dDays(df, MK.fut[i - 1][1]) : 0, fxr = fF(dDays(d0, v) / 365);
    const fr = E.futRow(p, S0, n), okD = !CM.devaluacion;
    return { c, v, n, p, oi, dev: okD ? fr.dev : null, tna: okD ? fr.tna : null, tea: okD ? fr.tea : null, mdev: i || okD ? (p / prevP - 1) * 100 : null, mdays: n - prevN, rem: MK.remTC[v.slice(0, 7)] ?? null, fx: fxr, usd: fxr != null && !CM.cubierto && okD ? E.coveredUSD(fxr, fr.dev, n) : null };
  });
  A.FUT_ROWS = rows; A.pintarFuturos();
  $("ycCubMsg").innerHTML = CM.cubierto ? `<p class="msg aviso">El retorno cubierto no se calcula: ${esc(CM.cubierto)}.</p>` : CM.devaluacion ? `<p class="msg aviso">La depreciación implícita no se calcula: ${esc(CM.devaluacion)}.</p>` : "";
  const labs = rows.map(r => r.c.replace("DLR/", ""));
  chart("ycC4", { type: "line", data: { labels: labs, datasets: [ds("Futuro, precio de ajuste ($)", rows.map(r => r.p), 0, { pointRadius: 3 }), ds("Expectativa REM, promedio del mes ($)", rows.map(r => r.rem), 7, { borderColor: "#111", backgroundColor: "#111", showLine: false, pointRadius: 5, pointStyle: "rectRot" })] }, options: { scales: { y: { title: { display: true, text: "$ por dólar" } } } } });
  // Inflación implícita: tasa fija al plazo equivalente del BONCER contra su TIR real (solo dentro del rango y con fechas compatibles)
  const be = CM.breakeven ? [] : cer.map(z => { const f = fF(z.x); return f == null ? null : { t: z.t, x: z.x, tr: z.y, fx: f, be: ((1 + f / 100) / (1 + z.y / 100) - 1) * 100 }; }).filter(Boolean);
  $("ycBeMsg").innerHTML = CM.breakeven ? `<p class="msg aviso">No se calcula: ${esc(CM.breakeven)}.</p>` : "";
  $("ycBe").tBodies[0].innerHTML = be.map(z => `<tr><td>${z.t}</td><td>${nf(z.x, 2)}</td><td>${nf(z.tr, 1)}</td><td>${nf(z.fx, 1)}</td><td>${nf(z.be, 1)}</td></tr>`).join("");
  const be6 = be.filter(z => z.x >= 0.3 && z.x <= 0.6), beAvg = be6.length ? be6.reduce((a, z) => a + z.be, 0) / be6.length : null, xAvg = be6.length ? be6.reduce((a, z) => a + z.x, 0) / be6.length : null;
  // Expectativa REM a horizonte comparable: los 2 meses que releva mes a mes y, después, el equivalente mensual de su expectativa a 12 meses
  const RB = A.REMB, mE = Math.pow(1 + RB.e12 / 100, 1 / 12) - 1, remH = xAvg ? (() => { const m = Math.round(xAvg * 12); let g = 1; for (let i = 0; i < m; i++) g *= 1 + (i < 2 ? RB.m[i] / 100 : mE); return (Math.pow(g, 12 / m) - 1) * 100; })() : null;
  const dec = rows[0], last = rows[rows.length - 1], gdL = MK.soberanos && MK.soberanos.filas ? MK.soberanos.filas.filter(r => r[1] === "Nueva York") : MK.globales, gdAvg = gdL.reduce((a, r) => a + r[3], 0) / gdL.length;
  const H = MK.historia || [], fh = H[H.length - 1] || {};
  // Revisión v27 (152): tasas a plazo constante solo dentro del rango con bonos; fuera, «No disponible»
  const tc = (m, x) => fF(x) != null ? nf(fF(x), 1) + "%" : "No disponible";
  const pend = fh.pendiente != null ? { v: fh.pendiente, l: "12 y 3 meses" } : fh.pendiente_6_3 != null ? { v: fh.pendiente_6_3, l: "6 y 3 meses" } : null;
  const plazoMax = Math.round(xMax * 12 * 10) / 10;
  const tPend = pend ? tile("Pendiente de la curva en pesos", (pend.v >= 0 ? "+" : "") + nf(pend.v, 2) + " pp", `Diferencia de tasa fija entre ${pend.l}.` + (fh.pendiente == null ? ` La pendiente entre 12 y 3 meses no está disponible: la curva llega a ${nf(plazoMax, 1)} meses.` : "") + " " + (pend.v > 1.5 ? "Los rendimientos aumentan con el plazo" : pend.v < -1.5 ? "Los plazos cortos rinden más que los largos" : "Rendimientos similares en los plazos comparados") + "; la forma combina expectativas de tasas, primas por plazo y liquidez.")
    : tile("Pendiente de la curva en pesos", "No disponible", "Faltan bonos para cubrir los plazos de 3 y 6 meses.");
  const tDev = d => d.dev != null ? "Depreciación al vencimiento " + sg(d.dev, 2) + "% en " + d.n + " días" : "Depreciación no disponible (spot de otra rueda)";
  $("ycTiles").innerHTML = [tile("Tasa fija a 3 meses", tc(3, 0.25) + (fF(0.25) != null ? " TEA" : ""), "Plazo constante, interpolado en la curva. A 6 meses: " + tc(6, 0.5) + "; a 12 meses: " + tc(12, 1)),
    tPend,
    tile("Inflación implícita a 4-7 meses", beAvg != null ? nf(beAvg, 1) + "% anual" : "No disponible", beAvg != null && remH != null ? "Expectativa REM a horizonte comparable: " + nf(remH, 1) + "% anual" : CM.breakeven ? "Tasa fija y CER de fechas distintas" : ""),
    tile("Dólar futuro " + dec.c.replace("DLR/", ""), "ARS " + nf(dec.p, 1), tDev(dec)),
    tile("Dólar futuro " + last.c.replace("DLR/", ""), "ARS " + nf(last.p, 0), last.tea != null ? tDev(last) + " (TEA " + nf(last.tea, 1) + "%)" : tDev(last)),
    tile("TIR promedio de los Globales", nf(gdAvg, 1) + "%", "Bonos en dólares, ley Nueva York" + (MK.soberanos ? ", rueda del " + fdt(MK.soberanos.rueda) : ", foto manual"))].join("");
  $("ycDolTiles").innerHTML = [tile("Dólar mayorista (spot)", "ARS " + nf(S0, 1), "Comunicación A3500 del " + fdt(MK.spotFecha)), tile("Dólar futuro " + dec.c.replace("DLR/", ""), "ARS " + nf(dec.p, 1), tDev(dec)), tile("Dólar futuro " + last.c.replace("DLR/", ""), "ARS " + nf(last.p, 0), tDev(last))].join("");
  $("ycFechas").innerHTML = `<span>Tasa fija: <b>rueda del ${fdt(d0)}</b></span><span>CER: <b>${fdt(MK.fechaManual || d0)}</b> (manual)</span><span>Soberanos en dólares: <b>${MK.soberanos ? "rueda del " + fdt(MK.soberanos.rueda) : fdt(MK.fechaManual || d0) + " (manual)"}</b></span><span>Dólar futuro: <b>rueda del ${fdt(df)}</b></span><span>Spot: <b>${fdt(MK.spotFecha)}</b></span>`;
  $("ycHistBox").hidden = H.length < 2;
  if (H.length >= 2) chart("ycC5", { type: "line", data: { labels: H.map(h => fdt(h.fecha)), datasets: [ds("Tasa fija a 3 meses (TEA %)", H.map(h => h.t3), 0), ds("Tasa fija a 6 meses (TEA %)", H.map(h => h.t6), 1), ds("Pendiente 6−3 meses (pp)", H.map(h => h.pendiente_6_3), 3, { yAxisID: "y1", borderDash: [5, 4] })] }, options: { scales: { y: { title: { display: true, text: "% anual" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "pp" } } } } });
  // Revisión v27 (150): la fecha del precio es la de la rueda, no la de la descarga; una foto vieja no se presenta como del día
  const age = Math.max(0, Math.floor((Date.now() - Date.parse(MK.fechaFut)) / 864e5)), ageB = Math.max(0, Math.floor((Date.now() - Date.parse(d0)) / 864e5));
  const vieja = Math.max(age, ageB) > 7;
  $("ycAge").className = vieja ? "msg aviso" : "msg info";
  // Revisión 14: «datos al cierre», «última rueda disponible» y «carga manual» se distinguen; el calendario provisional se declara
  const prov = (MK.calendario && MK.calendario.provisionales || []).join(", ");
  $("ycAge").innerHTML = `<b>Tasa fija:</b> datos al cierre de la rueda del ${fdt(d0)} (${MK.fijaAuto ? "última rueda disponible en la actualización automática" : "carga manual"}). <b>Curva CER:</b> carga manual del ${fdt(MK.fechaManual || d0)}. <b>Soberanos en dólares:</b> ${MK.soberanos ? "cierre de la rueda del " + fdt(MK.soberanos.rueda) + " (actualización automática)" : "carga manual del " + fdt(MK.fechaManual || d0)}. <b>Dólar futuro:</b> precios de ajuste de la rueda del ${fdt(df)} (A3 Mercados). <b>REM:</b> encuesta de ${esc(A.REMB.enc)}, no es una cotización.`
    + (prov ? ` Las TIR se calculan con liquidación T+1 hábil y pago el hábil siguiente si vence en feriado; para ${esc(prov)} el calendario es provisional (faltan los días no laborables turísticos), por eso no figuran como certificadas.` : "")
    + (vieja ? ` <b>Los precios tienen ${Math.max(age, ageB)} días: no son cotizaciones vigentes.</b>` : "");
  $("ycMsg").innerHTML = `<details class="meto"><summary>Metodología</summary><p class="small">La TIR de cada LECAP y BONCAP se calcula con su pago final verificado y liquidación al día hábil siguiente de la rueda. Las tasas a 3, 6 y 12 meses se interpolan con el ajuste TIR = a + b·ln(1 + plazo) solo dentro del rango de plazos con bonos. La inflación implícita es (1 + tasa fija)/(1 + tasa real) − 1: incluye primas por riesgo inflacionario y por liquidez, y el CER ajusta con unos 2 meses de rezago respecto del IPC. La depreciación implícita en los futuros incluye una prima de riesgo y el costo de cobertura: no es un pronóstico.</p></details>`;
}
/* Revisión v27 (UX-33): tabla de futuros configurable. Por defecto: contrato, precio, depreciación al vencimiento, TEA y
   expectativa REM del mes; el resto de las columnas se agrega a pedido, se ordena con el encabezado y se exporta a CSV. */
const FCOL = [
  { k: "c", t: "Contrato", base: true, txt: r => r.c },
  { k: "v", t: "Vencimiento", txt: r => r.v.split("-").reverse().join("/") },
  { k: "n", t: "Días", num: 0 },
  { k: "p", t: "Precio de ajuste (ARS)", base: true, num: 1 },
  { k: "dev", t: "Depreciación al vencimiento (%)", base: true, num: 2 },
  { k: "tna", t: "TNA equivalente (%)", num: 1 },
  { k: "tea", t: "TEA equivalente (%)", base: true, num: 1 },
  { k: "mdev", t: "Depreciación desde el contrato anterior (%)", num: 2 },
  { k: "rem", t: "Expectativa REM del mes (ARS, encuesta de " + A.REMB.enc + ")", base: true, num: 0 },
  { k: "fx", t: "Tasa fija al mismo plazo (TEA %)", num: 1 },
  { k: "usd", t: "Retorno de tasa fija cubierta, en dólares (%)", num: 2 }];
const fcOn = new Set(FCOL.filter(c => c.base).map(c => c.k)); let fcSort = null;
$("ycColsBox").innerHTML = FCOL.filter(c => !c.base).map(c => `<label class="row" style="gap:6px"><input type="checkbox" data-fc="${c.k}"> ${esc(c.t)}</label>`).join("");
$("ycColsBox").addEventListener("change", e => { const k = e.target.dataset.fc; if (!k) return; e.target.checked ? fcOn.add(k) : fcOn.delete(k); A.pintarFuturos(); });
const fcVal = (c, r) => c.txt ? c.txt(r) : r[c.k] == null ? "No disponible" : nf(r[c.k], c.num);
A.pintarFuturos = () => {
  const cols = FCOL.filter(c => fcOn.has(c.k)), rows = (A.FUT_ROWS || []).slice();
  if (fcSort) rows.sort((a, b) => { const x = a[fcSort.k], y = b[fcSort.k]; return (x == null) - (y == null) || (x < y ? -1 : x > y ? 1 : 0) * fcSort.d; });
  $("ycTab").tHead.innerHTML = "<tr>" + cols.map(c => `<th data-fs="${c.k}" style="cursor:pointer${c.txt ? ";text-align:left" : ""}" aria-sort="${fcSort && fcSort.k === c.k ? (fcSort.d > 0 ? "ascending" : "descending") : "none"}">${esc(c.t)}${fcSort && fcSort.k === c.k ? (fcSort.d > 0 ? " ▲" : " ▼") : ""}</th>`).join("") + "</tr>";
  $("ycTab").tBodies[0].innerHTML = rows.map(r => "<tr>" + cols.map(c => `<td${c.txt ? ' style="text-align:left"' : ""}>${esc(fcVal(c, r))}</td>`).join("") + "</tr>").join("");
};
$("ycTab").addEventListener("click", e => { const th = e.target.closest("th[data-fs]"); if (!th) return; const k = th.dataset.fs; k === "c" ? fcSort = null : fcSort = { k, d: fcSort && fcSort.k === k ? -fcSort.d : 1 }; A.pintarFuturos(); });
$("ycCsv").addEventListener("click", () => {
  const MK = window.ECO_MERC, cols = FCOL, q = v => /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  const csv = ["# Dólar futuro, precios de ajuste de la rueda del " + MK.fechaFut.split("-").reverse().join("/") + "; spot " + (MK.spotFecha || "sin fecha") + "; fuente: " + MK.fuenteFut,
    cols.map(c => q(c.t)).join(";"), ...(A.FUT_ROWS || []).map(r => cols.map(c => q(c.txt ? c.txt(r) : r[c.k] == null ? "" : String(+r[c.k].toFixed(c.num + 2)).replace(".", ","))).join(";"))].join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = "dolar_futuro_" + MK.fechaFut + ".csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
Object.assign(A.FINR, { cur: curRun, rf: curRun, dol: curRun }); Object.assign(A.FINB, { cur: "finCur", rf: "finRf", dol: "finDol" });

/* Ejercicios guiados nuevos */
const ej = $("ejList"), add = [["Pobreza y transferencias", "Simulá un aumento de la AUH o un bono por hijo y mirá cuánto baja la pobreza y cuánto cuesta.", () => { location.hash = "#microdatos"; setTimeout(() => document.querySelector('#mdSub button[data-v="pob"]').click(), 30); }],
  ["¿Le gana un modelo al REM?", "Pronóstico fuera de muestra de la inflación mensual con prueba de Diebold-Mariano.", () => { location.hash = "#econometria"; setTimeout(() => document.querySelector('#ecoSub button[data-v="now"]').click(), 30); }]];
const n0 = ej.children.length;
ej.insertAdjacentHTML("beforeend", add.map(([t, d], i) => `<div class="tile"><div class="l">Ejercicio ${n0 + i + 1}</div><h3 style="margin:4px 0 6px">${t}</h3><p class="small" style="margin:0 0 10px">${d}</p><button class="btn alt" data-ej3="${i}">Abrir</button></div>`).join(""));
ej.addEventListener("click", e => { const b = e.target.closest("button[data-ej3]"); if (b) add[+b.dataset.ej3][2](); });

A.route();
}
