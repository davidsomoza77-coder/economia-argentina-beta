// v15: finanzas públicas (bienes públicos y externalidades, tributación, federalismo fiscal y deuda).
{
const A = window.APP, { E, SR, $, nf, sg, chart, ds, tile, val } = A;
const outs = ids => ids.forEach(([i, d]) => { const o = $(i + "o"); if (o) o.textContent = nf(val(i), d); });
const on = (sel, f) => document.querySelectorAll(sel).forEach(i => i.addEventListener(i.tagName === "SELECT" || i.type === "checkbox" ? "change" : "input", f));
const rechazo = (tiles, msg, charts, txt) => { $(tiles).innerHTML = ""; charts.forEach(id => { if (A.CH[id]) { A.CH[id].destroy(); delete A.CH[id]; } }); $(msg).innerHTML = `<p class="msg warn">${txt}</p>`; };
const grid = (lo, hi, n = 80) => Array.from({ length: n + 1 }, (_, j) => lo + (hi - lo) * j / n);
const XY = (x, y, extra = {}) => ({ interaction: { mode: "nearest", intersect: false }, scales: { x: { min: 0, title: { display: true, text: x } }, y: { min: 0, title: { display: true, text: y } }, ...extra } });

/* ---------- Samuelson ---------- */
function saRun() {
  outs([["saT1", 2], ["saT2", 2], ["saT3", 2], ["saM", 0], ["saC", 2]]);
  const th = [val("saT1"), val("saT2"), val("saT3")], m = val("saM"), c = val("saC"), r = E.samuelson({ th, m, c });
  if (r.err) return rechazo("saTiles", "saMsg", ["saChart"], r.err);
  $("saTiles").innerHTML = [tile("Cantidad óptima", nf(r.Gs, 1), "Donde la suma de los beneficios marginales iguala al costo", true), tile("Cantidad con aporte voluntario", nf(r.Gn, 1), nf(r.ratio * 100, 0) + "% del óptimo"), tile("Pérdida por free riding", nf(r.dwl, 1), "En unidades de consumo privado"), tile("Personas que aportan", "1 de " + nf(3 * m, 0), "Solo la que más lo valora; el resto aprovecha")].join("");
  const Gs = grid(Math.max(r.Gn, 0.05) * 0.4, r.Gs * 1.6, 120), ymax = c * 4;
  chart("saChart", { type: "scatter", data: { datasets: [...th.map((t, i) => ds("Beneficio marginal, tipo " + (i + 1), Gs.map(G => ({ x: G, y: t / G })).filter(z => z.y <= ymax), i + 1, { showLine: true, pointRadius: 0, borderWidth: 1.5 })), ds("Suma de beneficios marginales", Gs.map(G => ({ x: G, y: r.S / G })).filter(z => z.y <= ymax), 0, { showLine: true, pointRadius: 0, borderWidth: 3 }), ds("Costo marginal", [{ x: Gs[0], y: c }, { x: Gs[Gs.length - 1], y: c }], 5, { showLine: true, pointRadius: 0, borderDash: [5, 4] }), ds("Óptimo", [{ x: r.Gs, y: c }], 4, { pointRadius: 7 }), ds("Aporte voluntario", [{ x: r.Gn, y: c }], 3, { pointRadius: 6, pointStyle: "triangle" })] }, options: XY("Cantidad del bien público", "Valor marginal", { y: { min: 0, max: ymax, title: { display: true, text: "Valor marginal" } } }) });
  $("saMsg").innerHTML = `<p class="msg">Como el bien lo consumen todos a la vez, el beneficio de una unidad más es la suma vertical de lo que vale para cada uno, y esa suma tiene que igualar al costo (condición de Samuelson). Cuando cada uno decide cuánto aportar, compara su propio beneficio con el costo completo y espera que pongan los demás: el aporte voluntario queda muy por debajo del óptimo, y más cuanto más grande es el grupo. Es el argumento clásico para financiar bienes públicos con impuestos.</p>`;
}
on("#mod-samu input", saRun);

/* ---------- Lindahl ---------- */
function liRun() {
  outs([["liA", 2], ["liB", 2], ["liS", 2], ["liC", 2]]);
  const q = { tA: val("liA"), tB: val("liB"), share: val("liS"), c: val("liC") }, r = E.lindahl(q);
  if (r.err) return rechazo("liTiles", "liMsg", ["liChart"], r.err);
  $("liTiles").innerHTML = [tile("Participación de Lindahl de A", nf(r.sL * 100, 1) + "%", "B paga " + nf((1 - r.sL) * 100, 1) + "%; cantidad " + nf(r.G, 2) + " (la óptima)", true), tile("Con la participación elegida", "A pide " + nf(r.GA, 2) + ", B pide " + nf(r.GB, 2), Math.abs(r.GA - r.GB) < 1e-9 ? "Coinciden: es el equilibrio de Lindahl" : "No coinciden: con unanimidad se provee " + nf(r.voto, 2)), tile("Mejor declaración de A", r.lam === 0 ? "Decir que no le interesa" : nf(r.lam * 100, 0) + "% de su valoración", "Se proveería " + nf(r.Gmis, 2) + " en lugar de " + nf(r.G, 2)), tile("Lo que gana A al mentir", nf(r.ganA, 3), "En unidades de consumo privado")].join("");
  const Gs = grid(r.G * 0.25, r.G * 2.5, 120);
  chart("liChart", { type: "scatter", data: { datasets: [ds("Precio que A está dispuesta a pagar", Gs.map(G => ({ x: G, y: r.dA(G) })).filter(z => z.y >= 0 && z.y <= 1), 0, { showLine: true, pointRadius: 0 }), ds("Precio de A que B acepta (1 − lo que paga B)", Gs.map(G => ({ x: G, y: r.dB(G) })).filter(z => z.y >= 0 && z.y <= 1), 1, { showLine: true, pointRadius: 0 }), ds("Participación elegida", [{ x: Gs[0], y: q.share }, { x: Gs[Gs.length - 1], y: q.share }], 5, { showLine: true, pointRadius: 0, borderDash: [5, 4] }), ds("Equilibrio de Lindahl", [{ x: r.G, y: r.sL }], 4, { pointRadius: 8 }), ds("Lo que pide cada uno", [{ x: r.GA, y: q.share }, { x: r.GB, y: q.share }], 3, { pointRadius: 6, pointStyle: "triangle" })] }, options: XY("Cantidad del bien público", "Proporción del costo que paga A", { y: { min: 0, max: 1, title: { display: true, text: "Proporción del costo que paga A" } } }) });
  $("liMsg").innerHTML = `<p class="msg">Con precios personales iguales a lo que cada uno valora el bien en el margen, todos piden la misma cantidad y esa cantidad es la óptima. El problema es que esos precios dependen de valoraciones que nadie observa: a cada persona le conviene declarar menos para pagar menos, porque la cantidad provista cae poco. Por eso el equilibrio de Lindahl es una referencia normativa y no un mecanismo práctico; los mecanismos de revelación como el de Clarke-Groves resuelven el incentivo a costa de no cerrar el presupuesto.</p>`;
}
on("#mod-lind input", liRun);

/* ---------- Pigou ---------- */
function pgRun() {
  outs([["pgH", 0], ["pgK", 2], ["pgT", 0], ["pgB", 2], ["pgD", 2]]);
  const s = +$("pgS").value, q = { a: 100, b: val("pgB"), c: 10, d: val("pgD"), h: val("pgH"), k: val("pgK"), s, t: val("pgT") }, r = E.pigou(q);
  if (r.err) return rechazo("pgTiles", "pgMsg", ["pgChart"], r.err);
  const pal = s > 0 ? "Impuesto" : "Subsidio";
  $("pgTiles").innerHTML = [tile(pal + " pigouviano óptimo", "$" + nf(Math.abs(r.tStar), 1) + " por unidad", "Igual al " + (s > 0 ? "daño" : "beneficio") + " marginal externo en el óptimo", true), tile("Cantidad", "Mercado " + nf(r.Qm, 1) + ", óptimo " + nf(r.Qs, 1), "Con la medida elegida: " + nf(r.Qt, 1)), tile("Pérdida sin intervención", nf(r.dwlM, 1), "Con la medida elegida: " + nf(r.dwlT, 1)), tile(r.rec >= 0 ? "Recaudación" : "Costo fiscal", "$" + nf(Math.abs(r.rec), 0), "Con el " + (q.t >= 0 ? "impuesto" : "subsidio") + " elegido")].join("");
  const Qx = Math.max(r.Qm, r.Qs, r.Qt) * 1.4 || 10, Qs = grid(0, Qx, 60);
  const lo = Math.min(r.Qs, r.Qm), hi = Math.max(r.Qs, r.Qm), tri = grid(lo, hi, 30);
  chart("pgChart", { type: "scatter", data: { datasets: [ds("Demanda (beneficio marginal privado)", Qs.map(Q => ({ x: Q, y: r.D(Q) })), 0, { showLine: true, pointRadius: 0 }), ds("Costo marginal privado", Qs.map(Q => ({ x: Q, y: r.CMP(Q) })), 1, { showLine: true, pointRadius: 0 }), ds(s > 0 ? "Costo marginal social" : "Costo marginal neto del beneficio externo", Qs.map(Q => ({ x: Q, y: r.CMS(Q) })), 2, { showLine: true, pointRadius: 0, borderDash: [5, 4] }), ds("Pérdida sin intervención", [...tri.map(Q => ({ x: Q, y: r.D(Q) })), ...tri.slice().reverse().map(Q => ({ x: Q, y: r.CMS(Q) }))], 5, { showLine: true, pointRadius: 0, fill: true, borderWidth: 0, backgroundColor: "rgba(214,69,80,.18)" }), ds("Mercado", [{ x: r.Qm, y: r.Pm }], 3, { pointRadius: 6 }), ds("Óptimo", [{ x: r.Qs, y: r.Ps }], 4, { pointRadius: 7 })] }, options: XY("Cantidad", "$ por unidad", { y: { title: { display: true, text: "$ por unidad" } } }) });
  $("pgMsg").innerHTML = `<p class="msg">${s > 0 ? "El productor no paga el daño que causa, así que el mercado produce de más." : "El que consume no recibe el beneficio que genera para otros, así que el mercado produce de menos."} Un ${s > 0 ? "impuesto" : "subsidio"} igual al ${s > 0 ? "daño" : "beneficio"} marginal externo en la cantidad óptima hace que el precio refleje el costo social y lleva al mercado al óptimo (Pigou, 1920). Requiere conocer el daño; cuando no se conoce, los permisos transables fijan la cantidad y dejan que el mercado ponga el precio. ${Math.abs(q.t - r.tStar) < 0.5 ? "" : "Con la medida elegida la pérdida " + (r.dwlT < r.dwlM ? "baja" : "no baja") + "; probá con " + nf(r.tStar, 1) + "."}</p>`;
}
on("#mod-pig input, #mod-pig select", pgRun);

/* ---------- Coase ---------- */
function coRun() {
  outs([["coA", 0], ["coB", 2], ["coG", 2], ["coT", 0], ["coP", 2]]);
  const q = { al: val("coA"), be: val("coB"), ga: val("coG"), T: val("coT"), phi: val("coP") }, r = E.coase(q);
  if (r.err) return rechazo("coTiles", "coMsg", ["coChart"], r.err);
  const F = r.fab, V = r.vec;
  $("coTiles").innerHTML = [tile("Emisión eficiente", nf(r.Es, 1), "Sin la fábrica pagando nada emitiría " + nf(r.E0, 1), true), tile("Derecho de la fábrica", "Emite " + nf(F.E, 1), F.trato ? "El vecino le paga $" + nf(F.pago, 0) + " para que reduzca" : "No hay acuerdo: negociar cuesta más que lo que se gana (" + nf(F.ganancia, 0) + ")"), tile("Derecho del vecino", "Emite " + nf(V.E, 1), V.trato ? "La fábrica le paga $" + nf(V.pago, 0) + " para poder emitir" : "No hay acuerdo: negociar cuesta más que lo que se gana (" + nf(V.ganancia, 0) + ")"), tile("Pérdida de eficiencia", "Fábrica: " + nf(F.perdida, 0) + " · Vecino: " + nf(V.perdida, 0), "Costo de negociar o ganancia que no se aprovecha")].join("");
  const Es = grid(0, r.E0 * 1.1, 60);
  chart("coChart", { type: "scatter", data: { datasets: [ds("Beneficio marginal de la fábrica", Es.map(e => ({ x: e, y: r.MB(e) })), 0, { showLine: true, pointRadius: 0 }), ds("Daño marginal al vecino", Es.map(e => ({ x: e, y: r.MD(e) })), 1, { showLine: true, pointRadius: 0 }), ds("Emisión eficiente", [{ x: r.Es, y: r.MB(r.Es) }], 4, { pointRadius: 8 }), ds("Resultado con derecho de la fábrica", [{ x: F.E, y: 0 }], 3, { pointRadius: 6, pointStyle: "triangle" }), ds("Resultado con derecho del vecino", [{ x: V.E, y: 0 }], 5, { pointRadius: 6, pointStyle: "rect" })] }, options: XY("Emisiones", "$ por unidad") });
  $("coMsg").innerHTML = `<p class="msg">Sin costos de negociación, la asignación del derecho no cambia cuánto se contamina, solo quién le paga a quién (Coase, 1960). Con costos de negociación, la asignación inicial sí importa: si nadie negocia, queda donde la dejó el derecho, y conviene darle el derecho a la parte que más lo valora. Con muchos afectados, como en la contaminación de una ciudad, negociar es casi imposible y vuelve a hacer falta una regulación o un impuesto. El modelo supone además que no hay efectos ingreso y que las dos partes conocen los costos de la otra.</p>`;
}
on("#mod-coa input", coRun);

/* ---------- Monopolio natural ---------- */
function moRun() {
  outs([["moF", 0], ["moC", 0], ["moA", 0], ["moL", 2]]);
  const q = { a: val("moA"), b: 1, c: val("moC"), F: val("moF"), lam: val("moL") }, r = E.monNat(q);
  if (r.err) return rechazo("moTiles", "moMsg", ["moChart"], r.err);
  const R = r.reg, T = (nm, z, extra) => tile(nm, z.ok ? "P = " + nf(z.P, 1) + ", Q = " + nf(z.Q, 1) : "No viable", z.ok ? "Pérdida respecto del óptimo " + nf(z.dwl, 0) + (extra ? ". " + extra : "") : z.msg);
  $("moTiles").innerHTML = [T("Monopolio sin regular", R.mon, "Beneficio " + nf(R.mon.prof, 0)), T("Precio igual al costo marginal", R.cmg, "Subsidio " + nf(R.cmg.subsidio, 0) + ", que cuesta " + nf(R.cmg.subsidio * (1 + q.lam), 0)), T("Precio igual al costo medio", R.cme, "Sin subsidio ni beneficio"), T("Tarifa en dos partes", R.dos, R.dos.ok ? "Cargo fijo total " + nf(R.dos.cargo, 0) : "")].join("");
  const Qx = r.Qc * 1.3, Qs = grid(Qx / 60, Qx, 60), ymax = Math.ceil(q.a * 1.1);
  const pts = [["mon", "Monopolio", 3], ["cmg", "Costo marginal", 4], ["cme", "Costo medio", 5], ["dos", "Dos partes", 6]].filter(([k]) => R[k].ok);
  chart("moChart", { type: "scatter", data: { datasets: [ds("Demanda", Qs.map(Q => ({ x: Q, y: r.D(Q) })), 0, { showLine: true, pointRadius: 0 }), ds("Ingreso marginal", Qs.map(Q => ({ x: Q, y: r.IMg(Q) })).filter(z => z.y >= 0), 1, { showLine: true, pointRadius: 0, borderDash: [5, 4] }), ds("Costo medio", Qs.map(Q => ({ x: Q, y: r.CMe(Q) })).filter(z => z.y <= ymax), 2, { showLine: true, pointRadius: 0 }), ds("Costo marginal", [{ x: 0, y: q.c }, { x: Qx, y: q.c }], 5, { showLine: true, pointRadius: 0 }), ...pts.map(([k, n, i]) => ds(n, [{ x: R[k].Q, y: R[k].P }], i, { pointRadius: 7, pointStyle: k === "dos" ? "rectRot" : "circle" }))] }, options: XY("Cantidad", "$ por unidad", { y: { min: 0, max: ymax, title: { display: true, text: "$ por unidad" } } }) });
  $("moMsg").innerHTML = `<p class="msg">Con costo medio decreciente, dos empresas producirían lo mismo a mayor costo (pagarían dos veces el costo fijo), así que el mercado tiende a una sola. Sin regulación, el monopolio restringe la cantidad. Cobrar el costo marginal es eficiente pero deja a la empresa con pérdida igual al costo fijo, y cubrirla con impuestos cuesta más que un peso por peso (λ). Cobrar el costo medio evita el subsidio con una pérdida menor. La tarifa en dos partes, con un cargo fijo y un precio por unidad igual al costo marginal, alcanza el óptimo si nadie deja de consumir por el cargo fijo. Es el dilema de las tarifas de luz, gas y agua.</p>`;
}
on("#mod-mon input", moRun);

/* ---------- Incidencia ---------- */
function icRun() {
  const gen = $("icM").value === "gen"; $("icPar").hidden = gen; $("icGen").hidden = !gen;
  if (!gen) {
    outs([["icD", 2], ["icS", 2], ["icT", 0]]);
    const q = { eD: val("icD"), eS: val("icS"), t: val("icT") }, r = E.incidencia(q), leg = $("icL").value;
    if (r.err) return rechazo("icTiles", "icMsg", ["icChart"], r.err);
    $("icEq").innerHTML = "Parte del comprador = ε<sub>S</sub>/(ε<sub>S</sub> + ε<sub>D</sub>) &nbsp;·&nbsp; parte del vendedor = ε<sub>D</sub>/(ε<sub>S</sub> + ε<sub>D</sub>)";
    $("icTiles").innerHTML = [tile("Paga el comprador", nf(r.shC, 1) + "%", "El precio que paga sube de $100 a $" + nf(r.Pc, 2), true), tile("Paga el vendedor", nf(r.shV, 1) + "%", "El precio que recibe baja a $" + nf(r.Pv, 2)), tile("Recaudación", "$" + nf(r.rec, 0), "Cantidad de 100 a " + nf(r.Q, 1)), tile("Pérdida irrecuperable", "$" + nf(r.dwl, 1), "Igual sea quien sea el que lo paga legalmente")].join("");
    const Qs = grid(0, 160, 40), D = Q => (r.A - Q) / r.al, S = Q => (Q - r.B) / r.ga;
    const curvas = [ds("Demanda", r.al > 0 ? Qs.map(Q => ({ x: Q, y: D(Q) })) : [{ x: 100, y: 0 }, { x: 100, y: 200 }], 0, { showLine: true, pointRadius: 0 }), ds("Oferta", r.ga > 0 ? Qs.map(Q => ({ x: Q, y: S(Q) })) : [{ x: 100, y: 0 }, { x: 100, y: 200 }], 1, { showLine: true, pointRadius: 0 })];
    if (leg === "v") curvas.push(ds("Oferta con el impuesto", r.ga > 0 ? Qs.map(Q => ({ x: Q, y: S(Q) + q.t })) : [{ x: 100, y: 0 }, { x: 100, y: 200 }], 1, { showLine: true, pointRadius: 0, borderDash: [5, 4] }));
    else curvas.push(ds("Demanda neta del impuesto", r.al > 0 ? Qs.map(Q => ({ x: Q, y: D(Q) - q.t })) : [{ x: 100, y: 0 }, { x: 100, y: 200 }], 0, { showLine: true, pointRadius: 0, borderDash: [5, 4] }));
    chart("icChart", { type: "scatter", data: { datasets: [...curvas, ds("Precio que paga el comprador", [{ x: r.Q, y: r.Pc }], 4, { pointRadius: 7 }), ds("Precio que recibe el vendedor", [{ x: r.Q, y: r.Pv }], 3, { pointRadius: 7, pointStyle: "triangle" })] }, options: XY("Cantidad", "Precio ($)", { y: { min: 50, max: 150, title: { display: true, text: "Precio ($)" } } }) });
    $("icMsg").innerHTML = `<p class="msg">Quién paga un impuesto no depende de quién lo deposita sino de las elasticidades: carga más el lado del mercado que menos puede reaccionar. Cambiá quién lo paga legalmente y los precios finales quedan iguales. Por eso un impuesto a los combustibles, con demanda poco elástica, lo terminan pagando sobre todo los consumidores, y un impuesto a un bien con oferta rígida, como la tierra, lo paga el propietario.</p>`;
    return;
  }
  outs([["hgT", 0], ["hgX", 2], ["hgY", 2], ["hgE", 2], ["hgAX", 2], ["hgAY", 2]]);
  const q = { sX: val("hgX"), sY: val("hgY"), eps: val("hgE"), aX: val("hgAX"), aY: val("hgAY"), b: 0.5, K: 100, L: 100, tau: val("hgT") / 100 }, r = E.harberger(q);
  if (r.err) return rechazo("icTiles", "icMsg", ["icChart"], r.err);
  $("icEq").innerHTML = "Dos sectores con capital y trabajo móviles entre ellos e impuesto al capital del sector X; se resuelve el equilibrio general con el salario como numerario";
  const z0 = r.s0, z1 = r.s1;
  $("icTiles").innerHTML = [tile("Parte de la carga sobre el capital", r.shK != null ? nf(r.shK, 1) + "%" : "–", "Sobre el trabajo: " + (r.shL != null ? nf(r.shL, 1) + "%" : "–"), true), tile("Renta del capital relativa al salario", sg(r.dRW, 1) + "%", "El capital de todos los sectores pierde, no solo el gravado"), tile("Capital en el sector gravado", sg(r.dKX, 1) + "%", "Producción de X " + sg(r.dQX, 1) + "%"), tile("Exceso de carga", nf(r.eb, 2), "Pérdida total menos recaudación (" + nf(z1.revR, 2) + "), en términos reales")].join("");
  chart("icChart", { type: "bar", data: { labels: ["Ingreso real del trabajo", "Ingreso real del capital", "Recaudación", "Exceso de carga"], datasets: [ds("Cambio respecto de la situación sin impuesto", [z1.wL - z0.wL, z1.rK - z0.rK, z1.revR, -r.eb], 0)] }, options: { plugins: { legend: { display: false } }, scales: { y: { title: { display: true, text: "Unidades de consumo" } } } } });
  $("icMsg").innerHTML = `<p class="msg">Harberger (1962) mostró que un impuesto al capital de un solo sector se traslada a todo el capital de la economía: el capital sale del sector gravado, baja su rendimiento en el otro y todos los dueños del capital pierden. El trabajo puede ganar o perder según qué sector usa capital en forma más intensiva y cuánto se pueden sustituir los factores y los bienes. Con todas las elasticidades iguales a 1, el capital carga con casi todo el impuesto. Es la base para discutir quién paga el impuesto a las sociedades.</p>`;
}
on("#mod-inc input, #mod-inc select", icRun);

/* ---------- Exceso de carga ---------- */
function xcRun() {
  outs([["xcD", 2], ["xcS", 2], ["xcT", 0]]);
  const r = E.excesoCarga({ eD: val("xcD"), eS: val("xcS") });
  if (r.err) return rechazo("xcTiles", "xcMsg", ["xcC1", "xcC2"], r.err);
  const t = val("xcT") / 100, z = r.at(t), ts = grid(0, Math.min(1, r.tMax * 0.999), 100);
  $("xcTiles").innerHTML = [tile("Recaudación", nf(z.R, 2), "Sobre un mercado inicial de 100", true), tile("Pérdida irrecuperable", nf(z.D, 2), nf(z.R > 0 ? z.D / z.R * 100 : 0, 1) + "% de lo recaudado"), tile("Costo marginal de recaudar un peso más", z.R > 0 && isFinite(z.meb) && z.meb >= 0 ? nf(z.meb * 100, 1) + " centavos" : "Más allá del máximo de recaudación", "De pérdida adicional por peso adicional"), tile("Alícuota que maximiza la recaudación", r.tLaffer <= 1 ? nf(r.tLaffer * 100, 0) + "%" : "Más de 100%", "Duplicar la alícuota cuadruplica la pérdida")].join("");
  chart("xcC1", { type: "line", data: { labels: ts.map(x => nf(x * 100, 0)), datasets: [ds("Recaudación", ts.map(x => r.at(x).R), 0, { tension: 0, pointRadius: 0 }), ds("Pérdida irrecuperable", ts.map(x => r.at(x).D), 1, { tension: 0, pointRadius: 0 })] }, options: { scales: { x: { title: { display: true, text: "Alícuota (%)" }, ticks: { maxTicksLimit: 11 } }, y: { title: { display: true, text: "Unidades monetarias" } } } } });
  const tm = ts.filter(x => x < r.tLaffer * 0.97);
  chart("xcC2", { type: "line", data: { labels: tm.map(x => nf(x * 100, 0)), datasets: [ds("Pérdida adicional por peso adicional recaudado", tm.map(x => r.at(x).meb), 2, { tension: 0, pointRadius: 0 })] }, options: { plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: "Alícuota (%)" }, ticks: { maxTicksLimit: 11 } }, y: { min: 0, suggestedMax: 2, title: { display: true, text: "Pesos de pérdida por peso" } } } } });
  $("xcMsg").innerHTML = `<p class="msg">La pérdida irrecuperable crece con el cuadrado de la alícuota y con las elasticidades: muchos impuestos chicos sobre bases amplias distorsionan menos que pocos impuestos altos sobre bases angostas. El costo marginal de recaudar sube rápido a medida que la alícuota se acerca al máximo de la curva de Laffer, y eso es lo que hay que comparar con el beneficio del gasto que se financia.</p>`;
}
on("#mod-exc input", xcRun);

