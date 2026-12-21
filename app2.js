{
const A = window.APP, { E, SR, $, nf, sg, esc, stars, PAL, chart, ds, tile, CH, loadQ, qLab, MQ, AE, RGN, EPQ, realQ, val, AGN, MON } = A;
const qOpts = MQ.slice().reverse().map(k => `<option value="${k}">${qLab(k)}</option>`).join("");
["mlQ", "hkQ", "dcQ", "rdQ", "exQ"].forEach(id => $(id).innerHTML = qOpts);
const outs = ids => ids.forEach(([i, d]) => { const o = $(i + "o"); if (o) o.textContent = nf(val(i), d); });
const hist = (vals, lo, hi, nb) => { const w = (hi - lo) / nb, b = Array(nb).fill(0); vals.forEach(v => { if (v >= lo && v < hi) b[Math.floor((v - lo) / w)]++; }); return { b, labs: b.map((_, i) => nf(lo + (i + 0.5) * w, 1)) }; };
const cell = (b, se, p) => `${nf(b, 3)}${stars(p)}<br><span class="mute small">(${nf(se, 3)})</span>`;
const yrs = (i) => AE[i];
const sub = (navId, boxes, runners, getCur, setCur) => $(navId).addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; setCur(b.dataset.v); $(navId).querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); for (const k in boxes) $(boxes[k]).hidden = k !== getCur(); runners[getCur()](); });

/* ================= OBSERVATORIO: carry trade y deuda ================= */
$("caFrom").innerHTML = $("caTo").innerHTML = MON.map(t => `<option value="${t}">${E.lab(t)}</option>`).join("");
$("caFrom").value = E.mi("2017-01"); $("caTo").value = E.mi("2026-09");
function carRun() {
  outs([["caRs", 2]]);
  const fx = $("caFx").value, lv = SR.S[fx].v, dep = lv.map((v, k) => k && v != null && lv[k - 1] != null ? (v / lv[k - 1] - 1) * 100 : null);
  const f = +$("caFrom").value, t = +$("caTo").value, ks = SR.idx.map((x, k) => x >= f && x <= t ? k : -1).filter(k => k >= 0);
  const rate = ks.map(k => SR.S.badlar.v[k]), dd = ks.map(k => dep[k]), c = E.carry(rate, dd, val("caRs")), ok = c.map((z, i) => z ? i : -1).filter(i => i >= 0);
  if (ok.length < 6) { $("caTiles").innerHTML = '<p class="msg warn">Pocos meses con datos en ese período.</p>'; return; }
  let idx = 100; const cum = c.map(z => { if (z) idx *= 1 + z.ret / 100; return z ? idx : null; });
  const rets = ok.map(i => c[i].ret), n = rets.length, ann = (Math.pow(idx / 100, 12 / n) - 1) * 100, worst = Math.min(...rets), pos = rets.filter(v => v > 0).length / n;
  const labs = ks.slice(0, -1).map(k => E.lab(SR.idx[k + 1]));
  $("caTiles").innerHTML = [tile("Carry teórico bruto acumulado, en dólares", sg(idx - 100, 1) + "%", n + " meses, antes de impuestos y costos", true), tile("Rendimiento anualizado", sg(ann, 1) + "%", "Contra " + nf(val("caRs"), 2) + "% de referencia en dólares"), tile("Meses con ganancia en dólares", nf(pos * 100, 0) + "%", ""), tile("Peor mes", sg(worst, 1) + "%", labs[ok[rets.indexOf(worst)]] || "")].join("");
  chart("caC1", { type: "bar", data: { labels: labs, datasets: [{ label: "Carry teórico bruto en dólares", data: c.map(z => z ? z.ret : null), backgroundColor: c.map(z => z && z.ret < 0 ? PAL[1] : PAL[0]) }] }, options: { plugins: { legend: { display: false } }, scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { title: { display: true, text: "% mensual" } } } } });
  chart("caC2", { type: "line", data: { labels: labs, datasets: [ds("Pesos a BADLAR, en dólares", cum, 0), ds("Referencia en dólares", labs.map((_, i) => 100 * Math.pow(1 + val("caRs") / 100, (i + 1) / 12)), 3, { borderDash: [5, 4] })] }, options: { scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { title: { display: true, text: "índice, inicio = 100" } } } } });
  const usK = k => SR.S.usinf && SR.S.usinf.v[k] != null ? SR.S.usinf.v[k] : 3, tcy = SR.S.tc.v.map((v, k) => k > 11 && v && SR.S.tc.v[k - 12] ? (v / SR.S.tc.v[k - 12] - 1) * 100 : null);
  const L3 = ks.map(k => E.lab(SR.idx[k])), nom = ks.map(k => tcy[k]), dif = ks.map(k => SR.S.infa.v[k] == null ? null : ((1 + SR.S.infa.v[k] / 100) / (1 + usK(k) / 100) - 1) * 100), real = ks.map((k, i) => nom[i] == null || dif[i] == null ? null : ((1 + nom[i] / 100) / (1 + dif[i] / 100) - 1) * 100);
  chart("caC3", { type: "line", data: { labels: L3, datasets: [ds("Tipo de cambio real", real, 0), ds("Depreciación nominal", nom, 3, { borderDash: [5, 4] }), ds("Diferencial de inflación", dif, 1, { borderDash: [2, 3] })] }, options: { scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { title: { display: true, text: "% interanual" } } } } });
  $("caMsg").innerHTML = `<p class="msg">Si la paridad descubierta de tasas se cumpliera, el rendimiento en dólares de quedarse en pesos sería en promedio igual a la tasa en dólares. Los períodos largos de ganancia son la "bicicleta financiera" y suelen terminar con un salto del tipo de cambio que se lleva buena parte de lo acumulado. La tasa en pesos usa la BADLAR de depósitos a 30 días y no descuenta impuestos ni costos. El tipo de cambio real usa la inflación interanual efectiva de Estados Unidos (IPC del BLS); antes de diciembre de 2017 se supone 3% anual.</p>`;
}
["caFx", "caFrom", "caTo"].forEach(id => $(id).addEventListener("change", carRun)); $("caRs").addEventListener("input", carRun);
function debtRun() {
  outs([["dbD", 1], ["dbS", 2], ["dbR", 2], ["dbRs", 2], ["dbG", 2], ["dbPb", 2], ["dbE", 1], ["dbF", 1], ["dbSg", 2], ["dbSr", 2], ["dbSe", 0], ["dbSp", 1]]);
  const o = { d0: val("dbD"), s: val("dbS"), r: val("dbR"), rstar: val("dbRs"), g: val("dbG"), pb: val("dbPb"), dep: val("dbE"), sfa: val("dbF"), H: 10, sd: { g: val("dbSg"), r: val("dbSr"), dep: val("dbSe"), pb: val("dbSp") }, reps: 2000 };
  const r = E.debt(o), L = r.base.map((_, t) => String(2026 + t));
  $("dbTiles").innerHTML = [tile("Deuda en 2036, escenario base", nf(r.base[10], 1) + "%", "Desde " + nf(o.d0, 1) + "% del PIB", true), tile("Superávit primario que estabiliza la deuda", nf(r.pbStar, 2) + "% del PIB", "Con un resultado primario de " + nf(o.pb, 2) + "%"), tile("Tasa efectiva contra crecimiento", nf(r.reff, 2) + "% / " + nf(o.g, 2) + "%", "r − g = " + sg(r.reff - o.g, 2) + " pp"), tile("Probabilidad de terminar más endeudado", nf(r.pAbove(o.d0) * 100, 0) + "%", "Deuda en 2036 mayor que la actual")].join("");
  const band = (lo, hi, a) => [ds("lo", lo, 0, { borderWidth: 0, pointRadius: 0 }), ds("hi", hi, 0, { borderWidth: 0, pointRadius: 0, fill: "-1", backgroundColor: `rgba(45,121,192,${a})` })];
  chart("dbC", { type: "line", data: { labels: L, datasets: [...band(r.p05, r.p95, 0.12), ...band(r.p10, r.p90, 0.18), ...band(r.p25, r.p75, 0.26), ds("Escenario base", r.base, 1, { borderWidth: 3 })] }, options: { plugins: { legend: { labels: { filter: i => i.text === "Escenario base" } } }, scales: { x: { title: { display: true, text: "Año" } }, y: { title: { display: true, text: "% del PIB" } } } } });
  $("dbMsg").innerHTML = `<p class="msg">La deuda baja cuando el resultado primario supera al estabilizador. Con ${nf(o.s * 100, 0)}% en moneda extranjera, una depreciación real aumenta la deuda medida en pesos: es el canal que explica los saltos de 2018 y 2019. El abanico solo refleja los shocks supuestos y no incluye reestructuraciones ni cambios de régimen.</p>`;
}
document.querySelectorAll("#obsDeu input").forEach(i => i.addEventListener("input", debtRun));
function expRun2() {
  const H = +$("exH").value, S = SR.S, idx = SR.idx;
  const ks = idx.map((_, k) => k).filter(k => idx[k] >= E.mi("2017-01"));
  const L = ks.map(k => E.lab(idx[k]));
  let expv, real, err, tit, sub;
  if (H === 12) { expv = ks.map(k => S.rem12.v[k]); real = ks.map(k => S.infa.v[k + 12] ?? null); err = ks.map(k => S.rem12err.v[k]); tit = "Inflación esperada para los próximos 12 meses y la que efectivamente ocurrió"; sub = "Cada punto se ubica en el mes de la encuesta. La línea efectiva es la inflación interanual 12 meses después, por eso termina antes."; }
  else { expv = ks.map(k => S.reme.v[k]); real = ks.map(k => S.infm.v[k]); err = ks.map(k => S.remerr.v[k]); tit = "Inflación esperada para cada mes y la efectiva"; sub = "La esperada es la que el REM del mes anterior proyectaba para ese mes."; }
  $("exT1").textContent = tit; $("exS1").textContent = sub;
  const dsets = [ds("Esperada (REM)", expv, 0, { tension: 0.2 }), ds("Efectiva", real, 1, { tension: 0.2 })];
  if (H === 12 && $("exU").checked) dsets.push(ds("Esperada por los hogares (UTDT)", ks.map(k => S.utdt.v[k]), 3, { borderDash: [5, 4], tension: 0 }));
  chart("exC1", { type: "line", data: { labels: L, datasets: dsets }, options: { scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: H === 12 ? "% en 12 meses" : "% mensual" } } } } });
  chart("exC2", { type: "bar", data: { labels: L, datasets: [{ label: "Error", data: err, backgroundColor: err.map(v => v > 0 ? PAL[1] : PAL[0]) }] }, options: { plugins: { legend: { display: false } }, scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: "puntos porcentuales" } } } } });
  const stat = (a, b) => { const e = ks.map((k, i) => idx[k] >= E.mi(a) && idx[k] <= E.mi(b) ? err[i] : null).filter(v => v != null); if (!e.length) return null; return { n: e.length, me: e.reduce((x, y) => x + y, 0) / e.length, mae: e.reduce((x, y) => x + Math.abs(y), 0) / e.length, sh: e.filter(v => v > 0).length / e.length }; };
  const P = [["2017 a 2019", "2017-01", "2019-12"], ["2020 a 2023", "2020-01", "2023-12"], ["2024 en adelante", "2024-01", "2026-12"], ["Todo el período", "2017-01", "2026-12"]];
  $("exTab2").tBodies[0].innerHTML = P.map(([n, a, b]) => { const z = stat(a, b); return z ? `<tr><td>${n}</td><td>${z.n}</td><td>${sg(z.me, 2)}</td><td>${nf(z.mae, 2)}</td><td>${nf(z.sh * 100, 0)}%</td></tr>` : ""; }).join("");
  const all = stat("2017-01", "2026-12"), rec = stat(H === 12 ? "2024-01" : "2025-11", "2026-12");
  const kE = lastOf(H === 12 ? "rem12" : "remm1"), kU = lastOf("utdt");
  $("exTiles2").innerHTML = [tile(H === 12 ? "Último REM a 12 meses" : "Último REM para el mes siguiente", nf(S[H === 12 ? "rem12" : "remm1"].v[kE], 1) + "%", "Encuesta de " + E.lab(idx[kE]), true), tile("Error medio", sg(all.me, 2) + " pp", all.n + " meses desde 2017"), tile("Meses con inflación mayor a la esperada", nf(all.sh * 100, 0) + "%", "La inflación superó lo esperado"), H === 12 ? tile("Hogares (UTDT)", nf(S.utdt.v[kU], 0) + "%", "Último dato: " + E.lab(idx[kU])) : tile("Últimos 12 meses", sg(rec.me, 2) + " pp", "Error medio desde " + E.lab(E.mi("2025-11")))].join("");
  $("exMsg2").innerHTML = `<p class="msg">${H === 12 ? "A 12 meses, el REM subestimó la inflación de forma sistemática en los episodios de aceleración (2018, 2019, 2022 y 2023) y la sobreestimó durante la desinflación de 2024, porque las expectativas se mueven más lento que la inflación. Los hogares esperan más inflación que los analistas y redondean mucho sus respuestas." : "Un error medio distinto de cero indica sesgo: si las expectativas fueran racionales, las sorpresas deberían promediar cero y no ser predecibles. Probalo en Econometría con la especificación \"Sorpresas inflacionarias y tipo de cambio\"."} Hasta diciembre de 2025 los datos son la serie oficial publicada en datos.gob.ar; los meses de 2026 se tomaron de los informes mensuales del REM, porque esa serie todavía no está actualizada. La mediana a 24 meses y la de inflación núcleo llegan hasta diciembre de 2025.</p>`;
}
$("exH").addEventListener("change", expRun2); $("exU").addEventListener("change", expRun2);
let obsCur = "coy";
const OBR = { ser: () => { A.obsTiles(); A.obsDraw(); }, car: carRun, deu: debtRun, exp: expRun2 }, OBB = { ser: "obsSer", car: "obsCar", deu: "obsDeu", exp: "obsExp" };
sub("obsSub", OBB, OBR, () => obsCur, v => obsCur = v);
A.MODS.observatorio = () => { if (OBR[obsCur]) OBR[obsCur](); };  // al cargar con #observatorio, las vistas de módulos posteriores todavía no se registraron
A.OBR = OBR; A.OBB = OBB;

