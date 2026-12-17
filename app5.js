// v13: tablero de coyuntura, coordinación de los módulos con los datos y modelos nuevos.
{
const A = window.APP, { E, SR, $, nf, sg, esc, PAL, chart, ds, tile, val } = A, S = SR.S, idx = SR.idx;
const outs = ids => ids.forEach(([i, d]) => { const o = $(i + "o"); if (o) o.textContent = nf(val(i), d); });
const last = k => { if (!S[k]) return null; const v = S[k].v; for (let i = v.length - 1; i >= 0; i--) if (v[i] != null) return { i, v: v[i], t: idx[i] }; return null; };
const prevObs = (k, L) => { const v = S[k].v; for (let i = L.i - 1; i >= 0; i--) if (v[i] != null) return { i, v: v[i], t: idx[i] }; return null; };
const labT = (k, t) => S[k].f === "T" ? E.labQ(t) : E.lab(t);
const since = t0 => idx.map((t, k) => t >= E.mi(t0) ? k : -1).filter(k => k >= 0);
const hoy = new Date(), NOW = hoy.getFullYear() * 12 + hoy.getMonth();
const XL = { x: { ticks: { maxTicksLimit: 8 } } };

/* ================= OBSERVATORIO: tablero de coyuntura ================= */
// [clave, nombre, formato, tipo de variación, meses de rezago habitual de publicación]
// Tipos: "lvl" variación % contra el dato anterior; "pp" diferencia en puntos; "pb" diferencia en puntos básicos.
const COY = [
  ["Cambiario", [["tc", "Dólar mayorista (promedio mensual)", "$0", "lvl", 1], ["bandsup", "Techo de la banda cambiaria", "$0", "lvl", 1], ["bandinf", "Piso de la banda cambiaria", "$0", "lvl", 1], ["bandpos", "Ubicación del mayorista en la banda", "%0", "pp", 1], ["ccl", "Dólar contado con liquidación", "$0", "lvl", 1], ["mep", "Dólar MEP", "$0", "lvl", 1], ["blue", "Dólar blue", "$0", "lvl", 1], ["brccl", "Brecha con el contado con liquidación", "%1", "pp", 1], ["tcr", "Tipo de cambio real (ene-17 = 100)", "1", "lvl", 2]]],
  ["Precios", [["infm", "Inflación mensual", "%1", "pp", 2], ["infnuc", "Inflación núcleo, mensual", "%1", "pp", 2], ["infreg", "Inflación de regulados, mensual", "%1", "pp", 2], ["infest", "Inflación de estacionales, mensual", "%1", "pp", 2], ["infa", "Inflación interanual", "%1", "pp", 2], ["rem12", "Inflación esperada a 12 meses (REM)", "%1", "pp", 1]]],
  ["Tasas y mercado", [["badlar", "Tasa BADLAR de bancos privados (TNA)", "%2", "pp", 1], ["pf30", "Tasa de plazo fijo de 30 a 59 días (TNA)", "%2", "pp", 1], ["trealx", "Tasa real ex ante (BADLAR menos REM)", "%1", "pp", 1], ["tpm", "Tasa de política monetaria del BCRA", "%2", "pp", null], ["embi", "Riesgo país", "pb", "pb", 1], ["fed", "Tasa de la Reserva Federal", "%2", "pp", 1], ["usinf", "Inflación de EE. UU., interanual", "%1", "pp", 1]]],
  ["Actividad y empleo", [["emaea", "Actividad (EMAE), variación interanual", "%1", "pp", 3], ["ipia", "Industria (IPI), variación interanual", "%1", "pp", 2], ["isaca", "Construcción (ISAC), variación interanual", "%1", "pp", 2], ["pibra", "PIB real, variación interanual", "%1", "pp", 6], ["desoc", "Desocupación", "%1", "pp", 5], ["sipaa", "Empleo registrado, variación interanual", "%1", "pp", 4]]],
  ["Ingresos", [["salra", "Salario real registrado, variación interanual", "%1", "pp", 3], ["smvm", "Salario mínimo, vital y móvil", "$0", "lvl", 1], ["smvmr", "Salario mínimo real (ene-17 = 100)", "1", "lvl", 2], ["smvmusd", "Salario mínimo en dólares", "US$0", "lvl", 1], ["hminr", "Haber mínimo jubilatorio real (ene-17 = 100)", "1", "lvl", 2]]],
  ["Fiscal, monetario y externo", [["rprimp", "Resultado primario, 12 meses, % del PIB", "%2", "pp", 3], ["rfinp", "Resultado financiero, 12 meses, % del PIB", "%2", "pp", 3], ["res", "Reservas internacionales brutas", "US$M", "lvl", 1], ["basera", "Base monetaria real, variación interanual", "%1", "pp", 2], ["saldo", "Saldo comercial", "US$M", "dif", 2], ["iti", "Términos del intercambio (2004 = 100)", "1", "lvl", 6], ["pibpc", "PIB per cápita en dólares", "US$0", "lvl", 6]]]
];
const fmtV = (f, v) => {
  if (v == null) return "–";
  if (f === "pb") return nf(v, 0) + " pb";
  if (f === "US$M") return "US$" + nf(v, 0) + " M";
  const m = f.match(/^(\$|%|US\$)?(\d)$/); const d = m ? +m[2] : 1, pre = m && m[1];
  return pre === "$" ? "$" + nf(v, d) : pre === "US$" ? "US$" + nf(v, d) : pre === "%" ? nf(v, d) + "%" : nf(v, d);
};
const varTxt = (kind, a, b) => a == null || b == null ? "–" : kind === "lvl" ? sg((a / b - 1) * 100, 1) + "%" : kind === "pb" ? sg(a - b, 0) + " pb" : kind === "dif" ? sg(a - b, 0) : sg(a - b, kind === "pp" ? 2 : 1) + " pp";
const spark = (k, L) => {
  const v = S[k].v, pts = []; for (let i = L.i; i >= 0 && pts.length < 24; i--) if (v[i] != null) pts.unshift(v[i]);
  if (pts.length < 3) return "";
  const lo = Math.min(...pts), hi = Math.max(...pts), w = 96, h = 24, sx = w / (pts.length - 1), sy = hi > lo ? (h - 4) / (hi - lo) : 0;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline fill="none" stroke="${PAL[0]}" stroke-width="1.6" points="${pts.map((y, j) => (j * sx).toFixed(1) + "," + (h - 2 - (y - lo) * sy).toFixed(1)).join(" ")}"/></svg>`;
};
const estado = (k, L, lag) => {
  if (lag == null) return { t: "Discontinuada", c: "mute" };
  const mc = (((window.ECO_CAT || {}).series || {})[(S[k] && S[k].raw) || k]) || {};
  const ev = E.estadoSerie(mc, L.t - (S[k].f === "T" ? 2 : 0), S[k].f, NOW, lag);
  if (ev.indicador === "indicador discontinuado") return { t: "Indicador discontinuado", c: "mute" };
  if (ev.conector === "falla temporal") return { t: "Falló la última consulta a la fuente", c: "dn", d: 99 };
  if ((ev.conector === "canal discontinuado" || ev.conector === "sin conector") && ev.frescura === "demorada") return { t: "Demorada: sin canal de descarga activo", c: "dn", d: 99 };
  const per = S[k].f === "T" ? 3 : 1, dem = Math.max(0, NOW - L.t - lag - (per - 1));
  return dem <= 0 ? { t: "Al día", c: "up", d: 0 } : dem <= 2 ? { t: "Demora de " + dem + (dem > 1 ? " meses" : " mes"), c: "", d: dem } : { t: "Desactualizada (" + dem + " meses)", c: "dn", d: dem };
};
function coyRun() {
  const tc = last("tc"), bp = last("bandpos"), im = last("infm"), inu = last("infnuc"), ia = last("infa"), r12 = last("rem12"), bd = last("badlar"), tr = last("trealx"), em = last("embi"), rs = last("res"), ea = last("emaea"), de = last("desoc"), sr = last("salra"), rp = last("rprimp"), rf = last("rfinp");
  const D = E.DEUDA;
  // Las comparaciones de IPC usan el mismo mes que el nivel general.
  const ipcComparacion = (k, nombre) => {
    const v = S[k]?.v[im.i];
    if (v != null && Number.isFinite(v)) return nombre + " " + nf(v) + "%";
    const anterior = last(k);
    return nombre + " sin dato para " + E.lab(im.t) + (anterior ? " (último: " + E.lab(anterior.t) + ")" : "");
  };
  // v27 (UX-28 y UX-48): ocho indicadores esenciales, cifra con su formato, período y una línea de lectura
  $("coyTiles").innerHTML = [
    tile("Inflación mensual, " + E.lab(im.t), nf(im.v) + "%", ipcComparacion("infa", "Interanual") + "; " + ipcComparacion("infnuc", "núcleo") + ". Esperada a 12 meses: " + nf(r12.v) + "% (REM de " + E.lab(r12.t) + ")", true),
    tile("Dólar mayorista, " + E.lab(tc.t), "ARS " + nf(tc.v, 0), bp ? "Al " + nf(bp.v, 0) + "% del recorrido entre piso y techo de la banda" : "Promedio mensual"),
    tile("Tasa BADLAR, " + E.lab(bd.t), nf(bd.v) + "%", "Tasa real ex ante " + sg(tr.v) + "% (" + E.lab(tr.t) + ")"),
    E.tarjetaRiesgoDiario(),
    tile("Reservas brutas del BCRA, " + E.lab(rs.t), "USD " + nf(rs.v, 0) + " millones", sg(rs.v - S.res.v[rs.i - 12], 0) + " millones en un año; incluyen swap, encajes y repos"),
    tile("Actividad (EMAE), " + E.lab(ea.t), sg(ea.v) + "%", "Variación interanual del EMAE desestacionalizado"),
    tile("Desocupación, " + E.labQ(de.t - 1), nf(de.v) + "%", "Un año antes " + nf(S.desoc.v[de.i - 12]) + "%"),
    tile("Resultado fiscal, 12 meses a " + E.labQ(rp.t), `<span style="display:block">Primario ${sg(rp.v, 2)}%</span><span style="display:block;font-size:.72em">Financiero ${sg(rf.v, 2)}%</span>`, "% del PIB. Sector Público Nacional, base caja; el financiero descuenta los intereses")
  ].join("");
  let nAl = 0, nTot = 0;
  $("coyTab").tBodies[0].innerHTML = COY.map(([g, rows]) => `<tr><th colspan="7" style="text-align:left;padding-top:16px">${esc(g)}</th></tr>` + rows.filter(r => S[r[0]]).map(([k, n, f, kind, lag]) => {
    const L = last(k); if (!L) return ""; const P = prevObs(k, L), Y = S[k].v[L.i - 12], st = estado(k, L, lag);
    if (lag != null) { nTot++; if (st.d === 0) nAl++; }
    return `<tr><td style="text-align:left">${esc(n)}</td><td>${fmtV(f, L.v)}</td><td>${labT(k, L.t)}</td><td>${varTxt(kind, L.v, P && P.v)}</td><td>${fmtV(f, Y)}</td><td>${spark(k, L)}</td><td class="${st.c}">${st.t}</td></tr>`;
  }).join("")).join("");
  const META = window.ECO_META || {}, idD = E.dataId();
  const act = META.generado ? `La última actualización automática corrió el ${(window.ECO.horaAR && window.ECO.horaAR(META.generado)) || META.generado} (hora de Argentina).` : "Todavía no hubo una actualización automática: los datos vienen de la carga del 11 y 12/12/2026.";
  $("coyNota").innerHTML = `<span>Al día: <b>${nAl} de ${nTot} variables</b></span><span>Fecha de consulta local: <b>${hoy.toLocaleDateString("es-AR")}</b></span><span>${esc(act)}</span>`;
  $("coyNotaL").textContent = `Las variables con demora son las que el organismo publicó y todavía no se incorporaron, o que dejó de publicar en la API. Identificador de los datos: ${idD.id}.`;
  const lead = `El dólar mayorista promedió ARS ${nf(tc.v, 0)} en ${E.lab(tc.t)} y la inflación mensual fue ${nf(im.v)}% en ${E.lab(im.t)} (${nf(ia.v)}% interanual).`;
  $("obsLead").textContent = lead;
  E.actualizarRiesgoDiario().then(()=>{const x=E.riesgoDiarioEstado();if(x&&$("obsLead").textContent===lead)$("obsLead").textContent=lead+` Último riesgo país disponible: ${nf(x.valor,0)} pb (${x.fecha}).`;});
  const kb = since("2025-01");
  chart("coyBanda", { type: "line", data: { labels: kb.map(k => E.lab(idx[k])), datasets: [ds("Mayorista", kb.map(k => S.tc.v[k]), 0, { borderWidth: 3 }), ds("Techo de la banda", kb.map(k => S.bandsup.v[k]), 1, { borderDash: [5, 4], spanGaps: false }), ds("Piso de la banda", kb.map(k => S.bandinf.v[k]), 2, { borderDash: [5, 4], spanGaps: false }), ds("Contado con liquidación", kb.map(k => S.ccl.v[k]), 3, { borderWidth: 1.5 })] }, options: { scales: { ...XL, y: { title: { display: true, text: "$ por US$" } } } } });
  const ki = []; for (let k = Math.max(0, im.i - 23); k <= im.i; k++) ki.push(k);
  chart("coyInf", { type: "line", data: { labels: ki.map(k => E.lab(idx[k])), datasets: [ds("Nivel general", ki.map(k => S.infm.v[k]), 0, { borderWidth: 3 }), ds("Núcleo", ki.map(k => S.infnuc.v[k]), 1), ds("Regulados", ki.map(k => S.infreg.v[k]), 2), ds("Estacionales", ki.map(k => S.infest.v[k]), 3, { borderDash: [3, 3] })] }, options: { scales: { ...XL, y: { title: { display: true, text: "% mensual" } } } } });
  const kt = since("2024-01");
  chart("coyTasas", { type: "line", data: { labels: kt.map(k => E.lab(idx[k])), datasets: [ds("BADLAR", kt.map(k => S.badlar.v[k]), 0), ds("Plazo fijo 30 a 59 días", kt.map(k => S.pf30.v[k]), 1), ds("Tasa de política (hasta jun-25)", kt.map(k => S.tpm.v[k]), 2, { spanGaps: false, borderDash: [5, 4] }), ds("Inflación esperada a 12 meses", kt.map(k => S.rem12.v[k]), 3, { borderDash: [2, 3] })] }, options: { scales: { ...XL, y: { title: { display: true, text: "% anual" } } } } });
  const kr = since("2023-01");
  chart("coyRies", { type: "line", data: { labels: kr.map(k => E.lab(idx[k])), datasets: [ds("Riesgo país (pb)", kr.map(k => S.embi.v[k]), 1, { yAxisID: "y" }), ds("Reservas (miles de millones de US$)", kr.map(k => S.res.v[k] == null ? null : S.res.v[k] / 1000), 0, { yAxisID: "y1" })] }, options: { scales: { ...XL, y: { position: "left", title: { display: true, text: "puntos básicos" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "miles de millones de US$" } } } } });
}
Object.assign(A.OBR, { coy: () => coyRun() }); Object.assign(A.OBB, { coy: "obsCoy" });

/* ---------- coordinación con otros módulos ---------- */
// Carry trade: la tasa de referencia en dólares arranca en la tasa de la Fed del último mes.
{ const f = last("fed"); if (f && $("caRs")) { $("caRs").value = Math.round(f.v * 4) / 4; const n = $("caRs").closest("label"); if (n && !$("caRsN")) n.insertAdjacentHTML("afterend", `<p class="note" id="caRsN" style="margin:0">Valor inicial: tasa de la Reserva Federal de ${E.lab(f.t)} (${nf(f.v, 2)}%). El tipo de cambio real usa la inflación efectiva de EE. UU.</p>`); } }
// Deuda: referencia con el último dato oficial.
{ const D = E.DEUDA, el = $("dbD"); if (D && el && !$("dbDN")) el.closest("label").insertAdjacentHTML("afterend", `<p class="note" id="dbDN" style="margin:0">Último dato: deuda bruta de la Administración Central de US$${nf(D.usd / 1000, 1)} mil millones a ${E.lab(D.t)} (${D.fuente}), cerca de ${nf(D.pct, 0)}% del PIB de los últimos 4 trimestres en dólares. La deuda consolidada del Tesoro y el BCRA, que descuenta la que está en manos del sector público, era ${nf(D.cons, 1)}% del PIB.</p>`); }

/* ================= MODELOS: Stackelberg, Bertrand y colusión ================= */
function olRun() {
  outs([["olA", 0], ["olC1", 0], ["olC2", 0], ["olBA", 0], ["olBC", 0], ["olBD", 2], ["olN", 0], ["olR", 0]]);
  const m = $("olM").value; $("olStk").hidden = m !== "stk"; $("olBer").hidden = m !== "ber"; $("olCol").hidden = m !== "col";
  const sc = (x, y) => ({ interaction: { mode: "nearest", intersect: false }, scales: { x: { min: 0, title: { display: true, text: x } }, y: { min: 0, title: { display: true, text: y } } } });
  if (m === "stk") {
    const a = val("olA"), p = { a, b: 1, c1: val("olC1"), c2: val("olC2") }, r = E.stackelberg(p), K = r.cour, qmx = Math.max(a - Math.min(p.c1, p.c2), 1);
    $("olEq").innerHTML = "Demanda: <i>P</i> = <i>a</i> − <i>Q</i> &nbsp;·&nbsp; seguidor: <i>q</i><sub>2</sub> = (<i>a</i> − <i>c</i><sub>2</sub> − <i>q</i><sub>1</sub>)/2 &nbsp;·&nbsp; líder: max (<i>P</i>(<i>q</i><sub>1</sub> + <i>q</i><sub>2</sub>(<i>q</i><sub>1</sub>)) − <i>c</i><sub>1</sub>) <i>q</i><sub>1</sub>";
    $("olTiles").innerHTML = [tile("Producción del líder y del seguidor", nf(r.q1) + " / " + nf(r.q2), "Cournot: " + nf(K.q1) + " / " + nf(K.q2), true), tile("Precio", nf(r.P), "Cournot " + nf(K.P)), tile("Beneficio del líder", nf(r.pi1, 0), "Cournot " + nf(K.pi1, 0)), tile("Beneficio del seguidor", nf(r.pi2, 0), "Cournot " + nf(K.pi2, 0))].join("");
    const grid = [0, qmx];
    chart("olChart", { type: "scatter", data: { datasets: [ds("Función de reacción del seguidor", grid.map(q => ({ x: q, y: r.br2(q) })), 0, { showLine: true }), ds("Función de reacción del líder (si jugara Cournot)", grid.map(q => ({ x: r.br1(q), y: q })), 1, { showLine: true, borderDash: [5, 4] }), ds("Cournot", [{ x: K.q1, y: K.q2 }], 3, { pointRadius: 7 }), ds("Stackelberg", [{ x: r.q1, y: r.q2 }], 4, { pointRadius: 8, pointStyle: "rectRot" })] }, options: sc("Producción del líder", "Producción del seguidor") });
    const esq = r.nadie ? "Con estos costos ninguna empresa cubre su costo marginal y nadie produce. " : r.q1 === 0 ? "El costo del líder es demasiado alto para producir con ganancia: se queda afuera y el seguidor actúa como monopolio. " : r.excl ? "El líder produce lo suficiente para que al seguidor no le convenga entrar (exclusión estratégica). " : "";
    $("olMsg").innerHTML = (esq ? `<p class="msg warn">${esq}</p>` : "") + `<p class="msg">Mover primero da ventaja. El líder sabe cómo va a reaccionar el seguidor y produce más que en Cournot, el seguidor produce menos y el precio baja. La cantidad total queda entre Cournot y competencia perfecta. El compromiso del líder tiene que ser creíble, por ejemplo con capacidad instalada que ya no puede deshacer (Stackelberg, 1934).</p>`;
    $("olNote").textContent = "Elegí costos distintos para ver cómo una empresa más eficiente aprovecha el liderazgo.";
  } else if (m === "ber") {
    const p = { A: val("olBA"), c: val("olBC"), d: val("olBD") }, r = E.bertrandDiff(p);
    if (r.err || !r.viable) { $("olEq").innerHTML = "Demanda: <i>q</i><sub>i</sub> = máx(0, <i>A</i> − <i>p</i><sub>i</sub> + <i>d p</i><sub>j</sub>) &nbsp;·&nbsp; hay ventas rentables si <i>A</i> &gt; (1 − <i>d</i>) <i>c</i>"; $("olTiles").innerHTML = [tile("Cantidad vendida", "0", "Beneficio 0", true), tile("Precio", "–", "No hay transacciones"), tile("Índice de Lerner", "–", "No se informa sin ventas")].join(""); if (A.CH.olChart) { A.CH.olChart.destroy(); delete A.CH.olChart; } $("olMsg").innerHTML = `<p class="msg warn">${r.err || r.msg}</p>`; $("olNote").textContent = "Bajá el costo marginal o subí la demanda autónoma para que haya mercado."; return; }
    const pmx = Math.max(r.pM * 1.3, p.c * 2, 10), brp = (xs, f) => xs.map(f).filter(z => z.x != null && z.y != null);
    $("olEq").innerHTML = "Demanda: <i>q</i><sub>i</sub> = <i>A</i> − <i>p</i><sub>i</sub> + <i>d p</i><sub>j</sub> &nbsp;·&nbsp; reacción: <i>p</i><sub>i</sub> = (<i>A</i> + <i>c</i> + <i>d p</i><sub>j</sub>)/2 &nbsp;·&nbsp; equilibrio: <i>p</i> = (<i>A</i> + <i>c</i>)/(2 − <i>d</i>)";
    $("olTiles").innerHTML = [tile("Precio de equilibrio de Nash", nf(r.pN), "Costo marginal " + nf(p.c), true), tile("Índice de Lerner", nf(r.lerner, 2), "Con productos idénticos sería 0"), tile("Beneficio por empresa", nf(r.piN, 0), "Coludiendo " + nf(r.piM, 0)), tile("Precio si coluden", nf(r.pM), "Cantidad " + nf(r.qM) + " contra " + nf(r.qN))].join("");
    chart("olChart", { type: "scatter", data: { datasets: [ds("Reacción de la empresa 1", brp(Array.from({ length: 21 }, (_, j) => pmx * j / 20), q => ({ x: r.br(q), y: q })), 0, { showLine: true, pointRadius: 0 }), ds("Reacción de la empresa 2", brp(Array.from({ length: 21 }, (_, j) => pmx * j / 20), q => ({ x: q, y: r.br(q) })), 1, { showLine: true, pointRadius: 0 }), ds("Equilibrio de Nash", [{ x: r.pN, y: r.pN }], 3, { pointRadius: 7 }), ds("Colusión", [{ x: r.pM, y: r.pM }], 4, { pointRadius: 7, pointStyle: "rectRot" }), ds("Bertrand con productos idénticos (precio = costo)", [{ x: p.c, y: p.c }], 5, { pointRadius: 6, pointStyle: "triangle" })] }, options: sc("Precio de la empresa 1", "Precio de la empresa 2") });
    $("olMsg").innerHTML = `<p class="msg">Con productos idénticos, competir en precios lleva el precio al costo marginal aunque haya solo dos empresas, que es la paradoja de Bertrand (1883). Diferenciar el producto la resuelve, porque cada empresa conserva clientes aunque cobre algo más. Cuanto más sustitutos son los productos (d más alto), más agresiva es la competencia y más bajo el margen. Los precios son complementos estratégicos, así que si una empresa sube el suyo a la otra le conviene subir.</p>`;
    $("olNote").textContent = "Con d = 0 cada empresa es un monopolio en su propio mercado.";
  } else {
    const n = val("olN"), r = val("olR"), del = 1 / (1 + r / 100), c = E.collusion({ a: 100, b: 1, c: 20, n }), ns = Array.from({ length: 11 }, (_, j) => j + 2);
    $("olEq").innerHTML = "La colusión se sostiene si (π<sup>m</sup>/<i>n</i>)/(1 − δ) ≥ π<sup>d</sup> + δ π<sup>c</sup>/(1 − δ), es decir δ ≥ δ* = (π<sup>d</sup> − π<sup>m</sup>/<i>n</i>)/(π<sup>d</sup> − π<sup>c</sup>)";
    $("olTiles").innerHTML = [tile("Factor de descuento mínimo (Cournot)", nf(c.dC, 3), "Con precios (Bertrand): " + nf(c.dB, 3), true), tile("Factor de descuento de las empresas", nf(del, 3), "Tasa de " + nf(r, 0) + "% por período"), tile("¿Se sostiene la colusión?", del >= c.dC ? "Sí" : "No", del >= c.dB ? "También compitiendo en precios" : "No compitiendo en precios"), tile("Ganancia de desviarse un período", sg((c.pid / c.pim - 1) * 100, 0) + "%", "Sobre el beneficio colusivo por empresa")].join("");
    chart("olChart", { type: "line", data: { labels: ns, datasets: [ds("Mínimo con competencia en cantidades", ns.map(k => E.collusion({ a: 100, b: 1, c: 20, n: k }).dC), 0), ds("Mínimo con competencia en precios", ns.map(k => 1 - 1 / k), 1), ds("Factor de descuento de las empresas", ns.map(() => del), 3, { borderDash: [5, 4] })] }, options: { scales: { x: { title: { display: true, text: "Cantidad de empresas" } }, y: { min: 0, max: 1, title: { display: true, text: "Factor de descuento" } } } } });
    $("olMsg").innerHTML = `<p class="msg">En un juego repetido sin final conocido, las empresas pueden sostener el precio de monopolio amenazando con volver a competir para siempre si alguien se desvía (estrategia de gatillo; Friedman, 1971). Funciona si valoran lo suficiente el futuro. Con más empresas la porción de cada una es más chica y la tentación de desviarse crece, por eso la colusión es más difícil en mercados atomizados. Tasas de interés altas, como en Argentina, también la dificultan, salvo que la interacción sea muy frecuente.</p>`;
    $("olNote").textContent = "La tasa es por período de interacción: si las empresas fijan precios cada mes, es una tasa mensual.";
  }
}
document.querySelectorAll("#mod-olig input").forEach(i => i.addEventListener("input", olRun)); $("olM").addEventListener("change", olRun);

/* ================= MODELOS: IS-LM ================= */
const ILB = { c0: 10, T: 20, I0: 30, G: 20, P: 1 };
const ilPar = () => ({ ...ILB, c: val("ilC"), b: val("ilB"), k: val("ilK"), h: val("ilH"), M: val("ilM"), zlb: $("ilZ0").checked });
function ilRun() {
  outs([["ilZ", 1], ["ilC", 2], ["ilB", 1], ["ilK", 2], ["ilH", 1], ["ilM", 0]]);
  const p0 = ilPar(), p1 = { ...p0 }, s = $("ilS").value, z = val("ilZ");
  if (s === "G") p1.G += z; else if (s === "T") p1.T -= z; else if (s === "M") p1.M += z; else p1.I0 -= z;
  const a = E.islm(p0), b = E.islm(p1);
  if (a.err) { $("ilTiles").innerHTML = `<p class="msg warn">${a.err}</p>`; return; }
  const dY = b.Y - a.Y, simple = s === "G" ? z / (1 - p0.c) : s === "T" ? p0.c * z / (1 - p0.c) : s === "I" ? -z / (1 - p0.c) : 0;
  $("ilTiles").innerHTML = [tile("Producto", sg(dY, 2), "De " + nf(a.Y, 1) + " a " + nf(b.Y, 1), true), tile("Tasa de interés", sg(b.i - a.i, 2) + " pp", "De " + nf(a.i, 2) + "% a " + nf(b.i, 2) + "%"), tile("Inversión", sg(b.I - a.I, 2), "Consumo " + sg(b.C - a.C, 2)), s === "M" ? tile("Multiplicador monetario", nf(b.mulM, 2), b.trap ? "Trampa de liquidez: la emisión no mueve la tasa" : "Efecto de cada unidad de dinero real") : tile("Efecto con la tasa fija", sg(simple, 2), "Desplazamiento de la inversión: " + nf(simple ? (1 - dY / simple) * 100 : 0, 0) + "%")].join("");
  const Ys = [Math.min(a.Y, b.Y) * 0.6, Math.max(a.Y, b.Y) * 1.4], c0 = E.islmCurves(p0, Ys), c1 = E.islmCurves(p1, Ys);
  const lmPts = (p, YY) => { const kink = (p.M / p.P) / p.k; return p.zlb && kink > YY[0] && kink < YY[1] ? [{ x: YY[0], y: 0 }, { x: kink, y: 0 }, { x: YY[1], y: (p.k * YY[1] - p.M / p.P) / p.h }] : E.islmCurves(p, YY).LM; };
  chart("ilChart", { type: "scatter", data: { datasets: [ds("IS inicial", c0.IS, 0, { showLine: true, borderDash: [5, 4], borderWidth: 1.5 }), ds("LM inicial", lmPts(p0, Ys), 1, { showLine: true, borderDash: [5, 4], borderWidth: 1.5 }), ds("IS final", c1.IS, 0, { showLine: true }), ds("LM final", lmPts(p1, Ys), 1, { showLine: true }), ds("Equilibrio inicial", [{ x: a.Y, y: a.i }], 5, { pointRadius: 5 }), ds("Equilibrio final", [{ x: b.Y, y: b.i }], 4, { pointRadius: 7 })] }, options: { interaction: { mode: "nearest", intersect: false }, scales: { x: { min: Ys[0], max: Ys[1], title: { display: true, text: "Producto" } }, y: { min: p0.zlb ? -0.5 : undefined, suggestedMax: Math.max(a.i, b.i) * 2 + 2, title: { display: true, text: "Tasa de interés (%)" } } } } });
  const M = { G: "La suba del gasto expande la demanda; como hace falta más dinero para las transacciones, la tasa sube y desplaza parte de la inversión. El desplazamiento es mayor cuanto más sensible es la inversión a la tasa (b) y menos sensible es la demanda de dinero a la tasa (h).", T: "La baja de impuestos actúa como la suba del gasto, pero con menos fuerza: una parte del ingreso disponible se ahorra.", M: "La emisión baja la tasa y estimula la inversión. Es más potente cuanto más sensible es la inversión a la tasa y menos sensible es la demanda de dinero a la tasa.", I: "Una caída de la confianza reduce la inversión autónoma; la tasa baja y amortigua parte de la caída." };
  $("ilMsg").innerHTML = `<p class="msg">${M[s]} ${b.trap ? "Con la tasa en cero, la economía está en una trampa de liquidez. La LM es horizontal, la política monetaria pierde efecto y la fiscal recupera el multiplicador completo." : a.i < 1.5 ? "La tasa está cerca de cero: probá una expansión monetaria grande para ver la trampa de liquidez." : ""}</p>`;
}
document.querySelectorAll("#mod-islm input").forEach(i => i.addEventListener(i.type === "checkbox" ? "change" : "input", ilRun)); $("ilS").addEventListener("change", ilRun);

/* ================= MODELOS: oferta y demanda agregadas ================= */
const OAB = { c0: 10, c: 0.6, T: 20, I0: 30, b: 2, G: 20, M: 42, k: 0.5, h: 2, Yn: 100 };
function oaRun() {
  outs([["oaZ", 0], ["oaTh", 0]]);
  const sh = { k: $("oaS").value, z: val("oaZ"), temp: $("oaT").checked }, p = { ...OAB, theta: val("oaTh"), exp: $("oaE").value };
  const r = E.oada(p, sh, 30);
  if (r.err) { $("oaTiles").innerHTML = `<p class="msg warn">${r.err}</p>`; return; }
  const P = r.path, f = P[P.length - 1], m1 = P[1];
  $("oaTiles").innerHTML = [tile("Producto al impacto", sg((m1.Y / P[0].Y - 1) * 100, 1) + "%", "Potencial " + nf(m1.Yn, 1), true), tile("Precios al impacto", sg((m1.P / P[0].P - 1) * 100, 1) + "%", ""), tile("Producto a largo plazo", sg((f.Y / P[0].Y - 1) * 100, 1) + "%", "Período 30"), tile("Precios a largo plazo", sg((f.P / P[0].P - 1) * 100, 1) + "%", "")].join("");
  const qInit = { ...OAB }, qFin = { ...OAB };
  if (sh.k === "G") qFin.G += sh.z; if (sh.k === "M") qFin.M *= 1 + sh.z / 100; if (sh.k === "I") qFin.I0 -= sh.z;
  const Ps = Array.from({ length: 40 }, (_, j) => P[0].P * (0.55 + j * 0.03));
  const da = (q) => Ps.map(x => ({ x: E.daY(q, x), y: x }));
  const oa = (Pe, mk, Yn) => [0.8, 1.2].map(f => Yn * f).map(Y => ({ x: Y, y: Pe * mk * Math.exp((Y - Yn) / p.theta) }));
  const mk1 = sh.k === "mu" ? 1 + sh.z / 100 : 1;
  chart("oaDia", { type: "scatter", data: { datasets: [ds("DA inicial", da(qInit), 0, { showLine: true, borderDash: [5, 4], borderWidth: 1.5 }), ds("DA con el shock", da(qFin), 0, { showLine: true }), ds("OA de corto plazo inicial", oa(P[0].P, 1, OAB.Yn), 1, { showLine: true, borderDash: [5, 4], borderWidth: 1.5 }), ds("OA de corto plazo al impacto", oa(m1.Pe, mk1, m1.Yn), 1, { showLine: true }), ds("OA de largo plazo", [{ x: f.Yn, y: Ps[0] }, { x: f.Yn, y: Ps[Ps.length - 1] }], 2, { showLine: true }), ds("Trayectoria", P.slice(0, 16).map(z => ({ x: z.Y, y: z.P })), 4, { showLine: true, pointRadius: 3, borderWidth: 1 })] }, options: { interaction: { mode: "nearest", intersect: false }, scales: { x: { min: OAB.Yn * 0.8, max: OAB.Yn * 1.2, title: { display: true, text: "Producto" } }, y: { title: { display: true, text: "Nivel de precios" } } } } });
  chart("oaPath", { type: "line", data: { labels: P.map(z => z.t), datasets: [ds("Producto (desvío % del potencial inicial)", P.map(z => (z.Y / OAB.Yn - 1) * 100), 0, { yAxisID: "y", tension: 0 }), ds("Precios (% sobre el inicial)", P.map(z => (z.P / P[0].P - 1) * 100), 1, { yAxisID: "y1", tension: 0 })] }, options: { scales: { x: { title: { display: true, text: "Período" } }, y: { position: "left", title: { display: true, text: "Producto, %" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "Precios, %" } } } } });
  const T = { M: "La emisión sube la demanda. Con expectativas adaptativas el producto sube al principio y los precios lo alcanzan de a poco: el dinero no es neutral en el corto plazo pero sí en el largo. Si la medida se anuncia y es creíble, con expectativas racionales los precios suben de inmediato y el producto no se mueve.", G: "La suba del gasto empuja la demanda. A largo plazo el producto vuelve al potencial y solo quedan precios más altos y una tasa de interés mayor.", I: "La caída de la inversión reduce la demanda: el producto cae y los precios bajan de a poco hasta que la economía vuelve al potencial.", mu: "Un shock de costos desplaza la oferta: suben los precios y cae el producto al mismo tiempo (estanflación). Si es permanente, con la cantidad de dinero fija el producto se recupera recién cuando bajan los precios esperados.", Yn: "Un aumento del producto potencial desplaza la oferta de largo plazo: el producto sube y los precios bajan." };
  $("oaMsg").innerHTML = `<p class="msg">${T[sh.k]} ${sh.temp ? "Con un shock transitorio el sistema vuelve al punto de partida." : ""}</p>`;
}
document.querySelectorAll("#mod-oada input").forEach(i => i.addEventListener(i.type === "checkbox" ? "change" : "input", oaRun)); ["oaS", "oaE"].forEach(i => $(i).addEventListener("change", oaRun));

/* ================= MODELOS: Dornbusch ================= */
function doRun() {
  outs([["doZ", 1], ["doL", 1], ["doD", 2], ["doSi", 1], ["doP", 2]]);
  const sh = { k: $("doS").value, z: val("doZ") }, r = E.dornbusch({ lam: val("doL"), del: val("doD"), sig: val("doSi"), pi: val("doP"), phi: 1, y: 0, gam: 0, is0: 0.04 }, sh, 20, 0.25);
  const P = r.path, e0 = r.L0.eb, p0 = r.L0.pb, L = P.map(z => nf(z.t, 2));
  const unit = sh.k === "is" ? " pp" : "%";
  $("doTiles").innerHTML = [tile("Salto del tipo de cambio al impacto", sg(r.jump * 100, 1) + "%", "Movimiento de largo plazo " + sg(r.lrMove * 100, 1) + "%", true), tile("Sobrerreacción", sg(r.over * 100, 1) + " pp", Math.abs(r.over) > 1e-9 ? "El tipo de cambio pasa de largo y después vuelve" : "Sin sobrerreacción"), tile("Velocidad de convergencia (θ)", nf(r.th, 3), "Vida media del desvío " + nf(r.half, 1) + " períodos"), tile("Tasa de interés al impacto", sg((P.find(z => z.t === 0).i - 0.04) * 100, 2) + " pp", "Respecto de la internacional inicial")].join("");
  chart("doC1", { type: "line", data: { labels: L, datasets: [ds("Tipo de cambio", P.map(z => (z.e - e0) * 100), 0, { tension: 0 }), ds("Precios", P.map(z => (z.p - p0) * 100), 1, { tension: 0 }), ds("Tipo de cambio de largo plazo", P.map(() => r.lrMove * 100), 0, { borderDash: [5, 4], borderWidth: 1 })] }, options: { scales: { x: { title: { display: true, text: "Tiempo desde el shock" }, ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "% respecto del inicio" } } } } });
  chart("doC2", { type: "line", data: { labels: L, datasets: [ds("Tasa de interés local (%)", P.map(z => z.i * 100), 2, { yAxisID: "y", tension: 0 }), ds("Tipo de cambio real (% respecto del inicio)", P.map(z => (z.q - (e0 - p0)) * 100), 3, { yAxisID: "y1", tension: 0 })] }, options: { scales: { x: { title: { display: true, text: "Tiempo desde el shock" }, ticks: { maxTicksLimit: 9 } }, y: { position: "left", title: { display: true, text: "Tasa, %" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "Tipo de cambio real, %" } } } } });
  const M = { m: "Con los precios fijos en el corto plazo, la emisión baja la tasa local. Para que los inversores acepten esa tasa más baja tienen que esperar una apreciación futura, y eso solo es posible si hoy el tipo de cambio se deprecia más que en el largo plazo. Después los precios suben, la tasa se recupera y el peso se aprecia hasta el nuevo equilibrio. La sobrerreacción es mayor cuando la demanda de dinero es poco sensible a la tasa (λ bajo) y los precios se ajustan lento.", is: "La suba de la tasa internacional deprecia la moneda y, a largo plazo, sube el nivel de precios porque baja la demanda de dinero. También aparece sobrerreacción.", u: "Un aumento permanente de la demanda de bienes locales aprecia el tipo de cambio real de largo plazo. Como no cambia el dinero ni la tasa, el tipo de cambio salta directo al nuevo valor y no hay sobrerreacción." };
  $("doMsg").innerHTML = `<p class="msg">${M[sh.k]} El modelo ayuda a entender por qué el tipo de cambio es mucho más volátil que los precios sin necesidad de suponer irracionalidad.</p>`;
}
document.querySelectorAll("#mod-dorn input").forEach(i => i.addEventListener("input", doRun)); $("doS").addEventListener("change", doRun);

/* ================= MODELOS: crisis de balanza de pagos ================= */
function krRun() {
  outs([["krR", 0], ["krMu", 1], ["krA", 2], ["krMin", 0]]);
  const R0 = val("krR") / 100, mu = val("krMu") / 100, al = val("krA"), Rmin = Math.min(val("krMin") / 100, R0), r = E.krugman({ S: 1, beta: 1, alpha: al, mu, R0, Rmin });
  const P = r.path, L = P.map(z => nf(z.t, 1));
  $("krTiles").innerHTML = [tile("El ataque especulativo ocurre en el período", nf(r.T, 1), r.T === 0 ? "Las reservas no alcanzan: el ataque es inmediato" : "Sin ataque, las reservas durarían " + nf(r.Tex, 1), true), tile("Reservas que se pierden en el ataque", nf(r.attack * 100, 1) + "% de la base", "= α μ / β"), tile("Depreciación por período después del ataque", nf(r.deprec, 1) + "%", "El tipo de cambio sigue al crédito interno"), tile("Adelanto del ataque", nf(r.adelanto, 1) + " períodos", "Respecto del agotamiento gradual")].join("");
  chart("krC1", { type: "line", data: { labels: L, datasets: [ds("Reservas (% de la base inicial)", P.map(z => z.R * 100), 0, { tension: 0 }), ds("Reservas mínimas", P.map(() => Rmin * 100), 1, { borderDash: [5, 4], borderWidth: 1 })] }, options: { scales: { x: { title: { display: true, text: "Período" }, ticks: { maxTicksLimit: 9 } }, y: { min: 0, title: { display: true, text: "% de la base inicial" } } } } });
  chart("krC2", { type: "line", data: { labels: L, datasets: [ds("Tipo de cambio efectivo", P.map(z => z.S), 0, { tension: 0, borderWidth: 3 }), ds("Tipo de cambio sombra", P.map(z => z.Ssh), 1, { borderDash: [5, 4], tension: 0 })] }, options: { scales: { x: { title: { display: true, text: "Período" }, ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "Tipo de cambio (fijo = 1)" } } } } });
  $("krMsg").innerHTML = `<p class="msg">Si el déficit se financia con emisión, el tipo de cambio fijo tiene fecha de vencimiento, porque las reservas caen período a período. Los inversores atacan antes de que se agoten, cuando el tipo de cambio que regiría después del abandono (el "sombra") alcanza al fijo, porque desde ese momento comprar dólares al banco central ya no implica pérdida. En ese ataque se pierden de golpe todas las reservas que quedaban. Cuanto más rápido crece el crédito interno y más sensible es la demanda de dinero a la depreciación esperada, antes llega el ataque. Es la lógica de las salidas de la convertibilidad en 2001 y del ajuste de 1981.</p>`;
}
document.querySelectorAll("#mod-kru input").forEach(i => i.addEventListener("input", krRun));

/* ================= MODELOS: señoreaje (Cagan) ================= */
const baseObs = (() => { const b = window.ECO_DATA.base; if (!b || !S.pib) return null; const t = E.mi(b.start) + b.v.length - 1, k = idx.indexOf(t); let j = k; while (j >= 0 && S.pib.v[j] == null) j--; if (j < 0) return null; const ia = S.infa.v[k]; return { t, pct: b.v[b.v.length - 1] * 1e6 / (S.pib.v[j] * 1e12) * 100, inf: ia }; })();
if (baseObs) $("cgObs").textContent = `Referencia: en ${E.lab(baseObs.t)} la base monetaria equivalía a ${nf(baseObs.pct, 1)}% del PIB, con una inflación interanual de ${nf(baseObs.inf, 1)}%.`;
function cgRun() {
  outs([["cgK", 1], ["cgA", 2], ["cgG", 1], ["cgD", 2]]);
  const p = { kap: val("cgK") / 100, alpha: val("cgA"), g: val("cgG") / 100, d: val("cgD") / 100 }, r = E.cagan(p);
  const xs = r.curve.map(z => z.inf);
  $("cgTiles").innerHTML = [tile("Inflación que maximiza el señoreaje", nf(r.infMax, 0) + "% anual", "π = 1/α − g, en tasa continua", true), tile("Señoreaje máximo", nf(r.sMax * 100, 2) + "% del PIB", ""), tile("Equilibrio de inflación baja", r.infLo != null ? nf(r.infLo, 1) + "%" : "–", r.feasible ? "Estable con expectativas adaptativas lentas" : "No existe"), tile("Equilibrio de inflación alta", r.infHi != null ? nf(r.infHi, 0) + "%" : "–", r.feasible ? "Del lado “equivocado” de la curva" : "El déficit supera al máximo")].join("");
  const pts = [ds("Señoreaje de estado estacionario", r.curve.map(z => ({ x: z.inf, y: z.s * 100 })), 0, { showLine: true, pointRadius: 0 }), ds("Impuesto inflacionario (sin crecimiento)", r.curve.map(z => ({ x: z.inf, y: r.it(z.pi) * 100 })), 2, { showLine: true, pointRadius: 0, borderDash: [3, 3], borderWidth: 1.5 }), ds("Déficit a financiar", [{ x: Math.min(...xs), y: p.d * 100 }, { x: Math.max(...xs), y: p.d * 100 }], 1, { showLine: true, borderDash: [5, 4], pointRadius: 0 }), ds("Máximo", [{ x: r.infMax, y: r.sMax * 100 }], 3, { pointRadius: 6 })];
  if (r.infLo != null) pts.push(ds("Equilibrios", [{ x: r.infLo, y: p.d * 100 }, { x: r.infHi, y: p.d * 100 }], 4, { pointRadius: 7, pointStyle: "rectRot" }));
  chart("cgChart", { type: "scatter", data: { datasets: pts }, options: { interaction: { mode: "nearest", intersect: false }, scales: { x: { min: Math.max(0, Math.min(...xs)), title: { display: true, text: "Inflación anual (%)" } }, y: { min: 0, title: { display: true, text: "% del PIB" } } } } });
  $("cgMsg").innerHTML = `<p class="msg">${r.feasible ? "Para financiar el mismo déficit hay dos inflaciones posibles. En la alta, la gente tiene tan poco dinero que hace falta mucha inflación para recaudar lo mismo; una economía que llega ahí puede bajar la inflación sin cambiar el déficit si coordina expectativas, que es la lógica de los planes de estabilización." : "El déficit supera lo máximo que se puede recaudar con inflación: no hay inflación estable que lo financie y, con expectativas que se ajustan, la inflación se acelera sin límite. Es la mecánica de las hiperinflaciones de 1989 y 1990."} La semielasticidad α determina dónde está el máximo. Cuanto más rápido se huye del peso, menor es la inflación a partir de la cual subirla recauda menos. El señoreaje incluye la parte que se obtiene sin inflación gracias al crecimiento de la demanda de dinero.</p>`;
}
document.querySelectorAll("#mod-cag input").forEach(i => i.addEventListener("input", cgRun));

/* ================= MODELOS: economía dependiente y stop-and-go ================= */
function depRun() {
  outs([["swA", 0], ["swE", 2], ["swM", 2], ["swX", 0], ["spG", 2], ["spM", 2], ["spD", 0], ["spI", 2], ["spW", 2], ["spEx", 2]]);
  const sp = { m: val("swM"), x0: -10, x1: val("swX"), Yp: 100, NXs: 0 }, w = E.swan(sp), q = { A: val("swA"), e: val("swE") }, Aa = [70, 130];
  const y = w.Y(q) - sp.Yp, nx = w.NX(q), dA = w.A - q.A, de = w.e - q.e;
  $("swTiles").innerHTML = [tile("Situación", w.zone(q).replace(/^./, c => c.toUpperCase()), "", true), tile("Brecha de producto", sg(y, 1), "Respecto del pleno empleo (100)"), tile("Exportaciones netas", sg(nx, 1), "Objetivo 0"), tile("Política que lleva al doble equilibrio", [Math.abs(dA) < 0.5 ? "" : (dA > 0 ? "Subir" : "Bajar") + " el gasto " + nf(Math.abs(dA), 0), Math.abs(de / q.e) < 0.005 ? "" : (de > 0 ? "depreciar " : "apreciar ") + nf(Math.abs(de / q.e) * 100, 0) + "%"].filter(Boolean).join(" y ").replace(/^./, c => c.toUpperCase()) || "Ninguna: ya está en el doble equilibrio", "Dos objetivos, dos instrumentos")].join("");
  chart("swChart", { type: "scatter", data: { datasets: [ds("Equilibrio interno (pleno empleo)", Aa.map(x => ({ x, y: w.IB(x) })), 0, { showLine: true }), ds("Equilibrio externo", Aa.map(x => ({ x, y: w.EB(x) })), 1, { showLine: true }), ds("Situación actual", [{ x: q.A, y: q.e }], 4, { pointRadius: 8 }), ds("Doble equilibrio", [{ x: w.A, y: w.e }], 3, { pointRadius: 6 })] }, options: { interaction: { mode: "nearest", intersect: false }, scales: { x: { min: Aa[0], max: Aa[1], title: { display: true, text: "Gasto interno (absorción)" } }, y: { min: 0, max: 4, title: { display: true, text: "Tipo de cambio real" } } } } });
  $("swMsg").innerHTML = `<p class="msg">A la derecha de la línea de equilibrio interno hay presión inflacionaria y a la izquierda desempleo; por encima de la línea externa hay superávit y por debajo déficit. Con un solo instrumento se puede alcanzar un objetivo a costa del otro. Devaluar sin bajar el gasto cierra el déficit pero recalienta la economía, y bajar el gasto sin devaluar cierra el déficit con desempleo.</p>`;
  const cp = 0.3, dif = val("spW"), l = 0.5, mm = val("spM"), g = { A0: 100 * (1 - cp - dif * l), R0: 10, cw: cp + dif, cp, l, th: 0.4, X: mm * 100, m: mm, ex: val("spEx"), em: 0.3, Rmin: 2, Rgo: 6, dev: val("spD"), cut: 3, g: val("spG"), idx: val("spI"), rec: 0.25 };
  const r = E.stopGo(g, 48), P = r.path, L = P.map(z => z.t);
  const gr = (Math.pow(P[P.length - 1].Y / P[0].Y, 4 / (P.length - 1)) - 1) * 100;
  const falls = P.map((z, j) => j && P[j - 1].dev ? (z.Y / P[j - 1].Y - 1) * 100 : null).filter(v => v != null);
  $("spTiles").innerHTML = [tile("Devaluaciones en 12 años", nf(r.devs, 0), "Cada vez que las reservas tocan el mínimo", true), tile("Crecimiento anual promedio", sg(gr, 1) + "%", ""), tile("Caída del producto tras cada devaluación", falls.length ? sg(falls.reduce((a, b) => a + b, 0) / falls.length, 1) + "%" : "–", "Promedio, trimestre siguiente"), tile("Salario real al final", sg((P[P.length - 1].w - 1) * 100, 1) + "%", "Respecto del inicio")].join("");
  chart("spC1", { type: "line", data: { labels: L, datasets: [ds("Producto", P.map(z => z.Y), 0, { yAxisID: "y", tension: 0 }), ds("Reservas", P.map(z => z.R), 1, { yAxisID: "y1", tension: 0 }), ds("Devaluación", P.map(z => z.dev ? z.Y : null), 4, { yAxisID: "y", showLine: false, pointRadius: 6, pointStyle: "triangle" })] }, options: { scales: { x: { title: { display: true, text: "Trimestre" } }, y: { position: "left", title: { display: true, text: "Producto (inicio = 100)" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "Reservas" } } } } });
  chart("spC2", { type: "line", data: { labels: L, datasets: [ds("Salario real", P.map(z => z.w * 100), 2, { tension: 0 }), ds("Tipo de cambio real", P.map(z => z.q * 100), 3, { tension: 0 })] }, options: { scales: { x: { title: { display: true, text: "Trimestre" } }, y: { title: { display: true, text: "inicio = 100" } } } } });
  $("spMsg").innerHTML = `<p class="msg">En la fase expansiva la industria crece y demanda insumos importados, pero las exportaciones agropecuarias responden poco al tipo de cambio. Cuando se acaban las divisas, la devaluación encarece los bienes transables, baja el salario real y, como los asalariados gastan una proporción mayor de su ingreso, cae la demanda. La devaluación resulta contractiva. La recesión reduce las importaciones, se recuperan las reservas y el ciclo vuelve a empezar. Es la restricción externa que describieron Braun y Joy (1968) y Diamand (1972) para la Argentina de posguerra. Si las exportaciones fueran más elásticas o la indexación salarial más baja, el ciclo se suavizaría.</p>`;
}
document.querySelectorAll("#mod-dep input").forEach(i => i.addEventListener("input", depRun));

Object.assign(A.MODR, { olig: olRun, islm: ilRun, oada: oaRun, dorn: doRun, kru: krRun, cag: cgRun, dep: depRun });
A.coyRun = coyRun;
}