/* ---------- Ramsey ---------- */
function rmRun() {
  outs([["rmE1", 2], ["rmE2", 2], ["rmE3", 2], ["rmR", 0]]);
  const eps = [val("rmE1"), val("rmE2"), val("rmE3")], r = E.ramseyTax({ eps, A: [100, 100, 100], R: 3 * val("rmR") });
  if (r.err) return rechazo("rmTiles", "rmMsg", ["rmC1", "rmC2"], r.err);
  const L = ["Alimentos", "Indumentaria", "Esparcimiento"];
  $("rmTiles").innerHTML = [tile("Alícuotas de Ramsey", r.tR.map((t, i) => L[i] + " " + nf(t * 100, 1) + "%").join(" · "), "Más alta donde la demanda es menos elástica", true), tile("Alícuota uniforme equivalente", r.tU != null ? nf(r.tU * 100, 1) + "%" : "–", "Recauda lo mismo"), tile("Pérdida con Ramsey", nf(r.dwlR, 2), r.dwlU != null ? "Con alícuota uniforme: " + nf(r.dwlU, 2) + " (" + sg((r.dwlU / r.dwlR - 1) * 100, 0) + "%)" : ""), tile("Pérdida marginal por peso", nf(r.marg[0] * 100, 2) + " centavos", "Igual en los tres bienes, que es la condición de óptimo")].join("");
  chart("rmC1", { type: "bar", data: { labels: L, datasets: [ds("Ramsey", r.tR.map(t => t * 100), 0), ds("Uniforme", r.tU != null ? [0, 1, 2].map(() => r.tU * 100) : [], 1)] }, options: { scales: { y: { title: { display: true, text: "Alícuota (%)" } } } } });
  chart("rmC2", { type: "bar", data: { labels: L, datasets: [ds("Ramsey", r.gR.map(g => g.dwl), 0), ds("Uniforme", r.gU ? r.gU.map(g => g.dwl) : [], 1)] }, options: { scales: { y: { title: { display: true, text: "Pérdida irrecuperable" } } } } });
  $("rmMsg").innerHTML = `<p class="msg">Para recaudar con la menor pérdida de eficiencia hay que gravar más los bienes cuya demanda reacciona menos, porque ahí el impuesto distorsiona poco las decisiones (Ramsey, 1927). El problema es de equidad: los bienes de demanda inelástica suelen ser necesidades, como los alimentos, que pesan más en el gasto de los hogares pobres. Diamond y Mirrlees (1971) agregan las ponderaciones distributivas, y por eso en la práctica se combinan alícuotas reducidas para la canasta básica con transferencias focalizadas.</p>`;
}
on("#mod-rms input", rmRun);