/* ================= ECONOMETRÍA ================= */
// --- Monte Carlo de inflación
$("mcFrom").innerHTML = $("mcTo").innerHTML = MON.map(t => `<option value="${t}">${E.lab(t)}</option>`).join("");
$("mcFrom").value = E.mi("2017-02"); $("mcTo").value = E.mi("2026-09");
let mcInit = false;
const lastOf = k => SR.S[k].v.map((v, i) => v != null ? i : -1).filter(i => i >= 0).pop();
function mcReg(ex) {
  const f = +$("mcFrom").value, t = +$("mcTo").value, S = SR.S, y = [], X = [], lab = [];
  SR.idx.forEach((m, k) => { if (m < f || m > t || k < 1) return; const row = [1, S.dep.v[k], S.dep.v[k - 1], S.infm.v[k - 1]].concat(ex ? [S.reme.v[k]] : []); if (S.infm.v[k] == null || row.some(v => v == null)) return; y.push(S.infm.v[k]); X.push(row); lab.push(m); });
  if (y.length < X[0]?.length + 8) return { err: "Pocos meses con datos en ese período." };
  const o = E.ols(y, X, { se: "clasico" }); if (!o) return { err: "No se pudo estimar (regresores colineales)." };
  return Object.assign(o, { lab });
}
function mcRun() {
  const ex = $("mcEx").checked; $("mcE12L").hidden = !ex;
  $("mcEq").innerHTML = "Se estima π<sub>t</sub> = α + β dev<sub>t</sub> + γ dev<sub>t−1</sub> + δ π<sub>t−1</sub>" + (ex ? " + θ π<sup>e</sup><sub>t</sub>, donde π<sup>e</sup><sub>t</sub> es la inflación que el REM del mes anterior esperaba para ese mes," : "") + " con datos oficiales y se simulan 10.000 trayectorias de 12 meses.";
  const r = mcReg(ex);
  if (r.err) { $("mcTiles").innerHTML = `<p class="msg warn">${esc(r.err)}</p>`; return; }
  if (!mcInit) { const d = SR.S.dep.v.filter(v => v != null).slice(-12), m = d.reduce((a, b) => a + b, 0) / d.length, s = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / (d.length - 1)); $("mcDm").value = m.toFixed(1); $("mcDs").value = s.toFixed(1); $("mcE12").value = SR.S.rem12.v[lastOf("rem12")]; mcInit = true; }
  outs([["mcDm", 1], ["mcDs", 1], ["mcTh", 0], ["mcE12", 1]]);
  const lastI = lastOf("infm"), lastD = lastOf("dep"), kR = lastOf("remm1"), rem12 = SR.S.rem12.v[lastOf("rem12")], remLab = E.lab(SR.idx[lastOf("rem12")]);
  const pm = (Math.pow(1 + val("mcE12") / 100, 1 / 12) - 1) * 100, pe = Array.from({ length: 12 }, (_, m) => m === 0 ? SR.S.remm1.v[kR] : pm);
  const base = { b: r.b, V: r.V, resid: r.e, pi0: SR.S.infm.v[lastI], dep0: SR.S.dep.v[lastD], depMean: val("mcDm"), depSd: val("mcDs"), reps: 10000, pe };
  const m1 = E.mcInflation({ ...base, paramUnc: $("mcPu").checked }), m0 = E.mcInflation({ ...base, paramUnc: false, depSd: 0, resid: [0] }), th = val("mcTh");
  $("mcTiles").innerHTML = [tile("Inflación esperada a 12 meses", nf(m1.mean, 1) + "%", "Mediana " + nf(m1.med, 1) + "%", true), tile("80% de los escenarios", nf(m1.p10, 1) + "% a " + nf(m1.p90, 1) + "%", "Percentiles 10 y 90"), tile("Probabilidad de superar " + nf(th, 0) + "%", nf(m1.prob(th) * 100, 0) + "%", "10.000 simulaciones"), tile("REM de " + remLab, nf(rem12, 1) + "%", "Mediana del mercado a 12 meses")].join("");
  const lo = Math.max(0, m1.p05 - 10), hi = m1.p95 + 10, h = hist(m1.sims, lo, hi, 40);
  chart("mcC", { type: "bar", data: { labels: h.labs, datasets: [{ label: "Simulaciones", data: h.b, backgroundColor: h.labs.map(l => parseFloat(l.replace(".", "").replace(",", ".")) > th ? PAL[1] : "rgba(45,121,192,.6)") }] }, options: { plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: "Inflación de los próximos 12 meses (%)" }, ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: "Frecuencia" } } } } });
  const m2 = E.mcInflation({ ...base, paramUnc: !$("mcPu").checked }), wA = m1.p90 - m1.p10, wB = m2.p90 - m2.p10, pv = i => " (p = " + nf(r.p[i], 3) + ")";
  const coef = `depreciación del mes ${nf(r.b[1], 3)}${pv(1)}, del mes anterior ${nf(r.b[2], 3)}${pv(2)}, inercia ${nf(r.b[3], 2)}${pv(3)}` + (ex ? ` y expectativas ${nf(r.b[4], 2)}${pv(4)}` : "");
  const sum = ex ? r.b[3] + r.b[4] : r.b[3];
  $("mcMsg").innerHTML = `<p class="msg">Coeficientes estimados (${E.lab(r.lab[0])} a ${E.lab(r.lab[r.lab.length - 1])}): ${coef}. ` +
    (ex ? `La inercia más las expectativas suman ${nf(sum, 2)}: cuanto más cerca de 1, más se parece a una curva de Phillips con verticalidad de largo plazo. Para el primer mes se usa lo que el último REM espera (${nf(pe[0], 1)}%) y para los siguientes, el equivalente mensual de la inflación a 12 meses que elijas (${nf(pm, 2)}% por mes). ` : `Sin expectativas, todo el peso cae en la inercia. `) +
    `El escenario central sin shocks da ${nf(m0.mean, 1)}%. El rango entre los percentiles 10 y 90 mide ${nf(wA, 1)} puntos ${$("mcPu").checked ? "con" : "sin"} incertidumbre de parámetros y ${nf(wB, 1)} ${$("mcPu").checked ? "sin" : "con"} ella. Es un intervalo de predicción, que suma la incertidumbre sobre los shocks futuros a la de los parámetros.</p>`;
}
["mcFrom", "mcTo", "mcPu", "mcEx"].forEach(id => $(id).addEventListener("change", mcRun)); ["mcDm", "mcDs", "mcTh", "mcE12"].forEach(id => $(id).addEventListener("input", mcRun));

// --- Datos de panel por aglomerado
const PV = [["des", "Tasa de desocupación"], ["inf", "Informalidad de asalariados"], ["act", "Tasa de actividad"], ["ly_f", "Log ingreso real formales × 100"], ["ly_i", "Log ingreso real informales × 100"], ["ly_cp", "Log ingreso real cuentapropistas × 100"]];
$("paY").innerHTML = PV.map(([k, n]) => `<option value="${k}">${n}</option>`).join(""); $("paY").value = "ly_i";
$("paX").innerHTML = PV.map(([k, n]) => `<label><input type="checkbox" value="${k}" ${k === "des" || k === "inf" ? "checked" : ""}>${n}</label>`).join("");
const aglVal = (r, k) => { if (k.startsWith("ly_")) { const v = realQ(r["y_" + k.slice(3)], r.q); return v ? Math.log(v) * 100 : null; } return r[k] ?? null; };
function panRun() { E.invalidarComun?.("ecoPan");
  const yk = $("paY").value, xs = [...$("paX").querySelectorAll("input:checked")].map(i => i.value).filter(k => k !== yk);
  if (!xs.length) { $("paTiles").innerHTML = '<p class="msg warn">Elegí al menos un regresor distinto de la dependiente.</p>'; return; }
  const AG = window.EPH_AGLO, ags = [...new Set(AG.map(r => r.ag))].sort((a, b) => a - b);
  const rows = AG.map(r => ({ u: ags.indexOf(r.ag), s: EPQ.indexOf(r.q), y: aglVal(r, yk), x: xs.map(k => aglVal(r, k)) })).filter(r => r.y != null && r.x.every(v => v != null));
  const P = E.panel(rows, xs, { time: $("paT").checked });
  if (!P.fe) { $("paTiles").innerHTML = '<p class="msg warn">No se pudo estimar.</p>'; return; }
  const nm = k => PV.find(p => p[0] === k)[1];
  $("paTab").tBodies[0].innerHTML = xs.map((k, j) => `<tr><td>${esc(nm(k))}</td><td>${cell(P.pooled.b[j + 1], P.pooled.se[j + 1], P.pooled.p[j + 1])}</td><td>${cell(P.fe.b[j], P.fe.se[j], P.fe.p[j])}</td><td>${P.re ? cell(P.re.b[j + 1], P.re.se[j + 1], P.re.p[j + 1]) : "–"}</td></tr>`).join("");
  const H = P.haus, Mu = P.mundlak;
  E.capturarComun?.('ecoPan',{metodo:'Panel',nombre:'Panel por aglomerado',especificacion:{y:yk,x:xs,efectos_tiempo:$("paT").checked},muestra:{n:rows.length,desde:E.qmesComun(EPQ[Math.min(...rows.map(r=>r.s))]),hasta:E.qmesComun(EPQ[Math.max(...rows.map(r=>r.s))]),frecuencia:'T'},bloques:[E.bloqueComun('MCO agrupado',P.pooled,['Constante',...xs],rows.length),E.bloqueComun('Efectos fijos',P.fe,xs,rows.length),...(P.re?[E.bloqueComun('Efectos aleatorios',P.re,['Constante',...xs],rows.length)]:[])],insumos:rows,diagnosticos:{hausman:H,mundlak:Mu,aglomerados:P.nU},avisos:['Asociaciones; errores clusterizados por aglomerado. Se registran regresores principales, no dummies temporales.']});
  $("paTiles").innerHTML = [tile("Observaciones", nf(rows.length, 0), P.nU + " aglomerados" + ($("paT").checked ? ", " + P.nT + " trimestres" : ""), true),
    tile("Hausman clásico", H && H.valid ? "p = " + nf(H.p, 3) : "no válido", H && H.valid ? "Efectos fijos contra aleatorios, varianzas clásicas" : "La diferencia de varianzas no es definida positiva"),
    tile("Versión robusta (Mundlak)", Mu ? "p = " + nf(Mu.p, 3) : "–", "Promedios por aglomerado conjuntamente cero, errores clusterizados"), tile("Peso del componente individual", nf(P.theta, 2), "θ de efectos aleatorios")].join("");
  const dec = Mu ? (Mu.p < 0.05 ? "La prueba de Mundlak rechaza: los efectos de cada aglomerado están correlacionados con los regresores y conviene efectos fijos." : "La prueba de Mundlak no rechaza: efectos aleatorios es consistente.") : "";
  $("paMsg").innerHTML = `<p class="msg">${dec} ${H && H.valid ? "El Hausman clásico supone que efectos aleatorios es eficiente (errores homocedásticos y sin correlación serial); con datos de aglomerados eso rara vez se cumple, por eso conviene mirar la versión de Mundlak, que es robusta." : "El Hausman clásico no se informa porque la diferencia de varianzas no es definida positiva."} Los tres estimadores usan la misma muestra${$("paT").checked ? " y los mismos efectos de tiempo" : ""}, con errores clusterizados por aglomerado (${P.nU} grupos). Cada aglomerado se identifica con su variación en el tiempo, así que los efectos fijos eliminan las diferencias permanentes entre ciudades.</p>`;
}
["paY", "paT"].forEach(id => $(id).addEventListener("change", panRun)); $("paX").addEventListener("change", panRun);

