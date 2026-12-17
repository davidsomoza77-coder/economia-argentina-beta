/* Informes de coyuntura y personalizados (revisión 11, punto 112).
   Revisión 12: ReportSpec v2 (ecoarg-informe-v2, esquema en motor/esquemas.json) con ventana temporal, AnalysisSpec exacto por
   indicador, vigencia de modelos, escalas, linaje y plantilla editorial → un modelo del informe armado con el motor compartido
   (insumoModelo y aplicarEspec) → vista, PDF y Excel con las mismas cifras. El renderizador no
   recalcula estadísticas: solo dibuja el modelo. Los textos salen de reglas escritas (sin modelos de lenguaje) y cada número
   lleva su fecha, su estado (observado, parcial, estimado o imputado) y su fuente. Los datos propios (CSV importados) no entran
   salvo que la especificación lo pida explícitamente. Todo es JavaScript puro: corre igual en la página y en las pruebas. */
(function (C) {
  "use strict";
  const ANCHOS = { r: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,333,556,333,222,556,333,1000,556,556,333,1000,667,333,1000,333,611,333,333,222,222,333,333,350,556,1000,333,1000,500,333,944,333,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500], b: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,333,556,333,278,556,500,1000,556,556,333,1000,667,333,1000,333,611,333,333,278,278,500,500,350,556,1000,333,1000,556,333,944,333,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556] };
  const VERSION = "ecoarg-informe-v2", VERSION_V1 = "ecoarg-informe-v1", MOTOR = "2.0.0", PLANTILLA = "ecoarg-plantilla-2";
  C.INFORME_VERSION = VERSION; C.INFORME_MOTOR = MOTOR; C.INFORME_PLANTILLA = PLANTILLA;
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const fin = v => typeof v === "number" && Number.isFinite(v);
  const mi = s => { const [y, m] = s.split("-").map(Number); return y * 12 + m - 1; };
  const iso = t => Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0");
  const lab = (t, f) => f === "T" ? (Math.floor((t % 12) / 3) + 1) + "T" + Math.floor(t / 12) : MESES[t % 12] + "-" + Math.floor(t / 12);
  const labLargo = (t, f) => f === "T" ? (Math.floor((t % 12) / 3) + 1) + "° trimestre de " + Math.floor(t / 12) : MESES_L[t % 12] + " de " + Math.floor(t / 12);
  C.periodoInforme = lab;

  /* ---------- formato de números (coma decimal, punto de miles) ---------- */
  function nfmt(v, d) {
    if (!fin(v)) return "–";
    const s = Math.abs(v).toFixed(d), [e, f] = s.split(".");
    const m = e.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (v < 0 && Number(s) !== 0 ? "-" : "") + m + (f ? "," + f : "");
  }
  const esPct = u => /%|pp|puntos/.test(u || "");
  const decimales = (u, v) => /coeficiente/i.test(u||"") ? 4 : esPct(u) ? (Math.abs(v) < 10 ? 2 : 1) : /índice|indice|=100|=1\b|logaritmo/.test(u || "") ? (/logaritmo/.test(u || "") ? 3 : 1) : Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 10 ? 1 : 2;
  C.fmtInforme = (v, u) => nfmt(v, decimales(u, v));

  /* ---------- especificaciones (ReportSpec v2) ----------
     Cada indicador es un AnalysisSpec: serie o fórmula, transformación exacta del motor compartido (C.transformar y
     C.aplicarEspec), base del índice y frecuencia. La variación en puntos porcentuales es una medida distinta (dif, difa). */
  C.TRANSF_INFORME = { niv: "nivel", vp: "variación % contra el período anterior", vi: "variación % interanual", dif: "diferencia contra el período anterior",
                       difa: "diferencia interanual", log: "logaritmo", b100: "índice, base = 100" };
  const I = (serie, transformacion, extra) => Object.assign({ serie, transformacion: transformacion || "niv" }, extra || {});
  const D_ = { destacado: true };
  C.ESPEC_COYUNTURA = {
    version: VERSION, tipo: "coyuntura", titulo: "Informe de coyuntura económica", notas: null, periodo: { desde: null, hasta: null, meses: 36 }, frecuencia: null, incluir_datos_propios: false,
    secciones: [
      { id: "precios", titulo: "Precios", indicadores: [I("infm", "niv", D_), I("infa", "niv", D_), I("infnuc"), I("infreg"), I("infest"), I("rem12"), I("ipib", "vi")],
        graficos: [{ titulo: "Inflación mensual e interanual", indicadores: [I("infm"), I("infa")] }, { titulo: "Inflación mensual por categoría", indicadores: [I("infnuc"), I("infreg"), I("infest")] }] },
      { id: "actividad", titulo: "Actividad", indicadores: [I("emae"), I("emaem"), I("emaea", "niv", D_), I("ipia"), I("isaca"), I("pibra")],
        graficos: [{ titulo: "Actividad económica (EMAE desestacionalizado)", indicadores: [I("emae")] }, { titulo: "Industria y construcción, variación interanual", indicadores: [I("ipia"), I("isaca")] }] },
      { id: "empleo", titulo: "Empleo e ingresos", indicadores: [I("desoc", "niv", D_), I("sipa"), I("sipaa"), I("salr"), I("salra"), I("smvmr")],
        graficos: [{ titulo: "Salario real registrado", indicadores: [I("salr")] }, { titulo: "Desocupación (EPH, trimestral)", indicadores: [I("desoc")] }] },
      { id: "dinero", titulo: "Dinero y tasas", indicadores: [I("badlar", "niv", D_), I("pf30"), I("trealx"), I("m2pr"), I("prestr"), I("res", "niv", D_)],
        graficos: [{ titulo: "Tasas de interés", indicadores: [I("badlar"), I("pf30")] }, { titulo: "Reservas internacionales", indicadores: [I("res")] }] },
      { id: "externo", titulo: "Sector externo y tipo de cambio", indicadores: [I("expo"), I("impo"), I("saldo", "niv", D_), I("tc", "niv", D_), I("ccl"), I("brccl"), I("itcrm")],
        graficos: [{ titulo: "Exportaciones e importaciones", indicadores: [I("expo"), I("impo")] }, { titulo: "Tipo de cambio oficial y contado con liquidación", indicadores: [I("tc"), I("ccl")] }] },
      { id: "fiscal", titulo: "Sector público", indicadores: [I("rprimp", "niv", D_), I("rfinp"), I("recra"), I("ivar"), I("ganr")],
        graficos: [{ titulo: "Resultado primario y financiero, 12 meses", indicadores: [I("rprimp"), I("rfinp")] }] }],
    modelos: [{ tipo: "arima", id: "infm" }, { tipo: "arima", id: "emae" }]
  };

  /* Una especificación v1 (medida nivel, vm o via) se convierte a v2 sin cambiar su significado: en v1 la variación de una tasa
     se informaba en puntos porcentuales, así que pasa a dif o difa; en una serie en niveles pasa a vp o vi. Queda el aviso. */
  C.migrarInforme = function (sp, SR) {
    if (!sp || sp.version !== VERSION_V1) return { sp, avisos: [] };
    const avisos = [], conv = x => {
      const o = Object.assign({}, x), m = o.medida || "nivel"; delete o.medida;
      const u = ((SR && SR.S[o.serie]) || {}).u, pct = esPct(u);
      o.transformacion = m === "vm" ? (pct ? "dif" : "vp") : m === "via" ? (pct ? "difa" : "vi") : "niv";
      if (m !== "nivel") avisos.push((o.nombre || o.serie || o.formula) + ": la medida «" + m + "» de la versión 1 pasa a «" + o.transformacion + "»");
      return o;
    };
    const n = JSON.parse(JSON.stringify(sp)); n.version = VERSION;
    for (const s of n.secciones || []) { s.indicadores = (s.indicadores || []).map(conv); for (const g of s.graficos || []) g.indicadores = g.indicadores.map(conv); }
    return { sp: n, avisos };
  };
  C.validarEspecInforme = function (sp) {
    const E = window.ECO_ESQUEMAS;
    if (!sp || typeof sp !== "object") return ["especificación: no es un objeto"];
    if (sp.version !== VERSION) return ["version: se espera " + VERSION + (sp.version === VERSION_V1 ? " (una especificación v1 se convierte con migrarInforme)" : "")];
    const err = C.validarEsquema(sp, E.defs.informe);
    for (const s of sp.secciones || []) for (const x of (s.indicadores || []).concat(...(s.graficos || []).map(g => g.indicadores || []))) {
      if (!!x.serie === !!x.formula) err.push(`secciones.${s.id}: cada indicador lleva una serie o una fórmula, no las dos`);
      if (x.base && x.transformacion !== "b100") err.push(`secciones.${s.id}: la base solo corresponde a la transformación b100`);
    }
    const p = sp.periodo || {};
    if (p.desde && p.hasta && mi(p.desde) > mi(p.hasta)) err.push("periodo: las fechas están invertidas (desde " + p.desde + " es posterior a hasta " + p.hasta + ")");
    return Array.from(new Set(err));
  };

  /* ---------- linaje (revisión 12, punto 125) ----------
     Dependencias directas de las series que calcula la plataforma (core.js). El resto son series de fuente. Con el grafo se
     arman las fuentes completas de cada cifra y se propagan los estados parcial, imputado y estimado desde los insumos. */
  C.LINAJE = {
    infm: ["ipc"], infa: ["ipc"], dep: ["tc"], tcr: ["tc", "ipc"], emaea: ["emae"], emaem: ["emae"], salr: ["sal", "ipc"], salra: ["sal", "ipc"], treal: ["badlar", "ipc"],
    resd: ["res"], basea: ["base"], basera: ["base", "ipc"], recra: ["recaud", "ipc"], salnrr: ["salnr", "ipc"], salnra: ["salnr", "ipc"], salpra: ["salpr", "ipc"], salpua: ["salpu", "ipc"],
    brecha: ["salnr", "salpr"], ipia: ["ipi"], sipaa: ["sipa"], saldo: ["expo", "impo"], expoa: ["expo"], impoa: ["impo"], cclm: ["ccl"], mepm: ["mep"],
    brccl: ["ccl", "tc"], brmep: ["mep", "tc"], brblue: ["blue", "tc"], infnuc: ["ipcnuc"], infreg: ["ipcreg"], infest: ["ipcest"], infnuca: ["ipcnuc"], infrega: ["ipcreg"], infesta: ["ipcest"],
    pfreal: ["pf30", "rem12"], smvmr: ["smvm", "ipc"], smvmusd: ["smvm", "tc"], hminr: ["hmin", "ipc"], isaca: ["isac"], usinf: ["uscpi"], fedreal: ["fed", "uscpi"],
    bandsup: [], bandinf: [], bandpos: ["tc", "bandsup", "bandinf"], res: ["reservas"],
    pib: ["pibn", "ipc", "emae"], pibusd: ["pib", "tc"], pibpc: ["pibusd", "pob"], pibpcp: ["pib", "pob"], pibpcr: ["pibr", "pob"], pibra: ["pibr"],
    rprimp: ["rprim", "pib"], rfinp: ["rfin", "pib"], intp: ["rprim", "rfin", "pib"], ivap: ["iva", "pib"], ganp: ["gan", "pib"], dexp: ["dex", "pib"], aporp: ["apor", "pib"], recp: ["recaud", "pib"],
    rprim12: ["rprim", "ipc"], rfin12: ["rfin", "ipc"], int12: ["rprim", "rfin", "ipc"], ivar: ["iva", "ipc"], ganr: ["gan", "ipc"], dexr: ["dex", "ipc"], aporr: ["apor", "ipc"],
    m2pr: ["m2p", "ipc"], prestr: ["prestp", "ipc"], deppr: ["depp", "ipc"], circr: ["circ", "ipc"], m2pi: ["m2p", "ipc"], presti: ["prestp", "ipc"], deppi: ["depp", "ipc"],
    depuusd: ["depucc", "depuca", "depupf", "depuot"], prdep: ["prestp", "depp"], reme: ["remm1"], remerr: ["infm", "remm1"], rem12err: ["rem12", "infa"], trealx: ["badlar", "rem12"]
  };
  // Notas de cálculo que forman parte del linaje (cuando una dependencia solo entra en algunos períodos)
  const NOTA_LINAJE = { pib: "el IPC y el EMAE solo entran en los trimestres que todavía no publicó el INDEC (PIB estimado)", bandsup: "regla oficial del BCRA", bandinf: "regla oficial del BCRA" };
  // dependencias directas de una fórmula: con el intérprete compartido; si alguna serie no existe, por sus identificadores
  function depsFormula(expr, ctx) {
    try { return Array.from(new Set(C.formula.deps(C.formula.parse(expr, ctx.SR.S)))); }
    catch (e) { const FN = C.formula.FN || {}; return Array.from(new Set((String(expr).match(/[A-Za-z_][A-Za-z0-9_]*/g) || []).filter(x => !(x in FN) && !/^(e|pi)$/i.test(x)))); }
  }
  function directas(k, ctx) {
    if (C.LINAJE[k]) return C.LINAJE[k];
    const S = ctx.SR.S[k];
    if (S && S.dep && S.dep !== k) return [S.dep];
    return null;  // serie de fuente
  }
  function hojaFuente(k, ctx) {
    const D = ctx.DATA || {}, cat = ((ctx.CAT || {}).series || {})[k] || {}, S = ctx.SR.S[k] || {}, d = D[k] || {}, src = (S.src && (!S.deriv || S.ephAgregado)) ? S.src : d;
    const fuente = cat.fuente_texto || src.fuente || cat.fuente || d.fuente || "";
    return { clave: k, nombre: src.nombre || S.n || cat.nombre || k, fuente, id: S.ephAgregado ? (src.id + "; SHA-256 eph_series.js " + (ctx.MANIF?.archivos?.["eph_series.js"] || "no disponible") + "; " + S.nota) : src.id || d.id || null, licencia: cat.licencia || "", propia: !!(S.propia || S.csv || /^csv[:_]/.test(k)) };
  }
  /* Árbol de un indicador (serie o fórmula): nodos con dependencias directas, hojas de fuente y detección de ciclos. */
  C.linajeIndicador = function (ind, ctx) {
    const nodos = {}, hojas = new Map(), ruta = [];
    let ciclo = null;
    const visitar = k => {
      if (ruta.includes(k)) { ciclo = ruta.slice(ruta.indexOf(k)).concat(k); return; }
      if (nodos[k]) return;
      ruta.push(k);
      const S = ctx.SR.S[k];
      let dd = directas(k, ctx);
      if (S && S.fx && S.expr) dd = depsFormula(S.expr, ctx);
      if (dd && dd.length) {
        nodos[k] = { clave: k, nombre: (S && S.n) || k, tipo: S && S.fx ? "fórmula propia" : "cálculo de la plataforma", dependencias: dd.slice(), nota: NOTA_LINAJE[k] || null };
        dd.forEach(visitar);
      } else if (dd && !dd.length) {
        nodos[k] = { clave: k, nombre: (S && S.n) || k, tipo: "regla", dependencias: [], nota: NOTA_LINAJE[k] || null }; hojas.set(k, Object.assign(hojaFuente(k, ctx), { regla: NOTA_LINAJE[k] || "regla documentada" }));
      } else {
        const h = hojaFuente(k, ctx);
        if (!h.fuente && !(S || (ctx.DATA || {})[k])) h.falta = true;
        nodos[k] = { clave: k, nombre: h.nombre, tipo: S?.ephAgregado ? "cálculo de la plataforma" : "serie de fuente", dependencias: [], ...(S?.ephAgregado?{nota:S.nota}:{}) }; hojas.set(k, h);
      }
      ruta.pop();
    };
    let raiz;
    if (ind.formula) {
      raiz = "fx:" + ind.formula;
      let dd = [];
      dd = depsFormula(ind.formula, ctx);
      nodos[raiz] = { clave: raiz, nombre: ind.nombre || ind.formula, tipo: "fórmula del informe", dependencias: dd, formula: ind.formula };
      ruta.push(raiz); dd.forEach(visitar); ruta.pop();
    } else { raiz = ind.serie; visitar(raiz); }
    const lista = Array.from(hojas.values());
    return { raiz, nodos, fuentes: lista, ciclo, sin_fuente: lista.filter(h => h.falta).map(h => h.clave), privadas: lista.filter(h => h.propia).map(h => h.clave).concat(Object.keys(nodos).filter(k => { const S = ctx.SR.S[k]; return S && (S.propia || S.csv); })) };
  };
  const textoFuentes = L => L.fuentes.map(h => h.regla ? h.nombre + " (" + h.regla + ")" : h.nombre + (h.fuente ? ": " + h.fuente : "") + (h.id ? " (" + h.id + ")" : "")).join("; ");

  /* ---------- origen y calidad de cada dato (revisión 12, punto 125; revisión 13, punto 128) ----------
     El origen dice cómo se obtuvo el número (observado en la fuente o calculado por la plataforma). La calidad dice en qué
     condición están sus insumos (estimado, imputado, parcial) y se propaga por la ventana temporal de cada cálculo: una
     variación interanual depende de t y t−12, una suma móvil de sus 12 meses, el PIB anualizado de sus 4 trimestres. Si
     cualquier dato de la ventana es estimado, el resultado es estimado; las condiciones se suman, no se tapan entre sí. */
  const RANGO = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const V1 = t => [t, t - 1], V12 = t => [t, t - 12], R12 = t => RANGO(t - 11, t), PIB4 = t => [t, t - 3, t - 6, t - 9];
  C.VENTANA_LINAJE = {
    infm: V1, dep: V1, emaem: V1, cclm: V1, mepm: V1, resd: V1, infnuc: V1, infreg: V1, infest: V1,
    infa: V12, emaea: V12, salra: V12, salnra: V12, salpra: V12, salpua: V12, ipia: V12, sipaa: V12, expoa: V12, impoa: V12, basea: V12, basera: V12, recra: V12,
    isaca: V12, usinf: V12, infnuca: V12, infrega: V12, infesta: V12, m2pr: V12, prestr: V12, deppr: V12, circr: V12, ivar: V12, ganr: V12, dexr: V12, aporr: V12, pibra: V12,
    rprim12: R12, rfin12: R12, int12: R12, pib: PIB4, pibusd: PIB4, pibpc: PIB4, pibpcp: PIB4, pibpcr: PIB4,
    rprimp: R12, rfinp: R12, intp: R12, ivap: R12, ganp: R12, dexp: R12, aporp: R12, recp: R12, rem12err: t => [t, t + 12]
  };
  const ORDEN_CALIDAD = ["estimado", "imputado", "parcial"];
  function banderasHoja(k, m, ctx) {
    const M = ((ctx.META || {}).series || {})[k] || {}, out = new Set();
    if (M.parcial && M.parcial.periodo === iso(m)) out.add("parcial");
    if (M.imputados && M.imputados[iso(m)] != null) out.add("imputado");
    if ((k === "pibn" || k === "pibr") && ctx.PIB_EST) { const i = ctx.SR.idx.indexOf(m); if (i >= 0 && ctx.PIB_EST[i]) out.add("estimado"); }
    return out;
  }
  /* Calidad de la serie k en el mes m: sus propias marcas más las de cada dependencia en cada mes de su ventana. */
  function calidadNodo(L, k, m, ctx, memo, prof) {
    const key = k + "|" + m;
    if (memo.has(key)) return memo.get(key);
    const out = new Set(banderasHoja(k, m, ctx)), S = ctx.SR.S[k] || {};
    if (S.dep && S.dep !== k) banderasHoja(S.dep, m, ctx).forEach(x => out.add(x));
    const n = L.nodos[k];
    if (n && n.dependencias.length && prof < 12) {
      const ventana = (C.VENTANA_LINAJE[k] || (t => [t]))(m);
      for (const d of n.dependencias) for (const u of ventana) calidadNodo(L, d, u, ctx, memo, prof + 1).forEach(x => out.add(x));
    }
    memo.set(key, out);
    return out;
  }
  /* Calidad de un valor del informe en el mes t: ventana de la transformación (t y t−lag, la base del índice) y, si la serie
     se pasó a trimestral, los tres meses del trimestre. */
  function calidadEn(L, t, z, ctx) {
    const memo = new Map(), lag = z ? LAG(z.tr, z.f) : 0, meses = new Set([t]);
    if (lag) meses.add(t - lag);
    if (z && z.tr === "b100" && z.base != null) meses.add(z.base);
    const exp = Array.from(meses).flatMap(u => z && z.regla && z.f === "T" ? [u - 2, u - 1, u] : [u]);
    const out = new Set();
    for (const u of exp) calidadNodo(L, L.raiz, u, ctx, memo, 0).forEach(x => out.add(x));
    return ORDEN_CALIDAD.filter(x => out.has(x));
  }
  const origenDe = (L, z) => L.nodos[L.raiz] && L.nodos[L.raiz].tipo === "serie de fuente" && (!z || (z.tr === "niv" && !z.regla)) ? "observado" : "calculado";
  const unirCalidad = q => q.length === 1 ? q[0] : q.slice(0, -1).join(", ") + (/^h?i/.test(q[q.length - 1]) ? " e " : " y ") + q[q.length - 1];
  /* Rótulo único para tablas y frases: la calidad si hay alguna condición, si no el origen. */
  function estadoEn(L, t, f, ctx, z) {
    const q = calidadEn(L, t, z, ctx);
    return q.length ? unirCalidad(q) : origenDe(L, z);
  }
  C.calidadInforme = (ind, t, ctx) => { const L = C.linajeIndicador(ind, ctx); return calidadEn(L, t, null, ctx); };

  /* ---------- ventana del informe (revisión 12, punto 119) ---------- */
  function ventana(sp, ctx) {
    const idx = ctx.SR.idx, g0 = idx[0], g1 = idx[idx.length - 1], p = sp.periodo || {};
    const hasta = p.hasta ? mi(p.hasta) : g1;
    const desde = p.desde ? mi(p.desde) : hasta - (p.meses || 36) + 1;
    if (desde > hasta) throw new Error("período inválido: desde (" + iso(desde) + ") es posterior a hasta (" + iso(hasta) + ")");
    if (hasta < g0 || desde > g1) throw new Error("período vacío: " + iso(desde) + " a " + iso(hasta) + " queda fuera de los datos publicados (" + iso(g0) + " a " + iso(g1) + ")");
    return { desde: Math.max(desde, g0), hasta: Math.min(hasta, g1), pedido: { desde: iso(desde), hasta: iso(hasta) } };
  }

  /* ---------- datos de un indicador con el motor compartido (revisión 12, punto 123) ---------- */
  const SUF = { vp: f => f === "T" ? "variación trimestral" : "variación mensual", vi: () => "variación interanual", dif: f => f === "T" ? "diferencia trimestral" : "diferencia mensual",
                difa: () => "diferencia interanual", log: () => "logaritmo" };
  function unidadTr(u, tr, base, f) {
    if (tr === "vp" || tr === "vi") return "%";
    if (tr === "dif" || tr === "difa") return esPct(u) ? "pp" : (u || "");
    if (tr === "log") return "logaritmo de " + (u || "la serie");
    if (tr === "b100") return "índice " + (base != null ? lab(base, f) : "base") + "=100";
    return u || "";
  }
  const LAG = (tr, f) => tr === "vi" || tr === "difa" ? 12 : tr === "vp" || tr === "dif" ? (f === "T" ? 3 : 1) : 0;
  /* Serie de un indicador: valores transformados en la grilla mensual completa (las trimestrales en el mes de cierre), el nivel
     del que salen, la regla trimestral y la base. Usa C.insumoModelo (serie, fórmula y frecuencia) y C.aplicarEspec
     (transformación y base), las mismas funciones del comparador. */
  function serieIndicador(ind, ctx, sp, win, baseComun) {
    const tr = ind.transformacion || "niv", fq = ind.frecuencia || sp.frecuencia || null;
    const { id, s } = C.insumoModelo(ind.formula ? { formula: ind.formula, nombre: ind.nombre } : { serie: ind.serie }, ctx.SR, ctx.CAT);
    let base = s, regla = null;
    if (fq === "T" && s.f !== "T") { const q = C.insumoModelo(ind.formula ? { formula: ind.formula, nombre: ind.nombre, frecuencia: "T" } : { serie: ind.serie, frecuencia: "T" }, ctx.SR, ctx.CAT); base = q.s; regla = q.s.regla; }
    else if (fq === "M" && s.f === "T") throw new Error("una serie trimestral no se desagrega a mensual");
    if (fq === "T" && base.v.every(x => !fin(x))) throw new Error(regla && /no se pasa|sin regla/.test(regla) ? regla : "la serie no tiene una regla para pasar a trimestral");
    const SRx = { idx: ctx.SR.idx, S: Object.assign({}, ctx.SR.S, { __ind: { n: base.n, u: base.u, f: base.f, v: base.v } }) };
    const bExp = ind.base ? mi(ind.base) : baseComun != null ? baseComun : null;
    const z = C.aplicarEspec({ series: ["__ind"], transformacion: tr, frecuencia: base.f, desde: win.desde, hasta: win.hasta, base: bExp }, SRx, ctx.CAT);
    const nivel = base.v.map((x, i) => (base.f !== "T" || ctx.SR.idx[i] % 12 % 3 === 2) && fin(x) ? x : null);
    const V = z.V[0].map((x, i) => (base.f !== "T" || ctx.SR.idx[i] % 12 % 3 === 2) && fin(x) ? x : null);
    if (tr === "b100" && z.sinBase) throw new Error("no hay una observación válida para la base del índice dentro del período");
    const u = unidadTr(base.u, tr, z.base, base.f);
    const nombre = ind.nombre || (base.n + (tr === "niv" ? "" : tr === "b100" ? ", índice (" + lab(z.base, base.f) + "=100)" : ", " + SUF[tr](base.f)) + (u === "pp" ? " (puntos porcentuales)" : ""));
    return { id: ind.formula ? id : ind.serie, f: base.f, u, u_nivel: base.u, nombre, nombre_nivel: base.n, V, nivel, tr, base: z.base, regla: regla || s.regla || null, avisos: s.avisos || null };
  }
  const esPropiaInd = (ind, ctx, L) => L.privadas.length > 0 || (ind.serie && /^csv[:_]/.test(ind.serie));
  let nCol = 0;
  const idCol = (ind, tr, f, base) => (ind.serie || "fx:" + ind.formula) + "|" + tr + "|" + (f || "") + (base != null ? "|" + iso(base) : "");

  /* Fila de la tabla: último dato finito dentro de la ventana (no después de hasta) y sus comparaciones (períodos de apoyo). */
  function fila(ind, ctx, sp, win, baseComun) {
    const L = C.linajeIndicador(ind, ctx), clave = ind.serie || ind.formula, nombreBase = ind.nombre || ((ctx.SR.S[ind.serie] || {}).n) || clave;
    const analisis = { serie: ind.serie || null, formula: ind.formula || null, transformacion: ind.transformacion || "niv", base: ind.base || null, frecuencia: ind.frecuencia || sp.frecuencia || null };
    if (ind.serie && !ctx.SR.S[ind.serie]) return { clave, nombre: nombreBase, analisis, falta: true, motivo: "no existe la serie " + ind.serie + " en el release publicado" };
    if (L.ciclo) return { clave, nombre: nombreBase, analisis, falta: true, motivo: "la fórmula tiene una dependencia circular (" + L.ciclo.join(" → ") + ")" };
    if (esPropiaInd(ind, ctx, L) && !sp.incluir_datos_propios) return { clave, nombre: nombreBase, analisis, falta: true, motivo: "depende de datos propios (" + (L.privadas.join(", ") || clave) + "): no se incluyen sin autorización explícita" };
    if (L.sin_fuente.length) return { clave, nombre: nombreBase, analisis, falta: true, motivo: "no se encuentra la fuente de " + L.sin_fuente.join(", ") };
    let z;
    try { z = serieIndicador(ind, ctx, sp, win, baseComun); } catch (e) { return { clave, nombre: nombreBase, analisis, falta: true, motivo: e.message }; }
    const idx = ctx.SR.idx; let k = -1;
    for (let i = 0; i < idx.length; i++) if (idx[i] >= win.desde && idx[i] <= win.hasta && fin(z.V[i])) k = i;
    const col = idCol(ind, z.tr, z.f, z.tr === "b100" ? z.base : null);
    if (k < 0) return { clave, columna: col, nombre: z.nombre, unidad: z.u, f: z.f, analisis, falta: true, motivo: "sin dato dentro del período del informe (" + lab(win.desde, "M") + " a " + lab(win.hasta, "M") + ")", _z: z, _L: L };
    const p = LAG("vp", z.f), ka = k - p, ki = k - 12, t = idx[k];
    analisis.base = z.tr === "b100" ? iso(z.base) : null;
    return { clave, columna: col, analisis, nombre: z.nombre, unidad: z.u, f: z.f, periodo: iso(t), etiqueta: lab(t, z.f), valor: z.V[k],
             anterior: ka >= 0 && fin(z.V[ka]) ? z.V[ka] : null, periodo_anterior: ka >= 0 ? iso(idx[ka]) : null,
             hace_un_anio: ki >= 0 && fin(z.V[ki]) ? z.V[ki] : null, periodo_hace_un_anio: ki >= 0 ? iso(idx[ki]) : null,
             con_signo: !esPct(z.u) && z.tr === "niv" && z.V.some(x => fin(x) && x < 0),
             estado: estadoEn(L, t, z.f, ctx, z), origen: origenDe(L, z), calidad: calidadEn(L, t, z, ctx), estado_anterior: ka >= 0 ? estadoEn(L, idx[ka], z.f, ctx, z) : null,
             fuente: (ind.formula ? "Fórmula del informe: " + ind.formula + ". " : L.nodos[L.raiz].tipo === "serie de fuente" ? "" : "Cálculo de la plataforma sobre: ") + textoFuentes(L),
             linaje: { nodos: Object.values(L.nodos).map(n => ({ clave: n.clave, nombre: n.nombre, tipo: n.tipo, dependencias: n.dependencias, nota: n.nota || null })), fuentes: L.fuentes },
             regla_trimestral: z.regla, avisos: z.avisos, destacado: !!ind.destacado, _z: z, _L: L, _k: k };
  }

  /* Reglas de redacción: transparentes, documentadas en la metodología del informe. */
  C.REGLAS_TEXTO = ["Para tasas y variaciones (unidades en % o puntos): se informa el último valor y la diferencia en puntos porcentuales con el período anterior; sube o baja si la diferencia supera 0,05 puntos, si no se mantiene.",
    "Para niveles: se informa el último valor y su variación porcentual frente al período anterior y frente al mismo período del año anterior; sin cambios si la variación es menor que 0,05%.",
    "Para saldos y resultados que pueden ser negativos (por ejemplo el saldo comercial): se informa la diferencia en la unidad de la serie, no una variación porcentual.",
    "Cada frase nombra su propio período: los indicadores no comparten fecha.", "Un dato parcial, estimado o imputado se rotula como tal en la frase, la tabla y el gráfico.",
    "Un indicador sin dato se informa como sin dato: no se completa ni se reemplaza por otro."];
  function frase(r) {
    if (r.falta) return r.nombre + ": sin dato (" + r.motivo + ").";
    const u = r.unidad || "", per = labLargo(mi(r.periodo), r.f), pct = esPct(u);
    const estado = r.calidad && r.calidad.length ? " (dato " + r.estado + ")" : "";
    if (pct) {
      let s = r.nombre + ": " + nfmt(r.valor, decimales(u, r.valor)) + (u === "pp" ? " puntos" : "%") + " en " + per + estado;
      if (fin(r.anterior)) { const d = r.valor - r.anterior; s += Math.abs(d) <= 0.05 ? ", sin cambios frente al período anterior" : (d > 0 ? ", " + nfmt(d, 1) + " puntos más" : ", " + nfmt(-d, 1) + " puntos menos") + " que en " + labLargo(mi(r.periodo_anterior), r.f); }
      return s + ".";
    }
    const conU = (v, d) => /^(índice|indice|logaritmo)/.test(u) ? nfmt(v, d) + " (" + u + ")" : nfmt(v, d) + (u ? " " + u : "");
    let s = r.nombre + ": " + conU(r.valor, decimales(u, r.valor)) + " en " + per + estado;
    if (r.con_signo || /^logaritmo/.test(u)) {
      if (fin(r.anterior)) s += "; " + (r.valor >= r.anterior ? "aumenta " : "disminuye ") + conU(Math.abs(r.valor - r.anterior), decimales(u, r.valor)) + " frente a " + labLargo(mi(r.periodo_anterior), r.f);
      if (fin(r.hace_un_anio)) s += (fin(r.anterior) ? " y " : "; ") + (r.valor >= r.hace_un_anio ? "aumenta " : "disminuye ") + conU(Math.abs(r.valor - r.hace_un_anio), decimales(u, r.valor)) + " frente a un año antes";
      return s + ".";
    }
    const v1 = fin(r.anterior) && r.anterior !== 0 ? (r.valor / r.anterior - 1) * 100 : null, v12 = fin(r.hace_un_anio) && r.hace_un_anio !== 0 ? (r.valor / r.hace_un_anio - 1) * 100 : null;
    if (v1 != null) s += Math.abs(v1) < 0.05 ? "; sin cambios frente a " + labLargo(mi(r.periodo_anterior), r.f) : "; " + (v1 > 0 ? "sube " : "baja ") + nfmt(Math.abs(v1), 1) + "% frente a " + labLargo(mi(r.periodo_anterior), r.f);
    if (v12 != null) s += " y " + (v12 >= 0 ? "sube " : "baja ") + nfmt(Math.abs(v12), 1) + "% interanual";
    return s + ".";
  }

  /* ---------- gráficos con unidades compatibles (revisión 12, punto 124) ----------
     Las series se agrupan por unidad: cada grupo va en su panel. Dos ejes solo si la especificación lo pide y hay exactamente dos
     grupos; base 100 común si lo pide (todas las series con la misma base, la primera observación común de la ventana). */
  function grafico(g, ctx, sp, win) {
    const modo = g.ejes || "paneles";
    let baseComun = null;
    if (modo === "base100") {
      try {
        const zs = g.indicadores.map(ind => serieIndicador(Object.assign({}, ind, { transformacion: "niv" }), ctx, sp, win, null));
        const comun = ctx.SR.idx.map((t, i) => i).filter(i => ctx.SR.idx[i] >= win.desde && ctx.SR.idx[i] <= win.hasta && zs.every(z => fin(z.V[i]) && z.V[i] !== 0));
        baseComun = comun.length ? ctx.SR.idx[comun[0]] : null;
      } catch (e) { baseComun = null; }
    }
    const series = [];
    for (const ind0 of g.indicadores) {
      const ind = modo === "base100" ? Object.assign({}, ind0, { transformacion: "b100", base: baseComun != null ? iso(baseComun) : undefined }) : ind0;
      const r = fila(ind, ctx, sp, win, null);
      if (r.falta && !r._z) { series.push({ clave: r.clave, nombre: r.nombre, falta: true, motivo: r.motivo, puntos: [] }); continue; }
      const z = r._z, idx = ctx.SR.idx, pts = [];
      idx.forEach((t, i) => { if (t >= win.desde && t <= win.hasta && fin(z.V[i])) { const q = calidadEn(r._L, t, z, ctx); pts.push([iso(t), z.V[i], q.length ? unirCalidad(q) : null]); } });
      series.push({ clave: r.clave, columna: r.columna, analisis: r.analisis, nombre: r.nombre, unidad: r.unidad, f: r.f, puntos: pts, fuente: r.fuente, _r: r });
    }
    if (sp.periodo && sp.periodo.muestra_comun) {
      const ok = series.filter(s => !s.falta), comunes = ok.length ? ok.map(s => new Set(s.puntos.map(p => p[0]))).reduce((a, b) => new Set([...a].filter(x => b.has(x)))) : new Set();
      ok.forEach(s => { s.puntos = s.puntos.filter(p => comunes.has(p[0])); });
    }
    const grupos = [];
    for (const s of series.filter(x => !x.falta)) { let gr = grupos.find(x => x.unidad === s.unidad); if (!gr) grupos.push(gr = { unidad: s.unidad, series: [] }); gr.series.push(s); }
    const ejes = modo === "dos_ejes" && grupos.length === 2 ? "dos_ejes" : modo === "base100" ? "base100" : "paneles";
    const aviso = modo === "dos_ejes" && grupos.length !== 2 ? "se pidieron dos ejes pero hay " + grupos.length + " unidades distintas: se usan paneles separados" : modo === "base100" && baseComun == null ? "no hay una observación común para la base 100: cada serie queda sin dato" : null;
    return { titulo: g.titulo, ejes, aviso, base: baseComun != null ? iso(baseComun) : null, paneles: ejes === "dos_ejes" ? [{ unidad: grupos[0].unidad, unidad2: grupos[1].unidad, series: grupos[0].series, series2: grupos[1].series }] : grupos,
             unidad: grupos.map(x => x.unidad).join(" / "), series, fuente: Array.from(new Set(series.filter(s => s.fuente).map(s => s.fuente))).join("; ") };
  }

  /* ---------- econometría: contrato, huella, vigencia, período y escalas (revisión 12, puntos 121 y 122) ---------- */
  async function econometria(m, ctx, win) {
    const ventanaHasta = iso(win.hasta);
    if (m.tipo === "registro") {  // revisión 13, punto 131: un resultado guardado en el registro, verificado igual que uno publicado
      const rec = ctx.REGISTROS && ctx.REGISTROS.get(m.id);
      if (!rec) return { tipo: "registro", id: m.id, incluido: false, motivo: "el análisis no está en el registro de este navegador" };
      const base = { origen: "registro", analysis_id: rec.id, etiqueta: rec.meta.etiqueta, autenticacion: rec.contenido.autenticacion, estado_cientifico: rec.contenido.estado_cientifico };
      const v = await C.verificarRegistro(rec, ctx.SR, ctx.CAT, { LAB: ctx.LAB, COINT: ctx.COINT });
      const r = rec.contenido.resultado;
      if (!v.integro) return Object.assign({ tipo: rec.tipo, id: m.id, nombre: rec.meta.etiqueta, incluido: false, motivo: "el registro fue modificado (su huella no coincide)" }, base);
      if (v.contrato.length) return Object.assign({ tipo: rec.tipo, id: m.id, nombre: rec.meta.etiqueta, incluido: false, motivo: "no cumple su contrato: " + v.contrato[0] }, base);
      if(rec.tipo==='estimacion'){
        const no=r.privado?'Resultado privado: excluido del informe de coyuntura.':r.naturaleza!=='observado'?'No corresponde a evidencia observada.':!r.muestra.hasta?'Período de muestra no acreditado.':r.muestra.hasta>ventanaHasta?'Muestra posterior al período del informe.':r.datos!==ctx.MANIF?.id?'Identidad de datos distinta a la del informe.':null;
        if(no)return {...base,tipo:'estimacion',id:m.id,nombre:rec.meta.etiqueta,incluido:false,motivo:no};
        return {...base,tipo:'estimacion',id:m.id,nombre:rec.meta.etiqueta,incluido:true,vigencia:'no verificable',muestra:(r.muestra.desde||'inicio no acreditado')+' a '+r.muestra.hasta+' ('+r.muestra.n+' observaciones; N por bloque puede variar)',muestra_hasta:r.muestra.hasta,coeficientes:r.bloques.flatMap(b=>b.coeficientes.map(c=>({...c,nombre:b.nombre+' · '+c.nombre}))),r2:null,metrica:'Métricas específicas por bloque',errores:'Ver contrato común; no certifica inferencia',nota:'Instantánea íntegra, vigencia no recalculada. Método '+r.metodo+'. '+r.avisos.join(' '),huella_resultado:r.huella_resultado,huella_insumos:r.huella_insumos,version_motor:r.version_motor};
      }
      if(rec.tipo==='eph'){const q=r.spec.q.at(-1),h=q.slice(0,4)+'-'+String(+q.slice(-1)*3).padStart(2,'0');const no=h>ventanaHasta?'La muestra termina después del período del informe':v.vigencia.estado!=='vigente'?v.vigencia.texto:null;if(no)return {...base,tipo:'eph',id:m.id,nombre:rec.meta.etiqueta,incluido:false,motivo:no};return {...base,tipo:'eph',id:m.id,nombre:rec.meta.etiqueta,incluido:true,vigencia:'vigente',muestra:r.spec.q.join(', ')+' ('+r.n+' observaciones)',muestra_hasta:h,coeficientes:r.coeficientes,r2:r.r2,metrica:r.metrica,errores:r.inferencia?'Exploratorios; diseño complejo no reconstruido':'Inferencia omitida',nota:'Método '+r.metodo+'; ponderador '+r.peso+'; '+r.warnings.join(' '),huella_resultado:r.huella_resultado,huella_insumos:r.datos,version_motor:r.version_motor};}
      if (rec.tipo !== "mco") {
        const c2 = rec.tipo === "arima" ? Object.assign({}, ctx, { LAB: { series: { [m.id]: r }, version_motor: r.version_motor || (ctx.LAB || {}).version_motor } })
                                         : Object.assign({}, ctx, { COINT: Object.assign({}, ctx.COINT || {}, { modelos: { [m.id]: r } }) });
        return Object.assign(await econometria({ tipo: rec.tipo, id: m.id }, c2, win), base, { nombre: rec.meta.etiqueta || r.nombre });
      }
      const f0 = r.muestra.hasta > ventanaHasta ? "la muestra del modelo termina en " + r.muestra.hasta + ", después del final del período del informe (" + ventanaHasta + ")" : null;
      if (f0) return Object.assign({ tipo: "mco", id: m.id, nombre: rec.meta.etiqueta, incluido: false, motivo: f0 }, base);
      if (v.vigencia.estado !== "vigente") return Object.assign({ tipo: "mco", id: m.id, nombre: rec.meta.etiqueta, incluido: false, vigencia: v.vigencia.estado, motivo: (v.vigencia.estado === "obsoleto" ? "desactualizado: " : "vigencia no verificable: ") + v.vigencia.texto }, base);
      return Object.assign({ tipo: "mco", id: m.id, incluido: true, vigencia: "vigente", nombre: rec.meta.etiqueta || r.nombre, muestra: r.muestra.desde + " a " + r.muestra.hasta + " (" + r.muestra.n + " observaciones)", muestra_hasta: r.muestra.hasta,
                             coeficientes: r.coeficientes, r2: r.r2, errores: r.errores, traspaso: r.traspaso, avisos: r.avisos, huella_resultado: r.huella_resultado, huella_insumos: r.huella_insumos, version_motor: r.version_motor,
                             calculado: r.calculado, nota: r.interpretacion }, base);
    }
    const fuera = h => h > ventanaHasta ? "la muestra del modelo termina en " + h + ", después del final del período del informe (" + ventanaHasta + ")" : null;
    if (m.tipo === "arima") {
      const r = ((ctx.LAB || {}).series || {})[m.id];
      if (!r || !r.modelo) return { tipo: "arima", id: m.id, incluido: false, motivo: "no hay un modelo válido publicado" };
      const mot = C.verificarContrato ? await C.verificarContrato(r, "arima", true) : C.validarContrato(r, "arima");
      if (mot.length) return { tipo: "arima", id: m.id, nombre: r.nombre, incluido: false, motivo: "no cumple su contrato: " + mot[0] };
      const f0 = fuera(r.muestra.hasta); if (f0) return { tipo: "arima", id: m.id, nombre: r.nombre, incluido: false, motivo: f0 };
      const vg = await C.vigenciaArima(r, ctx.SR, ctx.CAT, (ctx.LAB || {}).version_motor || "");
      if (vg.estado !== "vigente") return { tipo: "arima", id: m.id, nombre: r.nombre, incluido: false, vigencia: vg.estado, motivo: (vg.estado === "obsoleto" ? "desactualizado: " : "vigencia no verificable: ") + vg.texto };
      const z = r.seleccion.modelo, orden = "ARIMA(" + z.orden.join(",") + ")" + (z.estacional ? "×(" + z.estacional.slice(0, 3).join(",") + ")" + z.estacional[3] : "");
      const lb = r.diagnostico.ljung_box.filter(x => x.estado === "calculado").pop(), ev = r.evaluacion.expansiva.horizontes[0], ci = ev.comparaciones.ingenuo;
      const esLog = r.transformacion === "log", H = Math.min(6, r.pronostico.periodos.length);
      const metricas = ci.n ? [{ escala: esLog ? "logaritmo" : "original", unidad: esLog ? "logaritmo de " + (r.unidad || "la serie") : (r.unidad || ""), rmse_modelo: ci.rmse_modelo, rmse_ingenuo: ci.rmse_referencia, mae_modelo: ci.mae_modelo, mae_ingenuo: ci.mae_referencia }] : [];
      if (ci.n && esLog) metricas.push(fin(ci.rmse_modelo_nivel) ? { escala: "original", unidad: r.unidad || "", rmse_modelo: ci.rmse_modelo_nivel, rmse_ingenuo: ci.rmse_referencia_nivel, nota: "errores de la mediana retransformada (exponencial del pronóstico del logaritmo)" }
                                                                 : { escala: "original", unidad: r.unidad || "", no_calculable: "el motor no publicó los errores en la escala original" });
      return { tipo: "arima", id: m.id, incluido: true, vigencia: "vigente", estado_publicacion: r.estado_publicacion || "publicado", nombre: r.nombre, unidad: r.unidad, transformacion: r.transformacion, orden,
               muestra: r.muestra.desde + " a " + r.muestra.hasta + " (" + r.muestra.n + " observaciones)", muestra_hasta: r.muestra.hasta,
               aic: r.modelo.aic, ljung_box: lb ? { rezagos: lb.rezagos, p: lb.p } : null,
               evaluacion: { h: ev.h, n: ci.n, desde: ci.desde || null, hasta: ci.hasta || null, escala_estimacion: esLog ? "logaritmo" : "original", metricas,
                             dm: { p: ci.dm && ci.dm.estado === "calculado" ? ci.dm.p : null, escala: esLog ? "logaritmo" : "original", causa: ci.dm && ci.dm.estado !== "calculado" ? (ci.dm.motivo || ci.dm.estado) : null },
                             tipo: "pseudo fuera de muestra con datos revisados (no es un backtesting con las versiones de los datos disponibles en cada fecha)" },
               pronostico_tipo: esLog ? "mediana en la escala original (exponencial del pronóstico del logaritmo)" : "media en la escala original",
               intervalos_escala: "escala original (" + (r.unidad || "") + ")" + (esLog ? ", retransformados desde el logaritmo" : ""),
               pronostico: r.pronostico.periodos.slice(0, H).map((p, i) => ({ periodo: p, media: r.pronostico.media[i], inf80: r.pronostico.inf80[i], sup80: r.pronostico.sup80[i], inf95: r.pronostico.inf95[i], sup95: r.pronostico.sup95[i] })),
               convergio: r.modelo.convergio, calculado: r.calculado, huella_resultado: r.huella_resultado, huella_insumos: r.huella_insumos, version_motor: (ctx.LAB || {}).version_motor,
               nota: "Pronóstico estadístico de un modelo univariado: describe la dinámica pasada de la serie, no identifica causas ni garantiza exactitud. Los intervalos suponen que el modelo es correcto." };
    }
    const r = ((ctx.COINT || {}).modelos || {})[m.id];
    if (!r || !r.rango) return { tipo: "vecm", id: m.id, incluido: false, motivo: "no hay un resultado válido publicado" };
    const mot = C.verificarContrato ? await C.verificarContrato(r, "vecm", true) : C.validarContrato(r, "vecm");
    if (mot.length) return { tipo: "vecm", id: m.id, nombre: r.nombre, incluido: false, motivo: "no cumple su contrato: " + mot[0] };
    const f0 = fuera(r.muestra.hasta); if (f0) return { tipo: "vecm", id: m.id, nombre: r.nombre, incluido: false, motivo: f0 };
    const vg = await C.vigenciaVecm(r, ctx.SR, ctx.CAT, ctx.COINT);
    if (vg.estado !== "vigente") return { tipo: "vecm", id: m.id, nombre: r.nombre, incluido: false, vigencia: vg.estado, motivo: (vg.estado === "obsoleto" ? "desactualizado: " : "vigencia no verificable: ") + vg.texto };
    const base = { tipo: "vecm", id: m.id, incluido: true, vigencia: "vigente", nombre: r.nombre, orientacion: r.orientacion.tipo, rango: r.rango.elegido, muestra: r.muestra.desde + " a " + r.muestra.hasta + " (" + r.muestra.n + " períodos)",
                   muestra_hasta: r.muestra.hasta, huella_resultado: r.huella_resultado, huella_insumos: r.huella_insumos, texto: r.orientacion.texto,
                   escalas: r.variables.map(v => v.serie + ": " + (v.transformacion === "log" ? "logaritmo" : "nivel")).join("; "), nota: r.interpretacion + " La cointegración describe una relación de largo plazo; no implica causalidad." };
    if (!r.modelo) return Object.assign(base, { exploratorio: true, relacion: null, nota: "Resultado exploratorio: no se estima un VECM ni se informan coeficientes. " + base.nota });
    return Object.assign(base, { exploratorio: false, relacion: r.modelo.relacion, alpha: r.modelo.alpha.map(f => f[0]) });
  }

  /* ---------- resumen ejecutivo determinístico (revisión 12, punto 127; revisión 13, punto 132) ----------
     Cada indicador lleva su orden: nivel (un índice, un stock, el nivel de una tasa) o variación (una tasa de crecimiento). La
     magnitud de un cambio se mide contra la volatilidad robusta de la propia serie en la ventana del informe (1,4826 por la
     mediana de los desvíos absolutos de sus cambios). En una variación, que baje no es que caiga el nivel: se describe como
     desaceleración. Las señales contrapuestas solo se buscan entre pares declarados que miden lo mismo con el mismo orden y
     cortes cercanos; nunca entre un nivel y su propia tasa de crecimiento. No se atribuyen causas. */
  const VARIACIONES = new Set(Object.keys(C.VENTANA_LINAJE).filter(k => [V1, V12].includes(C.VENTANA_LINAJE[k])).concat(["reme", "brccl", "brmep", "brblue"]));
  const ordenDe = r => { const tr = (r.analisis || {}).transformacion || "niv"; const base = r.analisis && r.analisis.serie && VARIACIONES.has(r.analisis.serie) ? 1 : 0; return base + (["vp", "vi", "dif", "difa"].includes(tr) ? 1 : 0); };
  C.PARES_RESUMEN = [["infm", "infnuc", "la inflación general y la núcleo (mensual)"], ["infa", "infnuca", "la inflación general y la núcleo (interanual)"], ["emaea", "ipia", "la actividad y la industria"],
    ["emaea", "isaca", "la actividad y la construcción"], ["ipia", "isaca", "la industria y la construcción"], ["sipaa", "emaea", "el empleo registrado y la actividad"], ["tc", "ccl", "el dólar oficial y el contado con liquidación"], ["badlar", "pf30", "la BADLAR y el plazo fijo"]];
  C.REGLAS_RESUMEN = ["Un movimiento es relevante si el cambio contra el período anterior supera 1 vez la volatilidad robusta de los cambios de la serie en la ventana del informe (1,4826 × la mediana de los desvíos absolutos); es pequeño si queda por debajo de 0,5.",
    "Se informan hasta tres hechos por bloque, ordenados por esa magnitud; en empate, primero los indicadores destacados.",
    "En una tasa de crecimiento, una baja con valor positivo es una desaceleración (el nivel sigue subiendo), no una caída.",
    "Hay señales contrapuestas solo entre pares declarados que miden lo mismo, con el mismo orden (nivel o variación), movimientos relevantes en sentido opuesto y períodos a no más de 3 meses. Se describen sin atribuir causas.",
    "Alertas: indicadores sin dato, datos parciales, estimados o imputados, y rezagos (un indicador mensual cuyo último dato es 3 o más meses anterior al más reciente del bloque).",
    "Cada afirmación cuantitativa cita su indicador y su período; no se agregan cifras que no estén en las tablas."];
  function zCambio(r, win, idx) {
    if (!r._z || !fin(r.anterior)) return null;
    const V = r._z.V, p = LAG("vp", r.f), ds = [];
    for (let i = p; i < V.length; i++) if (idx[i] >= win.desde && idx[i] <= win.hasta && fin(V[i]) && fin(V[i - p])) ds.push(V[i] - V[i - p]);
    if (ds.length < 6) return null;
    const med = a => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
    const m = med(ds), mad = med(ds.map(x => Math.abs(x - m))) * 1.4826;
    const sd = mad > 0 ? mad : Math.sqrt(ds.reduce((a, b) => a + (b - ds.reduce((x, y) => x + y, 0) / ds.length) ** 2, 0) / (ds.length - 1));
    return sd > 0 ? (r.valor - r.anterior) / sd : null;
  }
  function lectura(r) {
    if (ordenDe(r) < 1 || !fin(r.anterior)) return "";
    const d = r.valor - r.anterior;
    if (Math.abs(d) < 1e-12) return "";
    if (r.valor > 0 && d < 0) return " Crece a menor ritmo: es una desaceleración, el nivel sigue subiendo.";
    if (r.valor > 0 && d > 0) return " Crece a mayor ritmo.";
    if (r.valor < 0 && d > 0) return " Sigue en baja pero a menor ritmo.";
    return " La baja se profundiza.";
  }
  function resumenEjecutivo(secciones, win, idx) {
    const todas = secciones.flatMap(s => s.filas.filter(r => !r.falta).map(r => ({ r, s: s.id }))), porSerie = new Map(todas.map(x => [x.r.analisis && x.r.analisis.serie, x]));
    const zs = new Map(todas.map(x => [x.r, zCambio(x.r, win, idx)]));
    const tensiones = [];
    for (const [a, b, que] of C.PARES_RESUMEN) {
      const A = porSerie.get(a), B = porSerie.get(b); if (!A || !B) continue;
      const za = zs.get(A.r), zb = zs.get(B.r);
      if (za == null || zb == null || ordenDe(A.r) !== ordenDe(B.r) || Math.abs(mi(A.r.periodo) - mi(B.r.periodo)) > 3) continue;
      if (Math.abs(za) >= 1 && Math.abs(zb) >= 1 && za * zb < 0) {
        const [up, dn] = za > 0 ? [A.r, B.r] : [B.r, A.r];
        tensiones.push({ seccion: A.s, tipo: "señales contrapuestas", texto: "Señales contrapuestas entre " + que + ": " + up.nombre + " sube (" + up.etiqueta + ") mientras " + dn.nombre + " baja (" + dn.etiqueta + "). Los datos no permiten atribuir una causa.",
                         respaldo: [{ indicador: up.columna, periodo: up.periodo }, { indicador: dn.columna, periodo: dn.periodo }] });
      }
    }
    const bloques = [];
    for (const s of secciones) {
      const ok = s.filas.filter(r => !r.falta), hechos = [], alertas = [];
      const conZ = ok.map(r => ({ r, z: zs.get(r) })).filter(x => x.z != null);
      conZ.sort((a, b) => Math.abs(b.z) - Math.abs(a.z) || (b.r.destacado - a.r.destacado));
      for (const { r, z } of conZ.slice(0, 3)) {
        const mag = Math.abs(z) >= 1 ? "movimiento relevante" : Math.abs(z) < 0.5 ? "movimiento pequeño" : "movimiento moderado";
        hechos.push({ tipo: "observación", orden: ordenDe(r) ? "variación" : "nivel", magnitud: mag, z: Math.round(z * 100) / 100, texto: frase(r).replace(/\.$/, "") + " (" + mag + " para la serie)." + lectura(r),
                      respaldo: [{ indicador: r.columna, periodo: r.periodo }, ...(r.periodo_anterior ? [{ indicador: r.columna, periodo: r.periodo_anterior }] : [])] });
      }
      if (!conZ.length) for (const r of ok.filter(x => x.destacado).slice(0, 2)) hechos.push({ tipo: "observación", magnitud: "sin historia suficiente", texto: frase(r), respaldo: [{ indicador: r.columna, periodo: r.periodo }] });
      for (const r of s.filas.filter(x => x.falta)) alertas.push({ tipo: "sin dato", texto: r.nombre + ": sin dato (" + r.motivo + ")." });
      for (const r of ok.filter(x => x.calidad && x.calidad.length)) alertas.push({ tipo: "dato " + r.estado, texto: r.nombre + ": el dato de " + r.etiqueta + " es " + r.estado + ".", respaldo: [{ indicador: r.columna, periodo: r.periodo }] });
      const ult = Math.max(...ok.map(r => mi(r.periodo)));
      const rez = ok.filter(r => r.f !== "T" && ult - mi(r.periodo) >= 3);
      if (rez.length) alertas.push({ tipo: "rezago", texto: "Con rezago frente al dato más reciente del bloque (" + lab(ult, "M") + "): " + rez.map(r => r.nombre + " (" + r.etiqueta + ")").join("; ") + ".", respaldo: rez.map(r => ({ indicador: r.columna, periodo: r.periodo })) });
      const t = tensiones.filter(x => x.seccion === s.id);
      bloques.push({ seccion: s.id, titulo: s.titulo, hechos, tension: t[0] || null, tensiones: t, alertas });
    }
    return bloques;
  }

  /* Modelo del informe: todo lo que la vista, el PDF y el Excel muestran, ya calculado y validado. */
  C.armarInforme = async function (sp0, ctx) {
    const mg = C.migrarInforme(sp0, ctx.SR), sp = mg.sp;
    const err = C.validarEspecInforme(sp);
    if (err.length) throw new Error("especificación de informe inválida: " + err.slice(0, 4).join("; "));
    const win = ventana(sp, ctx);
    const secciones = sp.secciones.map(s => {
      const filas = (s.indicadores || []).map(ind => fila(ind, ctx, sp, win, null));
      return { id: s.id, titulo: s.titulo, notas: s.notas || null, filas, texto: filas.map(frase), graficos: (s.graficos || []).map(g => grafico(g, ctx, sp, win)) };
    });
    const econ = [];
    for (const m of sp.modelos || []) econ.push(await econometria(m, ctx, win));
    // Hoja de datos: ventana visible más los períodos de apoyo que necesitan las comparaciones y las transformaciones
    const usadas = new Map();
    for (const s of secciones) for (const r of s.filas.concat(...s.graficos.map(g => g.series.map(x => x._r || x)))) if (r && r._z && r.columna && !usadas.has(r.columna)) usadas.set(r.columna, r);
    const lagMax = Math.max(0, ...Array.from(usadas.values()).map(r => LAG(r._z.tr, r._z.f)));
    const apoyo = 12 + lagMax, idx = ctx.SR.idx, t0 = Math.max(idx[0], win.desde - apoyo);
    const enDatos = i => idx[i] >= t0 && idx[i] <= win.hasta;
    const periodos = idx.filter(t => t >= t0 && t <= win.hasta).map(iso);
    const columnas = [];
    for (const r of usadas.values()) {
      const z = r._z, solo = v => idx.map((t, i) => (z.f !== "T" || t % 12 % 3 === 2) && fin(v[i]) ? v[i] : null).filter((_, i) => enDatos(i));
      const col = { id: r.columna, clave: r.clave, analisis: r.analisis, transformacion: z.tr, nombre: r.nombre, unidad: r.unidad, f: z.f, fuente: r.fuente, valores: solo(z.V),
                    origen: z.tr === "niv" ? (r._L.nodos[r._L.raiz].tipo === "serie de fuente" ? "dato de la fuente" : "cálculo de la plataforma (ver linaje)") : "fórmula sobre la columna de nivel" };
      if (z.tr !== "niv") col.insumo = { id: r.columna + "|nivel", nombre: z.nombre_nivel + " (nivel)", unidad: z.u_nivel, valores: solo(z.nivel), lag: LAG(z.tr, z.f), base: z.tr === "b100" ? iso(z.base) : null };
      columnas.push(col);
    }
    const M = ctx.META || {}, man = ctx.MANIF || {};
    const fuentesMap = new Map();
    for (const r of usadas.values()) for (const h of r._L.fuentes) if (!fuentesMap.has(h.clave)) fuentesMap.set(h.clave, h);
    const linaje = Array.from(usadas.values()).map(r => ({ indicador: r.columna, nombre: r.nombre, nodos: r.linaje ? r.linaje.nodos : Object.values(r._L.nodos), fuentes: r._L.fuentes.map(h => h.clave) }));
    const limpiar = r => { const o = Object.assign({}, r); delete o._z; delete o._L; delete o._k; return o; };
    const limpiarG = g => Object.assign({}, g, { series: g.series.map(x => { const o = Object.assign({}, x); delete o._r; return o; }),
                                                 paneles: g.paneles.map(p => Object.assign({}, p, { series: p.series.map(x => x.columna), series2: p.series2 ? p.series2.map(x => x.columna) : undefined })) });
    const ultimoPublicado = Math.max(...Array.from(usadas.values()).map(r => { let k = -1; r._z.V.forEach((x, i) => { if (fin(x)) k = i; }); return k >= 0 ? idx[k] : -Infinity; }));
    const retro = win.hasta < ultimoPublicado;
    const filasTodas = secciones.flatMap(s => s.filas);
    const destacados = (filasTodas.some(r => r.destacado) ? filasTodas.filter(r => r.destacado) : filasTodas).filter(r => !r.falta).slice(0, 8).map(r => r.columna);
    const avisos = mg.avisos.concat(secciones.flatMap(s => s.filas.filter(r => r.falta).map(r => s.titulo + ": " + r.nombre + " sin dato (" + r.motivo + ")")),
      secciones.flatMap(s => s.graficos.filter(g => g.aviso).map(g => s.titulo + ", gráfico «" + g.titulo + "»: " + g.aviso)));
    return {
      version: VERSION, motor_informe: MOTOR, plantilla: PLANTILLA, tipo: sp.tipo, titulo: sp.titulo, notas: sp.notas || null, especificacion: sp,
      generado: ctx.ahora || new Date().toISOString().slice(0, 19), corte: M.generado || null, release: M.release || null, id_datos: man.id || null,
      identidad: { release: M.release || null, id_datos: man.id || null, corte: M.generado || null, motor_informe: MOTOR, plantilla: PLANTILLA, version: VERSION },
      periodo: { desde: iso(win.desde), hasta: iso(win.hasta) },
      ventana: { desde: iso(win.desde), hasta: iso(win.hasta), pedido: win.pedido, apoyo_desde: iso(t0), periodos_apoyo: periodos.filter(p => mi(p) < win.desde).length,
                 calendario: "mensual; las series trimestrales se ubican en el mes de cierre de cada trimestre", muestra_comun: !!(sp.periodo && sp.periodo.muestra_comun), retrospectivo: retro,
                 nota_retrospectiva: retro ? "Informe retrospectivo armado con los datos del release actual, que incluyen revisiones posteriores: no reproduce lo que se conocía en " + labLargo(win.hasta, "M") + " (no es una versión histórica de los datos)." : null },
      destacados, resumen: resumenEjecutivo(secciones, win, ctx.SR.idx),
      secciones: secciones.map(s => ({ id: s.id, titulo: s.titulo, notas: s.notas, texto: s.texto, filas: s.filas.map(limpiar), graficos: s.graficos.map(limpiarG) })),
      econometria: econ, datos: { periodos, primer_visible: iso(win.desde), columnas }, linaje,
      fuentes: Array.from(fuentesMap.values()),
      metodologia: [
        "Fecha de corte de los datos: " + (M.generado ? M.generado.replace("T", " ") : "sin dato") + "; release " + (M.release || "sin dato") + "; identidad de los datos " + (man.id || "sin dato") + ". La fecha de generación del informe es otra: " + (ctx.ahora || "").replace("T", " ") + ".",
        "Período del informe: " + lab(win.desde, "M") + " a " + lab(win.hasta, "M") + ". Cada indicador informa su último dato dentro de ese período; las comparaciones pueden usar períodos anteriores (filas de apoyo, rotuladas en la hoja Datos).",
        ...(retro ? ["Informe retrospectivo: usa los datos del release actual, con las revisiones posteriores. No es una versión histórica de los datos."] : []),
        "Las cifras salen del motor compartido de la plataforma (C.insumoModelo y C.aplicarEspec): la misma serie, frecuencia, regla trimestral, transformación y base que el comparador. El informe no recalcula estadísticas: la vista, el PDF y el Excel muestran el mismo modelo.",
        "Transformaciones: " + Object.keys(C.TRANSF_INFORME).map(k => k + " = " + C.TRANSF_INFORME[k]).join("; ") + ". La variación porcentual de una tasa es una variación relativa; la diferencia en puntos porcentuales se pide como dif o difa.",
        "Estados: observado (dato de la fuente); calculado (cálculo de la plataforma o fórmula); parcial (algún insumo tiene el mes en curso incompleto al corte); estimado (por ejemplo, un cociente sobre el PIB del trimestre que el INDEC todavía no publicó); imputado (faltante completado por una regla documentada). El estado se propaga desde los insumos.",
        ...C.REGLAS_TEXTO, ...C.REGLAS_RESUMEN,
        "Gráficos: las series con unidades distintas van en paneles separados; dos ejes solo si la especificación lo pide, y la base 100 común solo si se elige. Los huecos no se unen con líneas.",
        "Modelos econométricos: se incluyen solo si su resultado cumple el contrato y la huella, sus insumos coinciden con los datos de este release (vigencia) y su muestra termina dentro del período del informe. La evaluación es pseudo fuera de muestra con datos revisados. Un pronóstico no es una relación causal.",
        "Datos propios (CSV importados), también como dependencias indirectas de una fórmula: " + (sp.incluir_datos_propios ? "incluidos por decisión explícita de la especificación." : "excluidos.")],
      avisos
    };
  };

  /* ================= PDF (A4, Helvetica estándar, gráficos vectoriales) ================= */
  const CP = { "€": 128, "‚": 130, "ƒ": 131, "„": 132, "…": 133, "†": 134, "‡": 135, "ˆ": 136, "‰": 137, "Š": 138, "‹": 139, "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "˜": 152, "™": 153, "š": 154, "›": 155, "œ": 156, "ž": 158, "Ÿ": 159 };
  const SUST = { "−": "-", "≤": "<=", "≥": ">=", "×": "x", "≈": "~", "←": "<-", "→": "->", "²": "2", "³": "3", "⁶": "6", "⁻": "-", "€": "EUR" };
  function cp1252(s) {
    const out = [];
    for (const ch of String(s)) {
      const c = ch.codePointAt(0);
      if (c >= 32 && c < 127) out.push(c); else if (CP[ch]) out.push(CP[ch]); else if (c >= 160 && c <= 255) out.push(c);
      else if (SUST[ch]) for (const x of SUST[ch]) out.push(x.charCodeAt(0)); else out.push(63);
    }
    return out;
  }
  const ancho = (s, tam, b) => cp1252(s).reduce((a, c) => a + ((b ? ANCHOS.b : ANCHOS.r)[c - 32] || 556), 0) * tam / 1000;
  const pdfStr = s => "(" + cp1252(s).map(c => c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : c < 128 ? String.fromCharCode(c) : "\\" + c.toString(8).padStart(3, "0")).join("") + ")";
  function envolver(texto, tam, w, b) {
    const pal = String(texto).split(/\s+/), lin = []; let a = "";
    for (const p of pal) { const t = a ? a + " " + p : p; if (ancho(t, tam, b) > w && a) { lin.push(a); a = p; } else a = t; }
    if (a) lin.push(a);
    return lin;
  }
  const recortar = (s, tam, w, b) => { s = String(s); if (ancho(s, tam, b) <= w) return s; while (s.length > 1 && ancho(s + "…", tam, b) > w) s = s.slice(0, -1); return s + "…"; };
  const COLORES = [[0.09, 0.31, 0.55], [0.85, 0.37, 0.01], [0.17, 0.55, 0.32], [0.55, 0.18, 0.55], [0.45, 0.45, 0.45], [0.8, 0.15, 0.15]];
  const AZUL = [0.07, 0.24, 0.43], GRIS = [0.42, 0.42, 0.45], NARANJA = [0.62, 0.27, 0.06];
  const signo = (d, u) => (d > 0 ? "+" : d < 0 ? "-" : "") + nfmt(Math.abs(d), esPct(u) ? (Math.abs(d) < 10 ? 2 : 1) : decimales(u, d));

  /* PDF con plantilla editorial (revisión 12, punto 126): encabezado con fecha de corte y release en todas las páginas, portada
     con indicadores destacados y resumen ejecutivo, secciones que fluyen sin forzar páginas casi vacías, gráficos en grilla de
     dos columnas y paneles por unidad. Todo sale del mismo modelo que el Excel y la vista. */
  C.pdfInforme = function (mod) {
    const W = 595.28, H = 841.89, MX = 46, AN = W - 2 * MX, TOPE = H - 62, PISO = 50, paginas = [];
    let ops = null, y = 0, nPag = 0;
    const f = n => (Math.round(n * 100) / 100).toString();
    const fuente = b => b === "i" ? "F3" : b ? "F2" : "F1";
    const texto = (x, yy, s, tam, b, col) => { ops.push((col ? col.map(f).join(" ") + " rg " : "0.1 0.1 0.12 rg ") + "BT /" + fuente(b) + " " + f(tam) + " Tf " + f(x) + " " + f(yy) + " Td " + pdfStr(s) + " Tj ET"); };
    const linea = (x1, y1, x2, y2, col, w) => ops.push((col || [0.75, 0.75, 0.75]).map(f).join(" ") + " RG " + f(w || 0.5) + " w " + f(x1) + " " + f(y1) + " m " + f(x2) + " " + f(y2) + " l S");
    const caja = (x, yy, w, h, col) => ops.push(col.map(f).join(" ") + " rg " + f(x) + " " + f(yy) + " " + f(w) + " " + f(h) + " re f");
    const corte = mod.corte ? mod.corte.replace("T", " ").slice(0, 16) : "sin dato";
    const encabezado = () => {
      caja(0, H - 6, W, 6, AZUL);
      texto(MX, H - 30, recortar("ECONOMÍA Argentina · " + mod.titulo, 8, AN - 210, true), 8, true, AZUL);
      const d = "Datos al " + corte + " · release " + (mod.release || "–"); texto(W - MX - ancho(d, 8), H - 30, d, 8, false, GRIS);
      linea(MX, H - 38, W - MX, H - 38, [0.82, 0.84, 0.88], 0.6);
    };
    const pie = () => {
      linea(MX, 38, W - MX, 38, [0.85, 0.85, 0.88], 0.4);
      texto(MX, 26, "Período " + lab(mi(mod.periodo.desde), "M") + " a " + lab(mi(mod.periodo.hasta), "M") + " · identidad de los datos " + (mod.id_datos || "–") + " · " + mod.version, 7, false, GRIS);
      const p = "Pág. " + nPag + " de @@N@@"; texto(W - MX - ancho(p.replace("@@N@@", "99"), 7), 26, p, 7, false, GRIS);
    };
    const nueva = () => { if (ops) { pie(); paginas.push(ops.join("\n")); } ops = []; nPag++; if (nPag > 1) encabezado(); y = nPag > 1 ? TOPE : H - 40; };
    const queda = () => y - PISO;
    const lugar = h => { if (y - h < PISO) nueva(); };
    const parrafo = (s, tam, b, col, sangria, ancho_) => { for (const l of envolver(s, tam, (ancho_ || AN) - (sangria || 0), b === true)) { lugar(tam + 4); texto(MX + (sangria || 0), y, l, tam, b, col); y -= tam + 3.4; } };
    const vineta = (s, tam, col) => { const ls = envolver(s, tam, AN - 12); ls.forEach((l, i) => { lugar(tam + 4); if (!i) caja(MX + 2, y + tam * 0.3, 2.6, 2.6, col || AZUL); texto(MX + 10, y, l, tam, false); y -= tam + 3.2; }); };
    const titulo = (s, num) => { lugar(70); caja(MX, y - 4, 4, 20, AZUL); texto(MX + 12, y, (num ? num + ". " : "") + s, 16, true, AZUL); y -= 26; };
    const filasPorId = new Map(mod.secciones.flatMap(s => s.filas).filter(r => r.columna).map(r => [r.columna, r]));

    /* ---------- portada funcional ---------- */
    nueva();
    caja(0, H - 168, W, 168, AZUL);
    texto(MX, H - 52, "ECONOMÍA Argentina", 10, true, [0.75, 0.84, 0.95]);
    let yy = H - 86; for (const l of envolver(mod.titulo, 22, AN, true).slice(0, 2)) { texto(MX, yy, l, 22, true, [1, 1, 1]); yy -= 27; }
    texto(MX, H - 146, "Período " + labLargo(mi(mod.periodo.desde), "M") + " a " + labLargo(mi(mod.periodo.hasta), "M") + " · datos al " + corte, 9.5, false, [0.86, 0.9, 0.96]);
    texto(MX, H - 159, "Release " + (mod.release || "–") + " · identidad de los datos " + (mod.id_datos || "–") + " · generado " + mod.generado.replace("T", " ").slice(0, 16), 8, false, [0.75, 0.84, 0.95]);
    y = H - 190;
    if (mod.ventana && mod.ventana.retrospectivo) { const ls = envolver(mod.ventana.nota_retrospectiva, 8.5, AN - 20); caja(MX, y - ls.length * 11 - 4, AN, ls.length * 11 + 14, [0.99, 0.95, 0.89]); ls.forEach((l, i) => texto(MX + 10, y - 4 - i * 11, l, 8.5, false, NARANJA)); y -= ls.length * 11 + 22; }
    // tarjetas de indicadores destacados (4 por fila)
    const dest = (mod.destacados || []).map(id => filasPorId.get(id)).filter(Boolean);
    if (dest.length) {
      const cols = 4, gap = 8, cw = (AN - gap * (cols - 1)) / cols, ch = 78;
      dest.forEach((r, i) => {
        const cx = MX + (i % cols) * (cw + gap), cy = y - Math.floor(i / cols) * (ch + gap) - ch;
        caja(cx, cy, cw, ch, [0.95, 0.96, 0.98]); caja(cx, cy + ch - 3, cw, 3, COLORES[0]);
        envolver(r.nombre, 7.5, cw - 12).slice(0, 2).forEach((l, j) => texto(cx + 6, cy + ch - 15 - j * 9, l, 7.5, true, [0.2, 0.22, 0.28]));
        const u = r.unidad || "", val = C.fmtInforme(r.valor, u) + (u === "%" || /^% /.test(u) ? "%" : u === "pp" ? " pp" : "");
        texto(cx + 6, cy + 26, recortar(val, 16, cw - 12, true), 16, true, AZUL);
        const uu = esPct(u) ? "" : u; if (uu) texto(cx + 6, cy + 16, recortar(uu, 6.5, cw - 12), 6.5, false, GRIS);
        const d = fin(r.anterior) ? r.valor - r.anterior : null;
        texto(cx + 6, cy + 6, recortar(r.etiqueta + (d != null ? " · " + signo(d, esPct(u) ? "pp" : u) + (esPct(u) ? " pp" : "") + " vs. " + lab(mi(r.periodo_anterior), r.f) : "") + (r.estado !== "observado" && r.estado !== "calculado" ? " · " + r.estado : ""), 6.5, cw - 12), 6.5, false, GRIS);
      });
      y -= Math.ceil(dest.length / cols) * (ch + gap) + 12;
    }
    // resumen ejecutivo
    texto(MX, y, "Resumen ejecutivo", 14, true, AZUL); y -= 18;
    for (const b of mod.resumen || []) {
      if (!b.hechos.length && !b.tension) continue;
      lugar(30); texto(MX, y, b.titulo, 10, true, [0.15, 0.17, 0.22]); y -= 13;
      for (const h of b.hechos) vineta(h.texto, 8.6);
      if (b.tension) vineta(b.tension.texto, 8.6, NARANJA);
      y -= 3;
    }
    const alertas = (mod.resumen || []).flatMap(b => b.alertas);
    if (alertas.length) { y -= 2; lugar(24); texto(MX, y, "Alertas de datos", 9.5, true, NARANJA); y -= 12; for (const a of alertas.slice(0, 12)) vineta(a.texto, 8, NARANJA); if (alertas.length > 12) parrafo("y " + (alertas.length - 12) + " alertas más en las secciones.", 8, "i", GRIS, 10); }
    y -= 6; lugar(30);
    parrafo("Contenido: " + mod.secciones.map((s, i) => (i + 1) + ". " + s.titulo).concat(mod.econometria.length ? [(mod.secciones.length + 1) + ". Resultados econométricos"] : [], [(mod.secciones.length + (mod.econometria.length ? 2 : 1)) + ". Metodología, fuentes y linaje"]).join(" · "), 8, false, GRIS);
    if (mod.notas) { y -= 4; parrafo("Notas: " + mod.notas, 8.5, "i"); }

    /* ---------- tablas ---------- */
    const COLS = [["Indicador", 178], ["Período", 50], ["Valor", 60], ["Anterior", 60], ["Hace un año", 60], ["Estado", AN - 408]];
    const tabla = filas => {
      lugar(46);
      let x = MX; caja(MX, y - 4, AN, 15, [0.91, 0.93, 0.97]);
      for (const [n, w] of COLS) { texto(x + 3, y, n, 7.8, true, [0.2, 0.22, 0.28]); x += w; }
      y -= 15;
      filas.forEach((r, fi) => {
        const nom = envolver(r.nombre + (r.unidad && !r.falta ? " (" + r.unidad + ")" : ""), 7.8, COLS[0][1] - 6);
        const h = nom.length * 9.5 + 3; lugar(h + 2);
        if (fi % 2) caja(MX, y - h + 7, AN, h, [0.975, 0.98, 0.99]);
        let x2 = MX; const y0 = y;
        nom.forEach((l, i) => texto(x2 + 3, y0 - i * 9.5, l, 7.8)); x2 += COLS[0][1];
        const celdas = r.falta ? ["–", "sin dato", "", "", r.motivo] : [r.etiqueta, C.fmtInforme(r.valor, r.unidad), fin(r.anterior) ? C.fmtInforme(r.anterior, r.unidad) : "–", fin(r.hace_un_anio) ? C.fmtInforme(r.hace_un_anio, r.unidad) : "–", r.estado];
        celdas.forEach((c, i) => { const w = COLS[i + 1][1], s2 = recortar(c, 7.8, w - 6); const al = i >= 1 && i <= 3 ? x2 + w - 5 - ancho(s2, 7.8) : x2 + 3; texto(al, y0, s2, 7.8, i === 1 && !r.falta, r.falta || (i === 4 && c !== "observado" && c !== "calculado") ? NARANJA : null); x2 += w; });
        y -= h;
      });
      linea(MX, y + 6, W - MX, y + 6, [0.8, 0.82, 0.86], 0.5); y -= 6;
    };

    /* ---------- gráficos: un panel por unidad; dos ejes solo si se pidieron ---------- */
    const escala = vals => {
      let mn = Math.min(...vals), mx = Math.max(...vals); if (mn === mx) { mn -= 1; mx += 1; }
      const r = (mx - mn) / 4, e = Math.pow(10, Math.floor(Math.log10(r))), n = r / e, paso = (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * e;
      return { mn: Math.floor(mn / paso) * paso, mx: Math.ceil(mx / paso) * paso, paso };
    };
    const etiquetaEje = (v, paso) => nfmt(v, paso < 0.01 ? 3 : paso < 0.1 ? 2 : paso < 1 ? 1 : 0);
    const panel = (x, ytop, w, h, series, series2, unidad, unidad2) => {
      const todos = series.flatMap(s => s.puntos), todos2 = (series2 || []).flatMap(s => s.puntos);
      const x0 = x + 34, x1 = x + w - (series2 ? 34 : 4), y1 = ytop - 14, y0 = ytop - h + 22;
      texto(x, ytop - 6, recortar(unidad || "", 7, w / 2), 7, true, GRIS);
      if (unidad2) { const s2 = recortar(unidad2, 7, w / 2); texto(x + w - ancho(s2, 7), ytop - 6, s2, 7, true, GRIS); }
      if (!todos.length && !todos2.length) { texto(x0, (y0 + y1) / 2, "Sin datos para graficar en el período.", 8, false, GRIS); return; }
      const pers = Array.from(new Set(todos.concat(todos2).map(p => p[0]))).sort(), tA = mi(pers[0]), tB = mi(pers[pers.length - 1]);
      const X = t => x0 + (tB === tA ? 0.5 : (t - tA) / (tB - tA)) * (x1 - x0);
      const ejes = [[series, todos.length ? escala(todos.map(p => p[1])) : null, 0], [series2 || [], todos2.length ? escala(todos2.map(p => p[1])) : null, 1]];
      ejes.forEach(([ss, E_, lado]) => {
        if (!E_) return;
        const Y = v => y0 + (v - E_.mn) / (E_.mx - E_.mn) * (y1 - y0);
        for (let v = E_.mn; v <= E_.mx + E_.paso / 2; v += E_.paso) {
          if (!lado) linea(x0, Y(v), x1, Y(v), [0.91, 0.91, 0.93], 0.4);
          const s2 = etiquetaEje(v, E_.paso); texto(lado ? x1 + 4 : x0 - 4 - ancho(s2, 6.5), Y(v) - 2.3, s2, 6.5, false, GRIS);
        }
        if (!lado && E_.mn < 0 && E_.mx > 0) linea(x0, Y(0), x1, Y(0), [0.55, 0.55, 0.58], 0.6);
        ss.forEach((s, j) => {
          const col = COLORES[(j + (lado ? series.length : 0)) % COLORES.length]; let abierto = false, prev = null; const cmd = [];
          for (const [p, v] of s.puntos) { const t = mi(p), cont = prev != null && t - prev <= (s.f === "T" ? 3 : 1); cmd.push(f(X(t)) + " " + f(Y(v)) + (abierto && cont ? " l" : " m")); abierto = true; prev = t; }
          ops.push(col.map(f).join(" ") + " RG 1.25 w 1 J 1 j " + (lado ? "[3 2] 0 d " : "") + cmd.join(" ") + " S" + (lado ? " [] 0 d" : ""));
          if (s.f === "T" || s.puntos.length < 3) for (const [p, v] of s.puntos) ops.push(col.map(f).join(" ") + " rg " + f(X(mi(p)) - 1.5) + " " + f(Y(v) - 1.5) + " 3 3 re f");
          for (const [p, v, est] of s.puntos) if (est) ops.push(NARANJA.map(f).join(" ") + " RG 0.8 w " + f(X(mi(p))) + " " + f(Y(v)) + " m " + f(X(mi(p))) + " " + f(Y(v) + 6) + " l S");
        });
      });
      linea(x0, y0, x1, y0, [0.55, 0.55, 0.58], 0.6);
      const anios = tB - tA > 30 ? 2 : 1;
      for (let t = tA; t <= tB; t++) if ((t % 12 === 0 && Math.floor(t / 12) % anios === 0) || (tB - tA < 18 && t % 3 === 0)) { linea(X(t), y0, X(t), y0 - 3, [0.55, 0.55, 0.58], 0.5); const s2 = t % 12 === 0 ? String(Math.floor(t / 12)) : lab(t, "M"); texto(X(t) - ancho(s2, 6.5) / 2, y0 - 10, s2, 6.5, false, GRIS); }
    };
    const filasLeyenda = (w, ss) => { let lx = 0, n = 1; ss.forEach(([s]) => { const wd = 26 + ancho(recortar(s.nombre, 7, w - 20), 7); if (lx + wd > w && lx > 0) { lx = 0; n++; } lx += wd; }); return n; };
    const leyenda = (x, yy, w, ss) => { let lx = x, ly = yy; ss.forEach(([s, j, punteada]) => { const n = recortar(s.nombre, 7, w - 20), wd = 16 + ancho(n, 7) + 10; if (lx + wd > x + w && lx > x) { lx = x; ly -= 10; } const col = COLORES[j % COLORES.length]; ops.push(col.map(f).join(" ") + " RG 1.6 w " + (punteada ? "[3 2] 0 d " : "") + f(lx) + " " + f(ly + 2.5) + " m " + f(lx + 12) + " " + f(ly + 2.5) + " l S [] 0 d"); texto(lx + 15, ly, n, 7); lx += wd; }); return ly; };
    const altoGrafico = 196;
    // alto del gráfico: título 12, paneles, leyenda (hasta 3 filas de 10) y fuente con notas (hasta 4 líneas de 8)
    const dibujarGrafico = (g, x, ytop, w) => {
      const porId = id => g.series.find(s => s.columna === id);
      texto(x, ytop, recortar(g.titulo, 9.2, w, true), 9.2, true, [0.15, 0.17, 0.22]);
      const pan = g.paneles.length ? g.paneles : [{ unidad: "", series: [] }], np = pan.length, gw = (w - (np - 1) * 10) / np;
      const leyendas = [];
      pan.forEach(p => { const ss = p.series.map(porId).filter(Boolean), ss2 = p.series2 ? p.series2.map(porId).filter(Boolean) : null; ss.forEach((s, j) => leyendas.push([s, j, false])); if (ss2) ss2.forEach((s, j) => leyendas.push([s, j + ss.length, true])); });
      const notas = [];
      if (g.ejes === "dos_ejes") notas.push("Dos ejes elegidos por la especificación: línea continua, eje izquierdo; línea punteada, eje derecho.");
      if (g.ejes === "base100" && g.base) notas.push("Base 100 común en " + lab(mi(g.base), "M") + ".");
      if (g.series.some(s => s.puntos && s.puntos.some(p => p[2]))) notas.push("Las marcas naranjas señalan datos parciales, estimados o imputados.");
      if (g.aviso) notas.push("Aviso: " + g.aviso + ".");
      g.series.filter(s => s.falta).forEach(s => notas.push("Sin dato: " + s.nombre + " (" + s.motivo + ")."));
      const lineas = envolver("Fuente: " + g.fuente + ". " + notas.join(" "), 6.3, w).slice(0, 4);
      const nl = Math.min(3, filasLeyenda(w, leyendas)), hPanel = altoGrafico - 14 - nl * 10 - lineas.length * 7.6 - 10;
      pan.forEach((p, i) => {
        const ss = p.series.map(porId).filter(Boolean), ss2 = p.series2 ? p.series2.map(porId).filter(Boolean) : null;
        panel(x + i * (gw + 10), ytop - 6, gw, hPanel, ss, ss2, p.unidad, p.unidad2);
      });
      const ly = leyenda(x, ytop - 6 - hPanel - 2, w, leyendas);
      lineas.forEach((l, i) => texto(x, ly - 11 - i * 7.6, l, 6.3, false, GRIS));
    };
    const graficos = gs => {
      // los gráficos de un panel van de a dos por fila; los de varios paneles ocupan el ancho completo
      const cola = gs.slice();
      while (cola.length) {
        const g = cola.shift(), ancho_ = g.paneles.length > 1 || g.ejes === "dos_ejes";
        lugar(altoGrafico + 8);
        if (ancho_ || !cola.length || cola[0].paneles.length > 1 || cola[0].ejes === "dos_ejes") dibujarGrafico(g, MX, y, AN);
        else { const w2 = (AN - 16) / 2; dibujarGrafico(g, MX, y, w2); dibujarGrafico(cola.shift(), MX + w2 + 16, y, w2); }
        y -= altoGrafico + 8;
      }
    };

    /* ---------- secciones: siguen en la misma página si queda lugar ---------- */
    if (queda() < 150) nueva(); else y -= 14;
    mod.secciones.forEach((s, i) => {
      if (queda() < 150 && y < TOPE - 1) nueva(); else if (y < TOPE - 1) y -= 12;
      titulo(s.titulo, i + 1);
      for (const t of s.texto) { parrafo(t, 8.8); y -= 1.5; }
      if (s.notas) parrafo("Nota: " + s.notas, 8.5, "i", GRIS);
      y -= 4; tabla(s.filas);
      const fu = Array.from(new Set(s.filas.filter(r => r.fuente).map(r => r.fuente)));
      for (const l of envolver("Fuentes: " + fu.join(" | ") + ".", 6.5, AN)) { lugar(9); texto(MX, y, l, 6.5, false, GRIS); y -= 8; }
      y -= 8; graficos(s.graficos);
    });

    /* ---------- econometría ---------- */
    if (mod.econometria.length) {
      if (queda() < 220) nueva(); else y -= 10;
      titulo("Resultados econométricos", mod.secciones.length + 1);
      for (const m of mod.econometria) {
        lugar(60); texto(MX, y, (m.nombre || m.id) + (m.tipo === "arima" ? " · " + (m.orden || "ARIMA") : m.tipo === "mco" ? " · MCO" : m.tipo==="eph"?" · EPH":m.tipo==="estimacion"?" · instantánea":" · cointegración"), 10.5, true, AZUL); y -= 14;
        if (!m.incluido) { parrafo("No se incluye: " + m.motivo + ".", 8.8, false, NARANJA); y -= 6; continue; }
        if (m.origen === "registro") parrafo("Del registro de análisis («" + m.etiqueta + "», " + m.analysis_id + "): " + m.estado_cientifico + "; " + m.autenticacion + ".", 7.5, "i", GRIS);
        if (m.tipo === "mco" || m.tipo === "eph" || m.tipo === "estimacion") {
          parrafo("Muestra " + m.muestra + "; errores " + m.errores + (m.r2 != null ? "; " + (m.metrica||"R²") + " " + nfmt(m.r2, 3) : "") + ".", 8.8);
          const PC = [["Coeficiente", 250], ["Estimación", 82], ["Error estándar", 82], ["p", AN - 414]];
          lugar(28); caja(MX, y - 4, AN, 14, [0.91, 0.93, 0.97]); let x = MX; for (const [n, w] of PC) { texto(x + 3, y, n, 7.8, true); x += w; } y -= 13;
          for (const c of m.coeficientes) { lugar(12); x = MX; [recortar(c.nombre, 7.8, 244), nfmt(c.b, 4), c.ee == null ? "–" : nfmt(c.ee, 4), c.p == null ? "–" : nfmt(c.p, 3)].forEach((s2, i) => { texto(i ? x + PC[i][1] - 5 - ancho(s2, 7.8) : x + 3, y, s2, 7.8); x += PC[i][1]; }); y -= 10.5; }
          if (m.traspaso) parrafo("Traspaso acumulado a la inflación de una depreciación de 1 punto: " + nfmt(m.traspaso.acumulado_1, 3) + " en el mes, " + nfmt(m.traspaso.acumulado_3, 3) + " a 3 meses" + (m.traspaso.acumulado_3_ee != null ? " (error estándar " + nfmt(m.traspaso.acumulado_3_ee, 3) + ")" : "") + ", " + nfmt(m.traspaso.acumulado_12, 3) + " a 12 meses.", 8.8);
          parrafo(m.nota + " Huella del resultado " + m.huella_resultado + ".", 7.5, false, GRIS); y -= 8; continue;
        }
        if (m.tipo === "arima") {
          parrafo("Muestra " + m.muestra + "; AIC " + nfmt(m.aic, 1) + "; Ljung-Box " + (m.ljung_box ? "p = " + nfmt(m.ljung_box.p, 3) + " con " + m.ljung_box.rezagos + " rezagos" : "no calculable") + ". Estimado en " + (m.transformacion === "log" ? "logaritmos" : "niveles") + ". Vigente: los insumos coinciden con los datos de este release.", 8.8);
          const ev = m.evaluacion;
          parrafo("Evaluación " + ev.tipo + ", a " + ev.h + " período, " + ev.n + " pronósticos" + (ev.desde ? " entre " + ev.desde + " y " + ev.hasta : "") + ":", 8.8);
          for (const mt of ev.metricas) vineta(mt.no_calculable ? "Escala " + mt.escala + " (" + mt.unidad + "): no calculable, " + mt.no_calculable + "." : "Escala " + mt.escala + " (" + mt.unidad + "): RMSE del modelo " + nfmt(mt.rmse_modelo, mt.escala === "logaritmo" ? 5 : 4) + " contra " + nfmt(mt.rmse_ingenuo, mt.escala === "logaritmo" ? 5 : 4) + " del pronóstico ingenuo" + (mt.nota ? " (" + mt.nota + ")" : "") + ".", 8.5);
          vineta("Diebold-Mariano: " + (ev.dm.p != null ? "p = " + nfmt(ev.dm.p, 3) + ", calculado en escala " + ev.dm.escala : "no calculable" + (ev.dm.causa ? " (" + ev.dm.causa + ")" : "")) + ". Las métricas de escalas distintas no se comparan entre sí.", 8.5);
          parrafo("Pronóstico: " + m.pronostico_tipo + "; intervalos en " + m.intervalos_escala + ".", 8.5, "i", GRIS);
          const PC = [["Período", 76], ["Pronóstico", 82], ["80%: desde", 82], ["80%: hasta", 82], ["95%: desde", 82], ["95%: hasta", AN - 404]];
          lugar(28); caja(MX, y - 4, AN, 14, [0.91, 0.93, 0.97]); let x = MX; for (const [n, w] of PC) { texto(x + 3, y, n, 7.8, true); x += w; } y -= 13;
          for (const p of m.pronostico) { lugar(12); x = MX; [p.periodo, p.media, p.inf80, p.sup80, p.inf95, p.sup95].forEach((c, i) => { const s2 = i ? C.fmtInforme(c, m.unidad) : lab(mi(c), "M"); texto(i ? x + PC[i][1] - 5 - ancho(s2, 7.8) : x + 3, y, s2, 7.8); x += PC[i][1]; }); y -= 10.5; }
          y -= 2; parrafo(m.nota + " Calculado el " + m.calculado + " (motor " + (m.version_motor || "") + "); huella del resultado " + m.huella_resultado + "; huella de insumos " + m.huella_insumos + ".", 7.5, false, GRIS);
        } else {
          parrafo("Orientación: " + m.orientacion + "; rango " + m.rango + "; muestra " + m.muestra + "; escalas: " + m.escalas + ". " + m.texto, 8.8);
          if (m.relacion) parrafo("Relación de largo plazo: " + m.relacion.join("; ") + ".", 8.8);
          parrafo(m.nota + " Huella del resultado " + m.huella_resultado + ".", 7.5, false, GRIS);
        }
        y -= 8;
      }
    }

    /* ---------- metodología, fuentes y linaje ---------- */
    if (queda() < 200) nueva(); else y -= 10;
    titulo("Metodología, fuentes y linaje", mod.secciones.length + (mod.econometria.length ? 2 : 1));
    for (const t of mod.metodologia) vineta(t, 7.8);
    y -= 6; lugar(30); texto(MX, y, "Fuentes originales", 10, true, AZUL); y -= 13;
    for (const s of mod.fuentes) parrafo(s.nombre + (s.regla ? " (" + s.regla + ")" : "") + (s.fuente ? ": " + s.fuente : "") + (s.id ? " (" + s.id + ")" : "") + (s.licencia ? ". " + s.licencia : "") + ".", 7.3);
    y -= 6; lugar(30); texto(MX, y, "Linaje de los indicadores calculados", 10, true, AZUL); y -= 13;
    for (const L of mod.linaje.filter(x => x.nodos.length > 1)) parrafo(L.nombre + ": " + L.nodos.filter(n => n.dependencias.length).map(n => n.nombre + " ← " + n.dependencias.join(", ") + (n.nota ? " (" + n.nota + ")" : "")).join("; ") + ".", 7.3);
    y -= 6; parrafo("Especificación del informe (" + mod.version + ", motor " + mod.motor_informe + ", plantilla " + mod.plantilla + "): " + mod.secciones.length + " secciones, período " + mod.periodo.desde + " a " + mod.periodo.hasta + ". El Excel trae la especificación completa.", 7.3, "i", GRIS);
    pie(); paginas.push(ops.join("\n"));
    const total = String(paginas.length);
    for (let i = 0; i < paginas.length; i++) paginas[i] = paginas[i].split("@@N@@").join(total);
    // ensamblado
    const objs = [], add = s => { objs.push(s); return objs.length; };
    const fonts = ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique"].map(n => add("<< /Type /Font /Subtype /Type1 /BaseFont /" + n + " /Encoding /WinAnsiEncoding >>"));
    const pagesId = objs.length + 1; objs.push(null);
    const kids = [];
    for (const c of paginas) {
      const bytes = cp1252Bytes(c), cid = add("<< /Length " + bytes.length + " >>\nstream\n" + c + "\nendstream");
      kids.push(add("<< /Type /Page /Parent " + pagesId + " 0 R /MediaBox [0 0 " + f(W) + " " + f(H) + "] /Resources << /Font << /F1 " + fonts[0] + " 0 R /F2 " + fonts[1] + " 0 R /F3 " + fonts[2] + " 0 R >> >> /Contents " + cid + " 0 R >>"));
    }
    objs[pagesId - 1] = "<< /Type /Pages /Kids [" + kids.map(k => k + " 0 R").join(" ") + "] /Count " + kids.length + " >>";
    const cat = add("<< /Type /Catalog /Pages " + pagesId + " 0 R >>");
    const fecha = mod.generado.replace(/[-:T]/g, "").slice(0, 14);
    const info = add("<< /Title " + pdfStr(mod.titulo) + " /Producer " + pdfStr("ECONOMÍA Argentina, motor de informes " + mod.motor_informe) + " /Subject " + pdfStr("Release " + (mod.release || "") + " · datos " + (mod.id_datos || "")) + " /CreationDate (D:" + fecha + ") >>");
    const partes = [cp1252Bytes("%PDF-1.4\n%âãÏÓ\n")], off = [];
    let pos = partes[0].length;
    objs.forEach((o, i) => { const b = cp1252Bytes((i + 1) + " 0 obj\n" + o + "\nendobj\n"); off.push(pos); partes.push(b); pos += b.length; });
    const xref = "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n" + off.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<< /Size " + (objs.length + 1) + " /Root " + cat + " 0 R /Info " + info + " 0 R >>\nstartxref\n" + pos + "\n%%EOF\n";
    partes.push(cp1252Bytes(xref));
    return concatenar(partes);
  };
  /* PDF simple para otros módulos (revisión 13, punto 142): título, párrafos, viñetas y tablas, con encabezado y paginación.
     doc = { titulo, subtitulo, pie, generado, bloques: [{ h }, { p }, { vinetas: [] }, { tabla: { cols: [], filas: [[]], anchos: [] } }] } */
  C.pdfSimple = function (doc) {
    const W = 595.28, H = 841.89, MX = 46, AN = W - 2 * MX, PISO = 50, paginas = [];
    let ops = null, y = 0, nPag = 0;
    const f = n => (Math.round(n * 100) / 100).toString(), fu = b => b ? "F2" : "F1";
    const texto = (x, yy, t, tam, b, col) => ops.push((col ? col.map(f).join(" ") + " rg " : "0.1 0.1 0.12 rg ") + "BT /" + fu(b) + " " + f(tam) + " Tf " + f(x) + " " + f(yy) + " Td " + pdfStr(t) + " Tj ET");
    const linea = (x1, y1, x2, y2) => ops.push("0.8 0.8 0.82 RG 0.5 w " + f(x1) + " " + f(y1) + " m " + f(x2) + " " + f(y2) + " l S");
    const pie = () => { linea(MX, 38, W - MX, 38); texto(MX, 26, recortar(doc.pie || "ECONOMÍA Argentina", 7, AN - 70), 7, false, GRIS); const pp = "Pág. " + nPag + " de @@N@@"; texto(W - MX - ancho(pp.replace("@@N@@", "99"), 7), 26, pp, 7, false, GRIS); };
    const nueva = () => { if (ops) { pie(); paginas.push(ops.join("\n")); } ops = []; nPag++; texto(MX, H - 30, recortar("ECONOMÍA Argentina · " + doc.titulo, 8, AN, true), 8, true, AZUL); linea(MX, H - 38, W - MX, H - 38); y = H - 60; };
    const lugar = h => { if (y - h < PISO) nueva(); };
    const parrafo = (t, tam, b, sang) => { for (const l of envolver(String(t), tam, AN - (sang || 0), !!b)) { lugar(tam + 4); texto(MX + (sang || 0), y, l, tam, b); y -= tam + 3.4; } };
    nueva(); y = H - 70;
    parrafo(doc.titulo, 18, true); y -= 4;
    if (doc.subtitulo) { parrafo(doc.subtitulo, 10, false); y -= 6; }
    for (const b of doc.bloques || []) {
      if (b.h) { y -= 6; lugar(40); parrafo(b.h, 12, true); y -= 2; }
      else if (b.p) { parrafo(b.p, 9.5, false); y -= 4; }
      else if (b.vinetas) { for (const v of b.vinetas) { const ls = envolver(String(v), 9.5, AN - 12); ls.forEach((l, i) => { lugar(14); if (!i) texto(MX + 2, y, "•", 9.5, true, AZUL); texto(MX + 12, y, l, 9.5, false); y -= 12.9; }); } y -= 4; }
      else if (b.tabla) {
        const T = b.tabla, n = T.cols.length, an = T.anchos || T.cols.map((_, i) => i ? (AN - 150) / (n - 1) : 150), tam = T.cols.length > 8 ? 7 : 8;
        const filaT = (cel, neg) => { lugar(tam + 6); let x = MX; cel.forEach((c, i) => { const t = recortar(c == null ? "" : String(c), tam, an[i] - 4, neg); texto(i ? x + an[i] - 2 - ancho(t, tam, neg) : x, y, t, tam, neg); x += an[i]; }); y -= tam + 4; };
        lugar((tam + 4) * (Math.min(T.filas.length, 6) + 1) + 4);  // el encabezado no queda solo al pie de una página
        filaT(T.cols, true); linea(MX, y + tam + 1, MX + an.reduce((a, c) => a + c, 0), y + tam + 1);
        for (const r of T.filas) filaT(r, false);
        y -= 6;
      }
    }
    pie(); paginas.push(ops.join("\n"));
    const total = String(paginas.length);
    const objs = [], add = t => { objs.push(t); return objs.length; };
    const fonts = ["Helvetica", "Helvetica-Bold"].map(nm => add("<< /Type /Font /Subtype /Type1 /BaseFont /" + nm + " /Encoding /WinAnsiEncoding >>"));
    const pagesId = objs.length + 1; objs.push(null); const kids = [];
    for (const c0 of paginas) { const c = c0.split("@@N@@").join(total), bytes = cp1252Bytes(c), cid = add("<< /Length " + bytes.length + " >>\nstream\n" + c + "\nendstream"); kids.push(add("<< /Type /Page /Parent " + pagesId + " 0 R /MediaBox [0 0 " + f(W) + " " + f(H) + "] /Resources << /Font << /F1 " + fonts[0] + " 0 R /F2 " + fonts[1] + " 0 R >> >> /Contents " + cid + " 0 R >>")); }
    objs[pagesId - 1] = "<< /Type /Pages /Kids [" + kids.map(k => k + " 0 R").join(" ") + "] /Count " + kids.length + " >>";
    const cat = add("<< /Type /Catalog /Pages " + pagesId + " 0 R >>"), info = add("<< /Title " + pdfStr(doc.titulo) + " /Producer " + pdfStr("ECONOMÍA Argentina") + " >>");
    const partes = [cp1252Bytes("%PDF-1.4\n%âãÏÓ\n")], off = []; let pos = partes[0].length;
    objs.forEach((o, i) => { const bb = cp1252Bytes((i + 1) + " 0 obj\n" + o + "\nendobj\n"); off.push(pos); partes.push(bb); pos += bb.length; });
    partes.push(cp1252Bytes("xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n" + off.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<< /Size " + (objs.length + 1) + " /Root " + cat + " 0 R /Info " + info + " 0 R >>\nstartxref\n" + pos + "\n%%EOF\n"));
    return concatenar(partes);
  };
  // los flujos ya traen los bytes > 127 escapados en octal; el resto del PDF es ASCII salvo el comentario binario inicial
  function cp1252Bytes(s) { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
  function concatenar(ps) { const n = ps.reduce((a, b) => a + b.length, 0), o = new Uint8Array(n); let i = 0; for (const p of ps) { o.set(p, i); i += p.length; } return o; }

  /* ================= Excel (XLSX escrito a mano: hojas, estilos, fórmulas y gráficos editables) ================= */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const utf8 = s => new TextEncoder().encode(s);
  C.zipAlmacenado = function (archivos) {   // [[nombre, Uint8Array]] → ZIP sin compresión (método 0)
    const loc = [], cen = []; let off = 0;
    const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const [nom, dat] of archivos) {
      const n = utf8(nom), c = crc32(dat);
      const h = Uint8Array.from([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x5c21), ...u32(c), ...u32(dat.length), ...u32(dat.length), ...u16(n.length), ...u16(0)]);
      loc.push(h, n, dat);
      cen.push(Uint8Array.from([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x5c21), ...u32(c), ...u32(dat.length), ...u32(dat.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), n);
      off += h.length + n.length + dat.length;
    }
    const tc = cen.reduce((a, b) => a + b.length, 0);
    const fin_ = Uint8Array.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(archivos.length), ...u16(archivos.length), ...u32(tc), ...u32(off), ...u16(0)]);
    return concatenar([...loc, ...cen, fin_]);
  };
  const xe = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const colL = n => { let s = ""; n++; while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  const serial = p => { const [y, m] = p.split("-").map(Number); return Math.round((Date.UTC(y, m - 1, 1) - Date.UTC(1899, 11, 30)) / 864e5); };
  C.serialExcel = serial;

  /* Excel (revisión 12, puntos 120, 124 y 126): hoja Tablero ejecutiva, Resumen como tabla con filtros, Datos con la ventana
     visible y las filas de apoyo rotuladas, transformaciones escritas como fórmulas sobre la columna de nivel, gráficos
     editables que leen solo el rango visible, Econometría (valores del motor, no fórmulas), Metodología y Fuentes con linaje. */
  C.xlsxInforme = function (mod) {
    // estilos: 0 normal, 1 negrita, 2 fecha mmm-aaaa, 3 número 0,00, 4 entero, 5 título, 6 texto ajustado, 7 número 0,0,
    // 8 negrita con fondo, 9 encabezado de tabla, 10 fecha de apoyo (gris), 11 número de apoyo (gris), 12 nota gris, 13 número 0,000
    const hojas = [];
    const celda = (r, c, v, st, formula) => {
      const ref = colL(c) + (r + 1), s = st ? ` s="${st}"` : "";
      if (formula) return `<c r="${ref}"${s}><f>${xe(formula)}</f>${fin(v) ? `<v>${v}</v>` : ""}</c>`;
      if (v == null || v === "") return "";
      if (typeof v === "number") return fin(v) ? `<c r="${ref}"${s}><v>${v}</v></c>` : "";
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
    };
    const hoja = (nombre, filas, anchos, extra) => {
      extra = extra || {};
      const rows = filas.map((cs, r) => cs ? `<row r="${r + 1}">${cs.map(([c, v, st, fo]) => celda(r, c, v, st, fo)).join("")}</row>` : "").join("");
      const cols = anchos ? "<cols>" + anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("") + "</cols>" : "";
      const fr = extra.freeze ? `<sheetViews><sheetView workbookViewId="0"><pane xSplit="${extra.freezeX || 0}" ySplit="${extra.freeze}" topLeftCell="${colL(extra.freezeX || 0)}${extra.freeze + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>` : "";
      const af = extra.filtro ? `<autoFilter ref="${extra.filtro}"/>` : "";
      const cf = (extra.condicional || []).map(([rango, reglas]) => `<conditionalFormatting sqref="${rango}">${reglas}</conditionalFormatting>`).join("");
      hojas.push({ nombre, xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${fr}${cols}<sheetData>${rows}</sheetData>${af}${cf}${extra.drawing ? '<drawing r:id="rId1"/>' : ""}</worksheet>`, drawing: extra.drawing, filtro: extra.filtro });
    };
    /* ---------- Datos ---------- */
    const D = mod.datos, R0 = 6, colDe = new Map(), cab = [[], [], [], [], [], []], cols = [];
    cab[0].push([0, "Indicador", 9], [1, "Tramo", 9]); cab[1].push([0, "Serie", 1]); cab[2].push([0, "Unidad", 1]); cab[3].push([0, "Transformación", 1]); cab[4].push([0, "Origen", 1]); cab[5].push([0, "Fuente", 1]);
    let c = 2;
    for (const col of D.columnas) {
      if (col.insumo) { cols.push({ c, tipo: "nivel", col: col.insumo, de: col }); colDe.set(col.insumo.id, colL(c)); c++; }
      cols.push({ c, tipo: col.insumo ? "transformada" : "valor", col }); colDe.set(col.id, colL(c)); c++;
    }
    for (const x of cols) {
      const k = x.col;
      cab[0].push([x.c, x.tipo === "nivel" ? x.de.id + " · nivel" : k.id, 9]); cab[1].push([x.c, k.nombre, 6]); cab[2].push([x.c, k.unidad, 0]);
      cab[3].push([x.c, x.tipo === "nivel" ? "nivel (insumo de la columna siguiente)" : C.TRANSF_INFORME[k.transformacion] + (k.insumo && k.insumo.base ? " (base " + k.insumo.base + ")" : ""), 6]);
      cab[4].push([x.c, x.tipo === "nivel" ? "valor de la serie (" + (x.de.origen === "fórmula sobre la columna de nivel" ? "plataforma" : x.de.origen) + ")" : x.tipo === "transformada" ? "fórmula sobre el nivel" : k.origen, 6]);
      cab[5].push([x.c, x.tipo === "nivel" ? x.de.fuente : k.fuente, 6]);
    }
    const fD = cab.slice(), primerVis = D.periodos.indexOf(D.primer_visible);
    const filaDe = p => { const i = D.periodos.indexOf(p); return i < 0 ? null : R0 + i + 1; };
    D.periodos.forEach((p, i) => {
      const apoyo = i < primerVis, fila_ = [[0, serial(p), apoyo ? 10 : 2], [1, apoyo ? "apoyo" : "visible", apoyo ? 12 : 0]];
      for (const x of cols) {
        const k = x.col, v = k.valores[i], st = apoyo ? 11 : 3;
        if (x.tipo !== "transformada") { fila_.push([x.c, v, st]); continue; }
        if (!fin(v)) continue;
        const L = colDe.get(k.insumo.id), r = R0 + i + 1, lag = k.insumo.lag, rb = k.insumo.base ? filaDe(k.insumo.base) : null;
        const tr = k.transformacion, prev = i - lag >= 0 ? `${L}${r - lag}` : null;
        const fo = tr === "vp" || tr === "vi" ? (prev ? `(${L}${r}/${prev}-1)*100` : null) : tr === "dif" || tr === "difa" ? (prev ? `${L}${r}-${prev}` : null)
          : tr === "log" ? `LN(${L}${r})` : tr === "b100" ? (rb ? `${L}${r}/${L}$${rb}*100` : null) : null;
        if (fo) fila_.push([x.c, v, st, fo]);  // sin la fila de referencia no se escribe un número fijo: la celda queda vacía
      }
      fD.push(fila_);
    });
    hoja("Datos", fD, [11, 9, ...cols.map(() => 18)], { freeze: R0, freezeX: 2 });
    const ref = (id, p) => { const L = colDe.get(id), r = p ? filaDe(p) : null; return L && r ? "Datos!" + L + r : null; };

    /* ---------- Resumen: una tabla con filtros; cada cifra con respaldo es una fórmula a Datos ---------- */
    const enc = ["Sección", "Indicador", "Unidad", "Transformación", "Período", "Valor", "Período anterior", "Anterior", "Mismo período del año anterior", "Variación interanual (%)", "Diferencia interanual (pp)", "Estado", "Fuente", "Nota"];
    const fR = [[[0, mod.titulo, 5]], [[0, "Datos al " + (mod.corte || "sin dato").replace("T", " ") + " · release " + (mod.release || "sin dato") + " · identidad de los datos " + (mod.id_datos || "sin dato") + " · período " + mod.periodo.desde + " a " + mod.periodo.hasta, 12]],
      [[0, "Cada valor es una fórmula que lee la hoja Datos. NA indica que no hay dato para esa comparación; la causa está en la columna Nota.", 12]], enc.map((t, i) => [i, t, 9])];
    const R1 = fR.length;
    for (const s of mod.secciones) for (const r of s.filas) {
      if (r.falta) { fR.push([[0, s.titulo, 0], [1, r.nombre, 0], [3, (r.analisis && C.TRANSF_INFORME[r.analisis.transformacion]) || "", 0], [5, "NA", 0], [11, "sin dato", 0], [13, r.motivo, 0]]); continue; }
      const rv = ref(r.columna, r.periodo), ra = ref(r.columna, r.periodo_anterior), r12 = ref(r.columna, r.periodo_hace_un_anio), notas = [];
      const fila_ = [[0, s.titulo, 0], [1, r.nombre, 0], [2, r.unidad, 0], [3, C.TRANSF_INFORME[r.analisis.transformacion] + (r.analisis.base ? " (base " + r.analisis.base + ")" : ""), 0], [4, serial(r.periodo), 2], rv ? [5, r.valor, 3, rv] : [5, r.valor, 3]];
      if (r.periodo_anterior) fila_.push([6, serial(r.periodo_anterior), 2]);
      if (fin(r.anterior) && ra) fila_.push([7, r.anterior, 3, ra]); else { fila_.push([7, "NA", 0]); notas.push("sin dato en el período anterior"); }
      if (fin(r.hace_un_anio) && r12) fila_.push([8, r.hace_un_anio, 3, r12]); else { fila_.push([8, "NA", 0]); notas.push("sin dato un año antes"); }
      if (fin(r.hace_un_anio) && rv && r12) {
        if (esPct(r.unidad)) fila_.push([10, r.valor - r.hace_un_anio, 3, `${rv}-${r12}`]);
        else if (!r.con_signo && r.hace_un_anio !== 0 && !/^logaritmo/.test(r.unidad || "")) fila_.push([9, (r.valor / r.hace_un_anio - 1) * 100, 7, `(${rv}/${r12}-1)*100`]);
      }
      fila_.push([11, r.estado, 0], [12, r.fuente, 0]); if (notas.length) fila_.push([13, notas.join("; "), 0]);
      fR.push(fila_);
    }
    const R2 = fR.length;
    hoja("Resumen", fR, [20, 44, 14, 22, 10, 12, 10, 12, 12, 12, 12, 11, 60, 30], { freeze: R1, freezeX: 2, filtro: "A" + R1 + ":N" + R2 });

    /* ---------- Tablero ejecutivo ---------- */
    const porId = new Map(mod.secciones.flatMap(s => s.filas).filter(r => r.columna).map(r => [r.columna, r]));
    const fT = [[[0, mod.titulo, 5]], [[0, "Período " + mod.periodo.desde + " a " + mod.periodo.hasta + " · datos al " + (mod.corte || "sin dato").replace("T", " ") + " · release " + (mod.release || "") + " · generado " + mod.generado.replace("T", " "), 12]]];
    if (mod.ventana && mod.ventana.retrospectivo) fT.push([[0, mod.ventana.nota_retrospectiva, 12]]);
    fT.push(null, [[0, "Indicadores destacados", 8]], ["Indicador", "Unidad", "Período", "Valor", "Anterior", "Cambio", "Estado"].map((t, i) => [i, t, 9]));
    const T1 = fT.length + 1;
    for (const id of mod.destacados || []) {
      const r = porId.get(id); if (!r) continue;
      const rv = ref(r.columna, r.periodo), ra = ref(r.columna, r.periodo_anterior), fila_ = [[0, r.nombre, 0], [1, r.unidad, 0], [2, serial(r.periodo), 2], rv ? [3, r.valor, 3, rv] : [3, r.valor, 3]];
      if (fin(r.anterior) && ra) fila_.push([4, r.anterior, 3, ra], [5, r.valor - r.anterior, 3, `D${fT.length + 1}-E${fT.length + 1}`]); else fila_.push([4, "NA", 0]);
      fila_.push([6, r.estado, 0]); fT.push(fila_);
    }
    const T2 = fT.length;
    fT.push([[0, "Formato condicional de la columna Cambio: azul si el indicador sube frente al período anterior, naranja si baja. Señala la dirección, no si el cambio es bueno o malo.", 12]], null);
    fT.push([[0, "Resumen ejecutivo", 8]]);
    for (const b of mod.resumen || []) {
      if (!b.hechos.length && !b.tension && !b.alertas.length) continue;
      fT.push([[0, b.titulo, 1]]);
      for (const h of b.hechos) fT.push([[0, "• " + h.texto, 6]]);
      if (b.tension) fT.push([[0, "• " + b.tension.texto, 6]]);
      for (const a of b.alertas) fT.push([[0, "Alerta: " + a.texto, 12]]);
    }
    const condTablero = T2 >= T1 ? [[`F${T1}:F${T2}`, '<cfRule type="cellIs" dxfId="0" priority="1" operator="greaterThan"><formula>0</formula></cfRule><cfRule type="cellIs" dxfId="1" priority="2" operator="lessThan"><formula>0</formula></cfRule>']] : [];
    hoja("Tablero", fT, [70, 16, 11, 13, 13, 12, 12], { condicional: condTablero });

    /* ---------- Gráficos: un gráfico por panel (o uno con dos ejes), solo el rango visible ---------- */
    const r1 = R0 + primerVis + 1, r2 = R0 + D.periodos.length;
    const charts = [];
    for (const s of mod.secciones) for (const g of s.graficos) {
      const sId = id => g.series.find(x => x.columna === id);
      g.paneles.forEach((p, i) => {
        const ss = p.series.map(sId).filter(x => x && x.puntos.length), ss2 = p.series2 ? p.series2.map(sId).filter(x => x && x.puntos.length) : null;
        if (!ss.length && !(ss2 && ss2.length)) return;
        charts.push({ seccion: s.titulo, titulo: g.titulo + (g.paneles.length > 1 ? " · panel " + (i + 1) + " (" + p.unidad + ")" : ""), unidad: p.unidad, unidad2: p.unidad2 || null, ss, ss2, base: g.base, ejes: g.ejes });
      });
    }
    const fG = [[[0, "Gráficos del informe: cada uno lee sus datos de la hoja Datos (solo el período visible) y se puede editar. Las series con unidades distintas van en gráficos separados.", 1]]];
    charts.forEach((g, i) => { fG[1 + i * 21] = [[0, g.seccion + " · " + g.titulo + (g.unidad2 ? " (eje izquierdo: " + g.unidad + "; eje derecho, línea punteada: " + g.unidad2 + ")" : g.unidad ? " (" + g.unidad + ")" : "") + (g.ejes === "base100" && g.base ? " · base 100 común en " + g.base : ""), 1]]; });
    for (let i = 0; i < fG.length; i++) if (fG[i] === undefined) fG[i] = null;
    hoja("Gráficos", fG, [12], { drawing: charts.length > 0 });

    /* ---------- Econometría: valores publicados por el motor (no son fórmulas) ---------- */
    if (mod.econometria.length) {
      const fE = [[[0, "Resultados econométricos publicados por el motor (valores, no fórmulas). Se incluyen solo si cumplen su contrato, su huella y su vigencia, y si su muestra termina dentro del período del informe.", 1]], null];
      for (const m of mod.econometria) {
        fE.push([[0, (m.nombre || m.id) + (m.orden ? " · " + m.orden : m.tipo === "vecm" ? " · cointegración" : ""), 8]]);
        if (!m.incluido) { fE.push([[0, "No se incluye: " + m.motivo, 6]]); fE.push(null); continue; }
        if (m.origen === "registro") fE.push([[0, "Registro de análisis", 1], [1, m.etiqueta + " · " + m.analysis_id + " · " + m.estado_cientifico + " · " + m.autenticacion, 0]]);
        if (m.tipo === "mco" || m.tipo === "eph" || m.tipo === "estimacion") {
          fE.push([[0, "Muestra", 1], [1, m.muestra, 0]], [[0, "Errores estándar", 1], [1, m.errores, 0]], [[0, m.metrica||"R²", 1], m.r2 != null ? [1, m.r2, 13] : [1, "–", 0]], ["Coeficiente", "Estimación", "Error estándar", "t", "p"].map((t, i) => [i, t, 9]));
          for (const c of m.coeficientes) fE.push([[0, c.nombre, 0], [1, c.b, 13], c.ee != null ? [2, c.ee, 13] : [2, "–", 0], c.t != null ? [3, c.t, 13] : [3, "–", 0], c.p != null ? [4, c.p, 13] : [4, "–", 0]]);
          if (m.traspaso) fE.push([[0, "Traspaso acumulado (1, 3, 6 y 12 meses)", 1], [1, m.traspaso.acumulado_1, 13], [2, m.traspaso.acumulado_3, 13], [3, m.traspaso.acumulado_6, 13], [4, m.traspaso.acumulado_12, 13]]);
          fE.push([[0, "Huellas: resultado " + m.huella_resultado + "; insumos " + m.huella_insumos, 12]], [[0, m.nota, 6]], null); continue;
        }
        if (m.tipo === "arima") {
          const ev = m.evaluacion;
          fE.push([[0, "Muestra", 1], [1, m.muestra, 0]], [[0, "Transformación de estimación", 1], [1, m.transformacion === "log" ? "logaritmo" : "nivel", 0]], [[0, "AIC", 1], [1, m.aic, 3]],
            [[0, "Ljung-Box p", 1], m.ljung_box ? [1, m.ljung_box.p, 13] : [1, "no calculable", 0]], [[0, "Evaluación", 1], [1, ev.tipo, 0]],
            [[0, "Horizonte · pronósticos · período", 1], [1, ev.h + " · " + ev.n + " · " + (ev.desde || "") + " a " + (ev.hasta || ""), 0]],
            ["Escala", "Unidad", "RMSE modelo", "RMSE ingenuo", "Nota"].map((t, i) => [i, t, 9]));
          for (const mt of ev.metricas) fE.push(mt.no_calculable ? [[0, mt.escala, 0], [1, mt.unidad, 0], [4, "no calculable: " + mt.no_calculable, 0]] : [[0, mt.escala, 0], [1, mt.unidad, 0], [2, mt.rmse_modelo, 13], [3, mt.rmse_ingenuo, 13], [4, mt.nota || "", 0]]);
          fE.push([[0, "Diebold-Mariano", 1], ev.dm.p != null ? [1, ev.dm.p, 13] : [1, "no calculable" + (ev.dm.causa ? ": " + ev.dm.causa : ""), 0], [2, "escala " + ev.dm.escala, 0]]);
          fE.push([[0, "Pronóstico", 1], [1, m.pronostico_tipo + "; intervalos en " + m.intervalos_escala, 0]]);
          fE.push(["Período", "Pronóstico", "80% desde", "80% hasta", "95% desde", "95% hasta"].map((t, i) => [i, t, 9]));
          for (const p of m.pronostico) fE.push([[0, serial(p.periodo), 2], [1, p.media, 3], [2, p.inf80, 3], [3, p.sup80, 3], [4, p.inf95, 3], [5, p.sup95, 3]]);
          fE.push([[0, "Huellas: resultado " + m.huella_resultado + "; insumos " + m.huella_insumos + "; motor " + (m.version_motor || ""), 12]], [[0, m.nota, 6]]);
        } else {
          fE.push([[0, "Orientación", 1], [1, m.orientacion, 0]], [[0, "Rango", 1], [1, m.rango, 4]], [[0, "Muestra", 1], [1, m.muestra, 0]], [[0, "Escalas", 1], [1, m.escalas, 0]], [[0, m.texto, 6]]);
          if (m.relacion) fE.push([[0, "Relación de largo plazo", 1], [1, m.relacion.join("; "), 0]]);
          fE.push([[0, "Huella del resultado " + m.huella_resultado, 12]], [[0, m.nota, 6]]);
        }
        fE.push(null);
      }
      hoja("Econometría", fE, [36, 30, 16, 16, 40, 14]);
    }
    hoja("Metodología", [[[0, "Metodología", 5]], null, ...mod.metodologia.map(t => [[0, t, 6]]), null, [[0, "Especificación del informe (" + mod.version + ", motor " + mod.motor_informe + ", plantilla " + mod.plantilla + ")", 1]], [[0, JSON.stringify(mod.especificacion), 6]]], [140]);
    const fF = [["Clave", "Serie de fuente", "Fuente", "Identificador", "Licencia"].map((t, i) => [i, t, 9]), ...mod.fuentes.map(s => [[0, s.clave, 0], [1, s.nombre + (s.regla ? " (" + s.regla + ")" : ""), 0], [2, s.fuente, 0], [3, s.id || "", 0], [4, s.licencia, 0]])];
    fF.push(null, [[0, "Linaje de los indicadores", 8]], ["Indicador", "Nodo", "Tipo", "Depende de", "Nota"].map((t, i) => [i, t, 9]));
    for (const L of mod.linaje) for (const n of L.nodos) fF.push([[0, L.indicador, 0], [1, n.nombre + " (" + n.clave + ")", 0], [2, n.tipo, 0], [3, n.dependencias.join(", "), 0], [4, n.nota || "", 0]]);
    hoja("Fuentes", fF, [22, 50, 40, 30, 46]);

    /* ---------- ensamblado ---------- */
    const orden = ["Tablero", "Resumen", "Gráficos", "Datos", "Econometría", "Metodología", "Fuentes"].map(n => hojas.find(h => h.nombre === n)).filter(Boolean);
    const archivos = [];
    const ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'];
    orden.forEach((h, i) => ct.push(`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`));
    if (charts.length) { ct.push('<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'); charts.forEach((_, i) => ct.push(`<Override PartName="/xl/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`)); }
    ct.push("</Types>");
    archivos.push(["[Content_Types].xml", utf8(ct.join(""))]);
    archivos.push(["_rels/.rels", utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>')]);
    archivos.push(["docProps/core.xml", utf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xe(mod.titulo)}</dc:title><dc:creator>ECONOMÍA Argentina</dc:creator><dc:description>${xe("Release " + (mod.release || "") + " · datos " + (mod.id_datos || ""))}</dc:description><dcterms:created xsi:type="dcterms:W3CDTF">${xe(mod.generado)}Z</dcterms:created></cp:coreProperties>`)]);
    const nombresDef = orden.map((h, i) => h.filtro ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xe(h.nombre)}'!$${h.filtro.replace(/([A-Z]+)(\d+):([A-Z]+)(\d+)/, "$1$$$2:$$$3$$$4")}</definedName>` : "").join("");
    archivos.push(["xl/workbook.xml", utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + orden.map((h, i) => `<sheet name="${xe(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + "</sheets>" + (nombresDef ? "<definedNames>" + nombresDef + "</definedNames>" : "") + '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>')]);
    archivos.push(["xl/_rels/workbook.xml.rels", utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + orden.map((h, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") + `<Relationship Id="rId${orden.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)]);
    archivos.push(["xl/styles.xml", utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="mmm\\-yyyy"/><numFmt numFmtId="165" formatCode="#,##0.0"/><numFmt numFmtId="166" formatCode="0.000"/></numFmts>' +
      '<fonts count="5"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><color rgb="FF123D6E"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><sz val="9"/><color rgb="FF6B6B73"/><name val="Arial"/></font></fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF6"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF123D6E"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="14"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="164" fontId="4" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="4" fontId="4" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="2"><dxf><font><color rgb="FF123D6E"/></font><fill><patternFill patternType="solid"><bgColor rgb="FFDCE8F7"/></patternFill></fill></dxf><dxf><font><color rgb="FF9E4510"/></font><fill><patternFill patternType="solid"><bgColor rgb="FFFCE9D9"/></patternFill></fill></dxf></dxfs></styleSheet>')]);
    orden.forEach((h, i) => {
      archivos.push([`xl/worksheets/sheet${i + 1}.xml`, utf8(h.xml)]);
      if (h.drawing) archivos.push([`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>')]);
    });
    if (charts.length) {
      const anc = charts.map((g, i) => `<xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${2 + i * 21}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>10</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${20 + i * 21}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Gráfico ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`).join("");
      archivos.push(["xl/drawings/drawing1.xml", utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' + anc + "</xdr:wsDr>")]);
      archivos.push(["xl/drawings/_rels/drawing1.xml.rels", utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + charts.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${i + 1}.xml"/>`).join("") + "</Relationships>")]);
      const colores = ["174F8C", "D95F02", "2B8C52", "8C2E8C", "737373", "CC2626"];
      const ser = (x, j, punteada) => {
        const col = colDe.get(x.columna); if (!col) return "";
        return `<c:ser><c:idx val="${j}"/><c:order val="${j}"/><c:tx><c:strRef><c:f>Datos!$${col}$2</c:f></c:strRef></c:tx><c:spPr><a:ln w="22225"><a:solidFill><a:srgbClr val="${colores[j % colores.length]}"/></a:solidFill>${punteada ? '<a:prstDash val="dash"/>' : ""}</a:ln></c:spPr><c:marker><c:symbol val="${x.f === "T" ? "circle" : "none"}"/></c:marker><c:cat><c:numRef><c:f>Datos!$A$${r1}:$A$${r2}</c:f></c:numRef></c:cat><c:val><c:numRef><c:f>Datos!$${col}$${r1}:$${col}$${r2}</c:f></c:numRef></c:val><c:smooth val="0"/></c:ser>`;
      };
      const valAx = (id, cruza, pos, unidad, borrar) => `<c:valAx><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="${borrar ? 1 : 0}"/><c:axPos val="${pos}"/>${pos === "l" ? "<c:majorGridlines/>" : ""}<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${xe(unidad || "")}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${cruza}"/><c:crosses val="${pos === "r" ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>`;
      const dateAx = (id, cruza, borrar) => `<c:dateAx><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="${borrar ? 1 : 0}"/><c:axPos val="b"/><c:numFmt formatCode="mmm\\-yy" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="${cruza}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblOffset val="100"/><c:baseTimeUnit val="months"/></c:dateAx>`;
      charts.forEach((g, i) => {
        const a = 1000 + i * 4, todasT = g.ss.concat(g.ss2 || []).every(x => x.f === "T");
        // las trimestrales sin huecos se unen de trimestre a trimestre; si falta algún trimestre, el hueco queda vacío
        const completa = x => { const ts = x.puntos.map(p => mi(p[0])); return ts.every((t, k) => !k || t - ts[k - 1] === 3); };
        const blancos = todasT && g.ss.concat(g.ss2 || []).every(completa) ? "span" : "gap";
        let plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${g.ss.map((x, j) => ser(x, j, false)).join("")}<c:marker val="1"/><c:axId val="${a}"/><c:axId val="${a + 1}"/></c:lineChart>`;
        let ejes = dateAx(a, a + 1, false) + valAx(a + 1, a, "l", g.unidad, false);
        if (g.ss2 && g.ss2.length) {
          plot += `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${g.ss2.map((x, j) => ser(x, j + g.ss.length, true)).join("")}<c:marker val="1"/><c:axId val="${a + 2}"/><c:axId val="${a + 3}"/></c:lineChart>`;
          ejes += dateAx(a + 2, a + 3, true) + valAx(a + 3, a + 2, "r", g.unidad2, false);
        }
        archivos.push([`xl/charts/chart${i + 1}.xml`, utf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:t>${xe(g.titulo)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}${ejes}</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="${blancos}"/></c:chart></c:chartSpace>`)]);
      });
    }
    return C.zipAlmacenado(archivos);
  };
})(window.ECO);