/* ---------- Oates ---------- */
function otRun() {
  outs([["oaT1", 2], ["oaT2", 2], ["oaS2", 2], ["oaE2", 2]]);
  const q = { t1: val("oaT1"), t2: val("oaT2"), c: 1, s: val("oaS2"), e: val("oaE2") }, r = E.oates(q);
  if (r.err) return rechazo("otTiles", "otMsg", ["otC1", "otC2"], r.err);
  $("otTiles").innerHTML = [tile("Conviene", r.gana === "descentralización" ? "Descentralizar" : "Centralizar", "Diferencia de bienestar " + sg(r.dif, 3), true), tile("Provisión descentralizada", nf(r.dec[0], 2) + " y " + nf(r.dec[1], 2), "Cada provincia provee lo que prefiere"), tile("Provisión central uniforme", nf(r.Gc, 2) + " en las dos", "Internaliza el derrame y aprovecha la escala"), tile("Distancia al óptimo", "Descentralizado " + nf(r.Wo - r.Wd, 3) + " · Central " + nf(r.Wo - r.Wc, 3), "Óptimo diferenciado con derrame internalizado")].join("");
  chart("otC1", { type: "bar", data: { labels: ["Provincia 1", "Provincia 2"], datasets: [ds("Descentralizado", r.dec, 0), ds("Central uniforme", [r.Gc, r.Gc], 1), ds("Óptimo", r.opt, 3)] }, options: { scales: { y: { title: { display: true, text: "Cantidad del bien público" } } } } });
  const tot = q.t1 + q.t2, xs = grid(0.1, 0.9, 40), ratio = x => (1 - x) / x;
  chart("otC2", { type: "line", data: { labels: xs.map(x => nf(ratio(x), 2)), datasets: [ds("Bienestar descentralizado menos central", xs.map(x => E.oates({ ...q, t1: tot * x, t2: tot * (1 - x) }).dif), 0, { tension: 0, pointRadius: 0 }), ds("Cero", xs.map(() => 0), 5, { borderDash: [5, 4], pointRadius: 0 })] }, options: { scales: { x: { title: { display: true, text: "Preferencia de la provincia 2 sobre la de la 1" }, ticks: { maxTicksLimit: 9 } }, y: { title: { display: true, text: "Diferencia de bienestar" } } } } });
  $("otMsg").innerHTML = `<p class="msg">Sin derrames ni economías de escala, que cada gobierno local provea lo que prefieren sus habitantes es al menos tan bueno como una provisión uniforme, y mejor cuanto más distintas son las preferencias (Oates, 1972). Los derrames a otras jurisdicciones y las economías de escala juegan a favor de centralizar. El modelo no incluye la movilidad de las personas entre jurisdicciones (Tiebout, 1956) ni los problemas de financiamiento: en la Argentina, las provincias gastan mucho más de lo que recaudan y dependen de la coparticipación, lo que debilita el vínculo entre lo que se paga y lo que se recibe.</p>`;
}
on("#mod-oat input", otRun);

