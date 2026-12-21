/* Diagnósticos del MCO de series, datos propios y ecuación de Mincer. */
(function (C) {
  "use strict";

  C.avisosLineales = {
    vif: "Los valores 5 y 10 son referencias orientativas de colinealidad.",
    eph: "Diagnóstico de colinealidad del diseño de regresión EPH. La ponderación no incorpora el diseño complejo de la encuesta.",
    bg: "La prueba LM usa casos completos con rezagos de calendario. Su valor p supone homocedasticidad incluso si la regresión usa HC o HAC.",
    h0: "H₀. Ausencia de autocorrelación residual hasta el orden seleccionado.",
    inferencia: "La inferencia de los coeficientes usa la distribución t con los grados de libertad informados.",
    influencia: "Se usa la varianza residual clásica. Los umbrales de influencia son señales exploratorias."
  };

  C.identidadLineal = () => ({
    version_motor: "MAT-001",
    datos: window.ECO_MANIF?.id ?? null,
    release: window.ECO_ESTADO?.datos === window.ECO_MANIF?.id ? window.ECO_ESTADO?.release ?? null : null
  });

  C.limpiarDiagnosticosLineales = function (id) {
    const { $, CH } = window.APP;
    for (const suffix of ["Residuos", "Cook"]) {
      CH[id + suffix]?.destroy();
      delete CH[id + suffix];
    }
    $(id).replaceChildren();
    $(id).hidden = true;
  };

  C.mostrarDiagnosticosLineales = function (id, d, { eph = false, idLabel = "Período" } = {}) {
    const { $, nf, esc, chart, ds } = window.APP;
    const host = $(id), a = C.avisosLineales;
    const num = (v, places = 4) => v == null ? "—" :
      v !== 0 && Math.abs(v) < 10 ** -places ? v.toExponential(3) : nf(v, places);
    const note = message => '<p class="note">' + esc(message) + '</p>';
    const warn = message => '<p class="msg warn" role="status">' + esc(message) + '</p>';
    const table = (head, rows) => '<div class="scroll"><table class="stack"><thead><tr>' +
      head.map(t => '<th scope="col">' + esc(t) + '</th>').join("") +
      '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(t => '<td>' + esc(t) + '</td>').join("") +
        '</tr>').join("") + '</tbody></table></div>';

    let content = "";
    if (d.vif) {
      const v = d.vif;
      content += "<h3>" + (v.weighted ? "VIF ponderado" : "VIF") + "</h3>";
      content += v.err ? warn(v.err) : note("Muestra efectiva: " + nf(v.n, 0) + " observaciones. " + a.vif) +
        (v.rows.length ? table(["Regresor", "VIF", "Tolerancia", "Estado"],
          v.rows.map(r => [r.name, r.tolerance === 0 ? "∞" : num(r.vif), num(r.tolerance), r.status])) :
          note("La matriz contiene solo la constante."));
      if (eph) content += note(a.eph);
    }
    if (d.bg) {
      const bg = d.bg;
      content += "<h3>Breusch–Godfrey</h3>" + note(a.h0) +
        table(["Orden (" + (bg.step === 3 ? "trimestres" : "meses") + ")", "N principal", "N auxiliar", "LM", "gl", "Valor p"],
          [[num(bg.order, 0), num(bg.n, 0), num(bg.nAux, 0), num(bg.LM), num(bg.df, 0), num(bg.p, 5)]]) +
        (bg.err ? warn(bg.err) : "") + note(a.bg);
    }
    const inf = d.influence;
    if (inf) {
      content += "<h3>Influencia de las observaciones</h3>";
      if (inf.err) content += warn(inf.err);
      if (inf.rows) {
        const exceptional = inf.rows.filter(r => r.status === "Leverage unitario").length;
        if (exceptional) content += warn(exceptional + " observación(es) con leverage unitario. Sus residuos studentizados y distancias de Cook quedan indefinidos.");
        content += note(a.influencia + " Leverage > " + num(inf.limits.leverage) +
          ", |residuo studentizado| > 2 y Cook > " + num(inf.limits.cook) + ".");
        content += '<div class="two"><div><h4>Residuos frente a ajustados</h4><div class="cv sm"><canvas id="' + id + 'Residuos" role="img" aria-label="Dispersión de residuos frente a ajustados"></canvas></div></div>' +
          '<div><h4>Distancia de Cook</h4><div class="cv sm"><canvas id="' + id + 'Cook" role="img" aria-label="Distancia de Cook por observación"></canvas></div></div></div>' +
          '<label>Orden de observaciones<select data-influence-sort data-efimero><option value="cook">Mayor distancia de Cook</option><option value="leverage">Mayor leverage</option><option value="studentized">Mayor residuo studentizado absoluto</option><option value="original">Orden original</option></select></label>' +
          '<div data-influence-rows></div><div class="rev18-actions"><button type="button" class="btn alt" data-prev>Anterior</button> ' +
          '<button type="button" class="btn alt" data-next>Siguiente</button> <span class="note" role="status" data-count></span></div>';
      }
    }
    host.innerHTML = content;
    host.hidden = !content;
    if (!inf?.rows) return;

    const rows = inf.rows;
    const tooltip = (name, idAt) => ({
      legend: { display: false },
      tooltip: { callbacks: { title: items => String(idAt(items[0])), label: item => name + " · " + num(item.parsed.y) } }
    });
    chart(id + "Residuos", { type: "scatter",
      data: { datasets: [ds("Residuo", rows.map(r => ({ x: r.fitted, y: r.residual })), 0, { pointRadius: 3 })] },
      options: { interaction: { mode: "nearest", intersect: true }, plugins: tooltip("Residuo", item => rows[item.dataIndex].id),
        scales: { x: { title: { display: true, text: "Valor ajustado" } }, y: { title: { display: true, text: "Residuo" } } } }
    });
    chart(id + "Cook", { type: "line", data: { labels: rows.map(r => r.id), datasets: [
      ds("Distancia de Cook", rows.map(r => r.cook), 1, { pointRadius: 2, spanGaps: false, tension: 0 })
    ] }, options: { plugins: tooltip("Cook", item => rows[item.dataIndex].id),
      scales: { x: { ticks: { maxTicksLimit: 7 }, title: { display: true, text: idLabel } }, y: { beginAtZero: true } } } });

    const sort = host.querySelector("[data-influence-sort]"), previous = host.querySelector("[data-prev]");
    const next = host.querySelector("[data-next]"), count = host.querySelector("[data-count]");
    const size = 20;
    let page = 0, sorted = rows;
    function show() {
      const from = page * size, end = Math.min(from + size, sorted.length);
      host.querySelector("[data-influence-rows]").innerHTML = table(
        [idLabel, "Observado", "Ajustado", "Residuo", "Leverage", "Residuo studentizado", "Cook", "Estado"],
        sorted.slice(from, end).map(r => [r.id, num(r.observed), num(r.fitted), num(r.residual), num(r.leverage),
          num(r.studentized), num(r.cook), r.status || (r.leverage > inf.limits.leverage ||
            Math.abs(r.studentized) > inf.limits.studentized || r.cook > inf.limits.cook ? "Señal exploratoria" : "—")]));
      count.textContent = (from + 1) + "–" + end + " de " + sorted.length;
      previous.disabled = page === 0;
      next.disabled = end === sorted.length;
    }
    function reorder() {
      const key = sort.value;
      const score = r => r[key] == null ? -Infinity : Math.abs(r[key]);
      sorted = key === "original" ? rows : rows.slice().sort((a, b) => score(b) - score(a));
      page = 0;
      show();
    }
    sort.onchange = reorder;
    previous.onclick = () => { page--; show(); };
    next.onclick = () => { page++; show(); };
    reorder();
  };
})(window.ECO);