// --- DiD escalonado
let sgSeed = 3;
function stgRun() { E.invalidarComun?.("ecoStg");
  outs([["sgB", 1], ["sgH", 1], ["sgD", 0], ["sgS", 1]]);
  const rows = E.staggered({ U: 80, T: 16, cohorts: [4, 7, 10], base: val("sgB"), het: val("sgH"), dyn: val("sgD") / 100, sd: val("sgS"), seed: sgSeed });
  const tw = E.twfe(rows, -4, 6, true), tws = E.twfe(rows, -4, 6, false), cs = E.csATT(rows, 6, 4);
  const evs = []; for (let e = -4; e <= 6; e++) evs.push(e);
  const truth = evs.map(e => { const z = rows.filter(r => r.ev === e); return z.length ? z.reduce((a, r) => a + r.te, 0) / z.length : 0; });
  const twv = evs.map(e => e === -1 ? 0 : (tw.evs.indexOf(e) >= 0 ? tw.b[tw.evs.indexOf(e)] : null)), csv = evs.map(e => { const z = cs.find(c => c.e === e); return e === -1 ? 0 : z ? z.att : null; });
  const post = rows.filter(r => r.post), att = post.reduce((a, r) => a + r.te, 0) / post.length;
  const csPost = cs.filter(c => c.e >= 0), csAvg = csPost.reduce((a, c) => a + c.att, 0) / csPost.length, trPost = evs.filter(e => e >= 0).map(e => truth[evs.indexOf(e)]), trAvg = trPost.reduce((a, b) => a + b, 0) / trPost.length;
  E.capturarComun?.('ecoStg',{metodo:'DiD escalonado',nombre:'TWFE y Callaway-Sant’Anna (simulación)',especificacion:{semilla:sgSeed,base:val('sgB'),heterogeneidad:val('sgH'),dinamica:val('sgD'),sd:val('sgS')},muestra:{n:rows.length,desde:null,hasta:null,frecuencia:null},bloques:[E.bloqueComun('TWFE estático',tws,['Tratamiento']),E.bloqueComun('TWFE eventos',tw,tw.evs.map(e=>'Evento '+e)),E.bloqueComun('Callaway-Sant’Anna',{b:cs.map(c=>c.att)},cs.map(c=>'Evento '+c.e),rows.length)],insumos:rows,naturaleza:'simulado',avisos:['Simulación, no evidencia observada. No se calculan errores de Callaway-Sant’Anna en esta vista.']});
  $("sgTiles").innerHTML = [tile("TWFE estático", nf(tws.b[0], 2), "ATT verdadero promedio " + nf(att, 2), true), tile("Callaway-Sant'Anna, promedio de eventos", nf(csAvg, 2), "Verdadero " + nf(trAvg, 2)), tile("Sesgo del TWFE", sg(tws.b[0] - att, 2), "Respecto del ATT verdadero")].join("");
  chart("sgC", { type: "line", data: { labels: evs.map(e => (e > 0 ? "+" : "") + e), datasets: [ds("Efecto verdadero", truth, 3, { borderDash: [6, 4], tension: 0 }), ds("TWFE (estudio de eventos)", twv, 1, { pointRadius: 3, tension: 0 }), ds("Callaway-Sant'Anna", csv, 0, { pointRadius: 3, tension: 0 })] }, options: { scales: { x: { title: { display: true, text: "Períodos desde la adopción" } }, y: { title: { display: true, text: "Efecto" } } } } });
  $("sgMsg").innerHTML = `<p class="msg">Cuando el efecto crece con el tiempo o difiere entre cohortes, el TWFE usa a las cohortes ya tratadas como control de las que se tratan después ("comparaciones prohibidas") y el estimador queda sesgado, incluso con el signo cambiado en casos extremos. Callaway y Sant'Anna estima cada efecto por cohorte y período contra los que nunca se tratan y después los agrega. Con efectos homogéneos y constantes (diferencia y crecimiento en cero) los dos coinciden.</p>`;
}
["sgB", "sgH", "sgD", "sgS"].forEach(id => $(id).addEventListener("input", stgRun)); $("sgNew").addEventListener("click", () => { sgSeed = Math.floor(Math.random() * 1e6); stgRun(); });

// --- Regresión discontinua
function rdRun() { E.invalidarComun?.("ecoRd"); loadQ($("rdQ").value, rdCalc, "rdLoad"); }
function rdCalc(Q) {
  outs([["rdH", 0]]);
  const yk = $("rdY").value, sx = $("rdS").value ? +$("rdS").value : 0, h = val("rdH");
  const rv = [], y = [], d = [], w = [], ed = [], fem = [], gba = [];
  for (let i = 0; i < Q.ed.length; i++) { if (sx && Q.sx[i] !== sx) continue; const c = Q.sx[i] === 2 ? 60 : 65, r = Q.ed[i] - c; if (Math.abs(r) > 12) continue;
    rv.push(r); y.push(yk === "act" ? (Q.es[i] === 1 || Q.es[i] === 2 ? 1 : 0) : yk === "oc" ? (Q.es[i] === 1 ? 1 : 0) : (Q.es[i] === 1 ? Q.h[i] : 0)); d.push(Q.jb[i]); w.push(Q.w[i]); ed.push(AE[Q.ne[i]] ?? null); fem.push(Q.sx[i] === 2 ? 1 : 0); gba.push(Q.rg[i] === 1 ? 1 : 0); }
  const r = E.rdd(rv, y, d, h, w);
  if (!r) { $("rdTiles").innerHTML = '<p class="msg warn">Pocas observaciones con ese ancho de banda.</p>'; return; }
  const unit = yk === "h" ? " horas" : " pp", sc = yk === "h" ? 1 : 100;
  E.capturarComun?.('ecoRd',{metodo:'RDD',nombre:'Regresión discontinua',especificacion:{y:yk,sexo:sx,ancho:h,trimestre:$("rdQ").value,unidad:'escala original (no pp)'},muestra:E.muestraTrimestreComun($("rdQ").value,r.n),bloques:[E.bloqueComun('Forma reducida',{b:[r.rf],se:[r.rfse],p:[r.rfp]},['Salto'],r.n),...(!r.weak&&Number.isFinite(r.late)?[E.bloqueComun('RDD difusa',{b:[r.late],se:[r.latese],p:[r.latep]},['LATE'],r.n)]:[])],insumos:[rv,y,d,w],diagnosticos:{primera_etapa:r.fs??null,F:r.fsF??null,debil:r.weak??null},avisos:['Diseño exploratorio EPH; no certifica identificación ni inferencia compleja.',...(r.weak?['LATE omitido por primera etapa débil.']:[])]});
  $("rdTiles").innerHTML = [tile("Salto en el resultado (forma reducida)", sg(r.rf * sc, 1) + unit, "E.E. " + nf(r.rfse * sc, 1) + " · p = " + nf(r.rfp, 3), true), tile("Salto en cobrar jubilación (primera etapa)", sg(r.fs * 100, 1) + " pp", "F = " + nf(r.fsF, 1)), tile("Efecto de cobrar jubilación (LATE)", r.weak ? "no informado" : sg(r.late * sc, 1) + unit, r.weak ? "Primera etapa débil (F < 10): el cociente de Wald no es confiable" : "E.E. " + nf(r.latese * sc, 1) + " (método delta con covarianza) · p = " + nf(r.latep, 3)), tile("Observaciones en la ventana", nf(r.n, 0), "±" + h + " años del umbral")].join("");
  const bins = []; for (let a = -12; a <= 12; a++) { let s = 0, sd = 0, ww = 0; rv.forEach((v, i) => { if (v === a) { s += y[i] * w[i]; sd += d[i] * w[i]; ww += w[i]; } }); bins.push({ a, m: ww ? s / ww * sc : null, md: ww ? sd / ww * 100 : null }); }
  const side = (vals, neg) => { const pts = rv.map((v, i) => ({ v, y: vals[i], w: w[i] * (1 - Math.abs(v) / (h + 1e-9)) })).filter(p => Math.abs(p.v) <= h && (neg ? p.v < 0 : p.v >= 0) && p.w > 0); if (pts.length < 10) return []; const o = E.ols(pts.map(p => p.y), pts.map(p => [1, p.v]), { w: pts.map(p => p.w) }); if (!o) return []; const xs = neg ? [-h, -0.0001] : [0, h]; return xs.map(x => ({ x, y: (o.b[0] + o.b[1] * x) })); };
  const plot = (id, key, vals, k) => chart(id, { type: "scatter", data: { datasets: [ds("Promedio por edad", bins.map(b => ({ x: b.a, y: b[key] })), 0, { pointRadius: 4 }), ds("Ajuste a la izquierda", side(vals, true).map(p => ({ x: p.x, y: p.y * k })), 1, { showLine: true, pointRadius: 0 }), ds("Ajuste a la derecha", side(vals, false).map(p => ({ x: p.x, y: p.y * k })), 1, { showLine: true, pointRadius: 0 })] }, options: { plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: "Años respecto de la edad jubilatoria" } }, y: { title: { display: true, text: key === "m" ? (yk === "h" ? "horas" : "%") : "%" } } } } });
  plot("rdC1", "m", y, sc); plot("rdC2", "md", d, 100);
  const rows = [];
  const bal = (vals, lab, k) => { const ok = vals.map((v, i) => v == null ? -1 : i).filter(i => i >= 0); const rr = E.rdd(ok.map(i => rv[i]), ok.map(i => vals[i]), null, h, ok.map(i => w[i])); if (rr) rows.push(`<tr><td>Balance: ${lab}</td><td>${sg(rr.rf * k, 2)}</td><td>${nf(rr.rfse * k, 2)}</td><td>${nf(rr.rfp, 3)}</td></tr>`); };
  bal(ed, "años de educación", 1); if (!sx) bal(fem, "mujer (pp)", 100); bal(gba, "vive en el GBA (pp)", 100);
  [3, 5, 8, 10].forEach(hh => { const rr = E.rdd(rv, y, d, hh, w); if (rr) rows.push(`<tr><td>Ancho de banda ${hh} años: forma reducida</td><td>${sg(rr.rf * sc, 2)}</td><td>${nf(rr.rfse * sc, 2)}</td><td>${nf(rr.rfp, 3)}</td></tr>`); });
  $("rdTab").tBodies[0].innerHTML = rows.join("");
  $("rdMsg").innerHTML = `<p class="msg">La edad se mide en años enteros, así que la variable de asignación tiene pocos valores y el ajuste local es más grueso que en un diseño con variable continua. Además, al cumplir la edad jubilatoria cambian otras cosas a la vez (por ejemplo, reglas de moratorias y de retiro en el empleo público), por lo que el LATE mide el efecto de cobrar el beneficio entre quienes lo empiezan a cobrar justo en el umbral, bajo el supuesto de que nada más salta ahí. Las pruebas de balance deberían dar saltos cercanos a cero. Supuestos del diseño: continuidad de los resultados potenciales en el umbral, ausencia de manipulación de la edad, que el umbral solo cambie el cobro del beneficio (exclusión) y monotonía. El error estándar del LATE incluye la covarianza entre la forma reducida y la primera etapa, pero con una variable de asignación discreta los intervalos pueden quedar cortos (Kolesár y Rothe, 2018).</p>`;
}
["rdQ", "rdY", "rdS"].forEach(id => $(id).addEventListener("change", rdRun)); $("rdH").addEventListener("change", rdRun); $("rdH").addEventListener("input", () => outs([["rdH", 0]]));

// --- Experimentos
let exSeed = 1;
function expRun() {
  outs([["exN", 0], ["exP", 2], ["exSd", 1], ["exA", 2], ["exPw", 2], ["exM", 0], ["exIcc", 2]]);
  const o = { N: val("exN"), P: val("exP"), sd: val("exSd"), alpha: val("exA"), power: val("exPw"), m: val("exM"), icc: val("exIcc") };
  const mde = E.mde(o), deff = 1 + (o.m - 1) * o.icc;
  $("exTiles").innerHTML = [tile("Efecto mínimo detectable", nf(mde, 3), nf(mde / o.sd, 3) + " desvíos estándar", true), tile("Efecto de diseño", nf(deff, 2), "Por la correlación dentro de los conglomerados"), tile("Muestra efectiva", nf(o.N / deff, 0), "De " + nf(o.N, 0) + " personas")].join("");
  const effs = Array.from({ length: 31 }, (_, i) => i * mde * 2 / 30);
  chart("exC", { type: "line", data: { labels: effs.map(v => nf(v, 2)), datasets: [ds("Potencia", effs.map(e => E.power(o, e) * 100), 0), ds("Potencia deseada", effs.map(() => o.power * 100), 3, { borderDash: [5, 4] })] }, options: { scales: { x: { title: { display: true, text: "Tamaño del efecto" }, ticks: { maxTicksLimit: 8 } }, y: { min: 0, max: 100, title: { display: true, text: "%" } } } } });
  loadQ($("exQ").value, Q => {
    const R = E.rng(exSeed), idx = []; for (let i = 0; i < Q.ed.length; i++) if (Q.ed[i] >= 18 && Q.ed[i] <= 64 && AE[Q.ne[i]] != null) idx.push(i);
    const T = idx.map(() => R.u() < o.P ? 1 : 0);
    const vars = [["Edad", i => Q.ed[i]], ["Mujer", i => Q.sx[i] === 2 ? 1 : 0], ["Años de educación", i => AE[Q.ne[i]]], ["Ocupado", i => Q.es[i] === 1 ? 1 : 0], ["Desocupado", i => Q.es[i] === 2 ? 1 : 0], ["Vive en el GBA", i => Q.rg[i] === 1 ? 1 : 0], ["Hijos menores de 6", i => Q.k5[i]]];
    const rows = vars.map(([n, f]) => { const a = [], b = []; idx.forEach((i, j) => (T[j] ? a : b).push(f(i))); const m = x => x.reduce((s, v) => s + v, 0) / x.length, v = x => { const mu = m(x); return x.reduce((s, z) => s + (z - mu) ** 2, 0) / (x.length - 1); }; const d = m(a) - m(b), se = Math.sqrt(v(a) / a.length + v(b) / b.length); return { n, ma: m(a), mb: m(b), d, p: C2p(d / se) }; });
    const Xr = idx.map(i => [1].concat(vars.map(([, f]) => f(i)))), reg = E.ols(T, Xr, { se: "clasico" }), k = vars.length, F = reg ? (reg.r2 / k) / ((1 - reg.r2) / (idx.length - k - 1)) : null;
    $("exTab").tBodies[0].innerHTML = rows.map(r => `<tr><td>${r.n}</td><td>${nf(r.ma, 3)}</td><td>${nf(r.mb, 3)}</td><td>${sg(r.d, 3)}</td><td>${nf(r.p, 3)}</td></tr>`).join("");
    const pF = F != null ? E.pChi2(F * k, k) : null;
    $("exMsg").innerHTML = `<p class="msg">Prueba F conjunta de que las características no predicen el tratamiento: F = ${nf(F, 2)}, p = ${nf(pF, 3)}. Con asignación aleatoria se espera no rechazar; aun así, en promedio 1 de cada 20 variables va a mostrar una diferencia significativa al 5% por azar.</p>`;
  }, "exLoad");
}
const C2p = z => 2 * (1 - E.Phi(Math.abs(z)));
document.querySelectorAll("#ecoExp input[type=range]").forEach(i => i.addEventListener("input", expRun)); $("exQ").addEventListener("change", expRun); $("exNew").addEventListener("click", () => { exSeed = Math.floor(Math.random() * 1e6); expRun(); });