/* ---------- Restricción intertemporal ---------- */
const ibDatos = () => { const D = E.DEUDA, rp = SR.S.rprimp; let k = rp ? rp.v.length - 1 : -1; while (k >= 0 && rp.v[k] == null) k--; return { d: D && D.pct, s: k >= 0 ? rp.v[k] : null, ts: k >= 0 ? E.labQ(SR.idx[k]) : null, td: D ? E.lab(D.t) : null }; };
$("ibDat").addEventListener("click", () => { const z = ibDatos(); if (z.d != null) $("ibD").value = Math.round(z.d); if (z.s != null) $("ibS").value = Math.round(z.s * 10) / 10; ibRun(); });
function ibRun() {
  outs([["ibD", 0], ["ibR", 2], ["ibG", 2], ["ibS", 1], ["ibN", 0]]);
  const z = ibDatos(); $("ibNote").textContent = z.d != null ? `Últimos datos: deuda bruta de la Administración Central cerca de ${nf(z.d, 0)}% del PIB (${z.td}) y superávit primario de ${nf(z.s, 2)}% del PIB en los 12 meses a ${z.ts}. Las tasas y el crecimiento los elegís vos.` : "";
  const q = { d0: val("ibD"), r: val("ibR"), g: val("ibG"), s: val("ibS"), H: 30, N: val("ibN") }, r = E.ibc(q);
  if (r.err) return rechazo("ibTiles", "ibMsg", ["ibChart"], r.err);
  const rg = q.r > q.g;
  $("ibTiles").innerHTML = [tile("Superávit primario que estabiliza la deuda", sg(r.sStar, 2) + "% del PIB", rg ? "Con r > g es también el mínimo para ser solvente" : "Con r < g la deuda se estabiliza incluso con déficit", true), tile("Brecha con el superávit actual", sg(q.s - r.sStar, 2) + " pp", r.solvente ? "Alcanza" : "No alcanza: la deuda crece sin límite"), tile("Deuda en 30 años con el superávit actual", nf(r.dH, 1) + "% del PIB", rg ? "Valor presente de los superávits: " + (isFinite(r.pv) ? nf(r.pv, 1) + "% del PIB" : "–") : r.lim != null ? "Converge a " + nf(r.lim, 1) + "% del PIB" : ""), tile("Si el ajuste tarda " + nf(q.N, 0) + " años", Number.isFinite(r.S) ? sg(r.S, 2) + "% del PIB" : "–", "Superávit necesario después, porque la deuda crece mientras tanto")].join("");
  const L = Array.from({ length: q.H + 1 }, (_, t) => t);
  chart("ibChart", { type: "line", data: { labels: L, datasets: [ds("Con el superávit actual", r.cur, 1, { tension: 0, pointRadius: 0 }), ds("Con el superávit que estabiliza", r.est, 0, { tension: 0, pointRadius: 0 }), ds("Con ajuste gradual en " + nf(q.N, 0) + " años", r.gradual, 3, { tension: 0, pointRadius: 0, borderDash: [5, 4] })] }, options: { scales: { x: { title: { display: true, text: "Años" } }, y: { title: { display: true, text: "Deuda, % del PIB" } } } } });
  $("ibMsg").innerHTML = `<p class="msg">El sector público es solvente si el valor presente de sus superávits primarios futuros alcanza para pagar la deuda actual. Si la tasa de interés real supera al crecimiento, cada año sin el superávit suficiente agranda la deuda y el ajuste necesario. Si el crecimiento supera a la tasa, la deuda en proporción del PIB baja sola, pero esa situación puede revertirse rápido, como pasó en la Argentina cuando se cortó el acceso al crédito. El modelo no incluye el señoreaje, la deuda en moneda extranjera (que sube con cada devaluación) ni la prima de riesgo que depende de la propia deuda; para escenarios con esos elementos está la vista de sostenibilidad de la deuda del Observatorio.</p>`;
}
on("#mod-ibc input", ibRun);

Object.assign(A.MODR, { samu: saRun, lind: liRun, pig: pgRun, coa: coRun, mon: moRun, inc: icRun, exc: xcRun, rms: rmRun, oat: otRun, ibc: ibRun });
if (A.route) A.route();
}