// --- Variables instrumentales (Monte Carlo)
function ivRun() { E.invalidarComun?.("ecoIv");
  outs([["ivPi", 2], ["ivR", 2], ["ivN", 0]]);
  const r = E.ivMC({ N: val("ivN"), pi: val("ivPi"), rho: val("ivR"), beta: 1, reps: 500 });
  E.capturarComun?.('ecoIv',{metodo:'Monte Carlo IV',nombre:'Instrumentos débiles · simulación',especificacion:{N:val('ivN'),pi:val('ivPi'),rho:val('ivR'),beta:1,replicas:500},muestra:{n:500,desde:null,hasta:null,frecuencia:null},bloques:[E.bloqueComun('Medianas de 500 réplicas',{b:[r.medOLS,r.medIV]},['MCO','2SLS'],500)],insumos:{N:val('ivN'),pi:val('ivPi'),rho:val('ivR'),beta:1,reps:500,ols:r.ols,iv:r.iv},diagnosticos:{F_mediana:r.medF,cobertura_95:r.cov},naturaleza:'simulado',avisos:['Simulación Monte Carlo. N del bloque = réplicas, no individuos.']});
  $("ivTiles").innerHTML = [tile("Mediana de MCO", nf(r.medOLS, 2), "Sesgada por la endogeneidad", true), tile("Mediana de 2SLS", nf(r.medIV, 2), "Verdadero = 1"), tile("F de primera etapa (mediana)", nf(r.medF, 1), r.medF < 10 ? "Instrumento débil (F < 10)" : "Instrumento fuerte"), tile("Cobertura del IC 95% de 2SLS", nf(r.cov * 100, 0) + "%", "Debería ser 95%")].join("");
  const h1 = hist(r.ols, -1, 3, 40), h2 = hist(r.iv, -1, 3, 40);
  chart("ivC", { type: "line", data: { labels: h1.labs, datasets: [ds("MCO", h1.b, 1, { fill: true, backgroundColor: "rgba(209,73,91,.15)", tension: 0.3 }), ds("2SLS", h2.b, 0, { fill: true, backgroundColor: "rgba(45,121,192,.15)", tension: 0.3 })] }, options: { scales: { x: { title: { display: true, text: "Estimación de β" }, ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "Frecuencia" } } } } });
  $("ivMsg").innerHTML = `<p class="msg">Con un instrumento fuerte, 2SLS se centra en el valor verdadero aunque MCO esté sesgado. Con un instrumento débil, 2SLS se acerca al sesgo de MCO, tiene colas muy anchas y los intervalos de confianza dejan de tener la cobertura nominal. En las bases públicas que usa la plataforma no hay un instrumento creíble; para aplicaciones reales podés cargar tus datos en la pestaña "Tus datos".</p>`;
}
["ivPi", "ivR", "ivN"].forEach(id => $(id).addEventListener("change", ivRun)); ["ivPi", "ivR", "ivN"].forEach(id => $(id).addEventListener("input", () => outs([["ivPi", 2], ["ivR", 2], ["ivN", 0]])));

// --- Tus datos (CSV)
let CSV = null;
let CSVTXT = null, CSVNAME = "", csvTicket=0;
function csvLimpiarResultado() {
  E.invalidarComun?.("ecoCsv");
  E.invalidarNativo?.("ecoCsv");
  E.limpiarDiagnosticosLineales("cvLineal");
  $("cvTab").tBodies[0].replaceChildren();
  $("cvTiles").replaceChildren();
  $("cvTabRepro")?.closest("p")?.remove();
}
function csvLimpiarArchivo(){CSV=null;CSVTXT=null;CSVNAME='';csvLimpiarResultado();$("cvDiag").replaceChildren();for(const id of ['cvY','cvE','cvG','cvX','cvZ'])$(id).replaceChildren();}
// Huella del archivo (FNV-1a de 32 bits) para reconocer si el usuario vuelve a cargar el mismo CSV
const fnv = t => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0") + "-" + t.length; };
window.APP.csvInfo = () => CSVTXT == null ? null : { nombre: CSVNAME, hash: fnv(CSVTXT) };
const csvParse = () => { csvLimpiarResultado(); if (CSVTXT == null) return; try { CSV = E.parseCSV(CSVTXT, { sep: $("cvSep").value, dec: $("cvDec").value }); csvSetup(); csvDiag(); csvRun(); } catch (err) { CSV = null; csvLimpiarResultado(); for(const id of ["cvY","cvE","cvG","cvX","cvZ"])$(id).replaceChildren(); $("cvDiag").innerHTML = ""; $("cvMsg").innerHTML = '<p class="msg warn">No se pudo leer el archivo: ' + esc(err.message || "formato no reconocido") + '.</p>'; } };
$("cvF").addEventListener("change", e => { const f = e.target.files[0],ticket=++csvTicket; csvLimpiarArchivo(); if (!f){$("cvMsg").textContent='Seleccioná un archivo CSV.';return;} if(f.size>25*1024*1024){$("cvMsg").textContent='El CSV supera el límite local de 25 MiB.';return;} $("cvMsg").textContent='Leyendo archivo…'; const rd = new FileReader(); rd.onload = () => { if(ticket!==csvTicket)return; CSVTXT = String(rd.result); CSVNAME = f.name; csvParse(); }; rd.onerror=rd.onabort=()=>{if(ticket!==csvTicket)return;csvLimpiarArchivo();$("cvMsg").textContent='No se pudo leer el archivo.';}; rd.readAsText(f); });
["cvSep", "cvDec"].forEach(id => $(id).addEventListener("change", csvParse));
function csvDiag() {
  const SEPN = { ",": "coma", ";": "punto y coma", "\t": "tabulación", "|": "barra vertical" }, w = [];
  w.push(`Separador de campos: <b>${SEPN[CSV.sep] || esc(CSV.sep)}</b>. Decimal: <b>${CSV.dec === "," ? "coma" : "punto"}</b>${CSV.thou ? `, miles con <b>${CSV.thou === "." ? "punto" : "coma"}</b>` : ""}${CSV.evidence ? ` (detectado: ${CSV.evidence.coma} valores con coma decimal y ${CSV.evidence.punto} con punto decimal)` : ""}. Si no coincide con tu archivo, cambialo arriba.`);
  const ren = CSV.map.filter(m => m.orig !== m.id); if (ren.length) w.push("Columnas renombradas para que cada una tenga un identificador único: " + ren.map(m => `columna ${m.col} (${m.orig ? "«" + esc(m.orig) + "»" : "sin nombre"}) → «${esc(m.id)}»`).join(", ") + ".");
  if (CSV.badRows.length) w.push(`${CSV.badRows.length} filas con una cantidad de campos distinta del encabezado (primera: línea ${CSV.badRows[0].line}). Las filas con menos campos se completaron con vacíos y las que tienen más se descartaron.`);
  if (CSV.openQuote) w.push("El archivo termina con una comilla abierta: revisá que las celdas con comillas estén bien cerradas.");
  const inv = CSV.head.filter(h => CSV.invalid[h] > 0); if (inv.length) w.push("Valores no numéricos en columnas numéricas (se tratan como faltantes): " + inv.map(h => esc(h) + " (" + CSV.invalid[h] + ")").join(", ") + ".");
  const mis = CSV.head.filter(h => CSV.missing[h] > 0); if (mis.length) w.push("Celdas vacías: " + mis.map(h => esc(h) + " (" + CSV.missing[h] + ")").join(", ") + ".");
  const prev = `<div class="scroll"><table class="stack"><thead><tr>${CSV.head.map(h => `<th>${esc(h)}${CSV.cols[h].num ? "" : " (texto)"}</th>`).join("")}</tr></thead><tbody>${CSV.preview.map((r, i) => `<tr>${CSV.head.map(h => { const v = CSV.cols[h].v[i]; return `<td>${CSV.cols[h].num ? (v == null ? "–" : esc(String(v).replace(".", ","))) : esc(v)}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  $("cvDiag").innerHTML = `<p class="note"><b>Cómo se leyó el archivo.</b> ${w.join(" ")}</p><p class="note">Primeras filas, tal como se interpretaron:</p>` + prev;
}
function csvSetup() {
  const nums = CSV.head.filter(h => CSV.cols[h].num), all = CSV.head;
  const opt = a => a.map(h => `<option value="${esc(h)}">${esc(h)}</option>`).join("");
  $("cvY").innerHTML = opt(nums); $("cvE").innerHTML = opt(nums); $("cvG").innerHTML = opt(all);
  $("cvX").innerHTML = nums.map(h => `<label><input type="checkbox" value="${esc(h)}">${esc(h)}</label>`).join(""); $("cvZ").innerHTML = $("cvX").innerHTML;
  $("cvTiles").innerHTML = tile("Archivo cargado", nf(CSV.n, 0) + " filas", CSV.head.length + " columnas, " + nums.length + " numéricas", true);
}
function csvRun() { csvLimpiarResultado();
  const m = $("cvM").value; $("cvSeLabel").hidden = m !== "ols"; $("cvEL").hidden = $("cvZL").hidden = m !== "iv"; $("cvGL").hidden = !(m === "cl" || m === "fe");
  if (!CSV) return;
  const yk = $("cvY").value, xs = [...$("cvX").querySelectorAll("input:checked")].map(i => i.value).filter(k => k !== yk), ek = $("cvE").value, zs = [...$("cvZ").querySelectorAll("input:checked")].map(i => i.value), gk = $("cvG").value;
  if (!xs.length && m !== "iv") { $("cvMsg").innerHTML = '<p class="msg">Elegí la variable dependiente y al menos un regresor.</p>'; $("cvTab").tBodies[0].innerHTML = ""; return; }
  const col = k => CSV.cols[k].v, need = [yk].concat(xs, m === "iv" ? [ek].concat(zs) : []);
  const ok = Array.from({ length: CSV.n }, (_, i) => i).filter(i => need.every(k => col(k)[i] != null) && ((m !== "cl" && m !== "fe") || (col(gk)[i] != null && col(gk)[i] !== "")));
  if (ok.length < xs.length + 5) { $("cvMsg").innerHTML = '<p class="msg warn">Muy pocas filas completas.</p>'; return; }
  const y = ok.map(i => col(yk)[i]), X = ok.map(i => [1].concat(xs.map(k => col(k)[i])));
  let names = ["Constante"].concat(xs), r = null, extra = [];
  const se = m === "cl" ? "cluster" : $("cvSe").value, cl = m === "cl" ? ok.map(i => String(col(gk)[i])) : null;
  if (m === "ols" || m === "cl") r = E.ols(y, X, { se, cl, influence: true });
  else if (m === "logit" || m === "probit") { if (!y.every(v => v === 0 || v === 1)) { $("cvMsg").innerHTML = '<p class="msg warn">Para logit o probit la dependiente tiene que valer 0 o 1.</p>'; return; } r = E.binary(y, X, null, m); if (r) extra.push(tile("Pseudo R² de McFadden", nf(r.r2, 3), "")); }
  else if (m === "iv") { if (!zs.length) { $("cvMsg").innerHTML = '<p class="msg">Elegí la variable endógena y al menos un instrumento.</p>'; return; } const Xi = ok.map((i, j) => X[j].concat([col(ek)[i]])), Z = ok.map((i, j) => X[j].concat(zs.map(k => col(k)[i]))); r = E.tsls(y, Xi, Z); names = names.concat([ek + " (endógena)"]); if (r) { const fsr = r.fs, q = zs.length, Fz = fsr ? (() => { const idx = zs.map((_, j) => X[0].length + j); const W = E.wald(E.ols(ok.map(i => col(ek)[i]), Z, { se: "hc1" }), idx); return W ? W.W / q : null; })() : null; extra.push(tile("F de primera etapa", nf(Fz, 1), Fz != null && Fz < 10 ? "Instrumentos débiles" : "")); } }
  else if (m === "fe") { const g = ok.map(i => String(col(gk)[i])), ids = [...new Set(g)]; const P = E.panel(ok.map((i, j) => ({ u: ids.indexOf(g[j]), s: 0, y: y[j], x: xs.map(k => col(k)[i]) })), xs); r = P.fe; names = xs; extra.push(tile("Unidades", nf(ids.length, 0), "Efectos fijos por " + esc(gk))); }
  else if (m === "qr") { const b = E.qreg(y, X, 0.5); r = b ? { b, se: b.map(() => NaN), p: b.map(() => NaN), n: y.length, warn: b.conv ? [] : ["La regresión mediana no convergió en 200 iteraciones: los coeficientes son aproximados."] } : null; }
  const lineal = m === "ols" || m === "cl", ids = ok.map(i => CSV.rowLines[i]);
  const diag = lineal ? { vif: E.vif(X, names) } : null;
  if (lineal && r) diag.influence = E.influence(r, y, ids);
  if (diag) E.mostrarDiagnosticosLineales("cvLineal", diag, { idLabel: "Línea del CSV" });
  if (!r) { $("cvMsg").innerHTML = '<p class="msg warn">No se pudo estimar: ' + esc(E.olsErr || "variables colineales o sin variación") + '</p>'; return; }
  const especificacion = { y: yk, x: xs, metodo: m, endogena: m === "iv" ? ek : null, instrumentos: m === "iv" ? zs : [],
    grupo: ["cl", "fe"].includes(m) ? gk : null, cuantil: m === "qr" ? 0.5 : null,
    ...(lineal ? { covarianza: se, ...E.identidadLineal() } : {}) };
  const muestra = { n: r.n || y.length, desde: null, hasta: null, frecuencia: null };
  const avisos = ["Datos propios sin cobertura temporal acreditada. La captura común contiene resultados agregados.",
    ...(lineal ? [E.avisosLineales.inferencia, E.avisosLineales.vif, E.avisosLineales.influencia] : [])];
  E.capturarComun?.("ecoCsv", { metodo: "CSV · " + m, nombre: "Estimación de datos propios", especificacion, muestra,
    bloques: [E.bloqueComun(m, r, names, r.n || y.length)], insumos: [CSVTXT, ok, yk, xs, m, ek, zs, gk],
    privado: true, naturaleza: "privado", avisos, diagnosticos: diag ? { vif: diag.vif, covarianza: r.V, gl: r.df,
      influence: { err: diag.influence.err, limits: diag.influence.limits } } : null });
  $("cvTab").tBodies[0].innerHTML = names.map((n, i) => `<tr><td>${esc(n)}</td><td>${nf(r.b[i], 4)}${isFinite(r.p[i]) ? stars(r.p[i]) : ""}</td><td>${isFinite(r.se[i]) ? nf(r.se[i], 4) : "–"}</td><td>${isFinite(r.p[i]) ? nf(r.p[i], 3) : "–"}</td></tr>`).join("");
  $("cvTiles").innerHTML = [tile("Observaciones usadas", nf(ok.length, 0), "De " + nf(CSV.n, 0) + " filas", true)].concat(r.r2 != null && m !== "logit" && m !== "probit" ? [tile("R²", nf(r.r2, 3), "")] : [], extra).join("");
  if (window.APP.reproBtn && lineal) window.APP.reproBtn("cvTab", "regresion_mis_datos.py", () => ({
    titulo: "Regresión con datos propios: " + yk, y, X, names, se, cl, b: r.b, V: r.V, metodo: "MCO · " + r.tipo,
    ids, diagnostics: diag, metadata: { ...especificacion, muestra, avisos: [...avisos, ...r.warn] }
  }));
  $("cvMsg").innerHTML = (m === "qr" ? '<p class="msg">La regresión mediana se muestra sin errores estándar en esta versión.</p>' : "") + (r.warn && r.warn.length ? '<p class="msg warn">' + r.warn.map(esc).join(" ") + '</p>' : "");
}
["cvM", "cvSe", "cvY", "cvE", "cvG"].forEach(id => $(id).addEventListener("change", csvRun)); ["cvX", "cvZ"].forEach(id => $(id).addEventListener("change", csvRun));

// --- Ejercicios guiados
const goTo = (hash, navId, v, after) => { location.hash = hash; setTimeout(() => { const b = document.querySelector(`#${navId} button[data-v="${v}"]`); if (b) b.click(); if (after) setTimeout(after, 50); window.scrollTo({ top: 0 }); }, 30); };
const setV = (id, v, ev = "change") => { const el = $(id); if (!el) return; if (el.type === "checkbox") el.checked = v; else el.value = v; el.dispatchEvent(new Event(ev)); };
const EJ = [
  ["Logit y probit de participación laboral", "Estimá con la EPH la probabilidad de participar del mercado laboral y compará coeficientes, efectos marginales y el modelo de probabilidad lineal.", () => goTo("#econometria", "ecoSub", "bin", () => setV("bY", "act"))],
  ["Brecha salarial de género", "Descomposición de Oaxaca-Blinder con distintos grupos de referencia, versión triple y por cuantiles.", () => goTo("#microdatos", "mdSub", "dec", () => setV("dcG", "sx"))],
  ["Inflación esperada por Monte Carlo", "Simulá 10.000 trayectorias de inflación con un modelo estimado con datos oficiales y compará intervalos de confianza y de predicción.", () => goTo("#econometria", "ecoSub", "mc")],
  ["Traspaso del tipo de cambio a precios", "Regresión con rezagos distribuidos e inercia, errores HAC y traspaso de largo plazo.", () => goTo("#econometria", "ecoSub", "ts", () => setV("tsPreset", "pt"))],
  ["Tendencias paralelas en diferencias en diferencias", "Simulá una tendencia previa y mirá cómo se sesga el estimador y cuánta potencia tiene la prueba de adelantos.", () => goTo("#econometria", "ecoSub", "did", () => { setV("didSrc", "sim"); setV("didP", 0.3, "input"); })],
  ["Control sintético y permutación: el AMBA en 2020", "Un caso con solo 2 aglomerados tratados donde los errores clusterizados engañan.", () => goTo("#econometria", "ecoSub", "did", () => $("didEx").click())],
  ["DiD con adopción escalonada", "TWFE contra Callaway y Sant'Anna cuando el efecto crece con el tiempo.", () => goTo("#econometria", "ecoSub", "stg")],
  ["Regresión discontinua en la edad jubilatoria", "Forma reducida, primera etapa, LATE y pruebas de balance con la EPH.", () => goTo("#econometria", "ecoSub", "rd")],
  ["Instrumentos débiles", "Monte Carlo con un instrumento débil: sesgo, colas y cobertura.", () => goTo("#econometria", "ecoSub", "iv", () => { setV("ivPi", 0.04); })],
  ["Selección muestral: salarios de mujeres", "Heckman en dos etapas y Tobit de horas trabajadas.", () => goTo("#microdatos", "mdSub", "hk")],
  ["Duración del desempleo", "Tasas de salida por tiempo de búsqueda, supervivencia y modelo de riesgo proporcional con el panel de la EPH.", () => goTo("#microdatos", "mdSub", "dur")],
  ["Datos de panel", "MCO agrupado, efectos fijos y aleatorios con el panel de aglomerados, y prueba de Hausman.", () => goTo("#econometria", "ecoSub", "pan")]
];
$("ejList").innerHTML = EJ.map(([t, d], i) => `<div class="tile"><div class="l">Ejercicio ${i + 1}</div><h3 style="margin:4px 0 6px">${t}</h3><p class="small" style="margin:0 0 10px">${d}</p><button class="btn alt" data-ej="${i}">Abrir</button></div>`).join("");
$("ejList").addEventListener("click", e => { const b = e.target.closest("button[data-ej]"); if (b) EJ[+b.dataset.ej][2](); });

Object.assign(A.ECOR, { mc: mcRun, pan: panRun, stg: stgRun, rd: rdRun, exp: expRun, iv: ivRun, csv: csvRun, ej: () => {} });
Object.assign(A.ECOB, { mc: "ecoMc", pan: "ecoPan", stg: "ecoStg", rd: "ecoRd", exp: "ecoExp", iv: "ecoIv", csv: "ecoCsv", ej: "ecoEj" });

/* ================= MICRODATOS ================= */
const RGS = [43, 40, 41, 42, 44];
function mlRun() { E.invalidarComun?.("mdMl"); loadQ($("mlQ").value, mlCalc, "mlLoad"); }
function mlCalc(Q) {
  const xs = [...$("mlX").querySelectorAll("input:checked")].map(i => i.value);
  const names = ["Constante"]; if (xs.includes("edu")) names.push("Años de educación"); if (xs.includes("edad")) names.push("Edad", "Edad² / 100"); if (xs.includes("mujer")) names.push("Mujer"); if (xs.includes("k5")) names.push("Hijos menores de 6"); if (xs.includes("reg")) RGS.forEach(r => names.push("Región " + RGN[r]));
  const row = i => { const r = [1]; if (xs.includes("edu")) r.push(AE[Q.ne[i]]); if (xs.includes("edad")) r.push(Q.ed[i], Q.ed[i] ** 2 / 100); if (xs.includes("mujer")) r.push(Q.sx[i] === 2 ? 1 : 0); if (xs.includes("k5")) r.push(Q.k5[i]); if (xs.includes("reg")) RGS.forEach(g => r.push(Q.rg[i] === g ? 1 : 0)); return r; };
  const X = [], y = [], w = [];
  for (let i = 0; i < Q.ed.length; i++) { if (Q.ed[i] < 25 || Q.ed[i] > 64 || AE[Q.ne[i]] == null || Q.es[i] < 1 || Q.es[i] > 3) continue; const s = Q.es[i] === 3 ? 0 : Q.es[i] === 2 ? 1 : (Q.co[i] === 3 && Q.fo[i] === 1 ? 2 : 3); X.push(row(i)); y.push(s); w.push(Q.w[i]); }
  A.ctxEPH("ml", { trimestre: $("mlQ").value, unidad: "personas", universo: "personas de 25 a 64 años de los 31 aglomerados urbanos", filtros: ["25 a 64 años", "nivel educativo informado", "condición de actividad informada"],
    n_original: Q.ed.length, n_filtrado: y.length, n_efectivo: y.length, ponderador: "PONDERA", poblacion: w.reduce((a, b) => a + b, 0), exclusiones: [] });
  const r = E.mlogit(y, X, w, 4);
  if (!r) { $("mlTiles").innerHTML = '<p class="msg warn">No se pudo estimar: ' + esc(E.olsErr || "revisá la muestra") + '</p>'; return; }
  const CAT = ["Inactivo", "Desocupado", "Asalariado formal", "Informal o independiente"];
  E.capturarComun?.('mdMl',{metodo:'Logit multinomial',nombre:'Estados laborales',especificacion:{trimestre:$("mlQ").value,x:xs,base:CAT[0],ponderador:'PONDERA'},muestra:E.muestraTrimestreComun($("mlQ").value,y.length),bloques:[...CAT.slice(1).map((c,j)=>E.bloqueComun(c,{b:r.b.slice(j*r.k,(j+1)*r.k),se:r.se.slice(j*r.k,(j+1)*r.k),p:r.p.slice(j*r.k,(j+1)*r.k)},names,y.length)),...CAT.map((c,j)=>E.bloqueComun('Efectos marginales · '+c,{b:r.ame[j]},names,y.length))],insumos:[y,X,w],diagnosticos:{r2:r.r2,convergio:r.conv},avisos:['EPH: inferencia exploratoria; efectos marginales en proporciones, no pp.',...(r.warn||[])]});
  $("mlTiles").innerHTML = [tile("Observaciones", nf(y.length, 0), "Personas de 25 a 64 años", true)].concat(CAT.map((c, j) => tile(c, nf(r.shares[j] * 100, 1) + "%", "Proporción ponderada")), [tile("Pseudo R² de McFadden", nf(r.r2, 3), "")]).join("");
  if (r.warn && r.warn.length) $("mlTiles").insertAdjacentHTML("beforeend", '<p class="msg warn">' + r.warn.map(esc).join(" ") + '</p>');
  $("mlTab").tBodies[0].innerHTML = names.slice(1).map((n, a) => `<tr><td>${esc(n)}</td>${[0, 1, 2, 3].map(j => `<td>${sg(r.ame[j][a + 1] * 100, 2)}</td>`).join("")}</tr>`).join("");
  const mean = names.map((_, j) => X.reduce((s, row, i) => s + row[j] * w[i], 0) / w.reduce((s, v) => s + v, 0)), ie = names.indexOf("Años de educación");
  if (ie > 0) { const E0 = Array.from({ length: 18 }, (_, k) => k); const P = E0.map(e => { const x = mean.slice(); x[ie] = e; return r.probs(x); });
    chart("mlC", { type: "line", data: { labels: E0, datasets: CAT.map((c, j) => ds(c, P.map(p => p[j] * 100), [3, 1, 0, 2][j])) }, options: { scales: { x: { title: { display: true, text: "Años de educación" } }, y: { title: { display: true, text: "Probabilidad (%)" } } } } }); }
}
$("mlQ").addEventListener("change", mlRun); $("mlX").addEventListener("change", mlRun);

function hkRun() { E.invalidarComun?.("mdHk"); loadQ($("hkQ").value, hkCalc, "hkLoad"); }
function hkCalc(Q) {
  const Z = [], sel = [], wz = [], idx = [], yv = [], Xv = [];
  for (let i = 0; i < Q.ed.length; i++) { if (Q.sx[i] !== 2 || Q.ed[i] < 25 || Q.ed[i] > 60 || AE[Q.ne[i]] == null) continue; const ex = Math.max(0, Q.ed[i] - AE[Q.ne[i]] - 6), s = Q.es[i] === 1 && Q.y[i] > 0 && Q.h[i] > 0 && Q.wi[i] > 0 ? 1 : 0;
    Z.push([1, AE[Q.ne[i]], ex, ex * ex / 100, Q.k5[i], Q.k14[i], Q.pa[i] === 2 ? 1 : 0]); sel.push(s); wz.push(Q.w[i]); if (s) { idx.push(Z.length - 1); yv.push(Math.log(Q.y[i] / (Q.h[i] * 4.3))); Xv.push([1, AE[Q.ne[i]], ex, ex * ex / 100]); } }
  A.ctxEPH("hk", { trimestre: $("hkQ").value, unidad: "personas", universo: "mujeres de 25 a 60 años de los 31 aglomerados urbanos", filtros: ["mujeres", "25 a 60 años", "nivel educativo informado"],
    n_original: Q.ed.length, n_filtrado: Z.length, n_efectivo: Z.length, n_detalle: "ecuación de selección " + Z.length + "; ecuación de salarios " + idx.length + " ocupadas con ingreso y horas",
    ponderador: "PONDERA", poblacion: wz.reduce((a, b) => a + b, 0), exclusiones: [Z.length - idx.length + " sin ingreso u horas: entran solo a la ecuación de selección"] });
  const h = E.heckman(sel, Z, wz, yv, Xv, idx);
  if (!h || !h.ols) { $("hkTiles").innerHTML = '<p class="msg warn">No se pudo estimar: ' + esc(E.olsErr || "revisá la muestra") + '</p>'; return; }
  const ZN = ["Constante", "Años de educación", "Experiencia", "Experiencia² / 100", "Hijos menores de 6", "Hijos menores de 14", "Es cónyuge"], p = h.probit, o = h.ols, n0 = h.naive;
  $("hkTab").tBodies[0].innerHTML = ZN.map((n, j) => `<tr><td>${n}</td><td>${cell(p.b[j], p.se[j], p.p[j])}</td><td>${j < 4 ? cell(n0.b[j], n0.se[j], n0.p[j]) : ""}</td><td>${j < 4 ? cell(o.b[j], o.se[j], o.p[j]) : ""}</td></tr>`).join("") + `<tr><td>Razón inversa de Mills (λ)</td><td></td><td></td><td>${cell(o.b[4], o.se[4], o.p[4])}</td></tr>`;
  $("hkTiles").innerHTML = [tile("Participación con ingreso declarado", nf(p.ybar * 100, 1) + "%", "Mujeres de 25 a 60 años", true), tile("Retorno a la educación", nf(n0.b[1] * 100, 2) + "% → " + nf(o.b[1] * 100, 2) + "%", "Sin corregir → corregido"), tile("Coeficiente de λ", nf(o.b[4], 3), o.p[4] < 0.05 ? "Hay selección significativa" : "No se detecta selección (p = " + nf(o.p[4], 2) + ")")].join("");
  const Xt = [], yt = [], wt = [];
  for (let i = 0; i < Q.ed.length; i++) { if (Q.ed[i] < 18 || Q.ed[i] > 64 || AE[Q.ne[i]] == null || (Q.es[i] === 1 && Q.h[i] <= 0)) continue; Xt.push([1, AE[Q.ne[i]], Q.sx[i] === 2 ? 1 : 0, Q.k5[i], Q.ed[i], Q.ed[i] ** 2 / 100]); yt.push(Q.es[i] === 1 ? Math.min(Q.h[i], 98) : 0); wt.push(Q.w[i]); }
  const tb = E.tobit(yt, Xt, wt), ol = E.ols(yt, Xt, { w: wt, se: "hc1" }), pos = yt.map((v, i) => v > 0 ? i : -1).filter(i => i >= 0), op = E.ols(pos.map(i => yt[i]), pos.map(i => Xt[i]), { w: pos.map(i => wt[i]), se: "hc1" });
  if (tb && tb.warn.length) $("hkTiles").insertAdjacentHTML("beforeend", '<p class="msg warn">' + tb.warn.map(esc).join(" ") + '</p>');
  const TN = ["Constante", "Años de educación", "Mujer", "Hijos menores de 6", "Edad", "Edad² / 100"];
  E.capturarComun?.('mdHk',{metodo:'Heckman / Tobit',nombre:'Selección salarial y horas trabajadas',especificacion:{trimestre:$("hkQ").value,seleccion:'mujeres 25–60',tobit:'personas 18–64',ponderador:'PONDERA'},muestra:{...E.muestraTrimestreComun($("hkQ").value,Q.ed.length),multiuniverso:true},bloques:[E.bloqueComun('Probit selección',p,ZN,Z.length),E.bloqueComun('Salario sin corregir',n0,ZN.slice(0,4),idx.length),E.bloqueComun('Salario corregido',o,[...ZN.slice(0,4),'Mills'],idx.length),...(tb?[E.bloqueComun('Tobit horas',tb,TN,yt.length)]:[]),...(ol?[E.bloqueComun('MCO horas con ceros',ol,TN,yt.length)]:[]),...(op?[E.bloqueComun('MCO horas positivas',op,TN,pos.length)]:[])],insumos:[sel,Z,wz,yv,Xv,idx,yt,Xt,wt],avisos:['Cada bloque tiene su propia muestra; exclusiones discutibles e inferencia EPH exploratoria.']});
  $("tbTab").tBodies[0].innerHTML = tb ? TN.map((n, j) => `<tr><td>${n}</td><td>${cell(tb.b[j], tb.se[j], tb.p[j])}</td><td>${j ? sg(tb.ame[j], 2) : ""}</td><td>${cell(ol.b[j], ol.se[j], ol.p[j])}</td><td>${cell(op.b[j], op.se[j], op.p[j])}</td></tr>`).join("") + `<tr><td>σ</td><td>${nf(tb.sigma, 2)}</td><td></td><td></td><td></td></tr>` : "";
  $("hkMsg").innerHTML = `<p class="msg">En Heckman, el signo de λ indica la dirección de la selección: si es positivo, las mujeres que trabajan tienen salarios potenciales más altos que las que no. Las restricciones de exclusión (hijos y ser cónyuge) tienen que afectar la participación pero no el salario, un supuesto discutible. Los errores de la segunda etapa son robustos y están corregidos por haber estimado λ en la primera etapa (varianza en dos etapas, al estilo de Murphy y Topel, 1985). En el Tobit, el coeficiente se refiere a la variable latente; el efecto marginal sobre las horas esperadas es más chico porque combina el margen extensivo y el intensivo. MCO con ceros y MCO solo con positivos están sesgados hacia cero en direcciones distintas.</p>`;
}
$("hkQ").addEventListener("change", hkRun);

const D = window.EPH_DESOC;
$("duFrom").innerHTML = $("duTo").innerHTML = D.qs.slice(0, -1).map((q, i) => `<option value="${i}">${qLab(q)}</option>`).join("");
$("duFrom").value = "0"; $("duTo").value = String(D.qs.length - 2);
const DUR = ["Menos de 1 mes", "1 a 3 meses", "3 a 6 meses", "6 a 12 meses", "Más de 1 año"];
function durRun() { E.invalidarComun?.("mdDur");
  const f = +$("duFrom").value, t = +$("duTo").value, by = $("duBy").value;
  const ix = D.q.map((q, i) => q >= f && q <= t && D.out[i] !== 2 ? i : -1).filter(i => i >= 0); // salidas a inactividad: censuradas
  const nPer = D.q.filter(q => q >= f && q <= t).length;
  A.ctxEPH("dur", { trimestre: qLab(D.qs[f]) + " a " + qLab(D.qs[t + 1]), unidad: "desocupados seguidos en el panel rotativo", universo: "desocupados de los 31 aglomerados que vuelven a ser encuestados el trimestre siguiente", filtros: ["período elegido"],
    n_original: D.q.length, n_filtrado: nPer, n_efectivo: ix.length, ponderador: "PONDERA", poblacion: ix.reduce((s, i) => s + D.w[i], 0), exclusiones: [nPer - ix.length + " que pasan a la inactividad (censura)"] });
  if (ix.length < 200) { $("duTiles").innerHTML = '<p class="msg warn">Pocas observaciones en ese período (' + ix.length + ").</p>"; return; }
  const grp = i => by === "sx" ? (D.sx[i] === 2 ? "Mujeres" : "Varones") : by === "edu" ? (AE[D.ne[i]] != null && AE[D.ne[i]] >= 12 ? "Secundaria completa o más" : "Menos que secundaria") : (D.ed[i] < 30 ? "Menos de 30" : D.ed[i] < 50 ? "30 a 49" : "50 y más");
  const G = [...new Set(ix.map(grp))].sort();
  const haz = (sel) => DUR.map((_, d) => { let a = 0, b = 0; sel.forEach(i => { if (D.du[i] === d + 1) { b += D.w[i]; if (D.out[i] === 0) a += D.w[i]; } }); return b ? a / b : null; });
  const H = G.map(g => haz(ix.filter(i => grp(i) === g))), Hall = haz(ix);
  chart("duC1", { type: "line", data: { labels: DUR, datasets: G.map((g, j) => ds(g, H[j].map(v => v == null ? null : v * 100), j, { pointRadius: 3, tension: 0 })) }, options: { scales: { x: { title: { display: true, text: "Tiempo buscando trabajo" } }, y: { title: { display: true, text: "% que consigue empleo" } } } } });
  const surv = h => { const steps = [h[0] != null && h[1] != null ? (h[0] + h[1]) / 2 : h[1], h[2], h[3], h[3], h[4], h[4], h[4], h[4]]; let S = 1; return [100].concat(steps.map(x => (S *= 1 - (x || 0)) * 100)); };
  chart("duC2", { type: "line", data: { labels: ["0", "1", "2", "3", "4", "5", "6", "7", "8"], datasets: G.map((g, j) => ds(g, surv(H[j]), j, { tension: 0 })) }, options: { scales: { x: { title: { display: true, text: "Trimestres desde el inicio de la búsqueda" } }, y: { min: 0, max: 100, title: { display: true, text: "% que sigue desocupado" } } } } });
  const X = [], y = [], w = [], RG2 = [43, 40, 41, 42, 44];
  ix.forEach(i => { const r = [1]; for (let d = 2; d <= 5; d++) r.push(D.du[i] === d ? 1 : 0); r.push(D.sx[i] === 2 ? 1 : 0, D.ed[i] < 25 ? 1 : 0, D.ed[i] >= 50 ? 1 : 0, AE[D.ne[i]] != null && AE[D.ne[i]] >= 12 ? 1 : 0); RG2.forEach(g => r.push(D.rg[i] === g ? 1 : 0)); X.push(r); y.push(D.out[i] === 0 ? 1 : 0); w.push(D.w[i]); });
  const m = E.cloglog(y, X, w), NM = ["Constante", "Busca hace 1 a 3 meses", "Busca hace 3 a 6 meses", "Busca hace 6 a 12 meses", "Busca hace más de 1 año", "Mujer", "Menor de 25 años", "50 años o más", "Secundaria completa o más"].concat(RG2.map(g => "Región " + RGN[g]));
  if(m)E.capturarComun?.('mdDur',{metodo:'Cloglog',nombre:'Duración del desempleo',especificacion:{desde:D.qs[f],hasta:D.qs[t+1],ponderador:'PONDERA'},muestra:{n:ix.length,desde:E.qmesComun(D.qs[f]),hasta:E.qmesComun(D.qs[t+1]),frecuencia:'T'},bloques:[E.bloqueComun('Riesgo discreto',m,NM,ix.length)],insumos:[y,X,w,ix],avisos:['Duración agrupada, censura y diseño EPH: lectura exploratoria.']});
  $("duTab").tBodies[0].innerHTML = m ? NM.map((n, j) => `<tr><td>${n}</td><td>${nf(m.b[j], 3)}${stars(m.p[j])}</td><td>${j ? nf(Math.exp(m.b[j]), 2) : ""}</td><td>${nf(m.se[j], 3)}</td><td>${nf(m.p[j], 3)}</td></tr>`).join("") : "";
  const ex = y.reduce((s, v, i) => s + v * w[i], 0) / w.reduce((a, b) => a + b, 0), lt = ix.filter(i => D.du[i] === 5).reduce((s, i) => s + D.w[i], 0) / ix.reduce((s, i) => s + D.w[i], 0);
  $("duTiles").innerHTML = [tile("Desocupados seguidos", nf(ix.length, 0), qLab(D.qs[f]) + " a " + qLab(D.qs[t + 1]), true), tile("Consiguen empleo en un trimestre", nf(ex * 100, 1) + "%", "Promedio ponderado"), tile("Buscan hace más de un año", nf(lt * 100, 1) + "%", "Desempleo de larga duración"), tile("Razón de riesgos, más de 1 año", m ? nf(Math.exp(m.b[4]), 2) : "–", "Respecto de menos de 1 mes")].join("");
  if (m && m.warn && m.warn.length) $("duTiles").insertAdjacentHTML("beforeend", '<p class="msg warn">' + m.warn.map(esc).join(" ") + '</p>');
  $("duMsg").innerHTML = `<p class="msg">La EPH pregunta cuánto hace que la persona busca trabajo, así que las duraciones están agrupadas en tramos y la supervivencia se aproxima encadenando las tasas de salida de cada tramo. Las salidas a la inactividad se tratan como censura. Una razón de riesgos menor que 1 en los tramos largos indica dependencia negativa de la duración: cuanto más tiempo se lleva buscando, más difícil es salir, aunque parte de ese patrón puede deberse a heterogeneidad no observada entre personas.</p>`;
}
["duFrom", "duTo", "duBy"].forEach(id => $(id).addEventListener("change", durRun));

const TR = window.EPH_TRANS, ST = ["Asalariado formal", "Asalariado informal", "Independiente", "Desocupado", "Inactivo"];
$("trQ").innerHTML = TR.map((t, i) => `<option value="${i}">${qLab(t.q)} → ${qLab(TR[i + 1] ? TR[i + 1].q : (+t.q.slice(-1) === 4 ? (+t.q.slice(0, 4) + 1) + "T1" : t.q.slice(0, 5) + (+t.q.slice(-1) + 1)))}</option>`).join(""); $("trQ").value = String(TR.length - 1);
function trnRun() {
  const T = TR[+$("trQ").value], g = $("trG").value, M = T[g], P = M.map(r => { const s = r.reduce((a, b) => a + b, 0); return r.map(v => s ? v / s * 100 : 0); });
  A.ctxEPH("trn", { trimestre: $("trQ").selectedOptions[0].textContent, unidad: "personas del panel", universo: "personas de 18 a 64 años de los 31 aglomerados encuestadas en dos trimestres seguidos", agregado: true,
    cobertura: "matrices de transición ponderadas ya agregadas por trimestre; el paquete no trae los registros individuales del panel", ponderador: "PONDERA", poblacion: M.flat().reduce((a, b) => a + b, 0) });
  $("trMat").innerHTML = `<table><thead><tr><th>Desde \\ hacia</th>${ST.map(s => `<th>${s}</th>`).join("")}</tr></thead><tbody>${P.map((r, i) => `<tr><td><b>${ST[i]}</b></td>${r.map((v, j) => `<td style="${i === j ? "font-weight:800" : ""}">${nf(v, 1)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  $("trTiles").innerHTML = [tile("Formales que siguen formales", nf(P[0][0], 1) + "%", "En el trimestre siguiente", true), tile("Informales que pasan a formales", nf(P[1][0], 1) + "%", ""), tile("Desocupados que consiguen empleo", nf(P[3][0] + P[3][1] + P[3][2], 1) + "%", "Formal " + nf(P[3][0], 1) + "%"), tile("Personas pareadas", nf(T.n, 0), "Total del par de trimestres")].join("");
  const [a, b] = $("trS").value.split("-").map(Number);
  $("trST").textContent = "Evolución: de " + ST[a].toLowerCase() + " a " + ST[b].toLowerCase();
  chart("trC", { type: "line", data: { labels: TR.map(t => qLab(t.q)), datasets: [ds("% de la fila", TR.map(t => { const r = t[g][a], s = r.reduce((x, y) => x + y, 0); return s ? r[b] / s * 100 : null; }), 0, { pointRadius: 2 })] }, options: { plugins: { legend: { display: false } }, scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: "%" } } } } });
}
["trQ", "trG", "trS"].forEach(id => $(id).addEventListener("change", trnRun));

function dcRun() { E.invalidarComun?.("mdDec2"); loadQ($("dcQ").value, dcCalc, "dcLoad"); }
function dcCalc(Q) { $("dcTiles").replaceChildren(); $("dcNL").replaceChildren(); for(const id of ["dcC","dcC2"])if(CH[id]){CH[id].destroy();delete CH[id];} $("dcMsg").replaceChildren();
  const G = $("dcG").value, ref = $("dcR").value, ex = i => Math.max(0, Q.ed[i] - AE[Q.ne[i]] - 6);
  const inA = i => G === "sx" ? Q.sx[i] === 1 : G === "fo" ? Q.fo[i] === 1 : Q.rg[i] === 1;
  const base = i => Q.es[i] === 1 && Q.y[i] > 0 && Q.h[i] > 0 && Q.wi[i] > 0 && AE[Q.ne[i]] != null && (G !== "fo" || (Q.co[i] === 3 && (Q.fo[i] === 1 || Q.fo[i] === 2)));
  const Xf = i => G === "fo" ? [1, AE[Q.ne[i]], ex(i), ex(i) ** 2 / 100, Q.sx[i] === 2 ? 1 : 0] : [1, AE[Q.ne[i]], ex(i), ex(i) ** 2 / 100, Q.co[i] === 3 && Q.fo[i] === 2 ? 1 : 0, Q.co[i] === 2 ? 1 : 0].concat(G === "rg" ? [Q.sx[i] === 2 ? 1 : 0] : []);
  const ia = [], ib = []; for (let i = 0; i < Q.ed.length; i++) if (base(i)) (inA(i) ? ia : ib).push(i);
  const lw = i => Math.log(Q.y[i] / (Q.h[i] * 4.3)), W = i => Q.wi[i];
  A.ctxEPH("dec", { trimestre: $("dcQ").value, unidad: "personas", universo: "ocupados de los 31 aglomerados con ingreso, horas y nivel educativo informados" + (G === "fo" ? " (asalariados)" : ""), filtros: ["ocupados con ingreso y horas", "nivel educativo informado"],
    n_original: Q.ed.length, n_filtrado: ia.length + ib.length, n_efectivo: ia.length + ib.length, n_detalle: ia.length + " en el primer grupo y " + ib.length + " en el segundo", ponderador: "PONDIIO", poblacion: ia.concat(ib).reduce((s, i) => s + Q.wi[i], 0), exclusiones: [] });
  const o = E.oaxaca2(ia.map(lw), ia.map(Xf), ia.map(W), ib.map(lw), ib.map(Xf), ib.map(W), ref);
  const GN = { sx: ["varones", "mujeres"], fo: ["formales", "informales"], rg: ["GBA", "resto del país"] }[G];
  if (!o) { $("dcTiles").innerHTML = '<p class="msg warn">No se pudo estimar.</p>'; return; }
  $("dcTiles").innerHTML = [tile("Brecha de ingreso horario", nf((Math.exp(o.gap) - 1) * 100, 1) + "%", GN[0] + " sobre " + GN[1], true), tile("Explicada", nf(o.E / o.gap * 100, 0) + "%", nf(o.E, 3) + " log"), tile("No explicada", nf(o.U / o.gap * 100, 0) + "%", nf(o.U, 3) + " log"), tile("Triple: dotaciones, coeficientes, interacción", o.triple.map(v => nf(v, 3)).join(" / "), "Con los coeficientes del grupo B")].join("");
  const TAU = [0.1, 0.25, 0.5, 0.75, 0.9], R0 = E.rng(5), sa = ia.length > 4000 ? ia.filter(() => R0.u() < 4000 / ia.length) : ia, sb = ib.length > 4000 ? ib.filter(() => R0.u() < 4000 / ib.length) : ib;
  const rq = TAU.map(t => { const ra = E.rif(sa.map(lw), sa.map(W), t), rb = E.rif(sb.map(lw), sb.map(W), t); const oa = E.ols(ra.rif, sa.map(Xf), { w: sa.map(W) }), ob = E.ols(rb.rif, sb.map(Xf), { w: sb.map(W) }); if (!oa || !ob) return null; const mean = (ix) => ix.length ? Xf(ix[0]).map((_, j) => ix.reduce((s, i) => s + Xf(i)[j] * W(i), 0) / ix.reduce((s, i) => s + W(i), 0)) : null; const mA = mean(sa), mB = mean(sb); const gap = ra.q - rb.q, Ex = mA.reduce((s, v, j) => s + (v - mB[j]) * oa.b[j], 0); return { gap, Ex, Un: gap - Ex }; });
  if (rq.every(Boolean)) chart("dcC", { type: "line", data: { labels: TAU.map(t => "p" + t * 100), datasets: [ds("Brecha", rq.map(z => z.gap), 1, { pointRadius: 3 }), ds("Explicada", rq.map(z => z.Ex), 0, { pointRadius: 3 }), ds("No explicada", rq.map(z => z.Un), 3, { pointRadius: 3, borderDash: [5, 4] })] }, options: { scales: { x: { title: { display: true, text: "Cuantil" } }, y: { title: { display: true, text: "Diferencia en log" } } } } });
  const all = sa.concat(sb), Xp = i => [1, AE[Q.ne[i]], ex(i), ex(i) ** 2 / 100, Q.sx[i] === 2 ? 1 : 0];
  const uq = TAU.map(t => E.uqr(all.map(lw), all.map(Xp), all.map(W), t)), cq = TAU.map(t => E.qreg(all.map(lw), all.map(Xp), t, all.map(W)));
  chart("dcC2", { type: "line", data: { labels: TAU.map(t => "p" + t * 100), datasets: [ds("No condicional (RIF)", uq.map(u => u ? u.b[1] * 100 : null), 0, { pointRadius: 3 }), ds("Condicional", cq.map(b => b ? b[1] * 100 : null), 1, { pointRadius: 3, borderDash: [5, 4] })] }, options: { scales: { x: { title: { display: true, text: "Cuantil" } }, y: { title: { display: true, text: "% por año de educación" } } } } });
  // Descomposición no lineal de la informalidad de asalariados
  const GA = G === "fo" ? "sx" : G, inA2 = i => GA === "sx" ? Q.sx[i] === 1 : Q.rg[i] === 1, GN2 = { sx: ["varones", "mujeres"], rg: ["GBA", "resto del país"] }[GA];
  const ja = [], jb = []; for (let i = 0; i < Q.ed.length; i++) if (Q.es[i] === 1 && Q.co[i] === 3 && (Q.fo[i] === 1 || Q.fo[i] === 2) && AE[Q.ne[i]] != null) (inA2(i) ? ja : jb).push(i);
  const Xn = i => [1, AE[Q.ne[i]], Q.ed[i], Q.ed[i] ** 2 / 100], yn = i => Q.fo[i] === 2 ? 1 : 0;
  const nl = E.oaxacaNL(ja.map(yn), ja.map(Xn), ja.map(i => Q.w[i]), jb.map(yn), jb.map(Xn), jb.map(i => Q.w[i]));
  $("dcNL").innerHTML = nl ? `<table><thead><tr><th>Informalidad de asalariados</th><th>${GN2[0]}</th><th>${GN2[1]}</th><th>Brecha</th><th>Explicada</th><th>No explicada</th></tr></thead><tbody><tr><td>Puntos porcentuales</td><td>${nf(nl.yA * 100, 1)}</td><td>${nf(nl.yB * 100, 1)}</td><td>${sg(nl.gap * 100, 1)}</td><td>${sg(nl.E * 100, 1)}</td><td>${sg(nl.U * 100, 1)}</td></tr></tbody></table>` : "";
  const vars=['Constante','Educación','Experiencia','Experiencia² / 100',...(G==='fo'?['Mujer']:['Sin aportes','Cuenta propia',...(G==='rg'?['Mujer']:[])])];
  E.capturarComun?.('mdDec2',{metodo:'Oaxaca-Blinder / RIF',nombre:'Descomposiciones EPH · '+GN.join(' / '),especificacion:{trimestre:$('dcQ').value,grupo:G,referencia:ref,ponderador:'PONDIIO',unidad:'log ingreso horario',cuantiles:TAU,semilla:5},muestra:{...E.muestraTrimestreComun($('dcQ').value,Q.ed.length),multiuniverso:true},bloques:[{...E.bloqueComun(GN[0],{b:o.bA},vars,ia.length),universo:GN[0]},{...E.bloqueComun(GN[1],{b:o.bB},vars,ib.length),universo:GN[1]},{...E.bloqueComun('Contribuciones explicadas',{b:o.expl},vars,ia.length+ib.length),universo:'ambos grupos'}],insumos:{a:ia.map(i=>[lw(i),Xf(i),W(i)]),b:ib.map(i=>[lw(i),Xf(i),W(i)]),aRIF:sa,bRIF:sb,aNL:ja.map(i=>[yn(i),Xn(i),Q.w[i]]),bNL:jb.map(i=>[yn(i),Xn(i),Q.w[i]])},diagnosticos:{gap:o.gap,explicada:o.E,no_explicada:o.U,triple:o.triple,rif:rq,cuantil_no_condicional:uq.map(u=>u?.b?.[1]??null),cuantil_condicional:cq.map(b=>b?.[1]??null),n_rif_a:sa.length,n_rif_b:sb.length,no_lineal:nl,n_nl_a:ja.length,n_nl_b:jb.length},avisos:['Descomposición descriptiva; inferencia de diseño complejo no certificada. N principal corresponde a base original; cada bloque informa su muestra.']});
  $("dcMsg").innerHTML = `<p class="msg">El grupo de referencia cambia el reparto entre parte explicada y no explicada, por eso conviene mirar las tres versiones. La versión por cuantiles usa regresiones RIF: muestra si la brecha es más grande abajo ("piso pegajoso") o arriba ("techo de cristal"). Para la informalidad, que es binaria, la descomposición usa un probit con los coeficientes de ${GN2[0]} como referencia.</p>`;
}
["dcQ", "dcG", "dcR"].forEach(id => $(id).addEventListener("change", dcRun));
Object.assign(A.MDR, { ml: mlRun, hk: hkRun, dur: durRun, trn: trnRun, dec: dcRun });
Object.assign(A.MDB, { ml: "mdMl", hk: "mdHk", dur: "mdDur", trn: "mdTrn", dec: "mdDec2" });

/* ================= MODELOS: cuenta corriente ================= */
function cuRun() {
  outs([["cuR", 2], ["cuSh", 0], ["cuRho", 2], ["cuB", 0], ["cuL", 0]]);
  const o = { r: val("cuR"), b0: val("cuB"), ybar: 100, shock: val("cuSh"), rho: val("cuRho"), t0: 2, H: 20, stop: $("cuSt").checked, limit: val("cuL") };
  const P = E.currentAccount(o), Q0 = E.currentAccount({ ...o, stop: false }), L = P.map(z => z.t - 2);
  const cDrop = (P[2].c / P[1].c - 1) * 100, cDrop0 = (Q0[2].c / Q0[1].c - 1) * 100, caMin = Math.min(...P.map(z => z.ca)), bMin = Math.min(...P.map(z => z.b));
  $("cuTiles").innerHTML = [tile("Caída del consumo al impacto", sg(cDrop, 1) + "%", o.stop ? "Sin frenazo sería " + sg(cDrop0, 1) + "%" : "El ingreso cae " + nf(Math.abs(o.shock), 0) + "%", true), tile("Cuenta corriente mínima", sg(caMin, 1) + "% del ingreso", ""), tile("Activos externos mínimos", sg(bMin, 1) + "% del ingreso", ""), tile("Restricción activa", P.some(z => z.bind) ? "Sí" : "No", o.stop ? "Límite de deuda " + nf(o.limit, 0) + "%" : "Sin límite")].join("");
  chart("cuC1", { type: "line", data: { labels: L, datasets: [ds("Ingreso", P.map(z => z.y), 3, { tension: 0 }), ds("Consumo", P.map(z => z.c), 0, { tension: 0 })].concat(o.stop ? [ds("Consumo sin frenazo", Q0.map(z => z.c), 0, { borderDash: [5, 4], tension: 0 })] : []) }, options: { scales: { x: { title: { display: true, text: "Períodos desde el shock" } }, y: { title: { display: true, text: "Nivel (ingreso permanente = 100)" } } } } });
  chart("cuC2", { type: "bar", data: { labels: L, datasets: [{ label: "Cuenta corriente", data: P.map(z => z.ca), backgroundColor: P.map(z => z.ca < 0 ? PAL[1] : PAL[0]) }, { type: "line", label: "Activos externos", data: P.map(z => z.b), borderColor: PAL[3], backgroundColor: PAL[3], pointRadius: 0, borderWidth: 2 }] }, options: { scales: { x: { title: { display: true, text: "Períodos desde el shock" } }, y: { title: { display: true, text: "% del ingreso" } } } } });
  $("cuMsg").innerHTML = `<p class="msg">${o.rho < 0.99 ? "Un shock transitorio se absorbe con la cuenta corriente: el país se endeuda afuera y el consumo casi no cae." : "Un shock permanente no se puede suavizar: el consumo se ajusta de una vez y la cuenta corriente casi no se mueve."} ${o.stop ? "Con el frenazo súbito, el financiamiento externo desaparece justo cuando más se necesita y el consumo tiene que caer junto con el ingreso, que es lo que pasó en Argentina en 2001 y 2018." : "Activá el frenazo súbito para ver qué pasa cuando el mundo deja de prestar."}</p>`;
}
document.querySelectorAll("#mod-ca input").forEach(i => i.addEventListener(i.type === "checkbox" ? "change" : "input", cuRun));
A.MODR.ca = cuRun;

/* ================= FINANZAS ================= */
function boRun() {
  outs([["boC", 2], ["boY", 2], ["boT", 1], ["boS", 2]]);
  const o = { face: 100, cpn: val("boC"), ytm: val("boY"), years: val("boT"), freq: +$("boF").value }, b = E.bond(o), dy = val("boS");
  const exact = (E.bond0(o, o.ytm + dy) / b.P - 1) * 100, approx = (-b.mod * dy / 100 + 0.5 * b.conv * (dy / 100) ** 2) * 100;
  $("boTiles").innerHTML = [tile("Precio cada 100 de valor nominal", nf(b.P, 2), b.P > 100 ? "Sobre la par" : b.P < 100 ? "Bajo la par" : "A la par", true), tile("Duration de Macaulay", nf(b.mac, 2) + " años", "Modificada " + nf(b.mod, 2)), tile("Convexidad", nf(b.conv, 2), ""), tile("Cambio de precio si la tasa sube " + nf(dy, 2) + " pp", sg(exact, 2) + "%", "Duration y convexidad: " + sg(approx, 2) + "%")].join("");
  chart("boCh", { type: "line", data: { labels: b.curve.map(z => nf(z.y, 1)), datasets: [ds("Precio", b.curve.map(z => z.p), 0), ds("Aproximación por duration", b.curve.map(z => b.P * (1 - b.mod * (z.y - o.ytm) / 100)), 1, { borderDash: [5, 4] })] }, options: { scales: { x: { title: { display: true, text: "Tasa interna de retorno (%)" }, ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "Precio" } } } } });
}
document.querySelectorAll("#finBo input").forEach(i => i.addEventListener("input", boRun)); $("boF").addEventListener("change", boRun);
function pfRun() {
  outs([["pfM1", 1], ["pfS1", 0], ["pfM2", 1], ["pfS2", 0], ["pfM3", 1], ["pfS3", 0], ["pfC12", 2], ["pfC13", 2], ["pfC23", 2], ["pfRf", 2]]);
  const mu = [val("pfM1"), val("pfM2"), val("pfM3")], sd = [val("pfS1"), val("pfS2"), val("pfS3")], c = [[1, val("pfC12"), val("pfC13")], [val("pfC12"), 1, val("pfC23")], [val("pfC13"), val("pfC23"), 1]], rf = val("pfRf");
  const det = c[0][0] * (c[1][1] * c[2][2] - c[1][2] * c[2][1]) - c[0][1] * (c[1][0] * c[2][2] - c[1][2] * c[2][0]) + c[0][2] * (c[1][0] * c[2][1] - c[1][1] * c[2][0]);
  if (det <= 0) { $("pfTiles").innerHTML = '<p class="msg warn">Esa combinación de correlaciones no es posible (la matriz no es definida positiva).</p>'; return; }
  const F = E.frontier(mu, sd, c, rf);
  $("pfTiles").innerHTML = [tile("Portafolio tangente", F.tan.w.map(v => nf(v * 100, 0) + "%").join(" / "), "Pesos de los activos 1, 2 y 3", true), tile("Retorno y volatilidad", nf(F.tan.m, 1) + "% / " + nf(F.tan.s, 1) + "%", "Del portafolio tangente"), tile("Ratio de Sharpe", nf(F.tan.sharpe, 2), ""), tile("Mínima varianza", nf(F.mv.s, 1) + "%", "Retorno " + nf(F.mv.m, 1) + "%")].join("");
  const smax = Math.max(...sd) * 1.4;
  chart("pfC", { type: "scatter", data: { datasets: [ds("Frontera", F.pts.filter(p => p.s <= smax).map(p => ({ x: p.s, y: p.m })), 0, { showLine: true, pointRadius: 0 }), ds("Recta del mercado de capitales", [{ x: 0, y: rf }, { x: smax, y: rf + F.tan.sharpe * smax }], 3, { showLine: true, pointRadius: 0, borderDash: [5, 4] }), ds("Activos", mu.map((m, i) => ({ x: sd[i], y: m })), 2, { pointRadius: 6 }), ds("Tangente", [{ x: F.tan.s, y: F.tan.m }], 1, { pointRadius: 7 }), ds("Mínima varianza", [{ x: F.mv.s, y: F.mv.m }], 4, { pointRadius: 6 })] }, options: { interaction: { mode: "nearest", intersect: true }, scales: { x: { min: 0, max: smax, title: { display: true, text: "Volatilidad (%)" } }, y: { title: { display: true, text: "Retorno esperado (%)" } } } } });
}
document.querySelectorAll("#finPf input").forEach(i => i.addEventListener("input", pfRun));
function ddRun() {
  outs([["ddPi", 2], ["ddR", 2], ["ddL", 2], ["ddR1", 2]]);
  const o = { pi: val("ddPi"), R: val("ddR"), L: val("ddL"), r1: val("ddR1") }, r = E.diamondDybvig(o), ins = $("ddIns").checked;
  $("ddTiles").innerHTML = [tile("Pago a quien espera, sin corrida", nf(r.good, 3), r.goodOK ? "Mayor que " + nf(o.r1, 2) + ": nadie paciente retira" : "Menor que lo prometido en t = 1", true), tile("Umbral de corrida", r.th != null ? nf(r.th * 100, 0) + "% retira" : "–", "A partir de ahí conviene retirar"), tile("Depositantes que cobran si todos retiran", nf(r.served * 100, 0) + "%", "Servicio secuencial"), tile("Equilibrio de corrida", ins ? "Eliminado" : r.run ? "Existe" : "No existe", ins ? "Con seguro de depósitos" : "")].join("");
  chart("ddC", { type: "line", data: { labels: r.curve.map(z => nf(z.f * 100, 0)), datasets: [ds("Pago a quien espera hasta t = 2", r.curve.map(z => z.c2), 0), ds("Pago prometido en t = 1", r.curve.map(() => o.r1), 1, { borderDash: [5, 4] })] }, options: { scales: { x: { title: { display: true, text: "% de depositantes que retira en t = 1" }, ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: "Pago por unidad depositada" } } } } });
  $("ddMsg").innerHTML = `<p class="msg">Hay dos equilibrios: si solo retiran los impacientes, a los pacientes les conviene esperar; si creen que muchos van a retirar, el banco liquida inversiones a pérdida y a todos les conviene retirar primero. ${ins ? "El seguro de depósitos garantiza el pago, así que los pacientes no tienen motivos para correr y el equilibrio malo desaparece, a costa de más riesgo moral." : "Activá el seguro de depósitos para ver cómo elimina la corrida."}</p>`;
}
document.querySelectorAll("#finDd input").forEach(i => i.addEventListener(i.type === "checkbox" ? "change" : "input", ddRun));
function stRun() {
  outs([["stA", 0], ["stLq", 0], ["stRw", 0], ["stK", 0], ["stDp", 0], ["stNp", 1], ["stLg", 0], ["stRn", 0]]);
  const r = E.bankStress({ A: val("stA"), liq: val("stLq"), rwaD: val("stRw"), cap: val("stK"), dep: val("stDp"), npl: val("stNp"), lgd: val("stLg"), run: val("stRn") });
  const ok = (v, m) => v >= m ? "Cumple" : "No cumple";
  $("stTiles").innerHTML = [tile("Pérdida por mora", nf(r.loss, 1), "Capital tras la pérdida " + nf(r.capAfter, 1), true), tile("Capital sobre activos ponderados", nf(r.cet1_0, 1) + "% → " + nf(r.cet1, 1) + "%", ok(r.cet1, 7) + " el 7% (4,5% + colchón de 2,5%)"), tile("Apalancamiento", nf(r.lev, 1) + "%", ok(r.lev, 3) + " el 3% mínimo"), tile("Liquidez ante el retiro", nf(r.lcr, 0) + "%", r.gap > 0 ? "Faltan " + nf(r.gap, 1) + " de liquidez" : "Los activos líquidos alcanzan")].join("");
  $("stMsg").innerHTML = `<p class="msg">Un banco puede ser solvente y quedarse sin liquidez, o tener liquidez y ser insolvente. La regulación microprudencial mira las dos cosas: capital sobre activos ponderados por riesgo y apalancamiento para la solvencia, y activos líquidos frente a salidas posibles para la liquidez. Si la corrida obliga a vender préstamos a descuento, el problema de liquidez se convierte en uno de solvencia, el canal del modelo de Diamond y Dybvig.</p>`;
}
document.querySelectorAll("#finSt input").forEach(i => i.addEventListener("input", stRun));
let finCur = "bo";
const FINR = { bo: boRun, pf: pfRun, dd: ddRun, st: stRun }, FINB = { bo: "finBo", pf: "finPf", dd: "finDd", st: "finSt" };
sub("finSub", FINB, FINR, () => finCur, v => finCur = v);
A.MODS.finanzas = () => FINR[finCur]();
A.FINR = FINR; A.FINB = FINB;

A.route();
}
